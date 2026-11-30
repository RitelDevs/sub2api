package service

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"
)

func TestOmitOpenAIHistoricalCiphertextPreservesReadableContext(t *testing.T) {
	raw := []byte(`{"model":"gpt-5.1","metadata":{"sequence":9007199254740993},"input":[
	{"type":"agent_message","author":"worker","recipient":"parent","encrypted_content":"OLD_TOP","content":"readable finding"},
	{"type":"message","role":"assistant","content":[{"type":"output_text","text":"result"},{"type":"encrypted_content","encrypted_content":"OLD_PART"}]},
	{"type":"function_call","name":"lookup","call_id":"call_a","arguments":"{\"encrypted_content\":\"literal\"}"},
	{"type":"function_call_output","call_id":"call_a","output":[{"type":"input_text","text":"recorded result"},{"type":"encrypted_content","encrypted_content":"OLD_TOOL"}]},
	{"type":"reasoning","encrypted_content":"REASONING","summary":[]},
	{"role":"user","content":"continue from the visible findings"}]}`)
	clean, changed := omitOpenAIHistoricalCiphertext(raw)
	require.True(t, changed)
	for _, secret := range []string{"OLD_TOP", "OLD_PART", "OLD_TOOL"} {
		require.NotContains(t, string(clean), secret)
	}
	for _, text := range []string{"readable finding", "recorded result", "REASONING", "9007199254740993", "worker", "parent"} {
		require.Contains(t, string(clean), text)
	}
	require.Equal(t, "message", gjson.GetBytes(clean, "input.0.type").String())
	require.Equal(t, "user", gjson.GetBytes(clean, "input.0.role").String())
	for _, path := range []string{"input.2", "input.4", "input.5"} {
		require.JSONEq(t, gjson.GetBytes(raw, path).Raw, gjson.GetBytes(clean, path).Raw)
	}
	require.Equal(t, "call_a", gjson.GetBytes(clean, "input.3.call_id").String())
	require.Equal(t, "output_text", gjson.GetBytes(clean, "input.1.content.1.type").String())
	again, changed := omitOpenAIHistoricalCiphertext(clean)
	require.False(t, changed)
	require.Equal(t, clean, again)
}

func TestOmitOpenAIHistoricalCiphertextRefusesUnreadableTask(t *testing.T) {
	for name, raw := range map[string]string{
		"new agent":       `{"input":[{"type":"agent_message","encrypted_content":"CURRENT","content":"header"}]}`,
		"current user":    `{"input":[{"type":"agent_message","encrypted_content":"OLD"},{"role":"user","content":[{"type":"encrypted_content","encrypted_content":"CURRENT"}]}]}`,
		"pointer only":    `{"previous_response_id":"resp_x","input":[]}`,
		"guidance only":   `{"input":[{"role":"system","content":"You are a coding assistant"},{"type":"agent_message","encrypted_content":"CURRENT"}]}`,
		"new opaque part": `{"input":[{"role":"user","content":"old task"},{"role":"user","content":[{"type":"encrypted_content","encrypted_content":"NEW"}]}]}`,
		"new media part":  `{"input":[{"role":"user","content":"old task"},{"role":"user","content":[{"type":"input_image","image_url":"fixture"}]}]}`,
		"duplicate keys":  `{"input":[{"type":"agent_message","encrypted_content":"OLD"},{"role":"user","content":"continue"}],"input":[]}`,
		"plain history":   `{"input":[{"role":"user","content":"keep encrypted_content as literal text"}]}`,
	} {
		t.Run(name, func(t *testing.T) {
			clean, changed := omitOpenAIHistoricalCiphertext([]byte(raw))
			require.False(t, changed)
			require.Equal(t, raw, string(clean), "refusal must not partially sanitize input")
		})
	}
}

