package networkchat

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

const networkStreamChat = `: heartbeat

data: {"id":"cmpl1","choices":[{"index":0,"delta":{"role":"assistant","reasoning_content":"think","content":"let"}}]}

data: {"id":"cmpl1","choices":[{"delta":{"reasoning_content":"ing","content":" me","tool_calls":[{"index":0,"type":"function","id":"ca","function":{"name":"ne","arguments":"{\"query\":"}}]}}]}

data: {"choices":[{"delta":{"tool_calls":[{"index":1,"type":"function","id":"call2","function":{"name":"net","arguments":"{\"query\":\"second\"}"}},{"index":0,"id":"ll1","function":{"name":"t","arguments":"\"first\"}"}}]}}]}

data: {"id":"cmpl1","choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}

data: {"choices":[],"usage":{"total_tokens":81}}

data: [DONE]`

const networkStreamMessages = `event: message_start
data: {"type":"message_start","message":{"role":"assistant","content":[],"usage":{"input_tokens":44}}}

event: ping
data: {"type":"ping"}

data: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":"a"}}

data: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"b"}}

data: {"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"sig"}}

data: {"type":"content_block_stop","index":0}

data: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"call1","name":"net","input":{}}}

data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\"query\":"}}

data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"\"first\"}"}}

data: {"type":"content_block_stop","index":1}

data: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":22}}

event: message_stop
data: {"type":"message_stop"}`

const networkStreamResponses = `event: response.created
data: {"type":"response.created","response":{"id":"res1","status":"in_progress"}}

data: {"type":"response.output_item.added","item":{"type":"function_call","call_id":"ignored","name":"net","arguments":""}}

event: response.completed
data: {"type":"response.completed","response":{"id":"res1","status":"completed",
data: "output":[{"type":"reasoning","encrypted_content":"opaque"},{"type":"function_call","call_id":"call1","name":"net","arguments":"{\"query\":\"first\"}"}]}}`

const networkStreamGemini = `data: {"responseId":"g1","candidates":[{"index":0,"content":{"role":"model","parts":[{"text":"looking","thought":true}]}}]}

data: {"responseId":"g1","candidates":[{"content":{"parts":[{"thoughtSignature":"sig","functionCall":{"name":"net","args":{"query":"first"}}}]}}]}

data: {"responseId":"g1","candidates":[{"index":0,"finishReason":"STOP"}]}`

func TestNetworkStreamReassembly(t *testing.T) {
	for _, test := range []struct {
		protocol Protocol
		raw      string
		fields   map[string]string
	}{
		{Chat, networkStreamChat, map[string]string{
			"choices.0.message.reasoning_content": "thinking", "choices.0.message.content": "let me", "choices.0.message.role": "assistant",
			"choices.0.message.tool_calls.0.id": "call1", "choices.0.message.tool_calls.0.function.name": "net", "choices.0.message.tool_calls.0.function.arguments": `{"query":"first"}`,
			"choices.0.message.tool_calls.1.id": "call2", "choices.0.finish_reason": "tool_calls", "usage.total_tokens": "81",
		}},
		{Messages, networkStreamMessages, map[string]string{
			"content.0.thinking": "ab", "content.0.signature": "sig", "content.1.input.query": "first", "stop_reason": "tool_use", "usage.input_tokens": "44", "usage.output_tokens": "22",
		}},
		{Responses, networkStreamResponses, map[string]string{
			"output.0.encrypted_content": "opaque", "output.1.call_id": "call1", "output.1.arguments": `{"query":"first"}`, "status": "completed",
		}},
		{Gemini, networkStreamGemini, map[string]string{
			"candidates.0.content.role": "model", "candidates.0.content.parts.0.thought": "true", "candidates.0.content.parts.1.thoughtSignature": "sig", "candidates.0.content.parts.1.functionCall.args.query": "first", "candidates.0.finishReason": "STOP",
		}},
	} {
		t.Run(string(test.protocol), func(t *testing.T) {
			for _, newline := range []string{"\n", "\r\n", "\r"} {
				raw := []byte(strings.ReplaceAll(test.raw, "\n", newline))
				body, err := collapseStream(test.protocol, raw)
				require.NoError(t, err)
				for path, want := range test.fields {
					require.Equal(t, want, gjson.GetBytes(body, path).String(), path)
				}
			}
		})
	}
}

