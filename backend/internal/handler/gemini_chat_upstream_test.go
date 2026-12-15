//go:build unit

package handler

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func geminiChatGateway(t *testing.T, baseURL string, mapping map[string]any, fallbackProtocols ...string) (*gin.Engine, *issue985Billing) {
	t.Helper()
	return geminiGatewayWithProtocol(t, baseURL, mapping, service.APIProtocolChatCompletions, fallbackProtocols...)
}

func geminiGatewayWithProtocol(t *testing.T, baseURL string, mapping map[string]any, primary string, fallbackProtocols ...string) (*gin.Engine, *issue985Billing) {
	t.Helper()
	cfg := &config.Config{}
	cfg.Security.URLAllowlist.AllowPrivateHosts = true
	cfg.Security.URLAllowlist.AllowInsecureHTTP = true
	group := &service.Group{ID: 9021, Hydrated: true, Status: service.StatusActive, Platform: service.PlatformGemini, RateMultiplier: 5.5,
		ModelAllowlist: service.GroupModelAllowlist{Enabled: true, Models: []string{"gemini-2.5-flash", "gemini-unpriced-regression-model"}}}
	account := &service.Account{ID: 9022, Platform: service.PlatformGemini, Type: service.AccountTypeAPIKey,
		Status: service.StatusActive, Schedulable: true, Concurrency: 2, GroupIDs: []int64{group.ID},
		AccountGroups: []service.AccountGroup{{AccountID: 9022, GroupID: group.ID}},
		Credentials: map[string]any{"api_key": "supplier-fixture",
			"base_url": baseURL + "/tenant/v1", "model_mapping": mapping}}
	if primary != "" {
		account.Credentials["api_protocol"] = primary
	}
	key := &service.APIKey{ID: 9023, UserID: 9024, GroupID: &group.ID, Group: group, Status: service.StatusActive,
		User: &service.User{ID: 9024, Balance: 100, Concurrency: 1}}
	accounts := []*service.Account{account}
	for index, protocol := range fallbackProtocols {
		id := int64(9100 + index)
		accounts = append(accounts, &service.Account{ID: id, Platform: service.PlatformGemini, Type: service.AccountTypeAPIKey,
			Status: service.StatusActive, Schedulable: true, Concurrency: 2, Priority: 10 + index, GroupIDs: []int64{group.ID},
			AccountGroups: []service.AccountGroup{{AccountID: id, GroupID: group.ID}},
			Credentials:   map[string]any{"api_key": "fallback-fixture", "base_url": baseURL + "/fallback", "model_mapping": mapping}})
		if protocol != "" {
			accounts[len(accounts)-1].Credentials["api_protocol"] = protocol
		}
	}
	snapshot := service.NewSchedulerSnapshotService(&fakeSchedulerCache{accounts: accounts}, nil, nil, nil, nil)
	cache := service.NewBillingCacheService(newHandlerInflightCache(100), nil, nil, nil, nil, nil, cfg, nil)
	t.Cleanup(cache.Stop)
	pricing := newTestGeminiPricingBillingService(t, cfg)
	billing := &issue985Billing{}
	transport := repository.NewHTTPUpstream(cfg)
	groups := &fakeGroupRepo{group: group}
	usage := &openAIWSUsageHandlerUsageLogRepoStub{created: make(chan *service.UsageLog, 2)}
	gateway := service.NewGatewayService(nil, groups, usage, billing, nil, nil, nil, nil, cfg, snapshot, nil, pricing, nil, nil, nil, transport,
		&service.DeferredService{}, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil)
	bridge := service.NewOpenAIGatewayService(nil, nil, usage, billing, nil, nil, nil, nil, cfg, snapshot, nil, pricing, nil, nil, transport,
		&service.DeferredService{}, nil, nil, nil, nil, nil, nil, nil)
	handler := &GatewayHandler{cfg: cfg, gatewayService: gateway, billingCacheService: cache, maxAccountSwitchesGemini: 1,
		concurrencyHelper:   NewConcurrencyHelper(service.NewConcurrencyService(&fakeConcurrencyCache{}), SSEPingFormatNone, 0),
		geminiCompatService: service.ProvideGeminiMessagesCompatService(nil, groups, nil, snapshot, nil, nil, transport, nil, cfg, bridge)}
	router := gin.New()
	router.Use(func(ctx *gin.Context) {
		if ctx.GetHeader("Authorization") == "Bearer client-fixture" {
			ctx.Request = ctx.Request.WithContext(context.WithValue(ctx.Request.Context(), ctxkey.Group, group))
			ctx.Set(string(middleware.ContextKeyAPIKey), key)
			ctx.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: key.UserID, Concurrency: 1})
		}
	}, middleware.GroupModelAllowlist(), middleware.APIKeyModelPolicy())
	router.POST("/v1/chat/completions", handler.ChatCompletions)
	router.POST("/v1/responses", handler.Responses)
	router.POST("/v1beta/models/*modelAction", handler.GeminiV1BetaModels)
	return router, billing
}

