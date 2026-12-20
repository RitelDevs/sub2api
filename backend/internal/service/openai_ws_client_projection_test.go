package service

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

const wsProjectionInput = `{"type":"response.create","model":"gpt-6.3-astra","tools":[{"type":"function","name":"current","parameters":{"type":"object"}}],"input":[{"role":"user","content":"resume the original task"},{"type":"agent_message","content":[{"type":"input_text","text":"delegated history"},{"type":"encrypted_content","encrypted_content":"opaque-agent"}]},{"type":"function_call","call_id":"old","name":"previous","arguments":"{\"number\":9007199254740993}"},{"type":"function_call_output","call_id":"old","output":"already delivered"}]}`

const wsProjectionSearch = `,{"type":"web_search_call","id":"ws_ref","status":"completed","action":{"type":"search","query":"reference query"},"encrypted_content":"opaque-search"}`

func TestOpenAIWSClientProjection(t *testing.T) {
	for _, test := range []struct {
		name, extra, proof string
		padding            int
		refuse             bool
	}{
		{name: "plain"},
		{name: "search", extra: wsProjectionSearch},
		{name: "large", padding: 9 << 20},
		{name: "long_codex", extra: wsProjectionSearch + `,{"type":"reasoning","encrypted_content":"opaque-reasoning","summary":[{"type":"summary_text","text":"progress"}]},{"type":"custom_tool_call","name":"custom","call_id":"other","input":"exact input"},{"type":"custom_tool_call_output","call_id":"other","output":"custom answer"}`, padding: 24 << 20},
		{name: "unfinished_search", extra: strings.Replace(wsProjectionSearch, "completed", "in_progress", 1), refuse: true},
		{name: "history_declaration", extra: `,{"type":"additional_tools","role":"developer","tools":[{"type":"function","name":"not_current","parameters":{"type":"object"}}]}`, refuse: true},
		{name: "assistant_call", extra: `,{"role":"assistant","content":"done","tool_calls":[{"type":"function","id":"extra","function":{"name":"old","arguments":"{}"}}]}`, refuse: true},
		{name: "part_call", extra: `,{"role":"assistant","content":[{"type":"output_text","text":"done","function_call":{"name":"old","arguments":"{}"}}]}`, refuse: true},
		{name: "agent_part_call", extra: `,{"type":"agent_message","content":[{"type":"input_text","text":"part","function_call":{"name":"old","arguments":"{}"}}],"encrypted_content":"opaque-extra"}`, refuse: true},
		{name: "incomplete_message", extra: `,{"type":"message","role":"assistant","status":"in_progress","content":"pending"}`, refuse: true},
		{name: "incomplete_reasoning", extra: `,{"type":"reasoning","status":"in_progress","summary":[{"type":"summary_text","text":"draft"}]}`, refuse: true},
		{name: "incomplete_agent", extra: `,{"type":"agent_message","status":"failed","content":"draft","encrypted_content":"opaque-agent-2"}`, refuse: true},
		{name: "unknown_search_shape", extra: strings.Replace(wsProjectionSearch, `"query"`, `"unexpected"`, 1), refuse: true},
		{name: "nested_search_cipher", extra: strings.Replace(wsProjectionSearch, `"query"`, `"encrypted_content":"opaque-extra","query"`, 1), refuse: true},
		{name: "orphan_with_reasoning", extra: `,{"type":"reasoning","summary":[]},{"type":"function_call_output","call_id":"orphan","output":"not delivered"}`, refuse: true},
		{name: "discovery", extra: `,{"type":"tool_search_call","call_id":"catalog","arguments":{}},{"type":"tool_search_output","call_id":"catalog","tools":[]}`, refuse: true},
		{name: "conflict_after_missing", extra: `,{"type":"function_call","call_id":"other","name":"second","arguments":"{}"},{"type":"function_call_output","call_id":"other","output":"blocked"}`, proof: "conflict", refuse: true},
		{name: "failed_after_missing", extra: `,{"type":"function_call","call_id":"other","name":"second","arguments":"{}"},{"type":"function_call_output","call_id":"other","output":"blocked"}`, proof: "failed", refuse: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			cfg := &config.Config{}
			cfg.Gateway.OpenAIWS.ClientHistoryRecoveryEnabled = true
			svc := &OpenAIGatewayService{cfg: cfg, settingService: NewSettingService(&codexPolicyMigrationRepoStub{values: map[string]string{SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true"}}, nil)}
			manager, client, _ := issue715WSManager(t, svc, context.Background())
			defer manager.abort()
			SetOpenAIWSRecoveryPrincipal(client, 715, 715)
			input := strings.TrimSuffix(wsProjectionInput, `]}`) + test.extra + `]}`
			body := []byte(strings.Replace(input, "already delivered", "already delivered"+strings.Repeat("x", test.padding), 1))
			parent := manager.ctx
			if test.name == "long_codex" {
				budget := pkghttputil.NewBodyMemoryBudget(384 << 20)
				ctx, release := pkghttputil.WithRequestBodyMemoryBudget(parent, budget)
				defer func() {
					release()
					stats := budget.Snapshot()
					require.Zero(t, stats.UsedBytes)
					require.Zero(t, stats.Rejected)
					require.GreaterOrEqual(t, stats.PeakBytes, int64(len(body))*(1+openAIConversionProcessingCopies))
					t.Logf("payload=%d peak_reserved=%d released=%t", len(body), stats.PeakBytes, stats.UsedBytes == 0)
				}()
				require.NoError(t, pkghttputil.ReserveRequestBodyMemory(ctx, int64(len(body))))
				charged, releaseCharge, err := pkghttputil.WithRequestBodyProcessing(ctx, body, OpenAINativeProcessingCopies)
				require.NoError(t, err)
				defer releaseCharge()
				parent = charged
			}
			ctx := svc.WithOpenAIWSAgentRecovery(parent, client, body, "fixture-session", "gpt-6.3-astra")
			source := openAIAgentRecoveryFromContext(ctx)
			require.NotEmpty(t, source.keys)
			if test.proof != "" {
				svc.agentMessageRecovery.toolProofs = map[string]openAIToolLocalRecord{source.toolKey("other"): {raw: test.proof, until: time.Now().Add(time.Hour)}}
			}
			next, clean, changed, err := svc.PrepareOpenAI409ReadableContinuation(ctx, client, body, "fixture-session", "gpt-6.3-astra")
			if test.refuse {
				require.Error(t, err)
				require.False(t, changed)
				return
			}
			require.NoError(t, err)
			require.True(t, changed)
			require.True(t, HasRecoveredContextPrivacy(next))
			require.True(t, OpenAIWSClientHistoryProjected(next))
			require.True(t, len(clean) > test.padding)
			require.Empty(t, svc.agentMessageRecovery.toolProofs)
			require.Empty(t, openAIAgentRecoveryFromContext(next).toolProofs)
			for _, part := range []string{"delegated history", "unverified data", "already delivered", "9007199254740993"} {
				require.True(t, bytes.Contains(clean, []byte(part)), part)
			}
			require.False(t, bytes.Contains(clean, []byte("opaque-")))
			require.JSONEq(t, gjson.GetBytes(body, "tools").Raw, gjson.GetBytes(clean, "tools").Raw)
			for _, item := range gjson.GetBytes(clean, "input").Array() {
				require.Contains(t, []string{"", "message"}, item.Get("type").String())
			}
			if test.extra != "" {
				require.True(t, bytes.Contains(clean, []byte("reference query")))
			}
		})
	}
}

func TestOpenAIWSClientProjectionFences(t *testing.T) {
	for _, scenario := range []string{"later_turn", "expired_owner_reappears", "pending_reappears", "new_delivery", "budget", "read_limit", "projection_limit", "pointer", "conversation_id", "result_image", "agent_metadata", "unfinished_call", "unverified_discovery", "tamper", "account_resource", "user_change", "group_change", "key_change", "session_change", "wire_extra", "wire_conversation"} {
		t.Run(scenario, func(t *testing.T) {
			cfg := &config.Config{}
			cfg.Gateway.OpenAIWS.ClientHistoryRecoveryEnabled = true
			svc := &OpenAIGatewayService{cfg: cfg, settingService: NewSettingService(&codexPolicyMigrationRepoStub{values: map[string]string{SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true"}}, nil)}
			base, client, account := issue715WSManager(t, svc, t.Context())
			defer base.abort()
			SetOpenAIWSRecoveryPrincipal(client, 715, 715)
			input := wsProjectionInput
			parent := base.ctx
			switch scenario {
			case "account_resource":
				input = strings.Replace(input, `"tools":[`, `"tools":[{"type":"file_search","vector_store_ids":["fixture-bound"]},`, 1)
			case "budget":
				budget := pkghttputil.NewBodyMemoryBudget(pkghttputil.RequestBodyProcessingEstimate([]byte(input), OpenAINativeProcessingCopies))
				ctx, release := pkghttputil.WithRequestBodyMemoryBudget(parent, budget)
				defer release()
				charged, releaseCharge, err := pkghttputil.WithRequestBodyProcessing(ctx, []byte(input), OpenAINativeProcessingCopies)
				require.NoError(t, err)
				defer releaseCharge()
				parent = charged
			case "read_limit":
				cfg.Gateway.OpenAIWS.ClientReadLimitBytes = int64(len(input) - 1)
			case "projection_limit":
				cfg.Gateway.OpenAIWS.ClientReadLimitBytes = int64(len(input) + 1)
			case "conversation_id":
				input = `{"conversation_id":"existing",` + input[1:]
			case "pointer":
				input = `{"previous_response_id":"resp_existing",` + input[1:]
			case "result_image":
				input = strings.Replace(input, `"already delivered"`, `[{"type":"input_image","file_id":"remote"}]`, 1)
			case "agent_metadata":
				input = strings.Replace(input, `"agent_message"`, `"agent_message","author":{"encrypted_content":"opaque-author"}`, 1)
			case "unfinished_call":
				input = strings.Replace(input, `"function_call"`, `"function_call","status":"in_progress"`, 1)
			case "unverified_discovery":
				input = strings.Replace(input, `"function_call"`, `"tool_search_call"`, 1)
				input = strings.Replace(input, `"function_call_output"`, `"tool_search_output"`, 1)
			}
			body := []byte(input)
			ctx := svc.WithOpenAIWSAgentRecovery(parent, client, body, "fixture-session", "gpt-6.3-astra")
			if scenario == "later_turn" {
				_, _, changed, err := svc.RebuildOpenAIWSUnsentTurn(ctx, client, body, "fixture-session", "gpt-6.3-astra")
				require.Error(t, err)
				require.False(t, changed)
				return
			}
			next, clean, changed, err := svc.PrepareOpenAI409ReadableContinuation(ctx, client, body, "fixture-session", "gpt-6.3-astra")
			switch scenario {
			case "expired_owner_reappears", "pending_reappears", "new_delivery", "tamper", "user_change", "group_change", "key_change", "session_change", "wire_extra", "wire_conversation":
				require.NoError(t, err)
				require.True(t, changed)
			default:
				require.Error(t, err)
				if scenario == "budget" {
					require.ErrorIs(t, err, pkghttputil.ErrRequestBodyMemoryBudget)
				}
				require.False(t, changed)
				require.Equal(t, body, clean)
				return
			}
			manager := newOpenAIWSAgentRecovery(svc, next, client)
			defer manager.abort()
			wire, err := manager.prepareReadable(account, clean)
			require.NoError(t, err)
			source := openAIAgentRecoveryFromContext(ctx)
			switch scenario {
			case "user_change":
				SetOpenAIWSRecoveryPrincipal(client, 716, 715)
			case "key_change":
				client.Set("api_key", &APIKey{ID: 716, GroupID: int64Ptr(715)})
				SetOpenAIWSRecoveryPrincipal(client, 715, 716)
			case "group_change":
				client.Set("api_key", &APIKey{ID: 715, GroupID: int64Ptr(716)})
			case "session_change":
				manager.session = "different-session"
			case "wire_extra":
				wire = append([]byte(`{"additional_tools":[{"type":"function","name":"extra"}],`), wire[1:]...)
			case "wire_conversation":
				wire = append([]byte(`{"conversation_id":"existing",`), wire[1:]...)
			case "expired_owner_reappears":
				svc.agentMessageRecovery.bindings = map[[32]byte]openAIAgentRecoveryBinding{source.keys[0]: {accountID: 34, expiresAt: time.Now().Add(time.Minute)}}
			case "pending_reappears":
				require.NoError(t, svc.toolProofReserve(next, source.toolKey("old"), "pending:another-turn"))
			case "tamper":
				wire = bytes.Replace(wire, []byte("already delivered"), []byte("changed"), 1)
			}
			err = manager.beginSocket(account, clean, wire, "wss://native.example/v1/responses", http.Header{"Authorization": {"Bearer fixture"}}, "ctx_pool")
			if scenario != "new_delivery" {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
			const terminal = `{"type":"response.completed","response":{"id":"resp_fresh","status":"completed","output":[{"type":"agent_message","encrypted_content":"new-cipher"},{"type":"function_call","name":"current","call_id":"fresh","arguments":"{}"}]}}`
			require.NoError(t, manager.write([]byte(terminal), func() error { return nil }))
			raw, err := svc.toolProofGet(next, source.toolKey("fresh"))
			require.NoError(t, err)
			require.True(t, gjson.Valid(raw))
			require.Len(t, gjson.Get(raw, "anchors").Map(), 1)
			old, err := svc.toolProofGet(next, source.toolKey("old"))
			require.NoError(t, err)
			require.Empty(t, old)
		})
	}
}

type wsProjectionBatchCache struct {
	GatewayCache
	groups []int
}

func (cache *wsProjectionBatchCache) GetOpenAIToolProvenanceBatch(_ context.Context, keys []string) ([]string, error) {
	cache.groups = append(cache.groups, len(keys))
	return make([]string, len(keys)), nil
}

func TestOpenAIWSClientProjectionBatch(t *testing.T) {
	cache := &wsProjectionBatchCache{}
	svc := &OpenAIGatewayService{cache: cache}
	request := &openAIAgentRecoveryRequest{userID: 715, keyID: 715, session: "fixture", model: "gpt-6.3-astra"}
	var pairs []string
	for index := range 1094 {
		pairs = append(pairs, fmt.Sprintf(`{"type":"function_call","call_id":"id%d","name":"past","arguments":"{}"},{"type":"function_call_output","call_id":"id%d","output":"done"}`, index, index))
	}
	body := []byte(`{"input":[` + strings.Join(pairs, ",") + `]}`)
	projection := &openAIWSClientProjection{}
	require.NoError(t, svc.verifyOpenAIToolHistory(t.Context(), request, body, false, projection))
	require.Len(t, projection.missingTools, 1094)
	require.Len(t, cache.groups, 18)
	require.Equal(t, 6, cache.groups[17])
	request.clientProjection = projection
	require.NoError(t, svc.recheckOpenAIToolProofs(t.Context(), request))
	require.Len(t, cache.groups, 36)
	for index := len(pairs); index < 2049; index++ {
		pairs = append(pairs, fmt.Sprintf(`{"type":"function_call","call_id":"id%d","name":"past","arguments":"{}"},{"type":"function_call_output","call_id":"id%d","output":"done"}`, index, index))
	}
	body = []byte(`{"input":[` + strings.Join(pairs, ",") + `]}`)
	require.Error(t, svc.verifyOpenAIToolHistory(t.Context(), request, body, false, &openAIWSClientProjection{}))
	require.Len(t, cache.groups, 36)
}
