//go:build unit

package handler

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type openAIImpactHTTPSubmission struct {
	primary, backup                int64
	samples                        []service.OpsServiceImpactSample
	observed, validUntil, failedAt time.Time
	scope                          string
}

type openAIImpactHTTPRepo struct {
	service.OpsRepository
	submitted chan openAIImpactHTTPSubmission
}

func (*openAIImpactHTTPRepo) ListAlertRules(context.Context) ([]*service.OpsAlertRule, error) {
	updated := time.Now().Add(-time.Minute)
	return []*service.OpsAlertRule{
		{ID: 92701, Enabled: true, UpdatedAt: updated, MetricType: "oauth_available_accounts", Operator: "<", Threshold: 3},
		{ID: 92702, Enabled: true, UpdatedAt: updated, MetricType: "apikey_available_accounts", Operator: "<", Threshold: 2},
	}, nil
}

func (*openAIImpactHTTPRepo) IsAlertSilenced(context.Context, int64, string, *int64, *string, time.Time) (bool, error) {
	return false, nil
}

func (repo *openAIImpactHTTPRepo) AdvanceOpsServiceImpact(_ context.Context, primary, backup *service.OpsAlertRule, samples []service.OpsServiceImpactSample, observed, validUntil time.Time, scope string, failedAt time.Time) ([]*service.OpsAlertEvent, error) {
	repo.submitted <- openAIImpactHTTPSubmission{primary.ID, backup.ID, samples, observed, validUntil, failedAt, scope}
	return nil, nil
}

