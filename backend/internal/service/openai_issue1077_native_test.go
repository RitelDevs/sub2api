//go:build unit && issue1077

package service

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type issue1077NativeRefusalDialer struct {
	*wsSSETestDialer
	beforeRefusal func()
}

func (d *issue1077NativeRefusalDialer) Dial(ctx context.Context, endpoint string, headers http.Header, proxy string) (openAIWSClientConn, int, http.Header, error) {
	d.beforeRefusal()
	return d.wsSSETestDialer.Dial(ctx, endpoint, headers, proxy)
}

func TestIssue1077NativeInitialHandshakeUnauthorized(t *testing.T) {
	const firstFrame = `{"type":"response.create","model":"gpt-5.1","input":"hello"}`
	for _, mode := range []string{OpenAIWSIngressModeCtxPool, OpenAIWSIngressModePassthrough} {
		for _, tc := range []struct {
			name, original, turnState, cancel string
			wantFailover, wantCanceled        bool
		}{
			{name: "bare_401", original: firstFrame, wantFailover: true},
			{name: "original_continuation", original: `{"type":"response.create","model":"gpt-5.1","input":"hello","previous_response_id":"resp_owner"}`},
			{name: "turn_state", original: firstFrame, turnState: "bound-turn-state"},
			{name: "pending_cancel", original: firstFrame, cancel: `{"type":"response.cancel"}`, wantCanceled: true},
			{name: "stale_cancel", original: firstFrame, cancel: `{"type":"response.cancel","response_id":"resp_old"}`, wantFailover: true},
		} {
			t.Run(mode+"/"+tc.name, func(t *testing.T) {
				upstreamConn := &openAIWSCaptureConn{}
				dialer := &wsSSETestDialer{
					conn:   upstreamConn,
					status: http.StatusUnauthorized,
					err:    &openAIWSHandshakeError{Body: []byte("Unauthorized"), Err: errors.New("fixture refused upgrade")},
				}
				upstreamHTTP := &httpUpstreamRecorder{}
				svc := wsSSETestService(t, dialer, upstreamHTTP)
				svc.cfg.Gateway.OpenAIWS.ModeRouterV2Enabled = true
				account := &Account{
					ID: 164, Platform: PlatformOpenAI, Type: AccountTypeAPIKey,
					Status: StatusActive, Schedulable: true, Concurrency: 1,
					Credentials: map[string]any{"api_key": "sk-fixture"},
					Extra:       map[string]any{"openai_apikey_responses_websockets_v2_mode": mode},
				}
				serverErr := make(chan error, 1)
				server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					conn, err := coderws.Accept(w, r, nil)
					if err != nil {
						serverErr <- err
						return
					}
					defer conn.CloseNow()
					ctx, stop := context.WithTimeout(r.Context(), 3*time.Second)
					defer stop()
					_, frame, err := conn.Read(ctx)
					if err != nil {
						serverErr <- err
						return
					}
					c, _ := gin.CreateTestContext(httptest.NewRecorder())
					c.Request = r.Clone(ctx)
					if tc.turnState != "" {
						c.Request.Header.Set(openAIWSTurnStateHeader, tc.turnState)
					}
					// The handler can strip a continuation from the frame it forwards.
					PreserveOpenAIWSHandshakeClientSource(c, []byte(tc.original))
					reader := openAIWSGetIngressReader(c, conn)
					dialerWithControl := &issue1077NativeRefusalDialer{dialer, func() {
						if tc.cancel != "" {
							// Queue the control at dial time without racing the test client.
							reader.frames <- openAIWSClientRead{messageType: coderws.MessageText, payload: []byte(tc.cancel)}
						}
					}}
					svc.openaiWSPool.setClientDialerForTest(dialerWithControl)
					svc.openaiWSPassthroughDialer = dialerWithControl
					serverErr <- svc.ProxyResponsesWebSocketFromClient(c.Request.Context(), c, conn, account, "sk-fixture", frame, nil)
				}))
				defer server.Close()
				ctx, stop := context.WithTimeout(context.Background(), 3*time.Second)
				defer stop()
				client, _, err := coderws.Dial(ctx, "ws"+strings.TrimPrefix(server.URL, "http"), nil)
				require.NoError(t, err)
				defer client.CloseNow()
				require.NoError(t, client.Write(ctx, coderws.MessageText, []byte(firstFrame)))
				select {
				case err = <-serverErr:
				case <-ctx.Done():
					t.Fatal("timed out waiting for the upstream handshake refusal")
				}
				require.Error(t, err)
				var refusal *UpstreamFailoverError
				require.Equal(t, tc.wantFailover, errors.As(err, &refusal), "%v", err)
				require.Equal(t, tc.wantCanceled, errors.Is(err, errOpenAIWSTurnCanceled), "%v", err)
				if tc.wantFailover {
					require.Equal(t, http.StatusUnauthorized, refusal.StatusCode)
					require.False(t, refusal.RetryableOnSameAccount)
					require.False(t, refusal.ShouldReportAccountScheduleFailure())
				}
				require.EqualValues(t, 1, dialer.calls.Load())
				require.Empty(t, upstreamHTTP.requests)
				upstreamConn.mu.Lock()
				writes := len(upstreamConn.writes)
				upstreamConn.mu.Unlock()
				require.Zero(t, writes)
			})
		}
	}
}
