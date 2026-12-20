//go:build unit

package service

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestOpenAIWallet403CompatNoReplay(t *testing.T) {
	gin.SetMode(gin.TestMode)
	wallet := `{"error":{"message":"` + InsufficientUserBalanceMessage + `"}}`
	for _, endpoint := range []struct{ name, path, request string }{
		{"chat", "/v1/chat/completions", `{"model":"gpt-5.2","messages":[{"role":"user","content":"hi"}]}`},
		{"raw_chat", "/v1/chat/completions", `{"model":"gpt-5.2","messages":[{"role":"user","content":"hi"}],"stream":true}`},
		{"messages", "/v1/messages", `{"model":"gpt-5.2","max_tokens":32,"messages":[{"role":"user","content":"hi"}]}`},
		{"passthrough", "/v1/responses", `{"model":"gpt-5.2","input":"hi"}`},
		{"ws_bridge", "/v1/responses", `{"type":"response.create","model":"gpt-5.2","input":"hi"}`},
		{"images", "/v1/images/generations", `{"model":"gpt-image-1","prompt":"cat"}`},
		{"embeddings", "/v1/embeddings", `{"model":"text-embedding-3-small","input":"hi"}`},
		{"search", "/v1/alpha/search", `{"model":"gpt-5.6-sol","commands":{}}`},
	} {
		for _, rejection := range []struct {
			name, body string
			complete   bool
		}{
			{"wallet", wallet, true},
			{"broken_wallet", wallet, false},
			{"broken_unknown", `{"error":{"message":"denied`, false},
			{"mixed_usage", `{"error":{"message":"Insufficient user balance"},"usage":{"total_tokens":1}}`, true},
			{"ordinary", `{"error":{"message":"upstream credential rejected"}}`, true},
		} {
			t.Run(endpoint.name+"/"+rejection.name, func(t *testing.T) {
				var reader io.Reader = strings.NewReader(rejection.body)
				if !rejection.complete {
					reader = quotaBodyErrorReader{reader}
				}
				upstream := &httpUpstreamRecorder{resp: &http.Response{
					StatusCode: http.StatusForbidden,
					Header:     http.Header{"Content-Type": []string{"application/json"}},
					Body:       io.NopCloser(reader),
				}}
				repo := &walletCooldownRepo{}
				gateway := &OpenAIGatewayService{cfg: &config.Config{}, httpUpstream: upstream, rateLimitService: &RateLimitService{accountRepo: repo}}
				account := &Account{
					ID: 326, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Concurrency: 1,
					Status: StatusActive, Schedulable: true,
					Credentials: map[string]any{"api_key": "synthetic", "base_url": "https://api.example.test", "pool_mode": true},
				}
				body := []byte(endpoint.request)
				client, _ := gin.CreateTestContext(httptest.NewRecorder())
				client.Request = httptest.NewRequest(http.MethodPost, endpoint.path, bytes.NewReader(body))
				ctx := context.Background()
				var result *OpenAIForwardResult
				var err error
				switch endpoint.name {
				case "chat":
					result, err = gateway.ForwardAsChatCompletions(ctx, client, account, body, "", "")
				case "raw_chat":
					result, err = gateway.forwardAsRawChatCompletions(ctx, client, account, body, "")
				case "messages":
					result, err = gateway.ForwardAsAnthropic(ctx, client, account, body, "", "")
				case "passthrough":
					account.Extra = map[string]any{"openai_passthrough": true}
					result, err = gateway.Forward(ctx, client, account, body)
				case "ws_bridge":
					client.Request = httptest.NewRequest(http.MethodGet, endpoint.path, nil)
					result, err = gateway.proxyOpenAIWSHTTPBridgeTurn(ctx, client, account, "synthetic", body, len(body), "gpt-5.2", "", "", "", "", 1, func([]byte) error {
						t.Error("unexpected downstream frame")
						return nil
					})
				case "images":
					parsed := &OpenAIImagesRequest{Model: "gpt-image-1", Endpoint: openAIImagesGenerationsEndpoint, ContentType: "application/json", N: 1}
					result, err = gateway.ForwardImages(ctx, client, account, body, parsed, "")
				case "embeddings":
					result, err = gateway.ForwardEmbeddings(ctx, client, account, body, "")
				case "search":
					result, err = gateway.ForwardAlphaSearch(ctx, client, account, body)
				}
				require.Len(t, upstream.requests, 1)
				require.Nil(t, result)
				require.Error(t, err)
				require.Zero(t, repo.setErrorCalls)
				var failure *UpstreamFailoverError
				if !rejection.complete && (endpoint.name == "chat" || endpoint.name == "messages") {
					require.True(t, client.Writer.Written())
					require.True(t, IsResponseCommitted(client))
					require.Equal(t, http.StatusBadGateway, client.Writer.Status())
					require.EqualError(t, err, "upstream rejection could not be verified")
					require.NotErrorAs(t, err, &failure)
					require.Zero(t, repo.tempCalls)
					return
				}
				require.False(t, client.Writer.Written())
				if !rejection.complete && endpoint.name == "search" {
					require.NotErrorAs(t, err, &failure)
					require.Zero(t, repo.tempCalls)
					return
				}
				require.ErrorAs(t, err, &failure)
				require.Equal(t, rejection.name == "ordinary", failure.RetryableOnSameAccount)
				require.Equal(t, rejection.name == "ordinary", failure.ShouldRetryNextAccount())
				if rejection.name == "wallet" {
					require.Equal(t, OpenAIWalletExhaustedReason, failure.Reason)
					require.Equal(t, 1, repo.tempCalls)
				} else {
					require.NotEqual(t, OpenAIWalletExhaustedReason, failure.Reason)
					require.Zero(t, repo.tempCalls)
				}
			})
		}
	}
}
