//go:build unit

package service

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestForkReviewGeminiStreamEOF(t *testing.T) {
	const content = `data: {"candidates":[{"index":0,"content":{"role":"model","parts":[{"text":"part one"}]}}]}` + "\n\n"
	const finish = `data: {"candidates":[{"index":0,"finishReason":"STOP"}]}` + "\n\n"
	for _, tc := range []struct {
		name, path       string
		upstreamFinished bool
		protocol         geminiOpenAIProtocol
	}{
		{"chat-eof", "/v1/chat/completions", false, geminiOpenAIProtocolChatCompletions},
		{"responses-eof", "/v1/responses", false, geminiOpenAIProtocolResponses},
		{"chat-stop", "/v1/chat/completions", true, geminiOpenAIProtocolChatCompletions},
		{"responses-stop", "/v1/responses", true, geminiOpenAIProtocolResponses},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(rec)
			c.Request = httptest.NewRequest(http.MethodPost, tc.path, nil)
			source := content
			if tc.upstreamFinished {
				source += finish
			}
			resp := &http.Response{Header: http.Header{}, StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(source))}
			svc := &GeminiMessagesCompatService{}
			res, err := svc.handleOpenAIStreamingResponseFromGemini(c.Request.Context(), c, resp, time.Now(), "fixture-model", false, geminiOpenAIForwardOptions{protocol: tc.protocol})
			wire := rec.Body.String()
			require.Contains(t, wire, "part one")
			require.NotNil(t, res)
			require.Equal(t, tc.upstreamFinished, res.finished)
			if tc.upstreamFinished {
				require.NoError(t, err)
			} else {
				require.ErrorContains(t, err, "before finishReason")
				require.True(t, IsResponseCommitted(c))
			}
			if tc.protocol == geminiOpenAIProtocolResponses {
				require.Equal(t, tc.upstreamFinished, strings.Contains(wire, "event: response.completed"))
				require.Equal(t, !tc.upstreamFinished, strings.Contains(wire, "event: response.failed"))
				return
			}
			require.Equal(t, tc.upstreamFinished, strings.Contains(wire, `"finish_reason":"stop"`))
			require.Equal(t, tc.upstreamFinished, strings.Contains(wire, "data: [DONE]"))
			if tc.upstreamFinished {
				require.NotContains(t, wire, `"error"`)
			} else {
				frames := strings.Split(strings.TrimSpace(wire), "\n\n")
				last := frames[len(frames)-1]
				require.True(t, strings.HasPrefix(last, "data: "))
				require.JSONEq(t, `{"error":{"type":"incomplete_stream","message":"gemini stream ended before finishReason"}}`, strings.TrimPrefix(last, "data: "))
				require.Equal(t, 1, strings.Count(wire, `"error"`))
			}
		})
	}
}

func TestGeminiForwardAsChatCompletions_TruncatedStreamUsage(t *testing.T) {
	for _, tc := range []struct {
		name, stream string
		measured     bool
	}{
		{"without usage", geminiAbortTextChunk, false},
		{"with usage", geminiAbortUsageChunk, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			const body = `{"model":"gemini-3-pro-image","stream":true,"messages":[{"role":"user","content":"draw a cat"}]}`
			svc, upstream := newGeminiVertexAPIKeyTestService()
			upstream.response = &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(tc.stream))}
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(body))

			result, err := svc.ForwardAsChatCompletions(c.Request.Context(), c, geminiVertexAPIKeyTestAccount(""), []byte(body))
			require.ErrorContains(t, err, "before finishReason")
			var failover *UpstreamFailoverError
			require.NotErrorAs(t, err, &failover)
			require.True(t, IsResponseCommitted(c))
			if tc.measured {
				require.NotNil(t, result)
				require.Equal(t, 10, result.Usage.InputTokens)
				require.Equal(t, 2, result.Usage.OutputTokens)
				require.Zero(t, result.ImageCount)
			} else {
				require.Nil(t, result)
			}
		})
	}
}
