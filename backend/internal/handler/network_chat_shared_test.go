//go:build unit

package handler

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/pkg/tlsfingerprint"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

type sharedNetworkTransport struct{ *deepseekTestTransport }

func (transport sharedNetworkTransport) DoWithTLS(request *http.Request, proxy string, accountID int64, concurrency int, _ *tlsfingerprint.Profile) (*http.Response, error) {
	return transport.Do(request, proxy, accountID, concurrency)
}

func TestNetworkChatShared(t *testing.T) {
	for _, scenario := range []struct {
		platform, path, request, decision, answer string
		function, resultID, result, text          string
	}{
		{
			platform: service.PlatformAnthropic, path: "/v1/messages",
			request:  `{"model":"claude-sonnet-4.5","max_tokens":512,"messages":[{"role":"user","content":"PRIVATE-CONTEXT"}],"tools":[{"type":"web_search_20250305","name":"web_search"}]}`,
			decision: `{"id":"msg_first","type":"message","model":"claude-sonnet-4.5","role":"assistant","content":[{"type":"tool_use","name":"sub2api_net_search","id":"call_iana","input":{"query":"IANA"}}],"stop_reason":"tool_use","usage":{"input_tokens":48,"output_tokens":19}}`,
			answer:   `{"id":"msg_last","type":"message","model":"claude-sonnet-4.5","role":"assistant","content":[{"type":"text","text":"FINAL-ANSWER"}],"stop_reason":"end_turn","usage":{"input_tokens":152,"output_tokens":13}}`,
			function: "tools.0.name", resultID: "messages.2.content.0.tool_use_id", result: "messages.2.content.0.content", text: "content.0.text",
		},
		{
			platform: service.PlatformGemini, path: "/v1beta/models/gemini-2.5-flash:generateContent",
			request:  `{"contents":[{"role":"user","parts":[{"text":"PRIVATE-CONTEXT"}]}],"tools":[{"googleSearch":{}}]}`,
			decision: `{"candidates":[{"content":{"role":"model","parts":[{"functionCall":{"name":"sub2api_net_search","id":"call_iana","args":{"query":"IANA"}},"thoughtSignature":"opaque-signature"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":48,"candidatesTokenCount":19,"totalTokenCount":67}}`,
			answer:   `{"candidates":[{"content":{"role":"model","parts":[{"text":"FINAL-ANSWER"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":152,"candidatesTokenCount":13,"totalTokenCount":165}}`,
			function: "tools.0.functionDeclarations.0.name", resultID: "contents.2.parts.0.functionResponse.id", result: "contents.2.parts.0.functionResponse.response.result", text: "candidates.0.content.parts.0.text",
		},
	} {
		t.Run(scenario.platform, func(t *testing.T) {
			price := 0.024
			group := &service.Group{ID: 9300, Hydrated: true, Platform: scenario.platform, Status: service.StatusActive, RateMultiplier: 0.75, WebSearchPricePerCall: &price}
			key := &service.APIKey{ID: 9302, UserID: 9303, GroupID: &group.ID, Group: group, Status: service.StatusActive,
				User: &service.User{ID: 9303, Balance: 5, Concurrency: 1}}
			account := &service.Account{ID: 9301, Platform: scenario.platform, Type: service.AccountTypeAPIKey, Status: service.StatusActive, Schedulable: true, Concurrency: 1,
				GroupIDs: []int64{group.ID}, AccountGroups: []service.AccountGroup{{AccountID: 9301, GroupID: group.ID}},
				Credentials: map[string]any{"api_key": "model-fixture"}, Extra: map[string]any{"network_tools_native": map[string]any{"search": false}}}
			transport := sharedNetworkTransport{&deepseekTestTransport{}}
			transport.respond = func(request *http.Request, accountID int64) (*http.Response, error) {
				payload, err := io.ReadAll(request.Body)
				require.NoError(t, err)
				params := gjson.ParseBytes(payload)
				step := len(transport.accounts)
				var reply string
				switch step {
				case 1, 3:
					require.Equal(t, account.ID, accountID)
					require.Equal(t, scenario.path, request.URL.Path)
					if scenario.platform == service.PlatformAnthropic {
						require.Equal(t, "claude-sonnet-4.5", params.Get("model").Str)
					}
					require.Contains(t, string(payload), "PRIVATE-CONTEXT")
					if step == 1 {
						require.Equal(t, "sub2api_net_search", params.Get(scenario.function).Str)
						reply = scenario.decision
					} else {
						require.Equal(t, "call_iana", params.Get(scenario.resultID).Str)
						require.Contains(t, params.Get(scenario.result).Str, "RESERVED-FOR-DOCUMENTATION")
						if scenario.platform == service.PlatformGemini {
							require.Equal(t, "opaque-signature", params.Get("contents.1.parts.0.thoughtSignature").Str)
						}
						reply = scenario.answer
					}
				case 2:
					require.Equal(t, int64(251), accountID)
					require.Equal(t, "/v1/alpha/search", request.URL.Path)
					require.Equal(t, "IANA", params.Get("commands.search_query.0.q").Str)
					require.NotContains(t, string(payload), "PRIVATE-CONTEXT")
					reply = `{"results":[{"title":"Example Domains","url":"https://www.iana.org/help/example-domains","snippet":"RESERVED-FOR-DOCUMENTATION"}]}`
				default:
					t.Fatalf("unexpected network dispatch: %v", transport.accounts)
				}
				response := deepseekTestReply(http.StatusOK, strings.NewReader(reply))
				response.Header.Set("Content-Type", "application/json")
				response.Header.Set("X-Request-Id", fmt.Sprintf("provider-%d", step))
				return response, nil
			}
			tools, logs, charges := newNetworkChatFixture(t, true, transport.deepseekTestTransport)
			cfg := tools.cfg
			groups := &fakeGroupRepo{group: group}
			snapshot := service.NewSchedulerSnapshotService(&fakeSchedulerCache{accounts: []*service.Account{account}}, nil, nil, nil, nil)
			pricing := service.NewBillingService(cfg, nil)
			if scenario.platform == service.PlatformGemini {
				pricing = newTestGeminiPricingBillingService(t, cfg)
			}
			gateway := service.NewGatewayService(nil, groups, logs, charges, nil, nil, nil, nil, cfg, snapshot, nil, pricing, nil, nil, nil, transport,
				&service.DeferredService{}, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil)
			handler := &GatewayHandler{cfg: cfg, gatewayService: gateway, billingCacheService: tools.billingCacheService, openAIHandler: tools,
				maxAccountSwitches: 1, maxAccountSwitchesGemini: 1, apiKeyService: tools.apiKeyService,
				concurrencyHelper:   NewConcurrencyHelper(service.NewConcurrencyService(&fakeConcurrencyCache{}), SSEPingFormatNone, 0),
				geminiCompatService: service.NewGeminiMessagesCompatService(nil, groups, nil, snapshot, nil, nil, transport, nil, cfg)}
			router := gin.New()
			router.Use(middleware.ClientRequestID(), func(ctx *gin.Context) {
				ctx.Request = ctx.Request.WithContext(context.WithValue(ctx.Request.Context(), ctxkey.Group, group))
				ctx.Set(string(middleware.ContextKeyAPIKey), key)
				ctx.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: key.UserID, Concurrency: 1})
			})
			router.POST("/v1/messages", handler.Messages)
			router.POST("/v1beta/models/*modelAction", handler.GeminiV1BetaModels)
			recorder := postGeminiChatFixture(router, scenario.path, scenario.request, "Bearer client-fixture")
			require.Equal(t, http.StatusOK, recorder.Code, recorder.Body.String())
			require.Equal(t, []int64{account.ID, 251, account.ID}, transport.accounts)
			require.Equal(t, "FINAL-ANSWER", gjson.GetBytes(recorder.Body.Bytes(), scenario.text).Str)
			require.NotContains(t, recorder.Body.String(), "sub2api_net_search")
			require.Len(t, logs.totals(), 3)
			require.Len(t, charges.commands, 3)
			seen := map[string]bool{}
			for index, command := range charges.commands {
				require.NotEmpty(t, command.RequestID)
				require.False(t, seen[command.RequestID])
				seen[command.RequestID] = true
				require.Equal(t, key.ID, command.APIKeyID)
				require.Equal(t, transport.accounts[index], command.AccountID)
				require.Equal(t, scenario.platform, command.PlatformQuotaPlatform)
				require.Equal(t, &group.ID, logs.logs[index].GroupID)
			}
			require.InDelta(t, price*group.RateMultiplier, charges.commands[1].BalanceCost, 1e-12)
		})
	}
}