func TestNetworkStreamPassesThroughOrdinaryTerminals(t *testing.T) {
	for _, test := range []struct {
		name     string
		protocol Protocol
		wire     string
	}{
		{"responses limited", Responses, `data: {"type":"response.output_text.delta","delta":"sub2api_net_search in plain text"}

event: response.incomplete
data: {"type":"response.incomplete","response":{"status":"incomplete","output":[{"type":"message","status":"incomplete","role":"assistant","content":[{"type":"output_text","text":"interrupted"}]}],"incomplete_details":{"reason":"max_output_tokens"}}}`},
		{"responses no output", Responses, `data: {"type":"response.incomplete","response":{"status":"incomplete","incomplete_details":{"reason":"content_filter"}}}`},
		{"responses refusal", Responses, `data: {"type":"response.refusal.delta","delta":"No."}

data: {"type":"response.refusal.done","refusal":"No."}

data: {"type":"response.completed","response":{"status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"refusal","refusal":"No."}]}]}}`},
		{"chat limited", Chat, `data: {"choices":[{"index":0,"delta":{"content":"net function_call tool_calls"},"finish_reason":"length"}]}

data: {"usage":{"total_tokens":10},"choices":[]}

data: [DONE]`},
		{"chat filtered", Chat, `data: {"choices":[{"delta":{"refusal":"No."},"finish_reason":"content_filter"}]}

data: [DONE]`},
		{"messages limited", Messages, `data: {"type":"message_start","message":{"role":"assistant","content":[]}}

data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":"net"}}

data: {"type":"content_block_stop","index":0}

data: {"type":"message_delta","delta":{"stop_reason":"max_tokens"}}

data: {"type":"message_stop"}`},
		{"messages refusal", Messages, `data: {"type":"message_start","message":{"role":"assistant","content":[]}}

data: {"type":"message_delta","delta":{"stop_reason":"refusal"}}

data: {"type":"message_stop"}`},
		{"gemini limited", Gemini, `data: {"candidates":[{"content":{"parts":[{"text":"net"}]},"finishReason":"MAX_TOKENS"}]}`},
		{"gemini refusal", Gemini, `data: {"candidates":[{"safetyRatings":[{"blocked":true}],"finishReason":"SAFETY"}]}`},
		{"gemini prompt blocked", Gemini, `data: {"promptFeedback":{"blockReason":"PROHIBITED_CONTENT"},"candidates":[]}`},
		{"chat custom", Chat, networkStreamChat},
		{"messages custom", Messages, networkStreamMessages},
		{"gemini custom", Gemini, networkStreamGemini},
		{"responses custom", Responses, networkStreamResponses},
	} {
		t.Run(test.name, func(t *testing.T) {
			plan := Plan{Protocol: test.protocol, Names: map[string]string{"sub2api_net_search": "search"}, Limit: 1}
			raw := []byte(test.wire)
			out, err := plan.Continue(raw, true, func(string, string, []byte) ([]byte, error) { t.Fatal("unexpected network call"); return nil, nil })
			require.NoError(t, err)
			require.Nil(t, out)
			require.Equal(t, test.wire, string(raw))
		})
	}
}

