//go:build unit

package handler

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/Wei-Shaw/sub2api/internal/testutil"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestOpenAIHTTPAgentPayload(t *testing.T) {
	for _, stream := range []bool{false, true} {
		for _, kind := range []string{"NEW_TASK", "MESSAGE"} {
			for _, scenario := range []string{"old_user", "instructions", "bare_unreadable", "readable", "native_owner", "native_owner_only", "different_session"} {
				t.Run(fmt.Sprintf("stream=%t/%s/%s", stream, kind, scenario), func(t *testing.T) {
					runHTTPAgentPayload(t, stream, kind, scenario)
				})
			}
		}
	}
}

type handoffOAuthLoopback struct {
	service.HTTPUpstream
	provider *httptest.Server
}

func TestOpenAIMainHistoryOAuthMetadata(t *testing.T) {
	for _, stream := range []bool{false, true} {
		for _, scenario := range []string{"root", "unnamed", "with_tools", "unowned", "different_session", "changed_metadata", "changed_payload", "current_unreadable", "mixed_unproven"} {
			t.Run(fmt.Sprintf("stream=%t/%s", stream, scenario), func(t *testing.T) {
				const session = "main-history-fixture"
				const message = `{"type":"agent_message","id":"amsg_history","internal_chat_message_metadata_passthrough":{"fixture":true},"author":"/root/review","recipient":"/root","content":[{"type":"input_text","text":"Message Type: MESSAGE\nTask name: /root\nSender: /root/review\nPayload:\n"},{"type":"encrypted_content","encrypted_content":"opaque-result-fixture"}]}`
				const pair = `{"type":"function_call","status":"completed","name":"inspect_fixture","call_id":"call_done","arguments":"{}"},{"type":"function_call_output","status":"completed","call_id":"call_done","output":"already executed"},`
				var sent [][]byte
				provider := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
					body, err := io.ReadAll(request.Body)
					require.NoError(t, err)
					sent = append(sent, body)
					output := message
					if len(sent) > 1 {
						output = httpRebuildMessage("assistant", "fixture completed")
					}
					response := fmt.Sprintf(`{"id":"resp_main_%d","model":"gpt-6.3-astra","status":"completed","error":null,"output":[%s],"usage":{"input_tokens":5,"output_tokens":3}}`, len(sent), output)
					writer.Header().Set("Content-Type", "text/event-stream")
					_, _ = fmt.Fprintf(writer, "event: response.completed\ndata: {\"type\":\"response.completed\",\"response\":%s}\n\ndata: [DONE]\n\n", response)
				}))
				defer provider.Close()
				clients := issue805Redis(t)
				account := issue715AccountsOfType(service.AccountTypeOAuth)[0]
				settings := service.NewSettingService(&omit409SettingsRepo{enabled: true}, &config.Config{RunMode: config.RunModeSimple})
				handler := newOpenAIResponsesFailoverTestHandlerWithSettings(t, &handoffOAuthLoopback{provider: provider}, repository.NewGatewayCache(clients()), settings, account)
				post := func(thread, name, input string) (int, string) {
					body := fmt.Sprintf(`{"model":"gpt-6.3-astra","stream":%t,"store":false,"input":[%s]}`, stream, input)
					client, recorder := newIssue715Context(t, body)
					client.Request.Header.Set("session_id", thread)
					client.Request.Header.Set("User-Agent", "Codex Desktop/0.180.0-alpha.5.1")
					if name != "" {
						client.Request.Header.Set("X-Codex-Turn-Metadata", httpRebuildJSON(map[string]string{"agent_name": name}))
					}
					handler.Responses(client)
					return recorder.Code, recorder.Body.String()
				}
				status, answer := post(session, "/root", httpRebuildMessage("user", "Gather a fixture result"))
				require.Equal(t, http.StatusOK, status, answer)
				require.JSONEq(t, message, issue758CompletedResponse(t, answer, stream).Get("output.0").Raw)
				require.Len(t, issue805Owners(t, clients()), 1)
				thread, name, history, tools := session, "", message, ""
				switch scenario {
				case "root":
					name = "/root"
				case "with_tools":
					tools = pair
				case "different_session":
					thread = "other-session"
				case "unowned":
					history = strings.Replace(message, "amsg_history", "amsg_unknown", 1)
				case "changed_metadata":
					history = strings.Replace(message, `"fixture":true`, `"fixture":false`, 1)
				case "changed_payload":
					history = strings.Replace(message, "opaque-result-fixture", "different-fixture", 1)
				case "current_unreadable", "mixed_unproven":
					if scenario == "mixed_unproven" {
						history += "," + strings.Replace(message, "amsg_history", "amsg_unowned", 1) + "," + httpRebuildMessage("user", "Continue the main request")
					}
					status, answer = post(thread, name, history)
					require.Equal(t, http.StatusConflict, status, answer)
					require.Equal(t, "encrypted_agent_recovery_wire_changed", gjson.Get(answer, "error.code").Str)
					require.Len(t, sent, 1)
					return
				}
				if scenario != "root" && scenario != "unnamed" && scenario != "with_tools" {
					status, answer = post(thread, name, history)
					require.GreaterOrEqual(t, status, 400, answer)
					require.Contains(t, answer, "encrypted_agent_recovery_readable_history_unsupported")
					require.Len(t, sent, 1)
					return
				}
				input := history + "," + tools + httpRebuildMessage("assistant", "Earlier result acknowledged") + "," + httpRebuildMessage("user", "Continue the main request")
				status, answer = post(thread, name, input)
				require.Equal(t, http.StatusOK, status, "attempts=%d %s", len(sent)-1, answer)
				require.Len(t, sent, 2)
				wire := gjson.GetBytes(sent[1], "input")
				require.JSONEq(t, strings.Replace(message, `,"internal_chat_message_metadata_passthrough":{"fixture":true}`, "", 1), wire.Get("#(type==agent_message)").Raw)
				require.Contains(t, wire.Raw, "Continue the main request")
				require.Contains(t, wire.Raw, "Earlier result acknowledged")
				if tools != "" {
					require.Equal(t, 1, strings.Count(wire.Raw, "already executed"))
					call := wire.Get("#(type==function_call).call_id").Str
					require.NotEmpty(t, call)
					require.Equal(t, call, wire.Get("#(type==function_call_output).call_id").Str)
				}
				require.Len(t, issue805Owners(t, clients()), 1)
			})
		}
	}
}

