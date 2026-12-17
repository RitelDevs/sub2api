//go:build unit

package service

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
)

func TestOpenAIRitel409DiscoveryMetadataAndRecoveryNoBrick(t *testing.T) {
	newSvcAndCtx := func(t *testing.T) (*OpenAIGatewayService, *gin.Context) {
		t.Helper()
		svc := &OpenAIGatewayService{
			cfg: &config.Config{},
			settingService: NewSettingService(&contentModerationTestSettingRepo{values: map[string]string{
				SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true",
			}}, nil),
		}
		c, _ := newTurnStateTestContext(t, 715, "codex-discovery-meta")
		SetOpenAIHTTPResponseOwner(c, 1, 715)
		return svc, c
	}

	const callWithMeta = `{"type":"tool_search_call","id":"tsc_live1","call_id":"call_live_search","execution":"client","status":"completed","arguments":{"query":"inspect"},"internal_chat_message_metadata_passthrough":{"turn_id":"turn_1"}}`
	const resultWithMeta = `{"type":"tool_search_output","id":"tso_live1","call_id":"call_live_search","execution":"client","status":"completed","tools":[{"type":"namespace","name":"fixture","tools":[{"type":"function","name":"inspect","parameters":{"type":"object"}}]}],"internal_chat_message_metadata_passthrough":{"turn_id":"turn_1","create_time":1797539124.5}}`
	opaque := gjson.Get(issue715OpaqueBody, "input.0").Raw

	t.Run("real_codex_metadata_records_proof_and_rebuilds_cleanly", func(t *testing.T) {
		svc, c := newSvcAndCtx(t)

		seed := []byte(`{"model":"gpt-6.3-astra","input":[{"role":"user","content":"find tools"}]}`)
		ctx := svc.WithOpenAIAgentMessageRecovery(context.Background(), c, seed, "sess-live-1", "gpt-6.3-astra")
		req, err := http.NewRequest(http.MethodPost, "https://native.example/v1/responses", bytes.NewReader(seed))
		require.NoError(t, err)
		finish, err := svc.prepareOpenAIAgentRecoveryAttempt(ctx, &Account{ID: 412, Platform: PlatformOpenAI, Type: AccountTypeOAuth}, req)
		require.NoError(t, err)
		c.Request = c.Request.WithContext(ctx)
		require.NoError(t, observeOpenAIAgentRecoveryOutput(c, []byte(`{"type":"response.completed","response":{"id":"resp_meta_1","status":"completed","output":[`+opaque+`,`+callWithMeta+`]}}`), true))
		finish(true)

		body := []byte(`{"model":"gpt-6.3-astra","tools":[{"type":"tool_search"}],"input":[` + opaque + `,` + callWithMeta + `,` + resultWithMeta + `,{"role":"user","content":"continue"}]}`)
		ctx = svc.WithOpenAIAgentMessageRecovery(context.Background(), c, body, "sess-live-1", "gpt-6.3-astra")
		next, clean, changed, err := svc.TryRebuildOpenAI409History(ctx, c, body, "sess-live-1", "gpt-6.3-astra", openAIAgentRecoveryError("owner_unavailable"))
		require.NoError(t, err)
		require.True(t, changed)

		// Also verify OAuth replay projection strips internal_chat_message_metadata_passthrough cleanly.
		var decoded map[string]any
		require.NoError(t, decodeOpenAIJSONUseNumber(clean, &decoded))
		require.NoError(t, prepareOpenAI409OAuthReplay(next, c, decoded))
		transformed := applyCodexOAuthTransformWithOptions(decoded, codexOAuthTransformOptions{PreserveReadableReplay: true})
		require.NoError(t, transformed.Error)
		wire, err := json.Marshal(decoded)
		require.NoError(t, err)
		require.NotContains(t, string(wire), "internal_chat_message_metadata_passthrough")
	})

	t.Run("http_sse_missing_or_prefix_failed_proof_recovers_without_409_brick", func(t *testing.T) {
		for _, mode := range []string{"missing_ttl", "prefix_failed"} {
			t.Run(mode, func(t *testing.T) {
				svc, c := newSvcAndCtx(t)
				body := []byte(`{"model":"gpt-6.3-astra","tools":[{"type":"tool_search"}],"input":[` + opaque + `,` + callWithMeta + `,` + resultWithMeta + `,{"role":"user","content":"continue after restart"}]}`)
				ctx := svc.WithOpenAIAgentMessageRecovery(context.Background(), c, body, "sess-live-2", "gpt-6.3-astra")
				if mode == "prefix_failed" {
					r := openAIAgentRecoveryFromContext(ctx)
					key := r.toolKey("call_live_search")
					require.NoError(t, svc.toolProofReserve(context.Background(), key, "pending:old"))
					svc.toolProofFinish(context.Background(), key, "pending:old", "", false)
				}
				_, clean, changed, err := svc.TryRebuildOpenAI409History(ctx, c, body, "sess-live-2", "gpt-6.3-astra", openAIAgentRecoveryError("owner_unavailable"))
				require.NoError(t, err)
				require.True(t, changed)
				require.Contains(t, string(clean), `"call_live_search"`)
			})
		}
	})

	t.Run("negative_controls_still_refuse_forged_fields_or_unpaired_calls", func(t *testing.T) {
		svc, c := newSvcAndCtx(t)
		body := []byte(`{"model":"gpt-6.3-astra","tools":[{"type":"tool_search"}],"input":[` + opaque + `,` + callWithMeta + `,` + resultWithMeta + `,{"role":"user","content":"continue"}]}`)

		// 1. Unknown/forged top-level field on tool_search_call still refused.
		forgedCall, err := sjson.SetBytes(body, "input.1.future_route", "untrusted")
		require.NoError(t, err)
		ctx := svc.WithOpenAIAgentMessageRecovery(context.Background(), c, forgedCall, "sess-neg", "gpt-6.3-astra")
		_, _, _, err = svc.TryRebuildOpenAI409History(ctx, c, forgedCall, "sess-neg", "gpt-6.3-astra", openAIAgentRecoveryError("owner_unavailable"))
		var refusal *OpenAIAgentRecoveryError
		require.True(t, errors.As(err, &refusal))
		require.Equal(t, "encrypted_agent_recovery_owner_conflict", refusal.ClientCode())

		// 2. Unpaired tool_search_output still refused.
		unpaired, err := sjson.SetBytes(body, "input.2.call_id", "call_never_issued")
		require.NoError(t, err)
		ctx = svc.WithOpenAIAgentMessageRecovery(context.Background(), c, unpaired, "sess-neg", "gpt-6.3-astra")
		_, _, _, err = svc.TryRebuildOpenAI409History(ctx, c, unpaired, "sess-neg", "gpt-6.3-astra", openAIAgentRecoveryError("owner_unavailable"))
		require.Error(t, err)
	})
}
