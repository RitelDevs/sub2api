//go:build unit

package service

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestOpenAIWSFirstDialPortability(t *testing.T) {
	const call = `{"type":"function_call","name":"lookup","call_id":"call_fixture","arguments":"{}"}`
	const output = `{"type":"function_call_output","call_id":"call_fixture","output":"done"}`
	for _, tc := range []struct {
		name, fields string
		want         openAIWSPortability
	}{
		{"plain", `"input":"hello"`, openAIWSQuotaPortable},
		{"function", `"input":"hi","tools":[{"type":"function","name":"lookup","parameters":{"type":"object"}}]`, openAIWSQuotaPortable},
		{"cli_prefill", `"type":"response.create","generate":false,"input":[]`, openAIWSFirstDialPortable},
		{"full_text", `"input":[{"role":"user","content":"one"},{"role":"assistant","content":[{"type":"output_text","text":"two"}]},{"role":"user","content":"three"}]`, openAIWSFirstDialPortable},
		{"tool_pair", `"input":[` + call + `,` + output + `]`, openAIWSFirstDialPortable},
		{"gateway_image_tool", `"input":"draw","tools":[{"type":"function","name":"lookup"},{"type":"image_generation","output_format":"png"}],"tool_choice":"auto"`, openAIWSFirstDialPortable},
		{"inline_image", `"input":[{"role":"user","content":[{"type":"input_image","image_url":"data:image/png;base64,aGVsbG8="}]}]`, openAIWSFirstDialPortable},
		{"unpaired_call", `"input":[` + call + `]`, openAIWSAccountBound},
		{"orphan", `"input":[` + output + `]`, openAIWSAccountBound},
		{"duplicate", `"input":[` + call + `,` + call + `,` + output + `]`, openAIWSAccountBound},
		{"incomplete", `"input":[` + call + `,{"type":"function_call_output","call_id":"call_fixture","output":"done","status":"in_progress"}]`, openAIWSAccountBound},
		{"remote_image", `"input":[{"role":"user","content":[{"type":"input_image","image_url":"https://private.example/file"}]}]`, openAIWSAccountBound},
		{"private_tool", `"input":"draw","tools":[{"type":"image_generation","input_image_mask":{"file_id":"file_private"}}]`, openAIWSAccountBound},
		{"persisted_item", `"input":[{"type":"item_reference","id":"item_private"}]`, openAIWSAccountBound},
		{"encrypted", `"input":[{"type":"reasoning","encrypted_content":"secret"}]`, openAIWSAccountBound},
		{"continuation", `"input":"hi","generate":false,"previous_response_id":"resp_private"`, openAIWSAccountBound},
		{"ambiguous", `"input":"hi","generate":false,"input":[]`, openAIWSAccountBound},
		{"malformed_warmup", `"input":[],"generate":"false"`, openAIWSAccountBound},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.Equal(t, tc.want, openAIWSPayloadPortability([]byte(`{"model":"gpt-5.1",`+tc.fields+`}`)))
		})
	}
}

