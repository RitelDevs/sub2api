package handler

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestIssue1077WSExhaustedCredentialClose(t *testing.T) {
	const accessMessage = "Upstream access is temporarily unavailable, please retry later"
	const authMessage = "upstream websocket authentication failed"
	for _, tc := range []struct {
		name      string
		failover  service.UpstreamFailoverError
		status    int
		closeCode coderws.StatusCode
		message   string
		errorType string
	}{
		{"account_disabled", service.UpstreamFailoverError{
			StatusCode: 401, Stage: service.GatewayFailureStageAccountAuth, Reason: service.OpenAIUpstreamAccessStateReason,
			ClientStatusCode: 502, ClientMessage: accessMessage, ResponseBody: []byte(`{"error":{"code":"account_disabled","message":"private detail"}}`),
		}, 502, coderws.StatusTryAgainLater, accessMessage, "api_error"},
		{"deactivated_workspace", service.UpstreamFailoverError{
			StatusCode: 401, Stage: service.GatewayFailureStageAccountAuth, Reason: service.OpenAIUpstreamAccessStateReason,
			ClientStatusCode: 502, ClientMessage: accessMessage, ResponseBody: []byte(`{"error":{"code":"deactivated_workspace","message":"private detail"}}`),
		}, 502, coderws.StatusTryAgainLater, accessMessage, "api_error"},
		{"bare_401", service.UpstreamFailoverError{StatusCode: 401, Reason: "openai_ws_handshake_unauthorized"}, 401, coderws.StatusPolicyViolation, authMessage, "authentication_error"},
		{"token_expired", service.UpstreamFailoverError{StatusCode: 401, ResponseBody: []byte(`{"error":{"code":"token_expired"}}`)}, 401, coderws.StatusPolicyViolation, authMessage, "authentication_error"},
		{"grok_revoked", service.UpstreamFailoverError{
			StatusCode: 503, Stage: service.GatewayFailureStageAccountAuth, Reason: service.GrokCredentialReasonRevoked,
		}, 503, coderws.StatusTryAgainLater, service.GrokCredentialUnavailableClientMessage, "api_error"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			marked := make(chan service.OpsStreamError, 1)
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				conn, err := coderws.Accept(w, r, nil)
				if err != nil {
					return
				}
				c, _ := gin.CreateTestContext(w)
				c.Request = r
				closeOpenAIWSFailoverExhausted(c, conn, &tc.failover)
				ops, _ := service.GetOpsStreamError(c)
				marked <- ops
			}))
			defer server.Close()
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			client, _, err := coderws.Dial(ctx, "ws"+strings.TrimPrefix(server.URL, "http"), nil)
			require.NoError(t, err)
			defer client.CloseNow()
			_, _, err = client.Read(ctx)
			var closed coderws.CloseError
			require.True(t, errors.As(err, &closed), "expected close frame, got %v", err)
			require.Equal(t, tc.closeCode, closed.Code)
			require.Equal(t, tc.message, closed.Reason)
			select {
			case ops := <-marked:
				require.Equal(t, tc.status, ops.IntendedStatus)
				require.Equal(t, tc.message, ops.Message)
				require.Equal(t, tc.errorType, ops.ErrType)
				require.True(t, ops.CountTowardsSLA)
			case <-ctx.Done():
				t.Fatal(ctx.Err())
			}
		})
	}
}