func postGeminiChatFixture(router *gin.Engine, path, body, auth string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	req.Header.Set("Authorization", auth)
	req.Header.Set("X-Goog-Api-Key", "client-must-not-leak")
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

func TestGeminiChatUpstreamHTTPBilling(t *testing.T) {
	for _, stream := range []bool{false, true} {
		t.Run(fmt.Sprintf("stream=%t", stream), func(t *testing.T) {
			const usage = `"usage":{"prompt_tokens":20,"completion_tokens":2,"total_tokens":22,"prompt_tokens_details":{"cached_tokens":4}}`
			var calls atomic.Int32
			captured := make(chan []byte, 1)
			upstream := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, req *http.Request) {
				if calls.Add(1) != 1 || req.Method != http.MethodPost || req.URL.RequestURI() != "/tenant/v1/chat/completions" ||
					req.Header.Get("Authorization") != "Bearer supplier-fixture" || req.Header.Get("X-Goog-Api-Key") != "" {
					t.Errorf("unexpected supplier request %s %s or credential", req.Method, req.URL.RequestURI())
					writer.WriteHeader(http.StatusBadRequest)
					return
				}
				body, err := io.ReadAll(req.Body)
				if err != nil {
					t.Error(err)
				}
				captured <- body
				writer.Header().Set("X-Request-Id", "gemini-chat-supplier-id")
				if stream {
					writer.Header().Set("Content-Type", "text/event-stream")
					_, _ = fmt.Fprint(writer, `data: {"id":"chatcmpl-gemini","model":"wire-gemini","choices":[{"index":0,"delta":{"content":"OK"},"finish_reason":"stop"}]}`+"\n\n"+
						`data: {"id":"chatcmpl-gemini","model":"wire-gemini","choices":[],`+usage+"}\n\ndata: [DONE]\n\n")
					return
				}
				writer.Header().Set("Content-Type", "application/json")
				_, _ = fmt.Fprint(writer, `{"id":"chatcmpl-gemini","model":"wire-gemini","choices":[{"index":0,"message":{"role":"assistant","content":"OK"},"finish_reason":"stop"}],`+usage+`}`)
			}))
			defer upstream.Close()
			router, billing := geminiChatGateway(t, upstream.URL, map[string]any{"gemini-2.5-flash": "wire-gemini"})
			body := fmt.Sprintf(`{"model":"gemini-2.5-flash","stream":%t,"seed":17,"vendor_extension":{"opaque":"retain"},
				"messages":[{"role":"user","content":"lookup"},{"role":"assistant","content":null,"reasoning_content":"history",
				"tool_calls":[{"type":"function","id":"call_123","function":{"name":"lookup","arguments":"{}"},"extra_content":{"google":{"thought_signature":"signed"}}}]},
				{"role":"tool","tool_call_id":"call_123","content":"result"}],
				"tools":[{"type":"function","function":{"name":"lookup","parameters":{"type":"object","properties":{}}}}],"tool_choice":"auto"}`, stream)
			rec := postGeminiChatFixture(router, "/v1/chat/completions", body, "Bearer client-fixture")
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.Equal(t, int32(1), calls.Load())
			require.Len(t, captured, 1)
			want := strings.Replace(body, "gemini-2.5-flash", "wire-gemini", 1)
			if stream {
				want = strings.TrimSuffix(want, "}") + `,"stream_options":{"include_usage":true}}`
				require.Equal(t, 1, strings.Count(rec.Body.String(), "data: [DONE]"))
			} else {
				require.Equal(t, "OK", gjson.GetBytes(rec.Body.Bytes(), "choices.0.message.content").String())
			}
			require.JSONEq(t, want, string(<-captured))
			require.Contains(t, rec.Body.String(), `"model":"gemini-2.5-flash"`)
			require.NotContains(t, rec.Body.String(), "wire-gemini")
			events := billing.snapshot()
			require.Len(t, events, 1)
			command, log := events[0].Command, events[0].Usage
			require.Equal(t, int64(9021), *log.GroupID)
			require.Equal(t, int64(9022), command.AccountID)
			require.Equal(t, int64(9023), command.APIKeyID)
			require.Equal(t, service.AccountTypeAPIKey, command.AccountType)
			require.Equal(t, service.PlatformGemini, command.PlatformQuotaPlatform)
			require.Equal(t, service.PlatformGemini, log.Platform)
			require.Equal(t, "gemini-chat-supplier-id", command.RequestID)
			require.Equal(t, "/v1/chat/completions", *log.InboundEndpoint)
			require.Equal(t, "/v1/chat/completions", *log.UpstreamEndpoint)
			require.Equal(t, "gemini-2.5-flash", log.RequestedModel)
			require.Equal(t, "wire-gemini", *log.UpstreamModel)
			require.Equal(t, 16, command.InputTokens)
			require.Equal(t, 4, command.CacheReadTokens)
			require.Equal(t, 2, command.OutputTokens)
			require.Equal(t, 5.5, log.RateMultiplier)
			require.Positive(t, log.TotalCost)
			require.Equal(t, service.QuantizeUsageBillingAmount(log.TotalCost*5.5), command.BalanceCost)
		})
	}
}