func TestNetworkStreamRefusalAndIncompleteCallsNeverExecute(t *testing.T) {
	incomplete := `data: {"type":"response.incomplete","response":{"status":"incomplete","output":[]}}`
	for _, test := range []struct {
		name     string
		protocol Protocol
		wire     string
	}{
		{"hidden function", Responses, `data: {"type":"response.output_item.added","item":{"type":"function_call","name":"n\u0065t"}}` + "\n\n" + incomplete},
		{"early output function", Responses, `data: {"type":"response.in_progress","response":{"output":[{"type":"function_call","name":"net"}]}}` + "\n\n" + incomplete},
		{"untyped function", Responses, `data: {"type":"response.output_item.added","item":{"name":"net"}}` + "\n\n" + incomplete},
		{"missing function", Responses, `data: {"type":"response.function_call_arguments.delta","item_id":"fc_1","delta":"{"}` + "\n\n" + incomplete},
		{"hidden before custom", Responses, `data: {"type":"response.output_item.added","item":{"type":"function_call","name":"net"}}` + "\n\n" + strings.ReplaceAll(networkStreamResponses, `"net"`, `"client"`)},
		{"early refusal", Responses, `data: {"type":"response.refusal.delta","delta":"No."}` + "\n\n" + networkStreamResponses},
		{"early refusal part", Responses, `data: {"type":"response.content_part.added","part":{"type":"refusal","refusal":""}}` + "\n\n" + networkStreamResponses},
		{"early refusal item", Responses, `data: {"type":"response.output_item.done","item":{"type":"message","content":[{"type":"refusal"}]}}` + "\n\n" + networkStreamResponses},
		{"chat refusal", Chat, strings.Replace(networkStreamChat, `"content":"let"`, `"refusal":"cannot"`, 1)},
		{"chat tool refusal", Chat, strings.Replace(networkStreamChat, `"name":"ne"`, `"name":"ne","refusal":"no"`, 1)},
		{"chat length", Chat, strings.Replace(networkStreamChat, `"finish_reason":"tool_calls"`, `"finish_reason":"length"`, 1)},
		{"chat partial", Chat, `data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"ne"}}]},"finish_reason":"length"}]}` + "\n\ndata: [DONE]"},
		{"messages refusal", Messages, strings.Replace(networkStreamMessages, `"stop_reason":"tool_use"`, `"stop_reason":"refusal"`, 1)},
		{"messages partial", Messages, strings.Replace(networkStreamMessages, `"stop_reason":"tool_use"`, `"stop_reason":"max_tokens"`, 1)},
		{"gemini limit", Gemini, strings.Replace(networkStreamGemini, `"STOP"`, `"MAX_TOKENS"`, 1)},
		{"gemini refused", Gemini, strings.Replace(networkStreamGemini, `"STOP"`, `"SAFETY"`, 1)},
		{"gemini earlier block", Gemini, strings.Replace(networkStreamGemini, `"index":0`, `"index":0,"safetyRatings":[{"blocked":true}]`, 1)},
	} {
		t.Run(test.name, func(t *testing.T) {
			plan := Plan{Protocol: test.protocol, Names: map[string]string{"net": "search"}, Limit: 2, Final: []byte(`{"messages":[],"input":[],"contents":[]}`)}
			out, err := plan.Continue([]byte(test.wire), true, func(string, string, []byte) ([]byte, error) {
				t.Fatal("executed refused or incomplete call")
				return nil, nil
			})
			require.Error(t, err)
			require.Nil(t, out)
		})
	}
}

