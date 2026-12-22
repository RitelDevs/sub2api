//go:build unit

package handler

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/pkg/networkchat"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestNetworkChatProtocolRoundTrip(t *testing.T) {
	for _, test := range []struct{ path, body, answer string }{
		{"/v1/messages", `{"model":"deepseek-flash","max_tokens":256,"messages":[{"role":"user","content":"private question"}],"tools":[{"type":"web_search_20250305","name":"web_search","max_uses":1}]}`, "content.0.text"},
		{"/v1/responses", `{"model":"deepseek-flash","input":"private question","tools":[{"type":"web_search"}]}`, "output.0.content.0.text"},
		{"/v1beta/models/deepseek-flash:generateContent", `{"contents":[{"role":"user","parts":[{"text":"private question"}]}],"tools":[{"googleSearch":{}}]}`, "candidates.0.content.parts.0.text"},
	} {
		t.Run(test.path, func(t *testing.T) {
			upstream := &deepseekTestTransport{}
			upstream.respond = func(request *http.Request, account int64) (*http.Response, error) {
				body, err := io.ReadAll(request.Body)
				require.NoError(t, err)
				var reply string
				switch len(upstream.accounts) {
				case 1:
					require.Equal(t, "sub2api_net_search", gjson.GetBytes(body, "tools.0.function.name").Str)
					reply = `{"id":"first","object":"chat.completion","model":"deepseek-flash","choices":[{"index":0,"message":{"role":"assistant","content":null,"tool_calls":[{"id":"call_one","type":"function","function":{"name":"sub2api_net_search","arguments":"{\"query\":\"IANA\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":50,"completion_tokens":22,"total_tokens":72}}`
				case 2:
					require.Equal(t, "/v1/alpha/search", request.URL.Path)
					require.NotContains(t, string(body), "private question")
					require.Equal(t, "IANA", gjson.GetBytes(body, "commands.search_query.0.q").Str)
					reply = `{"results":[{"title":"IANA information","url":"https://www.iana.org/help/example-domains","snippet":"reserved domains"}]}`
				case 3:
					require.Equal(t, "deepseek-flash", gjson.GetBytes(body, "model").Str)
					require.Contains(t, string(body), "reserved domains")
					require.Contains(t, string(body), "private question")
					require.False(t, gjson.GetBytes(body, "tools.0").Exists())
					reply = `{"id":"final","object":"chat.completion","model":"deepseek-flash","choices":[{"index":0,"message":{"role":"assistant","content":"final text"},"finish_reason":"stop"}],"usage":{"prompt_tokens":100,"completion_tokens":12,"total_tokens":112}}`
				default:
					t.Fatal("unexpected repeated model or tool call")
				}
				response := deepseekTestReply(200, strings.NewReader(reply))
				response.Header.Set("Content-Type", "application/json")
				return response, nil
			}
			handler, _, charges := newNetworkChatFixture(t, true, upstream)
			request, record := fileOwnerTestContext(http.MethodPost, test.path, test.body, service.PlatformDeepseek, "", 7)
			key, _ := middleware.GetAPIKeyFromContext(request)
			key.Group.RateMultiplier = 1
			key.Group.Status = service.StatusActive
			request.Request = request.Request.WithContext(context.WithValue(request.Request.Context(), ctxkey.ClientRequestID, "protocol-roundtrip"))
			switch test.path {
			case "/v1/messages":
				handler.Messages(request)
			case "/v1/responses":
				handler.Responses(request)
			default:
				request.Params = gin.Params{{Key: "modelAction", Value: "/deepseek-flash:generateContent"}}
				gateway := &GatewayHandler{cfg: handler.cfg}
				gateway.ServeGeminiViaChatCompletions(request, handler.ChatCompletions)
			}
			require.Equal(t, []int64{41, 251, 41}, upstream.accounts, record.Body.String())
			require.Equal(t, 200, record.Code, record.Body.String())
			require.Equal(t, "final text", gjson.Get(record.Body.String(), test.answer).Str, record.Body.String())
			require.NotContains(t, record.Body.String(), "sub2api_net_")
			require.Len(t, charges.commands, 3)
		})
	}
}

func TestNetworkChatFirstTurnUnknownCannotFailOver(t *testing.T) {
	upstream := &deepseekTestTransport{respond: func(*http.Request, int64) (*http.Response, error) {
		return nil, errors.New("unknown outcome after POST")
	}}
	handler, _, charges := newNetworkChatFixture(t, true, upstream)
	request, recorder := fileOwnerTestContext(http.MethodPost, "/v1/chat/completions", `{"model":"deepseek-flash","messages":[{"role":"user","content":"search"}],"tools":[{"type":"web_search"}]}`, service.PlatformDeepseek, "", 7)
	key, _ := middleware.GetAPIKeyFromContext(request)
	key.Group.Status = service.StatusActive
	key.Group.RateMultiplier = 1
	handler.ChatCompletions(request)
	require.Equal(t, []int64{41}, upstream.accounts)
	require.Equal(t, 502, recorder.Code)
	require.Empty(t, charges.commands)
}

func TestNetworkChatNativeAndNoPermission(t *testing.T) {
	upstream := &deepseekTestTransport{}
	handler, _, charges := newNetworkChatFixture(t, true, upstream)
	for _, test := range []struct {
		protocol       networkchat.Protocol
		platform, body string
	}{
		{networkchat.Gemini, service.PlatformGemini, `{"tools":[{"googleSearch":{}}]}`},
		{networkchat.Messages, service.PlatformAnthropic, `{"tools":[{"type":"web_search_20250305","name":"web_search"}]}`},
		{networkchat.Chat, service.PlatformDeepseek, `{"messages":[{"role":"user","content":"please search"}]}`},
		{networkchat.Chat, service.PlatformDeepseek, `{"tools":[{"type":"function","function":{"name":"web_search"}}]}`},
		{networkchat.Responses, service.PlatformDeepseek, `{"tools":[{"type":"web_search"}],"tool_choice":"none"}`},
	} {
		request, recorder := fileOwnerTestContext(http.MethodPost, "/v1/responses", test.body, test.platform, "", 7)
		key, _ := middleware.GetAPIKeyFromContext(request)
		account := &service.Account{ID: 41, Platform: test.platform, Type: service.AccountTypeAPIKey}
		attempt := handler.networkChatAttempt(key, nil, account, service.ChannelMappingResult{}, "example", test.protocol, false)
		_, err := forwardNetworkChat(attempt, request.Request.Context(), request, []byte(test.body), func(_ context.Context, turn *gin.Context, payload []byte) (*service.OpenAIForwardResult, error) {
			require.Same(t, request, turn, test.body)
			require.Equal(t, test.body, string(payload))
			turn.String(200, "passed")
			return nil, nil
		})
		require.NoError(t, err)
		require.Equal(t, "passed", recorder.Body.String())
	}
	require.Empty(t, charges.commands)
	require.Empty(t, upstream.accounts)
}