func TestOpenAIServiceImpactResponsesHTTP(test *testing.T) {
	service.EnableOpenAIAdvancedSchedulerSubscriptionPriorityForTest(test)
	const model = "gpt-6.3-astra"
	scopes := make(map[string]string)
	for _, scenario := range []struct {
		name       string
		status     int
		initialRPM int
		impact     bool
	}{
		{"no_schedulable_accounts", http.StatusServiceUnavailable, 0, true},
		{"pool_rpm_exhausted", http.StatusTooManyRequests, 200, true},
		{"key_rewritten_model", http.StatusServiceUnavailable, 0, true},
		{"route_429_then_api_success", http.StatusOK, 120, false},
		{"memory_rejection", http.StatusServiceUnavailable, 0, false},
	} {
		test.Run(scenario.name, func(test *testing.T) {
			cfg := &config.Config{RunMode: config.RunModeStandard}
			cfg.Runtime.Role = config.RuntimeRoleGateway
			cfg.Gateway.Scheduling.LoadBatchEnabled = true
			cfg.Default.RateMultiplier = 1
			cfg.Ops.Enabled = true
			group := &service.Group{ID: 92703, Platform: service.PlatformOpenAI, Status: service.StatusActive, Hydrated: true, RateMultiplier: 1}
			owner := &service.User{ID: 92704, Role: service.RoleUser, Status: service.StatusActive, Balance: 100}
			key := &service.APIKey{ID: 92705, UserID: owner.ID, User: owner, GroupID: &group.ID, Group: group, Status: service.StatusActive,
				AllowLongContext: true, AllowedAccountIDs: []int64{92707, 92706}}
			requested := model
			if scenario.name == "key_rewritten_model" {
				requested = "synthetic-alias"
				key.ModelMapping = map[string]string{requested: model}
			}
			accounts := issue715Accounts()
			for index := range accounts {
				accounts[index].ID = 92706 + int64(index)
				accounts[index].GroupIDs = []int64{group.ID}
				accounts[index].Priority = 1
				accounts[index].Concurrency = 50
			}
			accounts[0].Schedulable = scenario.initialRPM != 0
			accounts[0].Credentials["plan_type"] = "business_premium"
			accounts[0].Extra = map[string]any{"base_rpm": 200}
			accounts[1].Schedulable = scenario.status == http.StatusOK
			accounts[1].Type = service.AccountTypeAPIKey
			accounts[1].Credentials = map[string]any{"api_key": "synthetic", "model_mapping": map[string]any{model: model}}
			accounts[1].Extra = map[string]any{"openai_responses_supported": true}
			inventory := &openAIImagesFailoverAccountRepo{accounts: accounts}
			upstream := &excelBPSFailoverUpstream{answer: func(index int) *http.Response {
				if index == 0 {
					return poolCapacityResponse(http.StatusTooManyRequests, "application/json", `{"error":{"code":"route_rate_limit_exceeded","type":"rate_limit_error","message":"Rate limit exceeded"}}`, "")
				}
				response := poolCapacityResponse(http.StatusOK, "application/json", `{"id":"resp_impact_backup","object":"response","model":"gpt-6.3-astra","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"done"}]}],"usage":{"input_tokens":7,"output_tokens":2}}`, "")
				response.Header.Set("X-Request-Id", "req_impact_backup")
				return response
			}}
			counter := &moderationWSRPMCache{count: scenario.initialRPM, resetAt: time.Now().Add(time.Minute)}
			concurrency := service.NewConcurrencyService(&helperConcurrencyCacheStub{userSeq: []bool{true}, accountSeq: []bool{true, true, true, true}})
			settings := service.NewSettingService(&wave1PoolSettings{}, cfg)
			limits := service.NewRateLimitService(inventory, nil, cfg, nil, nil)
			limits.SetSettingService(settings)
			ledger := &issue985Billing{durable: &httpDeliveryBilling{}}
			gateway := service.NewOpenAIGatewayService(inventory, nil, &readable409UsageRepo{}, ledger, nil, nil, nil, nil, cfg,
				nil, concurrency, service.NewBillingService(cfg, nil), limits, nil, upstream, &service.DeferredService{},
				nil, nil, nil, nil, nil, settings, nil, service.WithOpenAIRPMCache(counter))
			test.Cleanup(gateway.CloseOpenAIWSPool)
			billing := service.NewBillingCacheService(newHandlerInflightCache(100), nil, nil, nil, nil, nil, cfg, nil)
			test.Cleanup(billing.Stop)
			repo := &openAIImpactHTTPRepo{submitted: make(chan openAIImpactHTTPSubmission, 4)}
			ops := service.NewOpsService(repo, nil, cfg, inventory, nil, concurrency, nil, gateway, nil, nil, nil)
			handler := NewOpenAIGatewayHandler(gateway, concurrency, billing,
				service.NewAPIKeyService(nil, nil, nil, nil, nil, nil, cfg), nil, nil, nil, ops, cfg)
			router := gin.New()
			router.POST(EndpointResponses, InboundEndpointMiddleware(), func(request *gin.Context) {
				request.Set(string(middleware.ContextKeyAPIKey), key)
				request.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: owner.ID})
				request.Set(string(middleware.ContextKeyUserRole), owner.Role)
				ctx := context.WithValue(request.Request.Context(), ctxkey.UserID, owner.ID)
				ctx = context.WithValue(ctx, ctxkey.Group, group)
				request.Request = request.Request.WithContext(service.WithAPIKeyGroupConstraint(ctx, key))
				request.Next()
			}, middleware.APIKeyModelPolicy(), handler.Responses)
			payload := fmt.Sprintf(`{"model":%q,"stream":false,"input":"synthetic"}`, requested)
			request := httptest.NewRequest(http.MethodPost, EndpointResponses, strings.NewReader(payload))
			request.Header.Set("Content-Type", "application/json")
			if scenario.name == "memory_rejection" {
				ctx, release := pkghttputil.WithRequestBodyMemoryBudget(request.Context(), pkghttputil.NewBodyMemoryBudget(1))
				defer release()
				request = request.WithContext(ctx)
			}
			recorder := httptest.NewRecorder()
			started := time.Now().UTC()
			router.ServeHTTP(recorder, request)
			require.Equal(test, scenario.status, recorder.Code, recorder.Body.String())
			if scenario.status == http.StatusOK {
				require.Equal(test, []int64{92706, 92707}, upstream.calls())
				require.Contains(test, recorder.Body.String(), "resp_impact_backup")
				entries := ledger.snapshot()
				require.Len(test, entries, 1)
				require.Equal(test, int64(92707), entries[0].Usage.AccountID)
			} else {
				require.Empty(test, upstream.calls())
				require.Empty(test, ledger.snapshot())
			}
			if scenario.name == "memory_rejection" {
				require.Contains(test, recorder.Body.String(), "memory capacity")
			}
			if !scenario.impact {
				select {
				case <-repo.submitted:
					test.Fatal("non-capacity outcome submitted a service impact")
				case <-time.After(100 * time.Millisecond):
					return
				}
			}
			select {
			case submission := <-repo.submitted:
				require.Equal(test, int64(92701), submission.primary)
				require.Equal(test, int64(92702), submission.backup)
				require.Empty(test, submission.samples)
				require.True(test, submission.observed.IsZero() && submission.validUntil.IsZero())
				require.False(test, submission.failedAt.Before(started))
				require.Regexp(test, `^[0-9a-f]{32}$`, submission.scope)
				scopes[scenario.name] = submission.scope
			case <-time.After(2 * time.Second):
				test.Fatalf("terminal selection failure never reached the impact repository: %s", recorder.Body.String())
			}
		})
	}
	if len(scopes) == 3 {
		require.Equal(test, scopes["no_schedulable_accounts"], scopes["pool_rpm_exhausted"])
		require.NotEqual(test, scopes["no_schedulable_accounts"], scopes["key_rewritten_model"])
	}
}
