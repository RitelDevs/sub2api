package handler

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type openAIServiceImpactFixture struct {
	request        *gin.Context
	key            *service.APIKey
	failure        openAIServiceImpactFailure
	classification noAccountErrorClassification
}

func exerciseOpenAIServiceImpact(test *testing.T, prepare func(*openAIServiceImpactFixture)) int {
	test.Helper()
	observations := 0
	reached := false
	router := gin.New()
	recorder := httptest.NewRecorder()
	router.POST(EndpointResponses, func(request *gin.Context) {
		reached = true
		group := &service.Group{ID: 7201, Platform: service.PlatformOpenAI, Status: service.StatusActive}
		owner := &service.User{ID: 7202, Role: service.RoleUser, Status: service.StatusActive}
		key := &service.APIKey{ID: 7203, UserID: owner.ID, User: owner, GroupID: &group.ID, Group: group, Status: service.StatusActive,
			ModelMapping: map[string]string{"public-model": "gpt-mapped"}, AllowedAccountIDs: []int64{7205, 7204}}
		ctx := context.WithValue(request.Request.Context(), ctxkey.UserID, owner.ID)
		ctx = context.WithValue(ctx, ctxkey.RequestedPublicModel, "public-model")
		request.Request = request.Request.WithContext(service.WithAPIKeyMappedModel(ctx, "gpt-mapped"))
		request.Set(string(middleware.ContextKeyAPIKey), key)
		request.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: owner.ID})
		request.Set(string(middleware.ContextKeyUserRole), owner.Role)
		setOpenAIClientTransportHTTP(request)
		fixture := openAIServiceImpactFixture{request: request, key: key, failure: openAIServiceImpactFailure{
			cause: fmt.Errorf("test pool: %w", service.ErrOpenAIRPMExhausted), initial: true, ordinary: true,
		}}
		fixture.classification = classifySelectionFailureError(fixture.failure.cause, noAccountErrorClassification{})
		fixture.failure.observe = func(observed context.Context, selected *service.APIKey, requested, mapped, effective string, cause error) {
			observations++
			require.Same(test, request.Request.Context(), observed)
			require.Same(test, key, selected)
			require.Equal(test, []int64{7205, 7204}, selected.AllowedAccountIDs)
			require.Equal(test, "public-model", requested)
			require.Equal(test, "gpt-mapped", mapped)
			require.Equal(test, "gpt-effective", effective)
			require.Same(test, fixture.failure.cause, cause)
		}
		if prepare != nil {
			prepare(&fixture)
		}
		before, status := recorder.Body.String(), request.Writer.Status()
		fixture.failure.report(request, fixture.key, "gpt-mapped", "gpt-effective", fixture.classification)
		require.Equal(test, before, recorder.Body.String())
		require.Equal(test, status, request.Writer.Status())
	})
	router.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, EndpointResponses, nil))
	require.True(test, reached)
	return observations
}

func TestOpenAIServiceImpactForwardsOriginalSelectionForServiceVerification(test *testing.T) {
	require.Equal(test, 1, exerciseOpenAIServiceImpact(test, nil))
	require.Equal(test, 1, exerciseOpenAIServiceImpact(test, func(fixture *openAIServiceImpactFixture) {
		fixture.failure.cause = fmt.Errorf("test selector: %w", service.ErrNoAvailableAccounts)
		fixture.classification = noAccountErrorClassification{Status: http.StatusServiceUnavailable, Code: "model_capacity_exhausted"}
		written, err := fixture.request.Writer.WriteString(": wait\n\n")
		require.NoError(test, err)
		service.RecordOpenAIStreamKeepaliveBytes(fixture.request, written)
	}))
}

