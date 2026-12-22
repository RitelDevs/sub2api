//go:build unit

package handler

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func newNetworkChatFixture(t *testing.T, withPrimary bool, upstream *deepseekTestTransport) (*OpenAIGatewayHandler, *cachedBillingUsageRepo, *compatStreamUsageBillingRepo) {
	t.Helper()
	cfg := &config.Config{RunMode: config.RunModeStandard}
	cfg.Default.RateMultiplier = 1
	cfg.Gateway.NetworkTools = config.GatewayNetworkToolsConfig{Enabled: true, APIKeyIDs: "*", ChatEnabled: true, PrimaryGroupID: 25, FallbackGroupID: 12, SearchModel: "gpt-6.3-astra"}
	groups := &groupMapRepo{groups: map[int64]*service.Group{
		163: {ID: 163, Platform: service.PlatformDeepseek, Status: service.StatusActive, RateMultiplier: 1},
		25:  {ID: 25, Platform: service.PlatformOpenAI, Status: service.StatusActive, RateMultiplier: 0.05},
		12:  {ID: 12, Platform: service.PlatformOpenAI, Status: service.StatusActive, RateMultiplier: 0.6},
	}}
	channels := service.NewChannelService(&openAIWSUsageHandlerChannelRepoStub{}, groups, nil, nil, nil)
	repo := &networkToolAccountRepo{}
	repo.accounts = []service.Account{{ID: 41, Name: "third-party-chat", GroupIDs: []int64{163}, Platform: service.PlatformDeepseek,
		Type: service.AccountTypeAPIKey, Status: service.StatusActive, Schedulable: true, Priority: 1, Concurrency: 1,
		Credentials: map[string]any{"api_key": "fixture", "base_url": "https://deepseek.example.test", "api_protocol": "chat_completions"}}}
	spare := repo.accounts[0]
	spare.ID, spare.Priority = 42, 99
	repo.accounts = append(repo.accounts, spare)
	for _, pool := range []int64{25, 12} {
		if pool == 25 && !withPrimary {
			continue
		}
		account := newPinnedCodexAccount(pool*10+1, service.StatusActive, true, false)
		account.GroupIDs = []int64{pool}
		repo.accounts = append(repo.accounts, account)
	}
	billing := service.NewBillingCacheService(nil, &cachedBillingUserRepo{balance: 5}, nil, nil, nil, nil, cfg, nil)
	t.Cleanup(billing.Stop)
	logs := &cachedBillingUsageRepo{}
	charges := &compatStreamUsageBillingRepo{}
	rateLimits := service.NewRateLimitService(repo, nil, cfg, nil, nil)
	gateway := service.NewOpenAIGatewayService(repo, nil, logs, charges, nil, nil, nil, &deepseekProxyFileCache{}, cfg, nil, nil,
		service.NewBillingService(cfg, nil), rateLimits, billing, upstream, &service.DeferredService{}, nil, nil, nil, channels, nil, nil, nil)
	handler := NewOpenAIGatewayHandler(gateway, service.NewConcurrencyService(nil), billing, &service.APIKeyService{}, nil, nil, nil, nil, cfg)
	handler.maxAccountSwitches = 3
	handler.apiKeyService.SetGroupRouter(nativeToolProbe{})
	return handler, logs, charges
}

