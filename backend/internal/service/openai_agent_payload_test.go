package service

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

const agentPayloadHeader = `Message Type: NEW_TASK\nTask name: /root/review\nSender: /root\nPayload:\n`
const agentPayloadOnly = `{"type":"agent_message","content":[{"type":"input_text","text":"` + agentPayloadHeader + `"},{"type":"encrypted_content","encrypted_content":"opaque-fixture"}]}`

func TestOpenAIAgentPayloadOmission(t *testing.T) {
	const oldTask = `{"role":"user","content":"Earlier unrelated user request"},`
	const message = `{"type":"agent_message","content":"Message Type: MESSAGE\r\nPayload:\r\n  ","encrypted_content":"opaque-fixture"}`
	for _, sample := range []struct {
		name, items string
	}{
		{"assignment", agentPayloadOnly},
		{"old_user", oldTask + agentPayloadOnly},
		{"reply", oldTask + message},
		{"message_only", message},
		{"summary_not_payload", oldTask + strings.Replace(message, `"content":`, `"summary":"separate summary","content":`, 1)},
		{"metadata_tail", oldTask + agentPayloadOnly + `,{"type":"reasoning","summary":[]},{"type":"additional_tools","role":"developer","tools":[]},{"role":"user","content":"  "}`},
		{"environment_tail", oldTask + agentPayloadOnly + `,{"type":"message","role":"user","content":[{"type":"input_text","text":"<environment_context>\n<cwd>/fixture</cwd>\n</environment_context>"}]}`},
		{"commentary_tail", oldTask + agentPayloadOnly + `,{"type":"message","role":"assistant","phase":"commentary","content":"Checking the task"}`},
		{"incomplete_tail", oldTask + agentPayloadOnly + `,{"type":"message","role":"assistant","status":"incomplete","content":[{"type":"output_text","text":"Partial response"}]}`},
		{"failed_tail", oldTask + message + `,{"type":"message","role":"assistant","status":"failed","content":"Partial response"}`},
		{"split_header", oldTask + strings.Replace(agentPayloadOnly, `Sender:`, `"},{"type":"input_text","text":"Sender:`, 1)},
		{"marker", oldTask + strings.Replace(message, `Payload:\r\n`, `Payload:\r\n`+openAIHistoricalCiphertextOmitted, 1)},
		{"opaque_before_suffix", oldTask + strings.TrimSuffix(agentPayloadOnly, `]}`) + `,{"type":"input_text","text":"then reply"}]}`},
		{"two_inbox_items", oldTask + message + `,` + strings.Replace(agentPayloadOnly, `Payload:\n`, `Payload:\nA different message`, 1)},
	} {
		t.Run(sample.name, func(t *testing.T) {
			body := []byte(fmt.Sprintf(`{"model":"gpt-6.3-astra","instructions":"General instructions","input":[%s]}`, sample.items))
			original := append([]byte(nil), body...)
			clean, changed := omitOpenAIHistoricalCiphertext(body)
			require.False(t, changed)
			require.Equal(t, original, clean)
			clean, changed = discardOpenAIProviderHistory(body)
			require.False(t, changed)
			require.Equal(t, original, clean)
			clean, changed, _ = inspectOpenAI400HistoryOmission(body, true)
			require.False(t, changed)
			require.Equal(t, original, clean)
			require.Nil(t, openAIReadableShadowCandidate(body))
			_, ready := openAIWSPlainItems(body)
			require.False(t, ready)
			cfg := &config.Config{}
			cfg.Gateway.OpenAIWS.LossyHistoryRestartEnabled = true
			cfg.Gateway.OpenAIWS.ClientHistoryRecoveryEnabled = true
			svc := &OpenAIGatewayService{cfg: cfg, settingService: NewSettingService(&codexPolicyMigrationRepoStub{values: map[string]string{SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true"}}, nil)}
			client, _ := newTurnStateTestContext(t, 715, "fixture-session")
			client.Set("api_key", &APIKey{ID: 715, GroupID: int64Ptr(715)})
			SetOpenAIHTTPResponseOwner(client, 715, 715)
			ctx := svc.WithOpenAIAgentMessageRecovery(t.Context(), client, body, "fixture-session", "gpt-6.3-astra")
			_, result, rebuilt, err := svc.PrepareOpenAI409ReadableContinuation(ctx, client, body, "fixture-session", "gpt-6.3-astra")
			var refusal *OpenAIAgentRecoveryError
			require.ErrorAs(t, err, &refusal)
			require.Equal(t, http.StatusUnprocessableEntity, refusal.HTTPStatus())
			require.Equal(t, "agent_payload_unreadable", refusal.InternalSubreason())
			require.NotContains(t, refusal.ClientMessage(), "opaque-fixture")
			require.False(t, rebuilt)
			require.Equal(t, original, result)
			require.Equal(t, original, body)
		})
	}
}

func TestOpenAIAgentPayloadAssistantBoundary(t *testing.T) {
	const prior = `{"role":"user","content":"old request"},`
	const done = `{"type":"message","role":"assistant","status":"completed","content":[{"type":"output_text","text":"done"}]}`
	const partial = `{"type":"message","role":"assistant","status":"incomplete","content":"partial"}`
	const current = `{"role":"user","content":"new request"}`
	readable := strings.Replace(agentPayloadOnly, `Payload:\n`, `Payload:\nactual payload`, 1)
	for _, test := range []struct {
		name, items string
		unreadable  bool
		active      bool
	}{
		{"previous_complete", done + `,` + agentPayloadOnly + `,` + partial, true, false},
		{"later_complete", agentPayloadOnly + `,` + partial + `,` + done, false, false},
		{"previous_turn", agentPayloadOnly + `,` + done + `,` + partial, false, false},
		{"new_user", agentPayloadOnly + `,` + partial + `,` + current, false, false},
		{"new_user_before_partial", agentPayloadOnly + `,` + current + `,` + partial, false, false},
		{"later_envelope", agentPayloadOnly + `,` + done + `,` + agentPayloadOnly + `,` + partial, true, false},
		{"readable_current", readable + `,` + partial, false, true},
		{"readable_after_previous", agentPayloadOnly + `,` + done + `,` + readable + `,` + partial, false, true},
		{"same_turn_unreadable", agentPayloadOnly + `,` + partial + `,` + readable, true, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			body := []byte(`{"input":[` + prior + test.items + `]}`)
			turn := openAICurrentAgentTurn(gjson.GetBytes(body, "input").Array())
			require.Equal(t, test.unreadable, turn.unreadable)
			require.Equal(t, test.active, len(turn.readable) > 0)
			clean, changed := omitOpenAIHistoricalCiphertext(body)
			require.Equal(t, !test.unreadable, changed)
			if test.unreadable {
				require.Equal(t, body, clean)
			} else {
				require.NotContains(t, string(clean), "opaque-fixture")
				require.Equal(t, test.active, strings.Contains(string(clean), "Agent collaboration message:"))
			}
		})
	}
}

func TestOpenAIAgentPayloadReadable(t *testing.T) {
	for name, items := range map[string]string{
		"body_same_part":  strings.Replace(agentPayloadOnly, `Payload:\n`, `Payload:\nactual payload`, 1),
		"body_next_part":  strings.Replace(agentPayloadOnly, `},{"type":"encrypted_content"`, `},{"type":"input_text","text":"actual payload"},{"type":"encrypted_content"`, 1),
		"body_plaintext":  `{"type":"agent_message","encrypted_content":"opaque-fixture"},{"type":"agent_message","content":"Message Type: MESSAGE\nPayload:\nactual payload"}`,
		"past_assignment": agentPayloadOnly + `,{"type":"message","role":"assistant","content":"done"},{"role":"user","content":"actual payload"}`,
		"user_quotation":  `{"type":"agent_message","encrypted_content":"opaque-fixture"},{"role":"user","content":"` + agentPayloadHeader + `actual payload"}`,
	} {
		t.Run(name, func(t *testing.T) {
			body := []byte(`{"input":[` + items + `]}`)
			clean, changed := omitOpenAIHistoricalCiphertext(body)
			require.True(t, changed)
			require.Equal(t, 1, strings.Count(string(clean), "actual payload"))
			require.NotContains(t, string(clean), "opaque-fixture")
			if name == "body_plaintext" {
				require.Contains(t, gjson.GetBytes(clean, "input.1.content.0.text").String(), "Agent collaboration message:")
			} else if strings.HasPrefix(name, "body_") {
				require.Equal(t, "user", gjson.GetBytes(clean, "input.0.role").String())
				require.NotContains(t, string(clean), "not a new instruction")
			}
			if name == "past_assignment" || name == "body_same_part" {
				parts, ready := openAIWSPlainItems(body)
				require.True(t, ready)
				require.NotContains(t, string(parts[0]), "opaque-fixture")
				require.JSONEq(t, gjson.GetBytes(clean, "input.0").Raw, string(parts[0]))
			}
		})
	}
}

func TestOpenAIAgentPayloadUserBoundary(t *testing.T) {
	readable := strings.Replace(agentPayloadOnly, `Payload:\n`, `Payload:\nactual payload`, 1)
	for name, content := range map[string]string{
		"ciphertext": `[{"type":"encrypted_content","encrypted_content":"other-task"}]`,
		"media":      `[{"type":"input_image","image_url":"fixture"}]`,
	} {
		t.Run(name, func(t *testing.T) {
			body := []byte(`{"input":[` + readable + `,{"role":"user","content":` + content + `}]}`)
			require.False(t, openAI409HasReadableIntent(body))
			clean, changed := omitOpenAIHistoricalCiphertext(body)
			require.False(t, changed)
			require.Equal(t, body, clean)
			require.Nil(t, openAIReadableShadowCandidate(body))
		})
	}
	body := []byte(`{"input":[{"role":"user","content":"prior request"},` + readable + `]}`)
	shadow := openAIReadableShadowCandidate(body)
	require.NotNil(t, shadow)
	require.Equal(t, "user", gjson.GetBytes(shadow.Input, "1.role").String())
	require.Contains(t, string(shadow.Input), "actual payload")
	require.NotContains(t, string(shadow.Input), "opaque-fixture")
}
