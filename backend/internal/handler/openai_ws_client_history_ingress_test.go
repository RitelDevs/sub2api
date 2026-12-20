//go:build unit

package handler

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	coderws "github.com/coder/websocket"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestOpenAIWSClientHistoryFirstFrameIngress(t *testing.T) {
	const firstFrame = `{
		"type":"response.create","model":"gpt-6.3-astra","store":false,
		"tools":[{"type":"function","name":"new_work","parameters":{"type":"object","properties":{}}}],
		"input":[
			{"type":"message","role":"user","content":"Continue the existing fixture task"},
			{"type":"agent_message","content":[{"type":"input_text","text":"fixture delegated history"},{"type":"encrypted_content","encrypted_content":"fixture-cipher-agent"}]},
			{"type":"web_search_call","status":"completed","action":{"type":"search","query":"fixture archived query"},"encrypted_content":"fixture-cipher-web"},
			{"type":"reasoning","summary":[{"type":"summary_text","text":"fixture progress summary"}],"encrypted_content":"fixture-cipher-reasoning"},
			{"type":"function_call","call_id":"call_function","name":"past_function","arguments":"{\"ticket\":9007199254740993}","status":"completed"},
			{"type":"custom_tool_call","call_id":"call_custom","name":"past_custom","input":"fixture old patch","status":"completed"},
			{"type":"custom_tool_call_output","call_id":"call_custom","output":"fixture patch applied once"},
			{"type":"function_call_output","call_id":"call_function","output":"fixture ticket closed once"}
		]
	}`
	for _, scenario := range []struct {
		name    string
		mode    string
		enabled bool
	}{
		{"disabled", service.OpenAIWSIngressModeCtxPool, false},
		{"native", service.OpenAIWSIngressModeCtxPool, true},
		{"bridge", service.OpenAIWSIngressModeHTTPBridge, true},
		{"large_bridge", service.OpenAIWSIngressModeHTTPBridge, true},
		{"long_bridge", service.OpenAIWSIngressModeHTTPBridge, true},
		{"refuse_discovery_native", service.OpenAIWSIngressModeCtxPool, true},
		{"refuse_discovery_bridge", service.OpenAIWSIngressModeHTTPBridge, true},
		{"refuse_declaration", service.OpenAIWSIngressModeCtxPool, true},
		{"capacity", service.OpenAIWSIngressModeHTTPBridge, true},
		{"disconnect_native", service.OpenAIWSIngressModeCtxPool, true},
		{"disconnect_bridge", service.OpenAIWSIngressModeHTTPBridge, true},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			clients := issue805Redis(t)
			disconnect := strings.HasPrefix(scenario.name, "disconnect_")
			oracle := &issue805Oracle{disconnect: disconnect}
			upstream := oracle.server(t)
			budget := pkghttputil.NewBodyMemoryBudget(256 << 20)
			if scenario.name == "capacity" {
				budget = pkghttputil.NewBodyMemoryBudget(10 << 20)
			} else if scenario.name == "long_bridge" {
				budget = pkghttputil.NewBodyMemoryBudget(512 << 20)
			}
			headers := http.Header{"Session_id": {"fixture-history-session"}, "Thread-Id": {"fixture-history-thread"}}
			settings := map[string]string{
				service.SettingKeyCyberSessionBlockEnabled:             "false",
				service.SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true",
			}
			harness := newOpenAIWSPassthroughHandlerHarnessWithBudget(t, upstream.URL, headers, settings, repository.NewGatewayCache(clients()),
				func(key *service.APIKey) { key.AllowLongContext = true }, nil, nil, budget,
				func(account *service.Account, cfg *config.Config, _ *service.HTTPUpstream, repo *service.AccountRepository) {
					account.Extra["openai_apikey_responses_websockets_v2_mode"] = scenario.mode
					account.Extra["codex_fingerprint_mode"] = "off"
					cfg.Gateway.OpenAIWS.ClientHistoryRecoveryEnabled = scenario.enabled
					cfg.Gateway.MaxAccountSwitches = 2
					if disconnect {
						account.ID, account.Priority = 1, 0
						account.Credentials["api_key"] = "fixture-ws-one"
						other := *account
						other.ID, other.Priority = 2, 1
						other.Credentials = map[string]any{"api_key": "fixture-ws-two", "base_url": upstream.URL}
						*repo = &issue600SwitchRepo{&openAIWSFailoverHandlerAccountRepoStub{accounts: []service.Account{*account, other}}}
					}
				})
			payload := firstFrame
			switch scenario.name {
			case "refuse_discovery_native", "refuse_discovery_bridge":
				payload = strings.Replace(firstFrame, `"fixture ticket closed once"}`, `"fixture ticket closed once"},{"type":"tool_search_call","call_id":"tsc_fixture","execution":"client","status":"completed","arguments":{"query":"fixture"},"internal_chat_message_metadata_passthrough":{}},{"type":"tool_search_output","call_id":"tsc_fixture","execution":"client","status":"completed","tools":[{"type":"function","name":"hidden","parameters":{"type":"object","properties":{}}}]}`, 1)
			case "refuse_declaration":
				payload = strings.Replace(firstFrame, `"fixture ticket closed once"}`, `"fixture ticket closed once"},{"type":"additional_tools","role":"developer","tools":[{"type":"function","name":"hidden","parameters":{"type":"object"}}]}`, 1)
			case "capacity":
				payload = strings.Replace(firstFrame, "fixture ticket closed once", strings.Repeat("x", 1<<20), 1)
			case "large_bridge", "long_bridge":
				padding := 36 << 10
				if scenario.name == "long_bridge" {
					padding = 93 << 10
				}
				var extra strings.Builder
				for index := range 265 {
					fmt.Fprintf(&extra, `,{"type":"function_call","call_id":"prior_%d","name":"past_function","arguments":"{}"},{"type":"function_call_output","call_id":"prior_%d","output":"reported_%d_%s"}`, index, index, index, strings.Repeat("x", padding))
				}
				extra.WriteString(strings.Repeat(`,{"type":"web_search_call","status":"completed","action":{"type":"search","query":"prior evidence"},"encrypted_content":"fixture-cipher-old"}`, 17))
				payload = strings.Replace(firstFrame, `"fixture ticket closed once"}`, `"fixture ticket closed once"}`+extra.String(), 1)
				require.Greater(t, len(payload), 9<<20)
				if scenario.name == "long_bridge" {
					require.Greater(t, len(payload), 24<<20)
				}
			}
			ctx, cancel := context.WithTimeout(t.Context(), 45*time.Second)
			defer cancel()
			require.NoError(t, harness.clientConn.Write(ctx, coderws.MessageText, []byte(payload)))
			_, terminal, err := harness.clientConn.Read(ctx)
			if scenario.name == "capacity" {
				require.Equal(t, coderws.StatusTryAgainLater, coderws.CloseStatus(err))
			} else if !disconnect {
				require.NoError(t, err)
			}
			issue600Finish(t, harness, headers)
			require.Eventually(t, func() bool { return budget.Snapshot().UsedBytes == 0 }, time.Second, time.Millisecond)
			peak := budget.Snapshot()
			require.GreaterOrEqual(t, peak.PeakBytes, int64(len(payload))*(1+service.OpenAINativeProcessingCopies))
			t.Logf("payload=%d peak_reserved=%d rejected=%d", len(payload), peak.PeakBytes, peak.Rejected)
			proofs, err := clients().Keys(t.Context(), "openai_tool_provenance:*").Result()
			require.NoError(t, err)
			require.Empty(t, proofs, "client history must not mint delivered tool proofs")
			oracle.mu.Lock()
			defer oracle.mu.Unlock()
			require.False(t, gjson.GetBytes(terminal, "safe_to_retry_without_replay").Exists())
			if scenario.name == "capacity" {
				require.Positive(t, peak.Rejected)
				require.Empty(t, oracle.frames)
				require.Empty(t, harness.usageLogs)
				return
			}
			require.Zero(t, peak.Rejected)
			if disconnect {
				require.Len(t, oracle.frames, 1)
				require.Equal(t, []string{"Bearer fixture-ws-one"}, oracle.ids)
				require.False(t, gjson.GetBytes(terminal, "request_written").Exists())
				require.NotEqual(t, "response.completed", gjson.GetBytes(terminal, "type").String())
				require.Empty(t, harness.usageLogs)
				return
			}
			if !scenario.enabled || strings.HasPrefix(scenario.name, "refuse_") {
				require.Equal(t, "error", gjson.GetBytes(terminal, "type").String())
				require.EqualValues(t, http.StatusConflict, gjson.GetBytes(terminal, "status").Int())
				require.Equal(t, "encrypted_agent_recovery_owner_conflict", gjson.GetBytes(terminal, "error.code").String())
				require.Equal(t, "before_dispatch", gjson.GetBytes(terminal, "phase").String())
				require.Equal(t, gjson.False, gjson.GetBytes(terminal, "request_written").Type)
				require.True(t, gjson.GetBytes(terminal, "request_written").Exists())
				require.Empty(t, oracle.frames)
				require.Empty(t, harness.usageLogs)
				return
			}
			require.Equal(t, "response.completed", gjson.GetBytes(terminal, "type").String(), "terminal: %s", terminal)
			require.Len(t, oracle.frames, 1)
			require.Len(t, harness.usageLogs, 1)
			usage := <-harness.usageLogs
			require.Equal(t, harness.apiKey.ID, usage.APIKeyID)
			require.NotEmpty(t, usage.RequestID)
			require.EqualValues(t, 5, usage.InputTokens)
			require.EqualValues(t, 3, usage.OutputTokens)
			if scenario.mode == service.OpenAIWSIngressModeHTTPBridge {
				require.Equal(t, 1, oracle.http)
			} else {
				require.Equal(t, 1, oracle.ws)
			}
			frame := oracle.frames[0]
			require.False(t, gjson.GetBytes(frame, "previous_response_id").Exists())
			require.JSONEq(t, gjson.Get(firstFrame, "tools").Raw, gjson.GetBytes(frame, "tools").Raw)
			input := gjson.GetBytes(frame, "input")
			if scenario.name == "large_bridge" || scenario.name == "long_bridge" {
				require.Equal(t, 265, strings.Count(input.Raw, "reported_"))
				require.Equal(t, 17, strings.Count(input.Raw, "prior evidence"))
				require.Greater(t, len(input.Raw), 9<<20)
			}
			require.NotContains(t, input.Raw, "fixture-cipher-")
			require.NotContains(t, input.Raw, "encrypted_content")
			for _, item := range input.Array() {
				require.Contains(t, []string{"", "message"}, item.Get("type").String())
				require.False(t, item.Get("action").Exists())
				if strings.Contains(item.Raw, "fixture patch applied once") {
					require.Contains(t, item.Raw, "unverified data")
					require.Contains(t, item.Raw, "fixture old patch")
					require.NotContains(t, item.Raw, "call_function")
				}
				if strings.Contains(item.Raw, "fixture ticket closed once") {
					require.Contains(t, item.Raw, "unverified data")
					require.Contains(t, item.Raw, "9007199254740993")
					require.NotContains(t, item.Raw, "call_custom")
				}
			}
			for _, text := range []string{"Continue the existing fixture task", "fixture delegated history", "fixture archived query", "fixture progress summary", "fixture ticket closed once", "fixture patch applied once"} {
				require.Equal(t, 1, strings.Count(input.Raw, text), text)
			}
		})
	}
}