func TestGeminiChatUpstreamHTTPAdmission(t *testing.T) {
	for _, test := range []struct {
		name, model, target string
		status              int
	}{
		{"missing-auth", "gemini-2.5-flash", "wire-gemini", http.StatusUnauthorized},
		{"group-denied", "wire-gemini", "wire-gemini", http.StatusNotFound},
		{"mapped-image", "gemini-2.5-flash", "gemini-3-pro-image", http.StatusBadRequest},
		{"missing-price", "gemini-unpriced-regression-model", "gemini-unpriced-regression-model", http.StatusServiceUnavailable},
	} {
		for _, path := range []string{"/v1/chat/completions", "/v1/responses"} {
			t.Run(test.name+path, func(t *testing.T) {
				var calls atomic.Int32
				upstream := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, req *http.Request) {
					calls.Add(1)
					writer.WriteHeader(http.StatusTeapot)
				}))
				defer upstream.Close()
				router, billing := geminiChatGateway(t, upstream.URL, map[string]any{test.model: test.target})
				body := fmt.Sprintf(`{"model":%q,"messages":[{"role":"user","content":"hello"}]}`, test.model)
				if path == "/v1/responses" {
					body = fmt.Sprintf(`{"model":%q,"input":"hello"}`, test.model)
				}
				auth := "Bearer client-fixture"
				if test.status == http.StatusUnauthorized {
					auth = ""
				}
				rec := postGeminiChatFixture(router, path, body, auth)
				require.Zero(t, calls.Load(), "local policy denial must not reach the supplier")
				require.Equal(t, test.status, rec.Code, rec.Body.String())
				require.Empty(t, billing.snapshot())
			})
		}
	}
}

