package handler

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestOpenAIWSRecoveryWriteBoundary(t *testing.T) {
	for _, test := range []struct {
		name, reason string
		unsent       []bool
		wantPhase    string
	}{
		{"initial_conflict", "owner_conflict", nil, "before_dispatch"},
		{"unsent_delta", "continuation_history_missing", []bool{true}, "before_upstream_write"},
		{"forwarding", "owner_conflict", []bool{false}, ""},
		{"earlier_attempt_unknown", "owner_conflict", []bool{false, true}, ""},
		{"rejected_after_rebuild", "owner_conflict", []bool{true, false}, ""},
		{"initial_unsupported_history", "readable_history_unsupported", nil, "before_dispatch"},
		{"unsent_unsupported_history", "readable_history_unsupported", []bool{true}, "before_upstream_write"},
		{"forwarded_unsupported_history", "readable_history_unsupported", []bool{false}, ""},
		{"initial_missing_intent", "readable_intent_missing", nil, "before_dispatch"},
		{"unsent_missing_intent", "readable_intent_missing", []bool{true}, "before_upstream_write"},
		{"unknown_attempt_missing_intent", "readable_intent_missing", []bool{false, true}, ""},
		{"unrelated_status", "owner_rate_limited", nil, ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			recovery := &service.OpenAIAgentRecoveryError{Reason: test.reason}
			server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
				conn, err := coderws.Accept(writer, request, nil)
				if err != nil {
					t.Error(err)
					return
				}
				defer conn.CloseNow()
				ctx, _ := gin.CreateTestContext(writer)
				ctx.Request = request
				boundary := openAIWSRecoveryBoundary{request: ctx, phase: "before_dispatch"}
				for _, unsent := range test.unsent {
					boundary.observeAttempt(unsent)
				}
				(&OpenAIGatewayHandler{}).handleOpenAIWSAgentRecoveryError(request.Context(), conn, recovery, boundary)
			}))
			t.Cleanup(server.Close)
			conn := dialOpenAIWSUserSlotTestClient(t, "ws"+strings.TrimPrefix(server.URL, "http"))
			event, err := readOpenAIWSUserSlotTestEvent(conn)
			require.NoError(t, err)
			require.EqualValues(t, recovery.HTTPStatus(), gjson.GetBytes(event, "status").Int())
			require.Equal(t, recovery.ClientCode(), gjson.GetBytes(event, "error.code").String())
			require.False(t, gjson.GetBytes(event, "safe_to_retry_without_replay").Exists())
			require.False(t, gjson.GetBytes(event, "subreason").Exists())
			if test.wantPhase == "" {
				require.False(t, gjson.GetBytes(event, "phase").Exists())
				require.False(t, gjson.GetBytes(event, "request_written").Exists())
				return
			}
			require.Equal(t, test.wantPhase, gjson.GetBytes(event, "phase").String())
			require.Equal(t, gjson.False, gjson.GetBytes(event, "request_written").Type)
		})
	}
}
