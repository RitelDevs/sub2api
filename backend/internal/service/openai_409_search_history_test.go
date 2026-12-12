//go:build unit

package service

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestOpenAI409OAuthSearchHistoryForward(t *testing.T) {
	const functions = `[{"type":"function","name":"other","parameters":{"type":"object"}},{"type":"function","name":"lookup","parameters":{"type":"object"}}]`
	const forced = `{"type":"function","name":"lookup"}`
	const completed = `{"type":"web_search_call","id":"ws_fixture","status":"completed","action":{"type":"search","query":"recorded query"}}`
	const missingPattern = `{"type":"web_search_call","id":"ws_fixture","status":"completed","action":{"type":"find_in_page","url":"https://source.invalid/doc"}}`
	const blankPattern = `{"type":"web_search_call","status":"completed","action":{"type":"find_in_page","pattern":" \t "}}`
	const extended = `{"type":"web_search_call","status":"completed","action":{"type":"search","query":"test"},"agent":{"agent_name":"fixture"}}`
	const findWithoutURL = `{"type":"web_search_call","status":"completed","action":{"type":"find_in_page","pattern":"needle"}}`
	const openWithoutURL = `{"type":"web_search_call","status":"completed","action":{"type":"open_page"}}`
	for _, sample := range []struct {
		name, search, choice                 string
		lite, topLevel, ordinary, keepNative bool
	}{
		{name: "forced_lite", search: completed, choice: forced, lite: true},
		{name: "forced_http", search: completed, choice: forced},
		{name: "forced_lite_top_level", search: completed, choice: forced, lite: true, topLevel: true},
		{name: "forced_lite_no_search", choice: forced, lite: true},
		{name: "forced_lite_no_rebuild", search: completed, choice: forced, lite: true, ordinary: true},
		{name: "auto_lite", search: completed, choice: `"auto"`, lite: true},
		{name: "required_lite", search: completed, choice: `"required"`, lite: true},
		{name: "allowed_lite", search: completed, choice: `{"type":"allowed_tools","mode":"auto","tools":[{"type":"function","name":"lookup"}]}`, lite: true},
		{name: "missing_pattern", search: missingPattern, choice: `"auto"`, topLevel: true, keepNative: true},
		{name: "blank_pattern", search: blankPattern, choice: forced, lite: true, keepNative: true},
		{name: "agent_metadata", search: extended, choice: `"auto"`, topLevel: true, keepNative: true},
		{name: "find_without_url", search: findWithoutURL, choice: forced},
		{name: "open_without_url", search: openWithoutURL, choice: forced},
	} {
		t.Run(sample.name, func(t *testing.T) {
			setup := newAstraOAuthSetup(t, false)
			setup.c.Set("api_key", &APIKey{ID: 715, AllowLongContext: true})
			setup.c.Request.Header.Set("session_id", "fixture-session")
			if sample.lite {
				setup.c.Request.Header.Set(responsesLiteHeader, "true")
			}
			setup.svc.settingService = NewSettingService(&contentModerationTestSettingRepo{values: map[string]string{
				SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true",
			}}, setup.svc.cfg)
			setup.upstream.resp = &http.Response{
				StatusCode: http.StatusOK,
				Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
				Body:       io.NopCloser(strings.NewReader(codexCompletedSSE(`{"id":"resp_fixture","status":"completed","model":"gpt-6.3-astra","output":[],"usage":{"input_tokens":1,"output_tokens":1,"total_tokens":2}}`))),
			}
			input := []string{`{"type":"agent_message","encrypted_content":"fixture-opaque"}`}
			tools := functions
			if !sample.topLevel {
				tools = `[]`
				input = append(input, `{"type":"additional_tools","role":"developer","tools":`+functions+`}`)
			}
			if sample.search != "" {
				input = append(input, sample.search)
			}
			input = append(input, `{"type":"message","role":"user","content":"continue"}`)
			body := []byte(fmt.Sprintf(`{"model":"gpt-6.3-astra","stream":true,"store":false,"instructions":"Use existing results.","input":[%s],"tools":%s,"tool_choice":%s,"parallel_tool_calls":false}`, strings.Join(input, ","), tools, sample.choice))
			ctx := setup.svc.WithOpenAIAgentMessageRecovery(context.Background(), setup.c, body, "fixture-session", "gpt-6.3-astra")
			if !sample.ordinary {
				rebuilt, clean, changed, err := setup.svc.PrepareOpenAI409ReadableContinuation(ctx, setup.c, body, "fixture-session", "gpt-6.3-astra")
				require.NoError(t, err)
				require.True(t, changed)
				ctx, body = rebuilt, clean
			}
			setup.c.Request = setup.c.Request.WithContext(ctx)
			_, err := setup.svc.Forward(ctx, setup.c, setup.account, body)
			require.NoError(t, err)
			require.NotNil(t, setup.upstream.lastReq)
			wire := setup.upstream.lastBody
			require.JSONEq(t, sample.choice, gjson.GetBytes(wire, "tool_choice").Raw)
			if sample.ordinary {
				return
			}
			require.JSONEq(t, tools, gjson.GetBytes(wire, "tools").Raw)
			if !sample.topLevel {
				require.JSONEq(t, functions, gjson.GetBytes(wire, `input.#(type=="additional_tools").tools`).Raw)
			}
			native := gjson.GetBytes(wire, `input.#(type=="web_search_call")`)
			if sample.keepNative {
				require.JSONEq(t, sample.search, native.Raw)
				require.NotContains(t, string(wire), "Historical web search")
			} else if sample.search != "" {
				require.False(t, native.Exists())
				require.Contains(t, string(wire), "Historical web search")
			}
		})
	}
}

func TestNormalizeCodexToolChoiceAdditionalFunctionName(t *testing.T) {
	for _, sample := range []struct{ name, itemType, toolType, toolName string }{
		{"different_function", "additional_tools", "function", "other"},
		{"same_name_custom", "additional_tools", "custom", "lookup"},
		{"not_a_declaration", "tool_search_output", "function", "lookup"},
	} {
		t.Run(sample.name, func(t *testing.T) {
			body := map[string]any{
				"tool_choice": map[string]any{"type": "function", "name": "lookup"},
				"input":       []any{map[string]any{"type": sample.itemType, "tools": []any{map[string]any{"type": sample.toolType, "name": sample.toolName}}}},
			}
			require.True(t, normalizeCodexToolChoice(body))
			require.Equal(t, "auto", body["tool_choice"])
		})
	}
}
