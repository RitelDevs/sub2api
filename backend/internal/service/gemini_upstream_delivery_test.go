//go:build unit

package service

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/apicompat"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestGeminiUpstreamChatDelivery(t *testing.T) {
	const twoCandidates = `,"generationConfig":{"candidateCount":2}`
	const buffered = `{"choices":[{"index":0,"message":{"role":"assistant","content":"first"},"finish_reason":"stop"}],"usage":{"prompt_tokens":4,"completion_tokens":3}}`
	const text = `data: {"choices":[{"index":0,"delta":{"content":"first"}}]}` + "\n\n"
	const stop = `data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}` + "\n\n"
	const invalidTool = `data: {"choices":[{"index":0,"delta":{"tool_calls":[{"function":{"name":"lookup","arguments":"{"}}]},"finish_reason":"tool_calls"}]}` + "\n\n"
	const tail = `data: {"choices":[],"usage":{"prompt_tokens":4,"completion_tokens":3,"total_tokens":7}}` + "\n\ndata: [DONE]\n\n"
	for _, test := range []struct {
		name, config, response string
		stream                 bool
		status                 int
	}{
		{"missing buffered candidate", twoCandidates, buffered, false, 502},
		{"missing streamed candidate", twoCandidates, text + stop + tail, true, 200},
		{"invalid tool before output", "", invalidTool + tail, true, 502},
		{"invalid tool after output", "", text + invalidTool + tail, true, 200},
		{"empty stream before output", "", "", true, 0},
	} {
		t.Run(test.name, func(t *testing.T) {
			action, contentType := "generateContent", "application/json"
			if test.stream {
				action, contentType = "streamGenerateContent", "text/event-stream"
			}
			upstream := &httpUpstreamRecorder{resp: &http.Response{
				StatusCode: http.StatusOK,
				Header:     http.Header{"Content-Type": {contentType}},
				Body:       io.NopCloser(strings.NewReader(test.response)),
			}}
			cfg := rawChatCompletionsTestConfig()
			svc := NewGeminiMessagesCompatService(nil, nil, nil, nil, nil, nil, upstream, nil, cfg)
			svc.upstreamBridge = &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream}
			body := `{"contents":[{"parts":[{"text":"test"}]}]` + test.config + `}`
			recorder := httptest.NewRecorder()
			ctx, _ := gin.CreateTestContext(recorder)
			ctx.Request = httptest.NewRequest(http.MethodPost, "/v1beta/models/gemini-public:"+action, strings.NewReader(body))
			originalWriter := ctx.Writer
			result, err := svc.ForwardNative(ctx.Request.Context(), ctx, geminiBridgeAccount(APIProtocolChatCompletions), "gemini-public", action, test.stream, []byte(body))
			require.Same(t, originalWriter, ctx.Writer)
			require.Len(t, upstream.requests, 1)
			require.Equal(t, "/tenant/v1/chat/completions", upstream.lastReq.URL.Path)
			if test.status == 0 {
				var failover *UpstreamFailoverError
				require.ErrorAs(t, err, &failover)
				require.False(t, ctx.Writer.Written())
				require.False(t, IsResponseCommitted(ctx))
				require.Empty(t, recorder.Body.String())
				return
			}
			require.ErrorIs(t, err, apicompat.ErrGeminiResponseConversion)
			require.Equal(t, test.status, recorder.Code)
			require.True(t, IsResponseCommitted(ctx))
			require.NotNil(t, result)
			require.False(t, result.ClientDisconnect)
			require.False(t, result.UsageUnavailable)
			require.Equal(t, 4, result.Usage.InputTokens)
			require.Equal(t, 3, result.Usage.OutputTokens)
			wire := recorder.Body.String()
			require.Equal(t, 1, strings.Count(wire, `"error"`))
			if test.status == http.StatusBadGateway {
				require.Contains(t, recorder.Header().Get("Content-Type"), "application/json")
				require.Equal(t, int64(502), gjson.Get(wire, "error.code").Int())
			} else {
				require.Contains(t, recorder.Header().Get("Content-Type"), "text/event-stream")
				require.Contains(t, wire, `"text":"first"`)
				require.Contains(t, wire, `data: {"error":`)
			}
		})
	}
}
