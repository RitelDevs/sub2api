//go:build unit

package handler

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

const (
	ritelSessionOAuthID = int64(92601)
	ritelSessionAPIID   = int64(92602)
	ritelSessionGroupID = int64(92603)
	ritelSessionModel   = "gpt-6.3-astra"
)

type ritelSessionHTTPFixture struct {
	handler  *OpenAIGatewayHandler
	accounts []service.Account
	bindings *retryOwnerBindings
	rpm      *moderationWSRPMCache
	upstream *excelBPSFailoverUpstream
	usage    *readable409UsageRepo
}

type ritelSessionHTTPTurn struct {
	keyID     int64
	sessionID string
	threadID  string
	allowed   []int64
}

func newRitelSessionHTTPFixture(test *testing.T) *ritelSessionHTTPFixture {
	test.Helper()
	cfg := &config.Config{RunMode: config.RunModeSimple}
	cfg.SimpleMode.GroupIsolation = true
	cfg.Gateway.Scheduling.LoadBatchEnabled = true
	accounts := issue715Accounts()
	for index := range accounts {
		accounts[index].GroupIDs = []int64{ritelSessionGroupID}
		accounts[index].Priority = 1
	}
	accounts[0].ID = ritelSessionOAuthID
	accounts[0].Concurrency = 50
	accounts[0].Credentials["plan_type"] = "business_premium"
	accounts[0].Extra = map[string]any{"base_rpm": 200}
	accounts[1].ID = ritelSessionAPIID
	accounts[1].Type = service.AccountTypeAPIKey
	accounts[1].Concurrency = 300
	accounts[1].Credentials = map[string]any{
		"api_key":       "synthetic-26c",
		"model_mapping": map[string]any{ritelSessionModel: ritelSessionModel},
	}
	accounts[1].Extra = map[string]any{"openai_responses_supported": true}
	fixture := &ritelSessionHTTPFixture{
		accounts: accounts,
		bindings: &retryOwnerBindings{owners: make(map[string]int64)},
		rpm:      &moderationWSRPMCache{resetAt: time.Now().Add(time.Minute)},
		upstream: &excelBPSFailoverUpstream{},
		usage:    &readable409UsageRepo{},
	}
	repo := &excelBPSFailoverAccountRepo{openAIImagesFailoverAccountRepo{accounts: accounts}}
	slots := &helperConcurrencyCacheStub{accountSeq: []bool{true, true, true, true, true, true, true, true}}
	concurrency := service.NewConcurrencyService(slots)
	settings := service.NewSettingService(&wave1PoolSettings{}, cfg)
	limits := service.NewRateLimitService(repo, nil, cfg, nil, nil)
	limits.SetSettingService(settings)
	gateway := service.NewOpenAIGatewayService(repo, nil, fixture.usage, nil, nil, nil, nil, fixture.bindings, cfg,
		nil, concurrency, service.NewBillingService(cfg, nil), limits, nil, fixture.upstream, &service.DeferredService{},
		nil, nil, nil, nil, nil, settings, nil, service.WithOpenAIRPMCache(fixture.rpm))
	test.Cleanup(gateway.CloseOpenAIWSPool)
	billing := service.NewBillingCacheService(nil, nil, nil, nil, nil, nil, cfg, nil)
	test.Cleanup(billing.Stop)
	fixture.handler = NewOpenAIGatewayHandler(gateway, concurrency, billing,
		service.NewAPIKeyService(nil, nil, nil, nil, nil, nil, cfg), nil, nil, nil, nil, cfg)
	return fixture
}

func (fixture *ritelSessionHTTPFixture) setRPM(count int) {
	fixture.rpm.mu.Lock()
	defer fixture.rpm.mu.Unlock()
	fixture.rpm.count = count
}

func (fixture *ritelSessionHTTPFixture) send(test *testing.T, turn ritelSessionHTTPTurn, outcome string, expected ...int64) {
	test.Helper()
	before := len(fixture.upstream.calls())
	priorRows := len(fixture.usage.snapshot())
	payload := fmt.Sprintf(`{"model":%q,"stream":false,"input":"synthetic turn %d"}`, ritelSessionModel, before+1)
	request, recorder := newIssue715Context(test, payload)
	require.Equal(test, http.MethodPost, request.Request.Method)
	require.Equal(test, "/v1/responses", request.Request.URL.Path)
	request.Request.Header.Set("session-id", turn.sessionID)
	request.Request.Header.Set("thread-id", turn.threadID)
	key := request.MustGet(string(middleware.ContextKeyAPIKey)).(*service.APIKey)
	key.ID, key.UserID = turn.keyID, key.User.ID
	key.Group.ID, key.Group.RateMultiplier = ritelSessionGroupID, 1
	key.GroupID = &key.Group.ID
	key.AllowedAccountIDs = turn.allowed
	request.Request = request.Request.WithContext(service.WithAPIKeyGroupConstraint(request.Request.Context(), key))
	fixture.upstream.answer = func(index int) *http.Response {
		if outcome == "route_429" && index == before {
			return poolCapacityResponse(http.StatusTooManyRequests, "application/json", `{"error":{"code":"route_rate_limit_exceeded","type":"rate_limit_error","message":"Rate limit exceeded"}}`, "")
		}
		if outcome == "bad_request" {
			return poolCapacityResponse(http.StatusBadRequest, "application/json", `{"error":{"type":"invalid_request_error","message":"Invalid synthetic request"}}`, "")
		}
		status := `,"status":"completed"`
		switch outcome {
		case "incomplete":
			status = `,"status":"incomplete","incomplete_details":{"reason":"max_output_tokens"}`
		case "no_status":
			status = ""
		}
		body := fmt.Sprintf(`{"id":"resp_26c_%d","object":"response","model":%q%s,"output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"done"}]}],"usage":{"input_tokens":7,"output_tokens":2}}`, index+1, ritelSessionModel, status)
		response := poolCapacityResponse(http.StatusOK, "application/json", body, "")
		response.Header.Set("X-Request-Id", fmt.Sprintf("req_26c_%d", index+1))
		return response
	}
	fixture.handler.Responses(request)
	require.Equal(test, service.OpenAIClientTransportHTTP, service.GetOpenAIClientTransport(request))
	require.Equal(test, expected, fixture.upstream.calls()[before:], recorder.Body.String())
	for _, sent := range fixture.upstream.bodies[before:] {
		require.Equal(test, ritelSessionModel, gjson.GetBytes(sent, "model").String())
	}
	rows := fixture.usage.snapshot()
	if outcome == "bad_request" {
		require.Equal(test, http.StatusBadRequest, recorder.Code, recorder.Body.String())
		require.Len(test, rows, priorRows)
		return
	}
	require.Equal(test, http.StatusOK, recorder.Code, recorder.Body.String())
	reply := gjson.Parse(recorder.Body.String())
	require.Equal(test, fmt.Sprintf("resp_26c_%d", before+len(expected)), reply.Get("id").String())
	switch outcome {
	case "incomplete":
		require.Equal(test, "incomplete", reply.Get("status").String())
	case "no_status":
		require.False(test, reply.Get("status").Exists())
	default:
		require.Equal(test, "completed", reply.Get("status").String())
	}
	require.Len(test, rows, priorRows+1)
	row := rows[priorRows]
	require.Equal(test, expected[len(expected)-1], row.AccountID)
	require.Equal(test, turn.keyID, row.APIKeyID)
	require.Equal(test, 7, row.InputTokens)
	require.Equal(test, 2, row.OutputTokens)
}