func (u *handoffOAuthLoopback) Do(req *http.Request, _ string, _ int64, _ int) (*http.Response, error) {
	recorder := httptest.NewRecorder()
	u.provider.Config.Handler.ServeHTTP(recorder, req)
	return recorder.Result(), nil
}

func TestOpenAICodexHandoff(t *testing.T) {
	for _, stream := range []bool{false, true} {
		for _, scenario := range []string{"spawn_agent", "followup_task", "send_message", "oauth", "beta_off", "inherited", "oauth_inherited", "oauth_declared", "oauth_explicit_empty", "oauth_duplicate", "apikey_declared", "wrong_payload", "wrong_session", "unmarked", "wrong_recipient", "wrong_namespace"} {
			t.Run(fmt.Sprintf("stream=%t/%s", stream, scenario), func(t *testing.T) {
				kind := "NEW_TASK"
				if scenario == "send_message" {
					kind = "MESSAGE"
				}
				runHTTPAgentPayload(t, stream, kind, "handoff/"+scenario)
			})
		}
	}
}

func runHTTPAgentPayload(t *testing.T, stream bool, kind, scenario string) {
	t.Helper()
	const payload = "Verify fixture ticket 42 without repeating the update"
	const originalSession = "fixture-http-agent"
	seedOwner := scenario == "native_owner" || scenario == "native_owner_only" || scenario == "different_session"
	text := "Message Type: " + kind + "\nTask name: /root/review\nSender: /root\nPayload:\n"
	if scenario == "readable" {
		text += payload
	}
	agent := fmt.Sprintf(`{"type":"agent_message","author":"/root","recipient":"/root/review","content":[{"type":"input_text","text":%q},{"type":"encrypted_content","encrypted_content":"fixture-opaque-payload"}]}`, text)
	handoff, collaboration := strings.CutPrefix(scenario, "handoff/")
	parentOutput := agent
	if collaboration {
		seedOwner = true
		agent = strings.Replace(agent, `"type":"agent_message"`, `"type":"agent_message","id":"amsg_12345678-1234-1234-1234-123456789012","internal_chat_message_metadata_passthrough":{"fixture":true}`, 1)
		tool := "spawn_agent"
		args := map[string]string{"task_name": "review", "message": "fixture-opaque-payload"}
		if handoff == "send_message" || handoff == "followup_task" {
			tool = handoff
			delete(args, "task_name")
			args["target"] = "/root/review"
		}
		if handoff == "wrong_payload" {
			args["message"] = "fixture-other"
		}
		if handoff == "wrong_recipient" {
			args["task_name"] = "other"
		}
		call := map[string]any{"type": "function_call", "name": tool, "namespace": "collaboration", "status": "completed", "call_id": "call_parent", "arguments": httpRebuildJSON(args), "encrypted_function_args": []string{"message"}}
		if handoff == "unmarked" || handoff == "oauth_declared" || handoff == "oauth_duplicate" || handoff == "apikey_declared" {
			delete(call, "encrypted_function_args")
		}
		if handoff == "oauth_explicit_empty" {
			call["encrypted_function_args"] = []string{}
		}
		if handoff == "wrong_namespace" {
			call["namespace"] = "elsewhere"
		}
		parentOutput = httpRebuildJSON(call)
	}
	clients := issue805Redis(t)
	var mutex sync.Mutex
	var sent [][]byte
	provider := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		body, err := io.ReadAll(request.Body)
		if err != nil {
			t.Error(err)
			writer.WriteHeader(http.StatusBadRequest)
			return
		}
		mutex.Lock()
		sent = append(sent, body)
		count := len(sent)
		mutex.Unlock()
		output := httpRebuildMessage("assistant", "fixture completed")
		if seedOwner && count == 1 {
			output = parentOutput
		}
		response := fmt.Sprintf(`{"id":"resp_agent_%d","model":"gpt-6.3-astra","status":"completed","error":null,"output":[%s],"usage":{"input_tokens":5,"output_tokens":3}}`, count, output)
		if gjson.GetBytes(body, "stream").Bool() {
			writer.Header().Set("Content-Type", "text/event-stream")
			_, _ = fmt.Fprintf(writer, "event: response.completed\ndata: {\"type\":\"response.completed\",\"response\":%s}\n\ndata: [DONE]\n\n", response)
			return
		}
		writer.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(writer, response)
	}))
	defer provider.Close()
	account := issue715AccountsOfType(service.AccountTypeAPIKey)[0]
	account.Credentials["base_url"] = provider.URL
	cfg := &config.Config{RunMode: config.RunModeSimple}
	cfg.Security.URLAllowlist.AllowInsecureHTTP = true
	var upstream service.HTTPUpstream = testutil.NewRealHTTPUpstream(cfg)
	if strings.HasPrefix(handoff, "oauth") {
		account = issue715AccountsOfType(service.AccountTypeOAuth)[0]
		upstream = &handoffOAuthLoopback{provider: provider}
	}
	settings := service.NewSettingService(&omit409SettingsRepo{enabled: handoff != "beta_off"}, cfg)
	handler := newOpenAIResponsesFailoverTestHandlerWithSettings(t, upstream, repository.NewGatewayCache(clients()), settings, account)
	handler.cfg.Security.URLAllowlist.AllowInsecureHTTP = true
	template, _ := newIssue715Context(t, "{}")
	finished := make(chan struct{}, 1)
	router := gin.New()
	router.POST("/v1/responses", func(client *gin.Context) {
		for key, value := range template.Keys {
			client.Set(key, value)
		}
		handler.Responses(client)
		finished <- struct{}{}
	})
	gateway := httptest.NewServer(router)
	defer gateway.Close()
	client := gateway.Client()
	client.Timeout = 10 * time.Second
	post := func(session, input, instructions string) (int, string, string) {
		t.Helper()
		body := map[string]any{"model": "gpt-6.3-astra", "stream": stream, "store": false, "input": json.RawMessage("[" + input + "]")}
		if handoff == "oauth_declared" || handoff == "oauth_explicit_empty" || handoff == "oauth_duplicate" || handoff == "apikey_declared" {
			declaration := json.RawMessage(`{"type":"namespace","name":"collaboration","description":"Delegate","tools":[{"type":"function","name":"spawn_agent","parameters":{"type":"object","properties":{"message":{"type":"string","encrypted":true},"task_name":{"type":"string"}},"required":["task_name","message"],"additionalProperties":false}}]}`)
			body["tools"] = []json.RawMessage{declaration}
			if handoff == "oauth_duplicate" {
				body["tools"] = []json.RawMessage{declaration, declaration}
			}
		}
		if instructions != "" {
			body["instructions"] = instructions
		}
		request, err := http.NewRequest(http.MethodPost, gateway.URL+"/v1/responses", strings.NewReader(httpRebuildJSON(body)))
		require.NoError(t, err)
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("session_id", session)
		if collaboration || scenario == "codex_empty_new_task" {
			agentName := "/root"
			if strings.Contains(input, "agent_message") {
				agentName = "/root/review"
			}
			request.Header.Set("User-Agent", "Codex Desktop/0.180.0-alpha.5.1")
			request.Header.Set("X-Codex-Turn-Metadata", httpRebuildJSON(map[string]string{"agent_name": agentName}))
		}
		response, err := client.Do(request)
		require.NoError(t, err)
		answer, err := io.ReadAll(response.Body)
		_ = response.Body.Close()
		require.NoError(t, err)
		select {
		case <-finished:
		case <-time.After(client.Timeout):
			t.Fatal("gateway did not finish the delivery")
		}
		return response.StatusCode, response.Header.Get("Content-Type"), string(answer)
	}
	if seedOwner {
		status, _, answer := post(originalSession, httpRebuildMessage("user", "Delegate a fixture task"), "")
		require.Equal(t, http.StatusOK, status, answer)
		require.JSONEq(t, parentOutput, issue758CompletedResponse(t, answer, stream).Get("output.0").Raw)
		owners := issue805Owners(t, clients())
		if collaboration {
			require.Empty(t, owners)
		} else {
			require.Len(t, owners, 1)
		}
		for _, owner := range owners {
			require.True(t, issue805CompletedOwner(owner, account.ID))
		}
	}
	session := originalSession
	input, instructions := httpRebuildMessage("user", "An unrelated earlier request")+","+agent, ""
	switch scenario {
	case "handoff/inherited", "handoff/oauth_inherited":
		input = httpRebuildMessage("user", "An unrelated earlier request") + `,` + parentOutput + `,{"type":"function_call_output","call_id":"call_parent","output":"started"},` + agent
	case "instructions":
		input, instructions = agent, "Follow the project conventions"
	case "bare_unreadable", "native_owner_only", "handoff/oauth", "handoff/oauth_declared", "codex_empty_new_task":
		input = agent
	case "different_session", "handoff/wrong_session":
		session = "fixture-http-agent-other"
	}
	status, contentType, answer := post(session, input, instructions)
	mutex.Lock()
	defer mutex.Unlock()
	switch scenario {
	case "handoff/wrong_payload", "handoff/wrong_session", "handoff/unmarked", "handoff/wrong_recipient", "handoff/wrong_namespace", "handoff/oauth_explicit_empty", "handoff/oauth_duplicate", "handoff/apikey_declared":
		require.Equal(t, http.StatusBadRequest, status, answer)
		require.Equal(t, "encrypted_agent_recovery_readable_history_unsupported", gjson.Get(answer, "error.code").String())
		require.Len(t, sent, 1)
	case "old_user":
		require.Equal(t, http.StatusOK, status, answer)
		issue758CompletedResponse(t, answer, stream)
		require.Len(t, sent, 1)
		require.NotContains(t, string(sent[0]), "fixture-opaque-payload")
	case "instructions", "bare_unreadable":
		if kind == "MESSAGE" {
			require.Equal(t, http.StatusOK, status, answer)
			issue758CompletedResponse(t, answer, stream)
			require.Len(t, sent, 1)
			require.NotContains(t, string(sent[0]), "fixture-opaque-payload")
			break
		}
		require.Equal(t, http.StatusUnprocessableEntity, status, "content type=%s, provider sends=%d, answer=%s", contentType, len(sent), answer)
		require.Contains(t, contentType, "application/json")
		require.Equal(t, "encrypted_agent_recovery_readable_intent_missing", gjson.Get(answer, "error.code").String())
		require.NotContains(t, answer, "fixture-opaque-payload")
		require.Empty(t, sent)
	case "different_session":
		require.Equal(t, http.StatusUnprocessableEntity, status, "content type=%s, provider sends=%d, answer=%s", contentType, len(sent), answer)
		require.Contains(t, contentType, "application/json")
		require.Equal(t, "encrypted_agent_recovery_readable_history_unsupported", gjson.Get(answer, "error.code").String())
		require.NotContains(t, answer, "fixture-opaque-payload")
		require.Len(t, sent, 1, "only the original session may reach the provider")
	case "codex_empty_new_task":
		require.Equal(t, http.StatusBadRequest, status, answer)
		require.Equal(t, "encrypted_agent_recovery_readable_intent_missing", gjson.Get(answer, "error.code").String())
		require.NotContains(t, answer, "fixture-opaque-payload")
		require.Empty(t, sent)
	case "readable":
		require.Equal(t, http.StatusOK, status, answer)
		issue758CompletedResponse(t, answer, stream)
		require.Len(t, sent, 1)
		require.Contains(t, gjson.GetBytes(sent[0], "input").Raw, payload)
		require.NotContains(t, string(sent[0]), "fixture-opaque-payload")
	case "native_owner", "native_owner_only", "handoff/spawn_agent", "handoff/send_message", "handoff/followup_task", "handoff/oauth", "handoff/beta_off", "handoff/inherited", "handoff/oauth_inherited", "handoff/oauth_declared":
		require.Equal(t, http.StatusOK, status, answer)
		issue758CompletedResponse(t, answer, stream)
		require.Len(t, sent, 2)
		if collaboration {
			require.Len(t, issue805Owners(t, clients()), 1)
		}
		if handoff == "inherited" || handoff == "oauth_inherited" {
			// Existing Responses normalization removes the historical
			// function namespace, keeping the encrypted child item intact.
			input = strings.Replace(input, `,"namespace":"collaboration"`, "", 1)
		}
		if strings.HasPrefix(handoff, "oauth") {
			input = strings.Replace(input, `,"internal_chat_message_metadata_passthrough":{"fixture":true}`, "", 1)
		}
		forwarded := gjson.GetBytes(sent[1], "input")
		if handoff == "oauth_inherited" {
			// The OAuth builder may prepend developer context and map call IDs.
			require.JSONEq(t, gjson.Get("["+input+"]", "3").Raw, forwarded.Get("#(type==agent_message)").Raw)
			require.Contains(t, forwarded.Raw, "An unrelated earlier request")
			call, result := forwarded.Get("#(type==function_call)"), forwarded.Get("#(type==function_call_output)")
			require.Equal(t, "spawn_agent", call.Get("name").Str)
			require.Equal(t, "started", result.Get("output").Str)
			require.NotEmpty(t, call.Get("call_id").Str)
			require.Equal(t, call.Get("call_id").Str, result.Get("call_id").Str)
		} else {
			require.JSONEq(t, "["+input+"]", forwarded.Raw, "the original owner must receive the intact envelope")
		}
		require.NotContains(t, string(sent[1]), "Delegate a fixture task")
	}
}