func TestGeminiChatUpstreamHTTPNativeSettlement(t *testing.T) {
	for _, test := range []struct {
		action, answer string
		status         int
	}{
		{"generateContent", `{"choices":[{"index":0,"message":{"role":"assistant","content":"hi"},"finish_reason":"stop"}],"usage":{"prompt_tokens":4,"completion_tokens":3}}`, 502},
		{"streamGenerateContent", `data: {"choices":[{"index":0,"delta":{"content":"hi"},"finish_reason":"stop"}]}` + "\n\n" + `data: {"choices":[],"usage":{"prompt_tokens":4,"completion_tokens":3}}` + "\n\ndata: [DONE]\n\n", 200},
		{"countTokens", "", 200},
	} {
		t.Run(test.action, func(t *testing.T) {
			var calls atomic.Int32
			upstream := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, req *http.Request) {
				calls.Add(1)
				if req.URL.Path != "/tenant/v1/chat/completions" {
					t.Errorf("unexpected upstream path: %s", req.URL.Path)
				}
				writer.Header().Set("X-Request-Id", "native-partial-id")
				writer.Header().Set("Content-Type", "application/json")
				if test.action == "streamGenerateContent" {
					writer.Header().Set("Content-Type", "text/event-stream")
				}
				_, _ = io.WriteString(writer, test.answer)
			}))
			defer upstream.Close()
			router, billing := geminiChatGateway(t, upstream.URL, map[string]any{"gemini-2.5-flash": "wire-gemini"})
			body := `{"contents":[{"parts":[{"text":"hello"}]}],"generationConfig":{"candidateCount":2}}`
			rec := postGeminiChatFixture(router, "/v1beta/models/gemini-2.5-flash:"+test.action, body, "Bearer client-fixture")
			require.Equal(t, test.status, rec.Code, rec.Body.String())
			if test.action == "countTokens" {
				require.Zero(t, calls.Load())
				require.Empty(t, billing.snapshot())
				require.Positive(t, gjson.Get(rec.Body.String(), "totalTokens").Int())
				return
			}
			require.EqualValues(t, 1, calls.Load())
			require.Equal(t, 1, strings.Count(rec.Body.String(), `"error"`))
			events := billing.snapshot()
			require.Len(t, events, 1)
			require.Equal(t, "native-partial-id", events[0].Command.RequestID)
			require.Equal(t, 4, events[0].Command.InputTokens)
			require.Equal(t, 3, events[0].Command.OutputTokens)
			require.Equal(t, "/v1/chat/completions", *events[0].Usage.UpstreamEndpoint)
		})
	}
}

func TestGeminiChatUpstreamHTTPFailoverProtocol(t *testing.T) {
	for _, protocol := range []string{service.APIProtocolGemini, service.APIProtocolChatCompletions} {
		t.Run(protocol, func(t *testing.T) {
			var attempts atomic.Int32
			upstream := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, req *http.Request) {
				writer.Header().Set("Content-Type", "application/json")
				if attempts.Add(1) == 1 {
					if req.URL.Path != "/tenant/v1/chat/completions" {
						t.Errorf("unexpected initial path: %s", req.URL.Path)
					}
					writer.WriteHeader(http.StatusTooManyRequests)
					_, _ = io.WriteString(writer, `{"error":{"message":"rate limited"}}`)
					return
				}
				if req.URL.Path != "/fallback/v1/chat/completions" || req.Header.Get("Authorization") != "Bearer fallback-fixture" {
					t.Errorf("cross-protocol replay: %s", req.URL.Path)
					writer.WriteHeader(http.StatusBadRequest)
					return
				}
				writer.Header().Set("X-Request-Id", "fallback-request-id")
				_, _ = io.WriteString(writer, `{"choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":4,"completion_tokens":3}}`)
			}))
			defer upstream.Close()
			router, billing := geminiChatGateway(t, upstream.URL, map[string]any{"gemini-2.5-flash": "wire-gemini"}, protocol)
			rec := postGeminiChatFixture(router, "/v1/chat/completions", `{"model":"gemini-2.5-flash","messages":[{"role":"user","content":"hi"}]}`, "Bearer client-fixture")
			if protocol == service.APIProtocolGemini {
				require.EqualValues(t, 1, attempts.Load())
				require.Equal(t, http.StatusTooManyRequests, rec.Code)
				require.Empty(t, billing.snapshot())
				return
			}
			require.EqualValues(t, 2, attempts.Load())
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			events := billing.snapshot()
			require.Len(t, events, 1)
			require.Equal(t, "fallback-request-id", events[0].Command.RequestID)
		})
	}
}

