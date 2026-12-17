//go:build unit

package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type wave1PoolSettings struct{ omit409SettingsRepo }

func (s *wave1PoolSettings) GetMultiple(context.Context, []string) (map[string]string, error) {
	return map[string]string{
		"openai_advanced_scheduler_enabled":                       "true",
		"openai_advanced_scheduler_sticky_weighted_enabled":       "true",
		"openai_advanced_scheduler_subscription_priority_enabled": "true",
	}, nil
}

func TestConcurrencyHelperInitialPingDelayAndKeepaliveAccounting(t *testing.T) {
	gin.SetMode(gin.TestMode)

	cache := &helperConcurrencyCacheStub{
		accountSeq: []bool{false, false, false, false, false, false, false, false, false, false},
	}
	helper := NewConcurrencyHelper(service.NewConcurrencyService(cache), SSEPingFormatComment, 25*time.Millisecond).
		WithInitialPingDelay(80 * time.Millisecond)

	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)

	streamStarted := false
	start := time.Now()
	_, err := helper.AcquireAccountSlotWithWaitTimeout(c, 1, 1, 145*time.Millisecond, true, &streamStarted)
	elapsed := time.Since(start)

	require.Error(t, err)
	require.GreaterOrEqual(t, elapsed, 130*time.Millisecond)
	require.True(t, streamStarted)
	// First ping at ~80ms, then at ~105ms and ~130ms -> between 1 and 4 pings (not 6+ from 25ms start).
	pings := strings.Count(w.Body.String(), ":\n\n")
	require.GreaterOrEqual(t, pings, 1)
	require.LessOrEqual(t, pings, 4)
	// Crucial decoupling invariant: slot-wait heartbeats must NOT mark semantic output started.
	require.True(t, gatewayStreamHasOnlyHeartbeats(c))
	require.False(t, service.OpenAIStreamSemanticOutputStarted(c))
}

func TestOpenAIWave1RetryableStreamErrorCodes(t *testing.T) {
	gin.SetMode(gin.TestMode)

	cases := []struct {
		name       string
		statusCode int
		wantCode   string
	}{
		{"429_rate_limit", http.StatusTooManyRequests, "rate_limit_exceeded"},
		{"529_overloaded", 529, "server_is_overloaded"},
		{"503_overloaded", http.StatusServiceUnavailable, "server_is_overloaded"},
		{"502_server_error", http.StatusBadGateway, "server_error"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c, w := newGinContextForEndpoint(t, EndpointResponses)
			h := &OpenAIGatewayHandler{}
			h.handleFailoverExhausted(c, &service.UpstreamFailoverError{
				StatusCode:   tc.statusCode,
				ResponseBody: []byte(`{"error":{"message":"temporary upstream failure"}}`),
			}, true)

			body := w.Body.String()
			require.Contains(t, body, "event: response.failed\n")
			_, payload, ok := strings.Cut(body, "data: ")
			require.True(t, ok)
			var ev struct {
				Response struct {
					Error struct {
						Code    string `json:"code"`
						Message string `json:"message"`
					} `json:"error"`
				} `json:"response"`
			}
			require.NoError(t, json.Unmarshal([]byte(strings.TrimSpace(payload)), &ev))
			require.Equal(t, tc.wantCode, ev.Response.Error.Code)
			require.NotEmpty(t, ev.Response.Error.Message)
		})
	}
}

func TestOpenAIWave1Route429RequestBudgetNotResetByFreshError(t *testing.T) {
	t.Parallel()

	var budget openAIRitelRoute429Budget
	acc := &service.Account{ID: 403}
	makeErr := func() *service.UpstreamFailoverError {
		return &service.UpstreamFailoverError{
			StatusCode:               http.StatusTooManyRequests,
			RetryableOnSameAccount:   true,
			SameAccountRetryDeadline: time.Now().Add(time.Minute),
			ResponseBody:             []byte(`{"error":{"code":"route_rate_limit_exceeded","message":"Rate limit exceeded"}}`),
		}
	}

	for i := 0; i < maxOpenAIRoute429SameAccountRetries; i++ {
		errObj := makeErr()
		require.True(t, budget.allowSameAccountRetry(errObj), "retry %d should be allowed", i+1)
		budget.recordSameAccountRetry(acc, errObj)
	}
	// A freshly constructed UpstreamFailoverError must still be blocked by the request-scoped budget.
	require.False(t, budget.allowSameAccountRetry(makeErr()))
}