func TestOpenAIServiceImpactRejectsAmbiguousOrNonUserFailures(test *testing.T) {
	for _, scenario := range []struct {
		name    string
		prepare func(*openAIServiceImpactFixture)
	}{
		{"missing observer", func(fixture *openAIServiceImpactFixture) { fixture.failure.observe = nil }},
		{"nil selection without error", func(fixture *openAIServiceImpactFixture) { fixture.failure.cause = nil }},
		{"bare sentinel", func(fixture *openAIServiceImpactFixture) { fixture.failure.cause = service.ErrNoAvailableAccounts }},
		{"same text", func(fixture *openAIServiceImpactFixture) {
			fixture.failure.cause = errors.New(service.ErrOpenAIRPMExhausted.Error())
		}},
		{"counter unavailable", func(fixture *openAIServiceImpactFixture) { fixture.failure.cause = service.ErrOpenAIRPMUnavailable }},
		{"upstream 429", func(fixture *openAIServiceImpactFixture) {
			fixture.failure.cause = &service.UpstreamFailoverError{StatusCode: http.StatusTooManyRequests}
		}},
		{"unrelated 503", func(fixture *openAIServiceImpactFixture) {
			fixture.failure.cause = errors.New("unavailable")
			fixture.classification.Status = http.StatusServiceUnavailable
		}},
		{"media", func(fixture *openAIServiceImpactFixture) {
			fixture.failure.cause = errors.Join(service.ErrNoAvailableAccounts, service.ErrOpenAIMediaUnavailable)
		}},
		{"previous attempt or rewritten RPM", func(fixture *openAIServiceImpactFixture) { fixture.failure.initial = false }},
		{"continuation or specialized route", func(fixture *openAIServiceImpactFixture) { fixture.failure.ordinary = false }},
		{"unsupported model", func(fixture *openAIServiceImpactFixture) { fixture.classification.ModelNotFound = true }},
		{"non-capacity classification", func(fixture *openAIServiceImpactFixture) { fixture.classification.Code = "latency_penalty" }},
		{"wrong method", func(fixture *openAIServiceImpactFixture) { fixture.request.Request.Method = http.MethodGet }},
		{"alias", func(fixture *openAIServiceImpactFixture) { fixture.request.Request.URL.Path = "/responses" }},
		{"websocket", func(fixture *openAIServiceImpactFixture) { setOpenAIClientTransportWS(fixture.request) }},
		{"bound turn", func(fixture *openAIServiceImpactFixture) {
			fixture.request.Request.Header.Set("X-Codex-Turn-State", "bound")
		}},
		{"role missing", func(fixture *openAIServiceImpactFixture) {
			fixture.request.Set(string(middleware.ContextKeyUserRole), nil)
		}},
		{"admin", func(fixture *openAIServiceImpactFixture) {
			fixture.key.User.Role = service.RoleAdmin
			fixture.request.Set(string(middleware.ContextKeyUserRole), service.RoleAdmin)
		}},
		{"owner mismatch", func(fixture *openAIServiceImpactFixture) { fixture.key.UserID++ }},
		{"subject mismatch", func(fixture *openAIServiceImpactFixture) {
			fixture.request.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 9001})
		}},
		{"unbound key", func(fixture *openAIServiceImpactFixture) {
			fixture.request.Set(string(middleware.ContextKeyAPIKey), nil)
		}},
		{"team", func(fixture *openAIServiceImpactFixture) { fixture.key.TeamID = &fixture.key.UserID }},
		{"application", func(fixture *openAIServiceImpactFixture) { fixture.request.Set("oauth.principal", true) }},
		{"composite", func(fixture *openAIServiceImpactFixture) { fixture.key.Group.Platform = service.PlatformComposite }},
		{"quota", func(fixture *openAIServiceImpactFixture) { fixture.key.Quota, fixture.key.QuotaUsed = 1, 1 }},
		{"business rejection", func(fixture *openAIServiceImpactFixture) {
			service.MarkOpsClientBusinessLimited(fixture.request, "policy")
		}},
		{"ingress rejection", func(fixture *openAIServiceImpactFixture) {
			middleware.MarkIngressRejected(fixture.request, middleware.IngressRejectGroupNotAllowed)
		}},
		{"client gone", func(fixture *openAIServiceImpactFixture) {
			ctx, cancel := context.WithCancel(fixture.request.Request.Context())
			cancel()
			fixture.request.Request = fixture.request.Request.WithContext(ctx)
		}},
		{"committed output", func(fixture *openAIServiceImpactFixture) { _, _ = fixture.request.Writer.WriteString("output") }},
	} {
		test.Run(scenario.name, func(test *testing.T) {
			require.Zero(test, exerciseOpenAIServiceImpact(test, scenario.prepare))
		})
	}
}