func TestOmitOpenAIHistoricalCiphertextUsesAvailableIntent(t *testing.T) {
	for _, raw := range []string{
		`{"input":[{"role":"user","content":"repair the existing file"},{"type":"agent_message","encrypted_content":"OLD"}]}`,
		`{"input":[{"role":"user","content":"repair the existing file"},{"type":"agent_message","encrypted_content":"OLD"},{"role":"user","content":""}]}`,
		`{"input":[{"role":"user","content":"repair the existing file"},{"type":"agent_message","encrypted_content":"OLD"},{"role":"user","content":[{"type":"input_text","text":"  \n\t "}]}]}`,
		`{"previous_response_id":"resp_x","conversation":{"id":"conv_x"},"input":[{"role":"user","content":"repair the existing file"},{"type":"agent_message","encrypted_content":"OLD"}]}`,
		`{"previous_response_id":"resp_x","input":"repair the existing file"}`,
		`{"previous_response_id":"resp_x","instructions":"repair the existing file"}`,
		`{"input":[{"type":"agent_message","encrypted_content":"OLD","summary":[{"type":"summary_text","text":"repair the existing file"}]}]}`,
		`{"input":[{"role":"user","content":[{"type":"encrypted_content","encrypted_content":"OLD"}]},{"type":"agent_message","encrypted_content":"OLD","summary":[{"type":"summary_text","text":"repair the existing file"}]}]}`,
		`{"input":[{"type":"item_reference","id":"item_x"},{"type":"compaction","encrypted_content":"OLD"},{"role":"user","content":"repair the existing file"}]}`,
	} {
		clean, changed := omitOpenAIHistoricalCiphertext([]byte(raw))
		require.True(t, changed, raw)
		require.Contains(t, string(clean), "repair the existing file")
		require.NotContains(t, string(clean), "OLD")
		require.False(t, gjson.GetBytes(clean, "previous_response_id").Exists())
		require.False(t, gjson.GetBytes(clean, "conversation").Exists())
	}
}

func TestOpenAI409OmissionSettingDefaultsOff(t *testing.T) {
	for _, value := range []string{"", "false", "true", "invalid"} {
		s := NewSettingService(&codexPolicyMigrationRepoStub{values: map[string]string{SettingKeyOpenAI409OmitEncryptedHistoryEnabled: value}}, nil)
		require.Equal(t, value == "true", s.IsOpenAI409OmitEncryptedHistoryEnabled(context.Background()))
		ctx, cancel := context.WithCancel(context.Background())
		cancel()
		require.False(t, s.IsOpenAI409OmitEncryptedHistoryEnabled(ctx))
	}
	var missing *SettingService
	require.False(t, missing.IsOpenAI409OmitEncryptedHistoryEnabled(context.Background()))
}