func TestOpenAIWave1ResponsesRoute429EndToEnd(t *testing.T) {
	gin.SetMode(gin.TestMode)
	service.EnableOpenAIAdvancedSchedulerSubscriptionPriorityForTest(t)

	const model = "gpt-6.3-astra"
	route429Body := `{"error":{"code":"route_rate_limit_exceeded","type":"rate_limit_error","message":"Rate limit exceeded"}}`
	completedJSON := `{"id":"resp_wave1","object":"response","model":"gpt-6.3-astra","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"done"}]}],"usage":{"input_tokens":7,"output_tokens":2}}`

	buildHarness := func(t *testing.T, startRPM int, withAPI bool, apiWrongModel bool, maxSwitches int, upstreamFn func(callIdx int, accountID int64) *http.Response) (*OpenAIGatewayHandler, *excelBPSFailoverUpstream, *readable409UsageRepo, *moderationWSRPMCache, *helperConcurrencyCacheStub) {
		t.Helper()
		cfg := &config.Config{RunMode: config.RunModeSimple}
		cfg.SimpleMode.GroupIsolation = true
		cfg.Gateway.Scheduling.LoadBatchEnabled = true

		const (
			oauthID = int64(91001)
			apiID   = int64(91002)
			groupID = int64(913132)
		)
		accounts := issue715Accounts()
		accounts[0].ID = oauthID
		accounts[1].ID = apiID
		for i := range accounts {
			accounts[i].GroupIDs = []int64{groupID}
			accounts[i].Concurrency = 50
			accounts[i].Priority = 1
		}
		accounts[0].Credentials["plan_type"] = "business_premium"
		accounts[0].Extra = map[string]any{"base_rpm": 200}
		accounts[1].Type = service.AccountTypeAPIKey
		accounts[1].Concurrency = 300
		accounts[1].Extra = map[string]any{"openai_responses_supported": true}
		accounts[1].Credentials = map[string]any{"api_key": "synthetic", "model_mapping": map[string]any{model: model}}
		if apiWrongModel {
			accounts[1].Credentials["model_mapping"] = map[string]any{"gpt-6-luna": "gpt-6-luna"}
			accounts[1].Credentials[service.OpenAIModelMappingModeKey] = "whitelist"
		}
		if !withAPI {
			accounts = accounts[:1]
		}

		repo := &excelBPSFailoverAccountRepo{openAIImagesFailoverAccountRepo{accounts: accounts}}
		usage := &readable409UsageRepo{}
		counter := &moderationWSRPMCache{count: startRPM, resetAt: time.Now().Add(time.Minute)}
		slots := &helperConcurrencyCacheStub{accountSeq: []bool{true, true, true, true, true, true, true, true}}
		concurrency := service.NewConcurrencyService(slots)

		upstream := &excelBPSFailoverUpstream{}
		upstream.answer = func(index int) *http.Response {
			return upstreamFn(index, upstream.calls()[index])
		}

		settingSvc := service.NewSettingService(&wave1PoolSettings{}, cfg)
		limits := service.NewRateLimitService(repo, nil, cfg, nil, nil)
		limits.SetSettingService(settingSvc)
		gateway := service.NewOpenAIGatewayService(repo, nil, usage, nil, nil, nil, nil, nil, cfg,
			nil, concurrency, service.NewBillingService(cfg, nil), limits, nil, upstream, &service.DeferredService{},
			nil, nil, nil, nil, nil, settingSvc, nil, service.WithOpenAIRPMCache(counter))
		billing := service.NewBillingCacheService(nil, nil, nil, nil, nil, nil, cfg, nil)
		t.Cleanup(billing.Stop)

		h := NewOpenAIGatewayHandler(gateway, concurrency, billing, service.NewAPIKeyService(nil, nil, nil, nil, nil, nil, cfg), nil, nil, nil, nil, cfg)
		h.maxAccountSwitches = maxSwitches
		return h, upstream, usage, counter, slots
	}

	newWave1Ctx := func(t *testing.T, body string) (*gin.Context, *httptest.ResponseRecorder) {
		t.Helper()
		c, w := newIssue715Context(t, body)
		groupID := int64(913132)
		key := c.MustGet(string(middleware.ContextKeyAPIKey)).(*service.APIKey)
		key.GroupID = &groupID
		key.Group.ID = groupID
		key.Group.RateMultiplier = 1
		c.Request = c.Request.WithContext(service.WithAPIKeyGroupConstraint(c.Request.Context(), key))
		return c, w
	}

	t.Run("route429_escapes_to_api_at_low_rpm_without_pin", func(t *testing.T) {
		h, upstream, usage, _, _ := buildHarness(t, 120, true, false, 2, func(idx int, accountID int64) *http.Response {
			if accountID == 91001 {
				return poolCapacityResponse(429, "application/json", route429Body, "")
			}
			return poolCapacityResponse(200, "application/json", completedJSON, "")
		})

		c, w := newWave1Ctx(t, `{"model":"gpt-6.3-astra","stream":false,"input":"synthetic"}`)
		h.Responses(c)

		require.Equal(t, http.StatusOK, w.Code)
		require.Contains(t, w.Body.String(), `"status":"completed"`)
		require.Equal(t, []int64{91001, 91002}, upstream.calls())
		require.Len(t, usage.snapshot(), 1)
		require.Equal(t, int64(91002), usage.snapshot()[0].AccountID)
	})

	t.Run("route429_still_escapes_to_api_after_wait_heartbeat_flushed", func(t *testing.T) {
		h, upstream, usage, _, _ := buildHarness(t, 120, true, false, 2, func(idx int, accountID int64) *http.Response {
			if accountID == 91001 {
				return poolCapacityResponse(429, "application/json", route429Body, "")
			}
			return poolCapacityResponse(200, "text/event-stream", "data: {\"type\":\"response.completed\",\"response\":"+completedJSON+"}\n\n", "")
		})

		c, w := newWave1Ctx(t, `{"model":"gpt-6.3-astra","stream":true,"input":"synthetic"}`)

		// Simulate a prior slot-wait heartbeat flushing HTTP 200 headers and ":\n\n".
		c.Header("Content-Type", "text/event-stream")
		written, err := c.Writer.WriteString(":\n\n")
		require.NoError(t, err)
		recordGatewayStreamHeartbeat(c, written)
		require.True(t, c.Writer.Written())

		h.Responses(c)

		require.Contains(t, w.Body.String(), `"status":"completed"`)
		require.Equal(t, []int64{91001, 91002}, upstream.calls())
		require.Len(t, usage.snapshot(), 1)
		require.Equal(t, int64(91002), usage.snapshot()[0].AccountID)
	})

	t.Run("proactive_spillover_routes_fresh_request_to_api_at_75pct_rpm", func(t *testing.T) {
		h, upstream, usage, _, _ := buildHarness(t, 155, true, false, 2, func(idx int, accountID int64) *http.Response {
			return poolCapacityResponse(200, "application/json", completedJSON, "")
		})

		c, w := newWave1Ctx(t, `{"model":"gpt-6.3-astra","stream":false,"input":"synthetic"}`)
		h.Responses(c)

		require.Equal(t, http.StatusOK, w.Code)
		require.Contains(t, w.Body.String(), `"status":"completed"`)
		// Account 1 was at 155/200 (77.5% >= 75%), so fresh request proactively routed straight to API account 2.
		require.Equal(t, []int64{91002}, upstream.calls())
		require.Len(t, usage.snapshot(), 1)
		require.Equal(t, int64(91002), usage.snapshot()[0].AccountID)
	})

	t.Run("no_api_boundary_159_to_160_recheck_returns_429_not_503", func(t *testing.T) {
		h, upstream, usage, _, _ := buildHarness(t, 159, false, false, 2, func(idx int, accountID int64) *http.Response {
			return poolCapacityResponse(429, "application/json", route429Body, "")
		})

		c, w := newWave1Ctx(t, `{"model":"gpt-6.3-astra","stream":false,"input":"synthetic"}`)
		h.Responses(c)

		// Account 1 consumed its 160th RPM on attempt 1; post-backoff recheck detects
		// RPM exhaustion cleanly and returns upstream 429 (not 503 same-account retry owner unavailable).
		require.Equal(t, http.StatusTooManyRequests, w.Code)
		require.NotContains(t, w.Body.String(), "same-account retry owner unavailable")
		require.Equal(t, []int64{91001}, upstream.calls())
		require.Empty(t, usage.snapshot())
	})

	t.Run("no_api_low_rpm_preserves_same_account_recovery", func(t *testing.T) {
		h, upstream, usage, _, _ := buildHarness(t, 100, false, false, 2, func(idx int, accountID int64) *http.Response {
			if idx == 0 {
				return poolCapacityResponse(429, "application/json", route429Body, "")
			}
			return poolCapacityResponse(200, "application/json", completedJSON, "")
		})

		c, w := newWave1Ctx(t, `{"model":"gpt-6.3-astra","stream":false,"input":"synthetic"}`)
		h.Responses(c)

		require.Equal(t, http.StatusOK, w.Code)
		require.Equal(t, []int64{91001, 91001}, upstream.calls())
		require.Len(t, usage.snapshot(), 1)
		require.Equal(t, int64(91001), usage.snapshot()[0].AccountID)
	})

	t.Run("non_portable_tool_or_conversation_never_moves_to_api", func(t *testing.T) {
		for _, tc := range []struct {
			name string
			body string
		}{
			{"conversation", `{"model":"gpt-6.3-astra","stream":false,"input":"synthetic","conversation":"conv_1"}`},
			{"tool_output", strings.Replace(fmt.Sprintf(excelBPSFailoverRequestBody, false), "gpt-6-astra", model, 1)},
		} {
			t.Run(tc.name, func(t *testing.T) {
				h, upstream, usage, _, _ := buildHarness(t, 120, true, false, 2, func(idx int, accountID int64) *http.Response {
					if idx == 0 {
						return poolCapacityResponse(429, "application/json", route429Body, "")
					}
					return poolCapacityResponse(200, "application/json", completedJSON, "")
				})
				c, w := newWave1Ctx(t, tc.body)
				h.Responses(c)

				require.Equal(t, http.StatusOK, w.Code)
				// Must stay pinned to account 1 and never move to API account 2.
				require.Equal(t, []int64{91001, 91001}, upstream.calls())
				require.Len(t, usage.snapshot(), 1)
				require.Equal(t, int64(91001), usage.snapshot()[0].AccountID)
			})
		}
	})

	t.Run("wrong_model_api_and_zero_switch_budget_stay_on_oauth", func(t *testing.T) {
		for _, tc := range []struct {
			name          string
			apiWrongModel bool
			maxSwitches   int
		}{
			{"wrong_model_api", true, 2},
			{"missing_switch_budget", false, 0},
		} {
			t.Run(tc.name, func(t *testing.T) {
				h, upstream, usage, _, _ := buildHarness(t, 120, true, tc.apiWrongModel, tc.maxSwitches, func(idx int, accountID int64) *http.Response {
					if idx == 0 {
						return poolCapacityResponse(429, "application/json", route429Body, "")
					}
					return poolCapacityResponse(200, "application/json", completedJSON, "")
				})
				c, w := newWave1Ctx(t, `{"model":"gpt-6.3-astra","stream":false,"input":"synthetic"}`)
				h.Responses(c)

				require.Equal(t, http.StatusOK, w.Code)
				require.Equal(t, []int64{91001, 91001}, upstream.calls())
				require.Len(t, usage.snapshot(), 1)
			})
		}
	})
}