func TestOpenAIRitelSessionHTTP(test *testing.T) {
	gin.SetMode(gin.TestMode)
	service.EnableOpenAIAdvancedSchedulerSubscriptionPriorityForTest(test)
	initial := ritelSessionHTTPTurn{
		keyID:     92604,
		sessionID: "01933aaf-63f8-7000-8000-000000000001",
		threadID:  "01933aaf-63f8-7000-8000-000000000101",
	}
	stickyKey := "openai:" + service.DeriveSessionHashFromSeed(initial.sessionID)
	test.Run("rpm_spillover_is_scoped_to_key_session_thread", func(test *testing.T) {
		fixture := newRitelSessionHTTPFixture(test)
		fixture.setRPM(155)
		fixture.send(test, initial, "completed", ritelSessionAPIID)
		require.Equal(test, ritelSessionAPIID, fixture.bindings.owners[stickyKey])
		fixture.setRPM(0)
		fixture.send(test, initial, "completed", ritelSessionAPIID)
		branch := initial
		branch.threadID = "01933aaf-63f8-7000-8000-000000000102"
		fixture.send(test, branch, "completed", ritelSessionOAuthID)
		require.Equal(test, ritelSessionOAuthID, fixture.bindings.owners[stickyKey])
		fixture.send(test, initial, "completed", ritelSessionAPIID)
		otherSession := initial
		otherSession.sessionID = "01933aaf-63f8-7000-8000-000000000002"
		fixture.send(test, otherSession, "completed", ritelSessionOAuthID)
		otherKey := initial
		otherKey.keyID++
		fixture.send(test, otherKey, "completed", ritelSessionOAuthID)
		fixture.send(test, initial, "completed", ritelSessionAPIID)
	})
	test.Run("oauth_restored_after_unavailable", func(test *testing.T) {
		fixture := newRitelSessionHTTPFixture(test)
		fixture.accounts[0].Schedulable = false
		fixture.send(test, initial, "completed", ritelSessionAPIID)
		fixture.accounts[0].Schedulable = true
		fixture.send(test, initial, "completed", ritelSessionAPIID)
	})
	test.Run("route_429_success_records_only_serving_api", func(test *testing.T) {
		fixture := newRitelSessionHTTPFixture(test)
		fixture.setRPM(120)
		fixture.send(test, initial, "route_429", ritelSessionOAuthID, ritelSessionAPIID)
		fixture.setRPM(0)
		fixture.send(test, initial, "completed", ritelSessionAPIID)
	})
	test.Run("legacy_sticky_is_not_success_proof", func(test *testing.T) {
		fixture := newRitelSessionHTTPFixture(test)
		fixture.bindings.owners[stickyKey] = ritelSessionAPIID
		fixture.send(test, initial, "completed", ritelSessionOAuthID)
	})
	for _, scenario := range []string{"api_disabled", "key_restricted"} {
		test.Run(scenario, func(test *testing.T) {
			fixture := newRitelSessionHTTPFixture(test)
			fixture.setRPM(155)
			fixture.send(test, initial, "completed", ritelSessionAPIID)
			fixture.setRPM(0)
			next := initial
			if scenario == "api_disabled" {
				fixture.accounts[1].Schedulable = false
			} else {
				next.allowed = []int64{ritelSessionOAuthID}
			}
			fixture.send(test, next, "completed", ritelSessionOAuthID)
		})
	}
	for _, outcome := range []string{"incomplete", "no_status", "bad_request"} {
		test.Run("no_retention_after_"+outcome, func(test *testing.T) {
			fixture := newRitelSessionHTTPFixture(test)
			fixture.setRPM(155)
			fixture.send(test, initial, outcome, ritelSessionAPIID)
			require.Equal(test, ritelSessionAPIID, fixture.bindings.owners[stickyKey])
			fixture.setRPM(0)
			fixture.send(test, initial, "completed", ritelSessionOAuthID)
		})
	}
}
