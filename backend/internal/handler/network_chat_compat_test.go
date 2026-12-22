//go:build unit

package handler

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/networkchat"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func writeNetworkQueuePing(t *testing.T, request *gin.Context) {
	t.Helper()
	request.Header("Content-Type", "text/event-stream; charset=utf-8")
	written, err := request.Writer.WriteString(string(SSEPingFormatComment))
	require.NoError(t, err)
	recordGatewayStreamHeartbeat(request, written)
	request.Writer.Flush()
}

func TestNetworkChatQueueHeartbeat(t *testing.T) {
	const body = `{"model":"deepseek-flash","stream":true,"messages":[{"role":"user","content":"search"}],"tools":[{"type":"web_search"}]}`
	handler, _, _ := newNetworkChatFixture(t, true, &deepseekTestTransport{})
	account := &service.Account{ID: 41, Platform: service.PlatformDeepseek, Type: service.AccountTypeAPIKey}
	for _, scenario := range []string{"ping_only", "untracked", "partial_response", "committed", "not_sse", "not_streaming"} {
		t.Run(scenario, func(t *testing.T) {
			request, recorder := fileOwnerTestContext(http.MethodPost, "/v1/chat/completions", body, account.Platform, "", 7)
			key, _ := middleware.GetAPIKeyFromContext(request)
			attempt := handler.networkChatAttempt(key, nil, account, service.ChannelMappingResult{}, "deepseek-flash", networkchat.Chat, scenario != "not_streaming")
			writeNetworkQueuePing(t, request)
			switch scenario {
			case "untracked":
				request.Set(gatewayStreamHeartbeatBytesKey, 0)
			case "partial_response":
				_, err := request.Writer.WriteString("data: {}\n\n")
				require.NoError(t, err)
			case "committed":
				service.MarkResponseCommitted(request)
			case "not_sse":
				request.Header("Content-Type", "application/json")
			}
			before := recorder.Body.String()
			calls := 0
			_, err := forwardNetworkChat(attempt, request.Request.Context(), request, []byte(body), func(_ context.Context, turn *gin.Context, payload []byte) (*service.OpenAIForwardResult, error) {
				calls++
				require.Contains(t, string(payload), "sub2api_net_search")
				turn.Data(http.StatusOK, "text/event-stream", []byte(deepSeekSuccess()))
				return &service.OpenAIForwardResult{Stream: true}, nil
			})
			if scenario == "ping_only" {
				require.NoError(t, err)
				require.Equal(t, 1, calls)
				require.Equal(t, before+deepSeekSuccess(), recorder.Body.String())
			} else {
				require.ErrorIs(t, err, errNetworkChat)
				require.Zero(t, calls)
				require.Equal(t, before, recorder.Body.String())
			}
		})
	}
}

func TestNetworkChatQueueRejection(t *testing.T) {
	handler, _, _ := newNetworkChatFixture(t, true, &deepseekTestTransport{})
	account := &service.Account{ID: 41, Platform: service.PlatformDeepseek, Type: service.AccountTypeAPIKey}
	for _, test := range []struct {
		protocol           networkchat.Protocol
		path, body, marker string
	}{
		{networkchat.Chat, "/v1/chat/completions", `{"tools":[{"type":"network_search"}]}`, `"type":"rate_limit_exceeded"`},
		{networkchat.Responses, "/v1/responses", `{"tools":[{"type":"network_search"}]}`, "event: response.failed"},
		{networkchat.Messages, "/v1/messages", `{"tools":[{"type":"network_search"}]}`, `"type":"error"`},
		{networkchat.Gemini, "/v1beta/models/model:streamGenerateContent", `{"tools":[{"networkSearch":{}}]}`, `"code":429`},
	} {
		t.Run(string(test.protocol), func(t *testing.T) {
			request, recorder := fileOwnerTestContext(http.MethodPost, test.path, test.body, account.Platform, "", 7)
			key, _ := middleware.GetAPIKeyFromContext(request)
			attempt := handler.networkChatAttempt(key, nil, account, service.ChannelMappingResult{}, "deepseek-flash", test.protocol, true)
			writeNetworkQueuePing(t, request)
			_, err := forwardNetworkChat(attempt, request.Request.Context(), request, []byte(test.body), func(_ context.Context, turn *gin.Context, _ []byte) (*service.OpenAIForwardResult, error) {
				turn.JSON(http.StatusTooManyRequests, gin.H{"error": "upstream-only"})
				return nil, errors.New("first request rejected")
			})
			require.ErrorIs(t, err, errNetworkChat)
			require.True(t, service.IsResponseCommitted(request))
			require.False(t, handler.ensureForwardErrorResponse(request, true))
			require.Equal(t, http.StatusOK, recorder.Code)
			require.NotContains(t, recorder.Body.String(), "upstream-only")
			require.Equal(t, 1, strings.Count(recorder.Body.String(), test.marker), recorder.Body.String())
			streamError, ok := service.GetOpsStreamError(request)
			require.True(t, ok)
			require.Equal(t, http.StatusTooManyRequests, streamError.IntendedStatus)
		})
	}
}

func TestNetworkChatMixedAntigravity(t *testing.T) {
	handler, _, _ := newNetworkChatFixture(t, true, &deepseekTestTransport{})
	account := &service.Account{ID: 41, Platform: service.PlatformAntigravity, Type: service.AccountTypeOAuth}
	for _, test := range []struct {
		protocol       networkchat.Protocol
		body, retained string
	}{
		{networkchat.Gemini, `{"tools":[{"googleSearch":{}},{"functionDeclarations":[{"name":"lookup"}]}]}`, "lookup"},
		{networkchat.Gemini, `{"tools":[{"google_search":{}},{"function_declarations":[{"name":"lookup"}]}]}`, "lookup"},
		{networkchat.Chat, `{"tools":[{"type":"web_search"},{"type":"function","function":{"name":"lookup"}}]}`, "lookup"},
		{networkchat.Messages, `{"tools":[{"type":"web_search_20250305","name":"web_search"},{"name":"lookup","input_schema":{"type":"object"}}]}`, "lookup"},
		{networkchat.Responses, `{"tools":[{"type":"web_search"},{"type":"function","name":"lookup"}]}`, "lookup"},
		{networkchat.Gemini, `{"tools":[{"googleSearch":{}},{"networkWeather":{}}]}`, "sub2api_net_weather"},
		{networkchat.Gemini, `{"tools":[{"googleSearch":{}}]}`, ""},
		{networkchat.Gemini, `{"tools":[{"googleSearch":{}},{"codeExecution":{}}]}`, ""},
	} {
		request, _ := fileOwnerTestContext(http.MethodPost, "/v1/responses", test.body, account.Platform, "", 7)
		key, _ := middleware.GetAPIKeyFromContext(request)
		attempt := handler.networkChatAttempt(key, nil, account, service.ChannelMappingResult{}, "gemini-2.5-flash", test.protocol, false)
		plan, err := attempt.prepare(request, []byte(test.body))
		require.NoError(t, err, test.body)
		if test.retained == "" {
			require.Nil(t, plan, test.body)
			continue
		}
		require.NotNil(t, plan, test.body)
		require.Equal(t, "search", plan.Names["sub2api_net_search"], test.body)
		require.Contains(t, string(plan.First), test.retained)
		if test.retained == "lookup" {
			require.Contains(t, string(plan.Final), test.retained)
		}
	}
}