func TestNetworkChatE2E(t *testing.T) {
	const requestBody = `{"model":"deepseek-flash","stream":false,"messages":[{"role":"system","content":"PRIVATE-SYSTEM-CONTEXT"},{"role":"user","content":"PRIVATE-USER-CONTEXT: look up the IANA example domains"}],"tools":[{"type":"web_search"}]}`
	const call = `{"id":"ds-plan","object":"chat.completion","model":"deepseek-flash","choices":[{"index":0,"message":{"role":"assistant","content":null,"tool_calls":[{"type":"function","id":"call-iana","function":{"name":"sub2api_net_search","arguments":"{\"query\":\"IANA example domains\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":48,"completion_tokens":21,"total_tokens":69}}`
	const result = `{"results":[{"title":"Example Domains","url":"https://www.iana.org/help/example-domains","snippet":"RESERVED-FOR-DOCUMENTATION"}],"encrypted_output":"OPAQUE-UPSTREAM-ONLY"}`
	const answer = `{"id":"ds-answer","object":"chat.completion","model":"deepseek-flash","choices":[{"index":0,"message":{"role":"assistant","content":"FINAL-ANSWER"},"finish_reason":"stop"}],"usage":{"prompt_tokens":153,"completion_tokens":10,"total_tokens":163}}`
	streamCall := deepSeekChunk(`{"role":"assistant","tool_calls":[{"index":0,"type":"function","id":"call-iana","function":{"name":"sub2api_net_search","arguments":"{\"query\":"}}]}`, "null") +
		deepSeekChunk(`{"tool_calls":[{"index":0,"function":{"arguments":"\"IANA example domains\"}"}}]}`, "null") +
		deepSeekChunk(`{}`, `"tool_calls"`) +
		"data: {\"id\":\"source\",\"choices\":[],\"usage\":{\"prompt_tokens\":48,\"completion_tokens\":21,\"total_tokens\":69}}\n\ndata: [DONE]\n\n"
	for _, scenario := range []struct {
		name                                 string
		primary, unknown, stream, finalError bool
	}{
		{name: "primary", primary: true},
		{name: "fallback"},
		{name: "tool_transport_unknown", primary: true, unknown: true},
		{name: "stream", primary: true, stream: true},
		{name: "stream_continuation_rejected", primary: true, stream: true, finalError: true},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			toolID := int64(251)
			if !scenario.primary {
				toolID = 121
			}
			upstream := &deepseekTestTransport{}
			upstream.respond = func(request *http.Request, accountID int64) (*http.Response, error) {
				payload, err := io.ReadAll(request.Body)
				require.NoError(t, err)
				params := gjson.ParseBytes(payload)
				attempt := len(upstream.accounts)
				var reply string
				contentType := "application/json"
				status := http.StatusOK
				switch attempt {
				case 1, 3:
					require.Equal(t, scenario.stream, params.Get("stream").Bool())
					require.Equal(t, int64(41), accountID)
					require.True(t, strings.HasSuffix(request.URL.Path, "/chat/completions"), request.URL.Path)
					require.Equal(t, "deepseek-flash", params.Get("model").String())
					require.Contains(t, string(payload), "PRIVATE-USER-CONTEXT")
					if attempt == 1 {
						require.Equal(t, "function", params.Get("tools.0.type").String())
						require.Equal(t, "sub2api_net_search", params.Get("tools.0.function.name").String())
						reply = call
						if scenario.stream {
							contentType, reply = "text/event-stream", streamCall
						}
					} else {
						messages := params.Get("messages").Array()
						require.GreaterOrEqual(t, len(messages), 4)
						require.Equal(t, "call-iana", messages[len(messages)-2].Get("tool_calls.0.id").String())
						last := messages[len(messages)-1]
						require.Equal(t, "tool", last.Get("role").String())
						require.Equal(t, "call-iana", last.Get("tool_call_id").String())
						require.Contains(t, last.Get("content").String(), "RESERVED-FOR-DOCUMENTATION")
						require.NotContains(t, string(payload), "OPAQUE-UPSTREAM-ONLY")
						reply = answer
						if scenario.finalError {
							status, reply = http.StatusServiceUnavailable, `{"error":{"message":"overloaded"}}`
						} else if scenario.stream {
							contentType, reply = "text/event-stream", deepSeekSuccess()
						}
					}
				case 2:
					require.Equal(t, toolID, accountID)
					require.Equal(t, "/v1/alpha/search", request.URL.Path)
					require.Equal(t, "gpt-6.3-astra", params.Get("model").String())
					require.Equal(t, "IANA example domains", params.Get("commands.search_query.0.q").String())
					require.False(t, params.Get("messages").Exists())
					require.NotContains(t, string(payload), "PRIVATE-")
					if scenario.unknown {
						return nil, errors.New("ambiguous search transport outcome")
					}
					reply = result
				default:
					t.Fatalf("unexpected dispatch: %v", upstream.accounts)
				}
				response := deepseekTestReply(status, strings.NewReader(reply))
				response.Header.Set("Content-Type", contentType)
				response.Header.Set("X-Request-Id", fmt.Sprintf("provider-%d", attempt))
				return response, nil
			}
			handler, logs, charges := newNetworkChatFixture(t, scenario.primary, upstream)
			body := requestBody
			if scenario.stream {
				body = strings.Replace(body, `"stream":false`, `"stream":true`, 1)
			}
			request, recorder := fileOwnerTestContext(http.MethodPost, "/v1/chat/completions", body, service.PlatformDeepseek, "", 7)
			key, ok := middleware.GetAPIKeyFromContext(request)
			require.True(t, ok)
			key.Group.Status = service.StatusActive
			key.Group.RateMultiplier = 1
			key.Quota = 3
			request.Request = request.Request.WithContext(context.WithValue(request.Request.Context(), ctxkey.ClientRequestID, "one-client-turn"))
			handler.ChatCompletions(request)
			require.NotContains(t, recorder.Body.String(), "sub2api_net_search")
			require.NotContains(t, recorder.Body.String(), "tool_calls")
			require.NotContains(t, recorder.Body.String(), "call-iana")
			require.NotContains(t, recorder.Body.String(), "OPAQUE-UPSTREAM-ONLY")
			if scenario.unknown {
				require.Equal(t, []int64{41, toolID}, upstream.accounts, recorder.Body.String())
				require.GreaterOrEqual(t, recorder.Code, http.StatusBadGateway)
				require.Len(t, charges.commands, 1)
				require.Equal(t, int64(41), charges.commands[0].AccountID)
				require.Len(t, logs.totals(), 1)
				return
			}
			require.Equal(t, []int64{41, toolID, 41}, upstream.accounts, recorder.Body.String())
			wantBilled := upstream.accounts
			if scenario.finalError {
				require.Equal(t, http.StatusBadGateway, recorder.Code, recorder.Body.String())
				require.NotContains(t, recorder.Body.String(), "[DONE]")
				wantBilled = upstream.accounts[:2]
			} else {
				require.Equal(t, http.StatusOK, recorder.Code, recorder.Body.String())
				if scenario.stream {
					require.Contains(t, recorder.Header().Get("Content-Type"), "text/event-stream")
					require.Contains(t, recorder.Body.String(), `"content":"SUCCESS"`)
					require.Equal(t, 1, strings.Count(recorder.Body.String(), "[DONE]"))
				} else {
					require.Equal(t, "FINAL-ANSWER", gjson.Get(recorder.Body.String(), "choices.0.message.content").String())
				}
			}
			require.Len(t, charges.commands, len(wantBilled))
			require.Len(t, logs.totals(), len(wantBilled))
			seen := map[string]int64{}
			var billed []int64
			for _, charge := range charges.commands {
				require.NotEmpty(t, charge.RequestID)
				require.NotContains(t, seen, charge.RequestID)
				seen[charge.RequestID] = charge.AccountID
				billed = append(billed, charge.AccountID)
				require.Equal(t, key.ID, charge.APIKeyID)
				require.Equal(t, service.PlatformDeepseek, charge.PlatformQuotaPlatform)
				require.Positive(t, charge.BalanceCost)
				if charge.AccountID == toolID {
					require.InDelta(t, 0.01, charge.BalanceCost, 1e-12)
				}
			}
			require.ElementsMatch(t, wantBilled, billed)
			for _, usage := range logs.logs {
				require.Equal(t, usage.AccountID, seen[usage.RequestID])
				delete(seen, usage.RequestID)
				require.NotNil(t, usage.GroupID)
				require.Equal(t, int64(163), *usage.GroupID)
			}
			require.Empty(t, seen)
		})
	}
}