func TestNetworkStreamRejectUnsafeTurn(t *testing.T) {
	for _, test := range []struct {
		name     string
		protocol Protocol
		raw      string
	}{
		{"oversize", Chat, strings.Repeat(" ", networkStreamLimit) + networkStreamChat},
		{"missing done", Chat, strings.TrimSuffix(networkStreamChat, "data: [DONE]")},
		{"only done", Chat, "data: [DONE]"},
		{"invalid finish", Chat, strings.Replace(networkStreamChat, `"finish_reason":"tool_calls"`, `"finish_reason":"length"`, 1)},
		{"wrong index", Chat, strings.Replace(networkStreamChat, `"index":0`, `"index":1`, 1)},
		{"index gap", Chat, strings.Replace(networkStreamChat, `"index":1`, `"index":4`, 1)},
		{"different turn", Chat, strings.Replace(networkStreamChat, `"cmpl1"`, `"cmpl2"`, 1)},
		{"duplicate call", Chat, strings.Replace(networkStreamChat, "call2", "call1", 1)},
		{"duplicate JSON field", Chat, strings.Replace(networkStreamChat, `"name":"ne"`, `"name":"other","name":"ne"`, 1)},
		{"wrong fragment type", Chat, strings.Replace(networkStreamChat, `"name":"ne"`, `"name":true`, 1)},
		{"embedded error", Chat, `data: {"error":{"message":"bad"}}` + "\n\n" + networkStreamChat},
		{"post terminal", Chat, networkStreamChat + "\n\ndata: {}"},
		{"missing message stop", Messages, strings.Split(networkStreamMessages, "event: message_stop")[0]},
		{"unclosed block", Messages, strings.Replace(networkStreamMessages, `data: {"type":"content_block_stop","index":1}`, "", 1)},
		{"bad arguments", Messages, strings.Replace(networkStreamMessages, `\"first\"}`, `\"first\"`, 1)},
		{"block mismatch", Messages, strings.Replace(networkStreamMessages, `"index":1`, `"index":3`, 1)},
		{"block delta mismatch", Messages, strings.Replace(networkStreamMessages, "thinking_delta", "input_json_delta", 1)},
		{"bad stop reason", Messages, strings.Replace(networkStreamMessages, `"stop_reason":"tool_use"`, `"stop_reason":"max_tokens"`, 1)},
		{"event error", Messages, "event: error\ndata: {}\n\n" + networkStreamMessages},
		{"missing completed", Responses, strings.Split(networkStreamResponses, "event: response.completed")[0]},
		{"failed result", Responses, strings.Replace(networkStreamResponses, `"status":"completed"`, `"status":"failed"`, 1)},
		{"failed then completed", Responses, `data: {"type":"response.failed"}` + "\n\n" + networkStreamResponses},
		{"wrong event type", Responses, strings.Replace(networkStreamResponses, "event: response.completed", "event: response.incomplete", 1)},
		{"no final output", Responses, strings.Replace(networkStreamResponses, `"output":`, `"alternative":`, 1)},
		{"truncated", Gemini, strings.Split(networkStreamGemini, `data: {"responseId":"g1","candidates":[{"index":0,"finishReason"`)[0]},
		{"candidate count", Gemini, strings.Replace(networkStreamGemini, `"candidates":[`, `"candidates":[{},`, 1)},
		{"safety stop", Gemini, strings.Replace(networkStreamGemini, `"STOP"`, `"SAFETY"`, 1)},
		{"unsafe early candidate", Gemini, strings.Replace(networkStreamGemini, `"index":0`, `"index":0,"safetyRatings":[{"blocked":true}]`, 1)},
		{"partial call", Gemini, strings.Replace(networkStreamGemini, `"args":`, `"willContinue":true,"args":`, 1)},
		{"post stop error", Gemini, networkStreamGemini + "\n\ndata: {\"error\":{}}"},
	} {
		t.Run(test.name, func(t *testing.T) {
			body, err := collapseStream(test.protocol, []byte(test.raw))
			require.Error(t, err)
			require.Nil(t, body)
		})
	}
}

func TestNetworkStreamContinuation(t *testing.T) {
	for _, test := range []struct {
		protocol            Protocol
		stream, path, value string
		calls               int
	}{
		{Chat, networkStreamChat, "messages.0.reasoning_content", "thinking", 2},
		{Messages, networkStreamMessages, "messages.0.content.0.signature", "sig", 1},
		{Responses, networkStreamResponses, "input.0.encrypted_content", "opaque", 1},
		{Gemini, networkStreamGemini, "contents.0.parts.1.thoughtSignature", "sig", 1},
	} {
		t.Run(string(test.protocol), func(t *testing.T) {
			plan := Plan{Protocol: test.protocol, Final: []byte(`{"input":[],"messages":[],"contents":[]}`), Limit: 2, Names: map[string]string{"net": "search"}}
			calls := 0
			execute := func(id, operation string, args []byte) ([]byte, error) {
				require.NotEmpty(t, id)
				require.Equal(t, "search", operation)
				require.Equal(t, []string{"first", "second"}[calls], gjson.GetBytes(args, "query").String())
				calls++
				return []byte(`{"results":[]}`), nil
			}
			_, err := plan.Continue([]byte(test.stream+"\n\nevent: error\ndata: {}"), true, execute)
			require.Error(t, err)
			require.Zero(t, calls)
			body, err := plan.Continue([]byte(test.stream), true, execute)
			require.NoError(t, err)
			require.Equal(t, test.calls, calls)
			require.Equal(t, test.value, gjson.GetBytes(body, test.path).String())
			plan.Names = nil
			body, err = plan.Continue([]byte(test.stream), true, execute)
			require.NoError(t, err)
			require.Nil(t, body)
			require.Equal(t, test.calls, calls)
		})
	}
}