func TestOpenAICodexEmptyNewTaskReturns400(t *testing.T) {
	runHTTPAgentPayload(t, false, "NEW_TASK", "codex_empty_new_task")
}

func TestOpenAIWSAgentPayloadIngress(t *testing.T) {
	const firstFrame = `{"type":"response.create","model":"gpt-6.3-astra","store":false,"input":[
		{"type":"message","role":"user","content":"Continue the existing fixture task"},
		{"type":"agent_message","content":[{"type":"input_text","text":%q},{"type":"encrypted_content","encrypted_content":"fixture-cipher-agent"}]},%s
		{"type":"function_call","call_id":"call_function","name":"past_function","arguments":"{}","status":"completed"},
		{"type":"function_call_output","call_id":"call_function","output":%s}
	]}`
	const task = "Message Type: NEW_TASK\nTask name: /root/worker\nSender: /root\nPayload:\n"
	const result = `"fixture ticket closed once"`
	for _, scenario := range []struct{ name, text, tail, output string }{
		{"empty_task_envelope", task, "", result},
		{"codex_no_producer", task, "", result},
		{"empty_reply_envelope", "Message Type: MESSAGE\nPayload:\n", "", result},
		{"past_assignment", task, `{"role":"assistant","content":"done"},{"role":"user","content":"new fixture task"},`, result},
		{"inline_image_output", "fixture delegated history", "", `[{"type":"input_image","image_url":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="}]`},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			clients := issue805Redis(t)
			oracle := &issue805Oracle{}
			headers := http.Header{"Session_id": {"fixture-history-session"}, "Thread-Id": {"fixture-history-thread"}}
			expectedStatus := http.StatusUnprocessableEntity
			if scenario.name == "codex_no_producer" {
				headers.Set("User-Agent", "Codex Desktop/0.180.0-alpha.5.1")
				headers.Set("X-Codex-Turn-Metadata", `{"agent_name":"/root/worker"}`)
				expectedStatus = http.StatusBadRequest
			}
			settings := map[string]string{
				service.SettingKeyCyberSessionBlockEnabled:             "false",
				service.SettingKeyOpenAI409OmitEncryptedHistoryEnabled: "true",
			}
			harness := newOpenAIWSPassthroughHandlerHarnessWithKey(t, oracle.server(t).URL, headers, settings, repository.NewGatewayCache(clients()),
				func(key *service.APIKey) { key.AllowLongContext = true },
				func(account *service.Account, cfg *config.Config, _ *service.HTTPUpstream, _ *service.AccountRepository) {
					account.Extra["openai_apikey_responses_websockets_v2_mode"] = service.OpenAIWSIngressModeCtxPool
					account.Extra["codex_fingerprint_mode"] = "off"
					cfg.Gateway.OpenAIWS.ClientHistoryRecoveryEnabled = true
				})
			issue715WSSend(t, harness.clientConn, fmt.Sprintf(firstFrame, scenario.text, scenario.tail, scenario.output))
			event := gjson.ParseBytes(issue715WSRead(t, harness.clientConn))
			issue600Finish(t, harness, headers)
			proofs, err := clients().Keys(t.Context(), "openai_tool_provenance:*").Result()
			require.NoError(t, err)
			require.Empty(t, proofs)
			oracle.mu.Lock()
			defer oracle.mu.Unlock()
			if scenario.name == "past_assignment" {
				require.Equal(t, "response.completed", event.Get("type").String(), event.Raw)
				require.Len(t, oracle.frames, 1)
				require.Contains(t, string(oracle.frames[0]), "new fixture task")
				require.Contains(t, string(oracle.frames[0]), "Historical agent context")
				require.NotContains(t, string(oracle.frames[0]), "fixture-cipher-agent")
				return
			}
			if scenario.name == "empty_task_envelope" || scenario.name == "codex_no_producer" || scenario.name == "empty_reply_envelope" {
				require.Equal(t, "response.completed", event.Get("type").String(), event.Raw)
				require.Len(t, oracle.frames, 1)
				require.NotContains(t, string(oracle.frames[0]), "fixture-cipher-agent")
				return
			}
			require.Equal(t, "error", event.Get("type").String(), event.Raw)
			require.EqualValues(t, expectedStatus, event.Get("status").Int())
			require.Equal(t, "encrypted_agent_recovery_readable_history_unsupported", event.Get("error.code").String())
			require.Equal(t, "before_dispatch", event.Get("phase").String())
			require.Equal(t, gjson.False, event.Get("request_written").Type)
			require.Empty(t, oracle.frames)
			require.Zero(t, oracle.ws)
			require.Zero(t, oracle.http)
		})
	}
}