func TestGeminiChatUpstreamHTTPLegacyFailover(t *testing.T) {
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, req *http.Request) {
		writer.Header().Set("Content-Type", "application/json")
		if !strings.HasSuffix(req.URL.Path, "/v1beta/models/wire-gemini:generateContent") || req.Header.Get("Authorization") != "" {
			t.Errorf("legacy account did not use native Gemini: %s", req.URL.Path)
		}
		if calls.Add(1) == 1 {
			if req.Header.Get("x-goog-api-key") != "supplier-fixture" {
				t.Error("wrong native authorization")
			}
			writer.WriteHeader(http.StatusUnauthorized)
			_, _ = io.WriteString(writer, `{"error":{"code":401,"message":"invalid upstream key"}}`)
			return
		}
		if req.Header.Get("x-goog-api-key") != "fallback-fixture" {
			t.Error("expected alternate native account")
		}
		writer.Header().Set("x-goog-request-id", "native-id")
		_, _ = io.WriteString(writer, `{"candidates":[{"content":{"role":"model","parts":[{"text":"ok"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":4,"candidatesTokenCount":3,"totalTokenCount":7}}`)
	}))
	defer upstream.Close()
	router, billing := geminiGatewayWithProtocol(t, upstream.URL, map[string]any{"gemini-2.5-flash": "wire-gemini"}, "", "")
	rec := postGeminiChatFixture(router, "/v1/chat/completions", `{"model":"gemini-2.5-flash","messages":[{"role":"user","content":"hi"}]}`, "Bearer client-fixture")
	require.EqualValues(t, 2, calls.Load())
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "ok", gjson.Get(rec.Body.String(), "choices.0.message.content").String())
	require.Len(t, billing.snapshot(), 1)
}

func TestGeminiChatUpstreamHTTPNoReplay(t *testing.T) {
	for _, scenario := range []string{"partial", "lost headers", "redirect"} {
		t.Run(scenario, func(t *testing.T) {
			var calls atomic.Int32
			upstream := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, req *http.Request) {
				if calls.Add(1) > 1 {
					writer.WriteHeader(http.StatusBadRequest)
					return
				}
				_, _ = io.Copy(io.Discard, req.Body)
				switch scenario {
				case "lost headers":
					conn, _, err := writer.(http.Hijacker).Hijack()
					if err != nil {
						t.Error(err)
						return
					}
					_ = conn.Close()
				case "redirect":
					http.Redirect(writer, req, "/v1beta/models/wire-gemini:generateContent", http.StatusTemporaryRedirect)
				case "partial":
					writer.Header().Set("Content-Type", "text/event-stream")
					_, _ = io.WriteString(writer, `data: {"choices":[{"index":0,"delta":{"content":"started"}}]}`+"\n\n")
					writer.(http.Flusher).Flush()
				}
			}))
			defer upstream.Close()
			router, billing := geminiChatGateway(t, upstream.URL, map[string]any{"gemini-2.5-flash": "wire-gemini"}, service.APIProtocolChatCompletions)
			rec := postGeminiChatFixture(router, "/v1/chat/completions", `{"model":"gemini-2.5-flash","stream":true,"messages":[{"role":"user","content":"hi"}]}`, "Bearer client-fixture")
			require.EqualValues(t, 1, calls.Load())
			require.Empty(t, billing.snapshot())
			if scenario == "partial" {
				require.Contains(t, rec.Body.String(), "started")
				require.NotContains(t, rec.Body.String(), "[DONE]")
			} else {
				require.Equal(t, http.StatusBadGateway, rec.Code, rec.Body.String())
			}
		})
	}
}