func TestOpenAIWSHandshakeResponseBoundaries(t *testing.T) {
	const plain = `"input":"hello"`
	const history = `"input":[{"role":"user","content":"one"},{"role":"assistant","content":"two"},{"role":"user","content":"three"}]`
	for _, mode := range []string{"https", OpenAIWSIngressModeCtxPool, OpenAIWSIngressModePassthrough} {
		for _, tc := range []struct {
			name, fields, body string
			allow              bool
		}{
			{"history_bare", history, "Unauthorized", true},
			{"bare_http_reason", plain, "401 Unauthorized", true},
			{"bare_aiohttp_reason", history, "401: Unauthorized", true},
			{"qualified_provider_denial", plain, "401: Unauthorized by policy", false},
			{"history_expired", history, `{"error":{"code":"token_expired","type":"authentication_error"}}`, true},
			{"legacy_unattributed", plain, `{"error":{"type":"authentication_error"}}`, true},
			{"relay_policy", plain, `{"error":{"type":"authentication_error","message":"blocked"}}`, false},
			{"relay_metadata", plain, `{"error":{"type":"authentication_error"},"detail":{"code":"suspended"}}`, false},
			{"duplicate_relay", plain, `{"error":{"type":"authentication_error","type":"authentication_error"}}`, false},
			{"history_ambiguous", history, `{"error":{"type":"authentication_error"}}`, false},
			{"policy", plain, `{"error":{"code":"content_policy_violation"}}`, false},
			{"unknown_structured", plain, `{"error":{"code":"relay_rejected"}}`, false},
			{"contradictory", plain, `{"error":{"code":"token_expired","type":"insufficient_scope"}}`, false},
			{"conflicting_status", plain, `{"status":403,"error":{"code":"invalid_token"}}`, false},
			{"entitlement", plain, `{"error":{"code":"insufficient_scope"}}`, false},
			{"workspace", plain, `{"error":{"code":"workspace_suspended"}}`, false},
			{"workspace_history", history, `{"error":{"code":"workspace_suspended"}}`, false},
			{"revoked", plain, `{"error":{"code":"token_revoked"}}`, false},
		} {
			t.Run(mode+"/"+tc.name, func(t *testing.T) {
				ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				defer cancel()
				conn := &openAIWSCaptureConn{}
				dialer := &wsSSETestDialer{conn: conn, status: 401, err: &openAIWSHandshakeError{Body: []byte(tc.body), Err: errors.New("fixture refused upgrade")}}
				fallback := &httpUpstreamRecorder{}
				s := wsSSETestService(t, dialer, fallback)
				account := wsSSETestAccount()
				c, _ := gin.CreateTestContext(httptest.NewRecorder())
				c.Request = httptest.NewRequestWithContext(ctx, http.MethodPost, "/v1/responses", nil)
				body := []byte(`{"model":"gpt-5.1","stream":true,` + tc.fields + `}`)
				var err error
				if mode == "https" {
					SetOpenAIClientTransport(c, OpenAIClientTransportHTTP)
					PreserveOpenAIWSHandshakeClientSource(c, body)
					_, err = s.Forward(c.Request.Context(), c, account, body)
				} else {
					s.cfg.Gateway.OpenAIWS.ModeRouterV2Enabled = true
					s.openaiWSPassthroughDialer = dialer
					account.Extra["openai_oauth_responses_websockets_v2_mode"] = mode
					frame := append([]byte(`{"type":"response.create",`), body[1:]...)
					PreserveOpenAIWSHandshakeClientSource(c, frame)
					err = runBoundWSHandshake(t, c, s, account, frame)
				}
				require.Error(t, err)
				var rejection *UpstreamFailoverError
				require.Equal(t, tc.allow, errors.As(err, &rejection) && rejection.ShouldRetryNextAccount(), "%v", err)
				if tc.name == "workspace" || tc.name == "workspace_history" {
					require.NotNil(t, rejection)
					require.Equal(t, OpenAIUpstreamAccessStateReason, rejection.Reason)
				}
				require.EqualValues(t, 1, dialer.calls.Load())
				require.Empty(t, fallback.requests)
				conn.mu.Lock()
				defer conn.mu.Unlock()
				require.Empty(t, conn.writes)
			})
		}
	}
}

func TestOpenAIWSFirstDialHistoryCannotReplayQuota(t *testing.T) {
	frame := []byte(`{"type":"error","status_code":429,"error":{"type":"usage_limit_reached"}}`)
	conn := &openAIWSCaptureConn{events: [][]byte{frame}}
	dialer := &wsSSETestDialer{conn: conn}
	fallback := &httpUpstreamRecorder{}
	s := wsSSETestService(t, dialer, fallback)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
	SetOpenAIClientTransport(c, OpenAIClientTransportHTTP)
	history := []byte(`{"model":"gpt-5.1","stream":true,"input":[{"role":"assistant","content":"prior"},{"role":"user","content":"next"}]}`)
	PreserveOpenAIWSHandshakeClientSource(c, history)
	_, err := s.Forward(c.Request.Context(), c, wsSSETestAccount(), history)
	require.Error(t, err)
	var retry *UpstreamFailoverError
	require.False(t, errors.As(err, &retry))
	require.EqualValues(t, 1, dialer.calls.Load())
	require.Empty(t, fallback.requests)
	conn.mu.Lock()
	defer conn.mu.Unlock()
	require.Len(t, conn.writes, 1)
}

func TestOpenAIWSFirstDialBoundRefreshKeepsOwner(t *testing.T) {
	account := wsSSETestAccount()
	owner := &openAIAgentRecoveryBinding{accountID: account.ID}
	request := &openAIAgentRecoveryRequest{previousResponseID: "resp_fixture", owner: owner}
	ctx := context.WithValue(context.Background(), openAIAgentRecoveryContextKey{}, request)
	blocked := &atomic.Bool{}
	ctx = context.WithValue(ctx, openAIWSAgentRecoveryRetryKey{}, blocked)
	require.False(t, OpenAIWSAgentRecoveryCanRetry(ctx))
	require.True(t, openAIWSCanRefreshUnsentHandshake(ctx, account))
	require.False(t, openAIWSCanRefreshUnsentHandshake(ctx, &Account{ID: account.ID + 1}))
	blocked.Store(true)
	require.False(t, openAIWSCanRefreshUnsentHandshake(ctx, account))
	blocked.Store(false)
	owner.pending = "unconfirmed-delivery"
	require.False(t, openAIWSCanRefreshUnsentHandshake(ctx, account))
}