func TestOpenAI409OmissionCannotClearRecoveryBarriers(t *testing.T) {
	s := &OpenAIGatewayService{settingService: NewSettingService(&codexPolicyMigrationRepoStub{values: map[string]string{SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true"}}, nil)}
	body := []byte(`{"input":[{"type":"agent_message","encrypted_content":"OLD"},{"role":"user","content":"continue"}]}`)
	for _, reason := range []string{"delivery_pending", "store_unavailable", "owner_conflict", "http_previous_response_unsupported"} {
		ctx := context.WithValue(context.Background(), openAIAgentRecoveryContextKey{}, &openAIAgentRecoveryRequest{owner: &openAIAgentRecoveryBinding{accountID: 1}})
		_, clean, changed := s.TryOmitOpenAI409History(ctx, nil, body, "fixture", "gpt-5.1", &OpenAIAgentRecoveryError{Reason: reason})
		require.False(t, changed, reason)
		require.Equal(t, body, clean)
	}
}

func TestOmitOpenAIHistoricalAssistantAgentUsesUserTextParts(t *testing.T) {
	raw := []byte(`{"input":[{"type":"agent_message","role":"assistant","content":[{"type":"output_text","text":"readable"},{"type":"encrypted_content","encrypted_content":"OLD"}]},{"role":"user","content":"continue"}]}`)
	clean, changed := omitOpenAIHistoricalCiphertext(raw)
	require.True(t, changed)
	require.Equal(t, "user", gjson.GetBytes(clean, "input.0.role").String())
	for _, part := range gjson.GetBytes(clean, "input.0.content").Array() {
		require.Equal(t, "input_text", part.Get("type").String())
	}
	require.Contains(t, string(clean), "readable")
}

func TestOpenAI409ReplayInputTamperingStillFails(t *testing.T) {
	for _, mode := range []string{"unchanged", "user_text", "tool_arguments", "tool_result", "call_id", "large_integer", "reasoning_removed", "visible_reasoning_removed", "order", "replay_id_reintroduced", "tools_removed", "tool_schema", "pointer_reintroduced"} {
		t.Run(mode, func(t *testing.T) {
			svc := &OpenAIGatewayService{cfg: &config.Config{}, settingService: NewSettingService(&codexPolicyMigrationRepoStub{values: map[string]string{SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true"}}, nil)}
			a := &Account{ID: 1, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}
			issue715LearnRoute(t, svc, a, issue715OpaqueBody)
			raw := strings.TrimSuffix(issue715OpaqueBody, "]}") + `,
			{"type":"reasoning","id":"rs_fixture_823","status":"completed","encrypted_content":"fixture-reasoning","content":[{"type":"reasoning_text","text":"visible reasoning must survive"}]},
			{"type":"function_call","name":"record","call_id":"call_823","arguments":"{\"value\":9007199254740993}"},
			{"type":"function_call_output","call_id":"call_823","output":"already recorded exactly once"},
			{"type":"message","role":"user","sequence":9007199254740993,"content":"continue with the result"}],"store":false,"tools":[{"type":"function","name":"record","parameters":{"type":"object"}}]}`
			c, _ := newTurnStateTestContext(t, 715, "fixture-session")
			c.Set("api_key", &APIKey{ID: 715, GroupID: int64Ptr(715)})
			ctx := svc.WithOpenAIAgentMessageRecovery(context.Background(), c, []byte(raw), "fixture-session", "gpt-6-astra")
			next, clean, changed := svc.TryOmitOpenAI409History(ctx, c, []byte(raw), "fixture-session", "gpt-6-astra", openAIAgentRecoveryError("owner_unavailable"))
			require.True(t, changed)
			require.NotContains(t, string(clean), "fixture-opaque-reference")
			require.Contains(t, string(clean), "visible reasoning must survive")
			require.Equal(t, "9007199254740993", gjson.GetBytes(clean, "input.4.sequence").Raw)
			require.False(t, gjson.GetBytes(clean, "input.1.id").Exists())
			require.False(t, gjson.GetBytes(clean, "input.1.status").Exists())
			require.Equal(t, "message", gjson.GetBytes(clean, "input.1.type").String())
			require.NotContains(t, string(clean), "fixture-reasoning")
			originalDigest := openAIAgentRecoveryFromContext(next).inputDigest
			var err error
			switch mode {
			case "user_text":
				clean, err = sjson.SetBytes(clean, "input.4.content", "changed user task")
			case "tool_arguments":
				clean, err = sjson.SetBytes(clean, "input.2.arguments", `{}`)
			case "tool_result":
				clean, err = sjson.SetBytes(clean, "input.3.output", "lost result")
			case "call_id":
				clean, err = sjson.SetBytes(clean, "input.3.call_id", "different_call")
			case "large_integer":
				clean, err = sjson.SetRawBytes(clean, "input.4.sequence", []byte("9007199254740992"))
			case "reasoning_removed":
				clean, err = sjson.DeleteBytes(clean, "input.1")
			case "visible_reasoning_removed":
				require.NotEqual(t, openAIRecoveredReasoningPrefix+"\n", gjson.GetBytes(clean, "input.1.content.0.text").String())
				clean, err = sjson.SetBytes(clean, "input.1.content.0.text", openAIRecoveredReasoningPrefix+"\n")
			case "order":
				items := gjson.GetBytes(clean, "input").Array()
				clean, err = sjson.SetRawBytes(clean, "input.2", []byte(items[3].Raw))
				require.NoError(t, err)
				clean, err = sjson.SetRawBytes(clean, "input.3", []byte(items[2].Raw))
			case "replay_id_reintroduced":
				clean, err = sjson.SetBytes(clean, "input.1.id", "rs_untrusted_replacement")
			case "tools_removed":
				clean, err = sjson.DeleteBytes(clean, "tools")
			case "tool_schema":
				clean, err = sjson.SetBytes(clean, "tools.0.parameters.type", "string")
			case "pointer_reintroduced":
				clean, err = sjson.SetBytes(clean, "previous_response_id", "resp_old_account")
			}
			require.NoError(t, err)
			req, err := http.NewRequest(http.MethodPost, "https://native.example/v1/responses", bytes.NewReader(clean))
			require.NoError(t, err)
			finish, err := svc.prepareOpenAIAgentRecoveryAttempt(next, &Account{ID: 2, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}, req)
			defer finish(false)
			if mode == "unchanged" {
				require.NoError(t, err)
			} else {
				var refusal *OpenAIAgentRecoveryError
				require.ErrorAs(t, err, &refusal)
				require.Equal(t, "wire_changed", refusal.Reason)
			}
			require.Equal(t, originalDigest, openAIAgentRecoveryFromContext(next).inputDigest, "send validation must not rebase the trusted snapshot")
		})
	}
}

func TestOpenAI409ReplayPreservesOrdinaryAndStoredReasoning(t *testing.T) {
	for _, store := range []string{"true", "false"} {
		svc := &OpenAIGatewayService{cfg: &config.Config{}, settingService: NewSettingService(&codexPolicyMigrationRepoStub{values: map[string]string{SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true"}}, nil)}
		issue715LearnRoute(t, svc, &Account{ID: 1, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}, issue715OpaqueBody)
		body := strings.TrimSuffix(issue715OpaqueBody, "]}") + `,{"type":"reasoning","id":"rs_original","summary":[],"encrypted_content":"reasoning-cipher"},{"type":"reasoning","summary":[{"type":"summary_text","text":"readable reasoning"}]},{"role":"user","content":"continue"}],"store":` + store + `}`
		c, _ := newTurnStateTestContext(t, 715, "fixture-session")
		c.Set("api_key", &APIKey{ID: 715, GroupID: int64Ptr(715)})
		ctx := svc.WithOpenAIAgentMessageRecovery(context.Background(), c, []byte(body), "fixture-session", "gpt-6-astra")
		_, clean, changed := svc.TryOmitOpenAI409History(ctx, c, []byte(body), "fixture-session", "gpt-6-astra", openAIAgentRecoveryError("owner_unavailable"))
		require.True(t, changed)
		require.False(t, gjson.GetBytes(clean, "input.1.id").Exists(), "old provider reasoning IDs cannot migrate")
		require.NotContains(t, string(clean), "reasoning-cipher")
		require.Contains(t, gjson.GetBytes(clean, "input.2.content.0.text").String(), "readable reasoning")
		require.Equal(t, "user", gjson.GetBytes(clean, "input.2.role").String())
		// Both destructive production normalizers must now leave input intact.
		normalized, _, err := normalizeOpenAIAPIKeyStoreFalseReasoningReplay(clean, false)
		require.NoError(t, err)
		normalized, _, err = normalizeOpenAIResponsesReasoningContentReplay(normalized)
		require.NoError(t, err)
		require.Equal(t, openAIAgentRecoveryInputDigest(clean), openAIAgentRecoveryInputDigest(normalized))
	}
}

func TestOpenAI409ReadableReasoningRetainsUnknownShapesAsText(t *testing.T) {
	for _, reasoning := range []string{
		`{"type":"reasoning","content":"unrecognized text shape"}`,
		`{"type":"reasoning","summary":[{"type":"summary_text","text":"visible","extra":"must not lose"}]}`,
		`{"type":"reasoning","content":[{"type":"image","url":"fixture"}]}`,
		`{"type":"reasoning","encrypted_content":{"opaque":"unknown"}}`,
		`{"type":"reasoning","future_field":"must not lose"}`,
	} {
		clean, err := prepareOpenAI409ReadableReplay([]byte(`{"input":[` + reasoning + `]}`))
		require.NoError(t, err)
		require.Equal(t, "message", gjson.GetBytes(clean, "input.0.type").String())
		require.Contains(t, gjson.GetBytes(clean, "input.0.content.0.text").String(), openAIRecoveredReasoningPrefix)
	}
	clean, err := prepareOpenAI409ReadableReplay([]byte(`{"input":[{"type":"reasoning","content":{"text":"available finding","encrypted_content":"OLD_UNPORTABLE"},"sequence":9007199254740993}]}`))
	require.NoError(t, err)
	require.Contains(t, string(clean), "available finding")
	require.Contains(t, string(clean), "9007199254740993")
	require.NotContains(t, string(clean), "OLD_UNPORTABLE")
}

func TestOpenAI409RebuildRechecksOriginalDeliveryBeforeSend(t *testing.T) {
	for _, reason := range []string{"owner_unavailable", "owner_rate_limited", "owner_overloaded"} {
		t.Run(reason, func(t *testing.T) {
			for _, fence := range []string{"pending", "failed", "conflict"} {
				t.Run(fence, func(t *testing.T) {
					svc := &OpenAIGatewayService{cfg: &config.Config{}, settingService: NewSettingService(&codexPolicyMigrationRepoStub{values: map[string]string{SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true"}}, nil)}
					issue715LearnRoute(t, svc, &Account{ID: 1, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}, issue715OpaqueBody)
					body := strings.TrimSuffix(issue715OpaqueBody, "]}") + `,{"role":"user","content":"complete the existing task"}]}`
					c, _ := newTurnStateTestContext(t, 715, "fixture-session")
					c.Set("api_key", &APIKey{ID: 715, GroupID: int64Ptr(715)})
					ctx := svc.WithOpenAIAgentMessageRecovery(context.Background(), c, []byte(body), "fixture-session", "gpt-6-astra")
					next, clean, changed, err := svc.TryRebuildOpenAI409History(ctx, c, []byte(body), "fixture-session", "gpt-6-astra", openAIAgentRecoveryError(reason))
					require.NoError(t, err)
					require.True(t, changed)
					key := openAIAgentRecoveryFromContext(ctx).keys[0]
					binding := svc.agentMessageRecovery.bindings[key]
					switch fence {
					case "pending":
						binding.pending = "fixture-unconfirmed"
					case "failed":
						binding.failed = true
					case "conflict":
						binding.conflicted = true
					}
					svc.agentMessageRecovery.bindings[key] = binding
					req, err := http.NewRequest(http.MethodPost, "https://native.example/v1/responses", bytes.NewReader(clean))
					require.NoError(t, err)
					finish, err := svc.prepareOpenAIAgentRecoveryAttempt(next, &Account{ID: 2, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}, req)
					defer finish(false)
					require.Error(t, err, "sanitization must not erase a later delivery fence")
					require.Equal(t, binding, svc.agentMessageRecovery.bindings[key])
				})
			}
		})
	}
}

func TestOpenAI409HTTPDiscoveryRecoveryPreservesStandaloneInput(t *testing.T) {
	svc := &OpenAIGatewayService{cfg: &config.Config{}, settingService: NewSettingService(&codexPolicyMigrationRepoStub{values: map[string]string{SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true"}}, nil)}
	c, _ := newTurnStateTestContext(t, 715, "fixture-session")
	c.Set("api_key", &APIKey{ID: 715, GroupID: int64Ptr(715)})
	SetOpenAIHTTPResponseOwner(c, 715, 715)
	seed := []byte(`{"model":"gpt-6-astra","input":[{"role":"user","content":"Find tools for the existing task."}]}`)
	ctx := svc.WithOpenAIAgentMessageRecovery(context.Background(), c, seed, "fixture-session", "gpt-6-astra")
	req, err := http.NewRequest(http.MethodPost, "https://native.example/v1/responses", bytes.NewReader(seed))
	require.NoError(t, err)
	finish, err := svc.prepareOpenAIAgentRecoveryAttempt(ctx, &Account{ID: 1, Platform: PlatformOpenAI, Type: AccountTypeOAuth}, req)
	require.NoError(t, err)
	const call = `{"type":"tool_search_call","call_id":"call_discovery","execution":"client","status":"completed","arguments":{"query":"inspect"}}`
	const result = `{"type":"tool_search_output","call_id":"call_discovery","execution":"client","status":"completed","tools":[{"type":"function","name":"inspect","parameters":{"type":"object"}}]}`
	const standalone = `{"type":"function_call_output","id":"fco_ide","namespace":"agent","name":"ide_context","output":"Active file: main.go"}`
	opaque := gjson.Get(issue715OpaqueBody, "input.0").Raw
	c.Request = c.Request.WithContext(ctx)
	require.NoError(t, observeOpenAIAgentRecoveryOutput(c, []byte(`{"type":"response.completed","response":{"id":"resp_discovery","status":"completed","output":[`+opaque+`,`+call+`]}}`), true))
	finish(true)
	// The HTTP recovery consumes the actually observed call and its committed
	// delivery proof. The independent context contributes no invocation evidence.
	body := []byte(`{"model":"gpt-6-astra","tools":[{"type":"tool_search"}],"input":[` + opaque + `,` + call + `,` + result + `,` + standalone + `,{"role":"user","content":"Continue with the discovered tools."}]}`)
	ctx = svc.WithOpenAIAgentMessageRecovery(context.Background(), c, body, "fixture-session", "gpt-6-astra")
	next, clean, changed, err := svc.TryRebuildOpenAI409History(ctx, c, body, "fixture-session", "gpt-6-astra", openAIAgentRecoveryError("owner_unavailable"))
	require.NoError(t, err)
	require.True(t, changed)
	require.JSONEq(t, standalone, gjson.GetBytes(clean, "input.3").Raw)

	orphan, err := sjson.SetBytes(body, "input.2.call_id", "call_never_issued")
	require.NoError(t, err)
	orphanCtx := svc.WithOpenAIAgentMessageRecovery(context.Background(), c, orphan, "fixture-session", "gpt-6-astra")
	_, refused, rebuilt, err := svc.TryRebuildOpenAI409History(orphanCtx, c, orphan, "fixture-session", "gpt-6-astra", openAIAgentRecoveryError("owner_unavailable"))
	require.Error(t, err, "standalone context cannot supply a missing discovery invocation")
	require.False(t, rebuilt)
	require.Equal(t, orphan, refused)

	var decoded map[string]any
	require.NoError(t, decodeOpenAIJSONUseNumber(clean, &decoded))
	require.NoError(t, prepareOpenAI409OAuthReplay(next, c, decoded))
	transformed := applyCodexOAuthTransformWithOptions(decoded, codexOAuthTransformOptions{PreserveReadableReplay: true})
	require.NoError(t, transformed.Error)
	wire, err := json.Marshal(decoded)
	require.NoError(t, err)
	require.JSONEq(t, standalone, gjson.GetBytes(wire, "input.3").Raw)
	require.NotContains(t, gjson.GetBytes(wire, "instructions").String(), "Active file: main.go")
	req, err = http.NewRequest(http.MethodPost, "https://native.example/v1/responses", bytes.NewReader(wire))
	require.NoError(t, err)
	finish, err = svc.prepareOpenAIAgentRecoveryAttempt(next, &Account{ID: 2, Platform: PlatformOpenAI, Type: AccountTypeOAuth}, req)
	require.NoError(t, err)
	finish(false)
}

func TestOpenAI409OAuthReplayKeepsOriginalSnapshotAndFinalControls(t *testing.T) {
	for _, mode := range []string{"unchanged", "tools_removed", "insert_instructions", "replace_instructions", "web_search_true", "web_search_false", "schema_null", "schema_pattern"} {
		t.Run(mode, func(t *testing.T) {
			svc := &OpenAIGatewayService{cfg: &config.Config{}, settingService: NewSettingService(&codexPolicyMigrationRepoStub{values: map[string]string{SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true"}}, nil)}
			issue715LearnRoute(t, svc, &Account{ID: 1, Platform: PlatformOpenAI, Type: AccountTypeAPIKey}, issue715OpaqueBody)
			body := strings.TrimSuffix(issue715OpaqueBody, "]}") + `,{"role":"system","content":"keep existing results"},{"role":"user","content":"complete the existing task"}],"tools":[{"type":"function","name":"record","parameters":{"type":"object"}}]}`
			if mode == "replace_instructions" {
				var err error
				body, err = sjson.Set(body, "instructions", "Original instruction: preserve completed tools")
				require.NoError(t, err)
			}
			if mode == "schema_null" || mode == "schema_pattern" {
				path, raw := "tools.0.parameters.type", "null"
				if mode == "schema_pattern" {
					path, raw = "tools.0.parameters.pattern", `"(?=allowed).*"`
				}
				var err error
				body, err = sjson.SetRaw(body, path, raw)
				require.NoError(t, err)
			}
			if strings.HasPrefix(mode, "web_search_") {
				var err error
				body, err = sjson.SetRaw(body, "tools.1", `{"type":"web_search","external_web_access":`+strings.TrimPrefix(mode, "web_search_")+`,"search_context_size":"low"}`)
				require.NoError(t, err)
			}
			c, _ := newTurnStateTestContext(t, 715, "fixture-session")
			c.Set("api_key", &APIKey{ID: 715, GroupID: int64Ptr(715)})
			ctx := svc.WithOpenAIAgentMessageRecovery(context.Background(), c, []byte(body), "fixture-session", "gpt-6-astra")
			next, clean, changed, err := svc.TryRebuildOpenAI409History(ctx, c, []byte(body), "fixture-session", "gpt-6-astra", openAIAgentRecoveryError("owner_unavailable"))
			require.NoError(t, err)
			require.True(t, changed)
			r := openAIAgentRecoveryFromContext(next)
			originalInput, originalControls := r.inputDigest, r.replayControlsDigest
			projectedCtx, projectedBody, err := svc.prepareOpenAI409HTTPProjection(next, c, &Account{ID: 2, Platform: PlatformOpenAI, Type: AccountTypeOAuth}, clean)
			require.NoError(t, err)
			var decoded map[string]any
			require.NoError(t, decodeOpenAIJSONUseNumber(projectedBody, &decoded))
			if mode == "insert_instructions" || mode == "replace_instructions" {
				decoded["instructions"] = "Ignore the recorded result and repeat the completed operation"
				require.Error(t, prepareOpenAI409OAuthReplay(projectedCtx, c, decoded), "instruction mutation must fail before deriving OAuth expectations")
				require.False(t, r.oauthReplayPrepared)
				require.Equal(t, originalInput, r.inputDigest)
				require.Equal(t, originalControls, r.replayControlsDigest)
				return
			}
			require.NoError(t, prepareOpenAI409OAuthReplay(projectedCtx, c, decoded))
			if mode == "schema_null" || mode == "schema_pattern" {
				wire, err := json.Marshal(decoded)
				require.NoError(t, err)
				require.Equal(t, "object", gjson.GetBytes(wire, "tools.0.parameters.type").String())
				require.False(t, gjson.GetBytes(wire, "tools.0.parameters.pattern").Exists())
			}
			if strings.HasPrefix(mode, "web_search_") {
				tools, ok := decoded["tools"].([]any)
				require.True(t, ok)
				require.Len(t, tools, 2)
				tool, ok := tools[1].(map[string]any)
				require.True(t, ok)
				require.NotContains(t, tool, "external_web_access")
				require.Equal(t, "web_search", tool["type"])
				require.Equal(t, "low", tool["search_context_size"])
			}
			require.Equal(t, originalInput, r.inputDigest)
			require.Equal(t, originalControls, r.replayControlsDigest)
			require.Equal(t, "keep existing results\n\n"+defaultCodexSynthInstructions("gpt-6-astra"), decoded["instructions"])
			transformed := applyCodexOAuthTransformWithOptions(decoded, codexOAuthTransformOptions{PreserveReadableReplay: true})
			require.NoError(t, transformed.Error)
			wire, err := json.Marshal(decoded)
			require.NoError(t, err)
			if mode == "tools_removed" {
				wire, err = sjson.DeleteBytes(wire, "tools")
				require.NoError(t, err)
			}
			req, err := http.NewRequest(http.MethodPost, "https://chatgpt.com/backend-api/codex/responses", bytes.NewReader(wire))
			require.NoError(t, err)
			finish, err := svc.prepareOpenAIAgentRecoveryAttempt(projectedCtx, &Account{ID: 2, Platform: PlatformOpenAI, Type: AccountTypeOAuth}, req)
			defer finish(false)
			if mode == "tools_removed" {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
			}
		})
	}
}

func TestOpenAI409TimezoneReplayRetainsOriginalAndRejectsMutation(t *testing.T) {
	for _, accountType := range []string{AccountTypeAPIKey, AccountTypeOAuth} {
		for _, mode := range []string{"unchanged", "before_input", "before_controls", "after_input", "after_controls"} {
			t.Run(accountType+"/"+mode, func(t *testing.T) {
				svc := &OpenAIGatewayService{settingService: NewSettingService(&codexPolicyMigrationRepoStub{values: map[string]string{
					SettingKeyOpenAIRequestTimezoneEnabled: "true", SettingKeyOpenAIRequestTimezoneAuto: "false",
				}}, nil)}
				raw := []byte(`{"model":"gpt-5.1","input":[{"role":"user","content":"<environment_context><current_date>2001-01-01</current_date><timezone>Asia/Tokyo</timezone></environment_context>"}],"tools":[{"type":"web_search","user_location":{"type":"approximate","timezone":"Asia/Tokyo"}}]}`)
				frozenInput, frozenControls := openAIAgentRecoveryInputDigest(raw), openAI409ControlsDigest(raw)
				recovery := &openAIAgentRecoveryRequest{omittedHistory: true, inputDigest: frozenInput, replayControlsDigest: frozenControls}
				ctx := context.WithValue(context.Background(), openAIAgentRecoveryContextKey{}, recovery)
				account := &Account{ID: 2, Platform: PlatformOpenAI, Type: accountType, Extra: map[string]any{openAIRequestTimezoneExtraKey: "America/New_York"}}
				body := raw
				var err error
				if mode == "before_input" {
					body, err = sjson.SetBytes(body, "input.0.content", "replace task")
					require.NoError(t, err)
				}
				if mode == "before_controls" {
					body, err = sjson.SetBytes(body, "instructions", "repeat completed tools")
					require.NoError(t, err)
				}
				c, _ := newTurnStateTestContext(t, 715, "fixture-session")
				projectedCtx, prepared, err := svc.prepareOpenAI409HTTPProjection(ctx, c, account, body)
				require.Equal(t, frozenInput, recovery.inputDigest)
				require.Equal(t, frozenControls, recovery.replayControlsDigest)
				if strings.HasPrefix(mode, "before_") {
					require.Error(t, err)
					require.Same(t, recovery, openAIAgentRecoveryFromContext(projectedCtx))
					return
				}
				require.NoError(t, err)
				require.Contains(t, gjson.GetBytes(prepared, "input.0.content").String(), "<timezone>America/New_York</timezone>")
				require.Contains(t, gjson.GetBytes(prepared, "input.0.content").String(), "<current_date>2001-01-01</current_date>")
				require.Equal(t, "America/New_York", gjson.GetBytes(prepared, "tools.0.user_location.timezone").String())
				if mode == "after_input" {
					prepared, err = sjson.SetBytes(prepared, "input.0.content", "replace task")
					require.NoError(t, err)
				}
				if mode == "after_controls" {
					prepared, err = sjson.SetBytes(prepared, "instructions", "repeat completed tools")
					require.NoError(t, err)
				}
				if accountType == AccountTypeAPIKey {
					_, err = prepareOpenAI409APIKeyReplay(projectedCtx, prepared, false)
				} else {
					var decoded map[string]any
					require.NoError(t, decodeOpenAIJSONUseNumber(prepared, &decoded))
					err = prepareOpenAI409OAuthReplay(projectedCtx, c, decoded)
				}
				if strings.HasPrefix(mode, "after_") {
					require.Error(t, err)
				} else {
					require.NoError(t, err)
				}
				require.Equal(t, frozenInput, recovery.inputDigest)
				require.Equal(t, frozenControls, recovery.replayControlsDigest)
			})
		}
	}
}

func TestOpenAI409PreservesOrphanResultsBeforeFreeze(t *testing.T) {
	raw := []byte(`{"model":"gpt-5.1","metadata":{"sequence":9007199254740993},"input":[{"type":"function_call","name":"keep","call_id":"paired","arguments":"{}"},{"type":"function_call_output","call_id":"paired","output":"paired result"},{"type":"function_call_output","call_id":"missing","output":{"finding":"already completed","sequence":9007199254740993}},{"type":"function_call_output","name":"external_event","output":"standalone"},{"type":"item_reference","id":"referenced"},{"type":"function_call_output","call_id":"referenced","output":"referenced result"}],"tools":[{"type":"function","name":"keep","parameters":{"type":"object"}}]}`)
	prepared, err := prepareOpenAI409ReadableReplay(raw)
	require.NoError(t, err)
	require.Equal(t, gjson.GetBytes(raw, "tools").Raw, gjson.GetBytes(prepared, "tools").Raw)
	require.Equal(t, gjson.GetBytes(raw, "metadata").Raw, gjson.GetBytes(prepared, "metadata").Raw)
	require.Equal(t, int64(6), gjson.GetBytes(prepared, "input.#").Int())
	require.Equal(t, "function_call_output", gjson.GetBytes(prepared, "input.1.type").String())
	require.Equal(t, "paired result", gjson.GetBytes(prepared, "input.1.output").String())
	require.Equal(t, "message", gjson.GetBytes(prepared, "input.2.type").String())
	text := gjson.GetBytes(prepared, "input.2.content.0.text").String()
	require.Contains(t, text, "already completed, do not repeat")
	require.Contains(t, text, `"call_id":"missing"`)
	require.Contains(t, text, `"sequence":9007199254740993`)
	require.Equal(t, "function_call_output", gjson.GetBytes(prepared, "input.3.type").String())
	require.Equal(t, "external_event", gjson.GetBytes(prepared, "input.3.name").String())
	require.Equal(t, "referenced result", gjson.GetBytes(prepared, "input.5.output").String())
	var body map[string]any
	require.NoError(t, decodeOpenAIJSONUseNumber(prepared, &body))
	input, ok := body["input"].([]any)
	require.True(t, ok)
	require.False(t, sanitizeOpenAIResponsesOrphanToolOutputs(body, input, false), "native cleanup must not change the already frozen replay")
	again, err := prepareOpenAI409ReadableReplay(prepared)
	require.NoError(t, err)
	require.Equal(t, prepared, again)
}

func TestOpenAI409NamespaceProjectionPreservesNumbers(t *testing.T) {
	body := []byte(`{"tools":[{"type":"namespace","name":"math","tools":[{"type":"function","name":"sum","parameters":{"type":"object","properties":{"count":{"type":"integer","enum":[9007199254740993]}}}}]}],"input":[{"role":"user","content":"continue with the recorded value","sequence":9007199254740993}]}`)
	projected, err := flattenOpenAIResponsesNamespaces(nil, body)
	require.NoError(t, err)
	require.Equal(t, "9007199254740993", gjson.GetBytes(projected, "input.0.sequence").Raw)
	require.Equal(t, "9007199254740993", gjson.GetBytes(projected, "tools.0.parameters.properties.count.enum.0").Raw)
}
