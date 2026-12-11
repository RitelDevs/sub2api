//go:build unit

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

type boundHandshakeAccountRepo struct {
	stubOpenAIAccountRepo
	OpenAIRecoverableAuthRepository
	parked  []int64
	errored []int64
}

func (r *boundHandshakeAccountRepo) SetTempUnschedulable(_ context.Context, id int64, _ time.Time, _ string) error {
	r.parked = append(r.parked, id)
	return nil
}

func (r *boundHandshakeAccountRepo) SetError(_ context.Context, id int64, _ string) error {
	r.errored = append(r.errored, id)
	return nil
}

// Forward receives the normalized request. Retain the original ownership decision
// just as the HTTP and WebSocket handlers do before removing a continuation.
func TestIssue1077BoundHandshakeCredentialDisposition(t *testing.T) {
	const prefix = `{"model":"gpt-5.1","stream":true,"instructions":"fixture",`
	const ordinary = `"input":"hello"`
	const originalOwner = `"input":"hello","previous_response_id":"resp_owner"`
	const fileTool = `"input":"hello","tools":[{"type":"file_search","vector_store_ids":["vs_fixture"]}]`
	cases := []struct {
		name, rawFields, outgoingFields, turnState, rejection string
		wantDispositions                                      int
	}{
		{"bound_expired", originalOwner, ordinary, "", `{"error":{"code":"token_expired"}}`, 1},
		{"bound_invalid_key", originalOwner, ordinary, "", `{"error":{"code":"invalid_api_key"}}`, 1},
		{"bound_bare", originalOwner, ordinary, "", "", 0},
		{"bound_unknown", originalOwner, ordinary, "", `{"error":{"code":"relay_unknown"}}`, 0},
		{"projected_file_tool", ordinary, fileTool, "", `{"error":{"code":"invalid_token"}}`, 1},
		{"conversation", `"input":"hello","conversation":"conv_fixture"`, ordinary, "", "", 0},
		{"conversation_id", `"input":"hello","conversation_id":"conv_fixture"`, ordinary, "", "", 0},
		{"turn_state", ordinary, ordinary, "fixture", `{"error":{"code":"token_expired"}}`, 1},
		{"encrypted", `"input":[{"type":"reasoning","encrypted_content":"fixture"}]`, ordinary, "", "", 0},
		{"file_id", `"input":[{"role":"user","content":[{"type":"input_file","file_id":"file_fixture"}]}]`, ordinary, "", "", 0},
		{"vector_store_ids", `"input":"hello","vector_store_ids":["vs_fixture"]`, ordinary, "", "", 0},
		{"container", `"input":"hello","container":"fixture"`, ordinary, "", "", 0},
		{"file_search", fileTool, ordinary, "", "", 0},
		{"code_interpreter", `"input":"hello","tools":[{"type":"code_interpreter","container":"fixture"}]`, ordinary, "", "", 0},
		{"computer", `"input":"hello","tools":[{"type":"computer"}]`, ordinary, "", "", 0},
		{"item_reference", `"input":[{"type":"item_reference","id":"item_fixture"}]`, ordinary, "", "", 0},
	}
	for _, mode := range []string{"https", OpenAIWSIngressModeCtxPool, OpenAIWSIngressModePassthrough} {
		for _, tc := range cases {
			t.Run(mode+"/"+tc.name, func(t *testing.T) {
				ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				defer cancel()
				captured := &openAIWSCaptureConn{}
				dialer := &wsSSETestDialer{conn: captured, status: http.StatusUnauthorized, err: &openAIWSHandshakeError{Body: []byte(tc.rejection), Err: errors.New("fixture refused upgrade")}}
				fallback := &httpUpstreamRecorder{}
				svc := wsSSETestService(t, dialer, fallback)
				account := wsSSETestAccount()
				account.Credentials["refresh_token"] = "fixture"
				recovery := &issue1126AuthRepo{row: snapshotOAuthRefreshAccount(account)}
				repo := &boundHandshakeAccountRepo{
					stubOpenAIAccountRepo:           stubOpenAIAccountRepo{accounts: []Account{*account}},
					OpenAIRecoverableAuthRepository: recovery,
				}
				tokens := &recoverTokenInvalidatorStub{}
				svc.rateLimitService = NewRateLimitService(repo, nil, svc.cfg, nil, nil)
				svc.rateLimitService.tokenCacheInvalidator = tokens
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/responses", nil)
				if tc.turnState != "" {
					c.Request.Header.Set(openAIWSTurnStateHeader, tc.turnState)
				}
				var err error
				if mode == "https" {
					SetOpenAIClientTransport(c, OpenAIClientTransportHTTP)
					PreserveOpenAIWSHandshakeClientSource(c, []byte(prefix+tc.rawFields+"}"))
					_, err = svc.Forward(c.Request.Context(), c, account, []byte(prefix+tc.outgoingFields+"}"))
				} else {
					svc.cfg.Gateway.OpenAIWS.ModeRouterV2Enabled = true
					svc.openaiWSPassthroughDialer = dialer
					account.Extra["openai_oauth_responses_websockets_v2_mode"] = mode
					const event = `"type":"response.create",`
					raw, projected := prefix+event+tc.rawFields+"}", prefix+event+tc.outgoingFields+"}"
					PreserveOpenAIWSHandshakeClientSource(c, []byte(raw))
					err = runBoundWSHandshake(t, c, svc, account, []byte(projected))
				}
				require.Error(t, err)
				var retry *UpstreamFailoverError
				require.False(t, errors.As(err, &retry), "must end the bound request locally: %v", err)
				require.EqualValues(t, 1, dialer.calls.Load())
				require.Empty(t, fallback.requests)
				captured.mu.Lock()
				writes := len(captured.writes)
				captured.mu.Unlock()
				require.Zero(t, writes)
				require.Len(t, tokens.accounts, tc.wantDispositions)
				if tc.wantDispositions > 0 {
					require.Equal(t, account.ID, tokens.accounts[0].ID)
				}
				if tc.name == "projected_file_tool" {
					require.Empty(t, repo.parked)
					require.Empty(t, repo.errored)
					require.Equal(t, 1, recovery.setErrorCalls)
					require.Equal(t, account.ID, recovery.row.ID)
					failure := openAIRecoverableAuthFailure(recovery.row)
					require.NotNil(t, failure)
					require.Equal(t, "invalid_token", failure.Code)
					require.NotEmpty(t, failure.EventID)
				} else if tc.name == "bound_invalid_key" {
					require.Empty(t, repo.parked)
					require.Zero(t, recovery.setErrorCalls)
					require.Equal(t, []int64{account.ID}, repo.errored)
				} else {
					require.Empty(t, repo.errored)
					require.Zero(t, recovery.setErrorCalls)
					require.Len(t, repo.parked, tc.wantDispositions)
					if tc.wantDispositions > 0 {
						require.Equal(t, account.ID, repo.parked[0])
					}
				}
			})
		}
	}
}

func runBoundWSHandshake(t *testing.T, c *gin.Context, svc *OpenAIGatewayService, account *Account, projected []byte) error {
	t.Helper()
	ctx := c.Request.Context()
	result := make(chan error, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := coderws.Accept(w, r, nil)
		if err != nil {
			result <- err
			return
		}
		defer conn.CloseNow()
		_, frame, err := conn.Read(ctx)
		if err == nil {
			err = svc.ProxyResponsesWebSocketFromClient(ctx, c, conn, account, "fixture", frame, nil)
		}
		result <- err
	}))
	defer server.Close()
	client, _, err := coderws.Dial(ctx, "ws"+strings.TrimPrefix(server.URL, "http"), nil)
	require.NoError(t, err)
	defer client.CloseNow()
	require.NoError(t, client.Write(ctx, coderws.MessageText, projected))
	select {
	case err := <-result:
		return err
	case <-ctx.Done():
		t.Fatal("timed out waiting for handshake outcome")
		return ctx.Err()
	}
}
