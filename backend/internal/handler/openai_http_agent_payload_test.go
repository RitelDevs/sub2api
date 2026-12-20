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
			output = agent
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
	settings := service.NewSettingService(&omit409SettingsRepo{enabled: true}, cfg)
	handler := newOpenAIResponsesFailoverTestHandlerWithSettings(t, testutil.NewRealHTTPUpstream(cfg), repository.NewGatewayCache(clients()), settings, account)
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
		if instructions != "" {
			body["instructions"] = instructions
		}
		request, err := http.NewRequest(http.MethodPost, gateway.URL+"/v1/responses", strings.NewReader(httpRebuildJSON(body)))
		require.NoError(t, err)
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("session_id", session)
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
		require.JSONEq(t, agent, issue758CompletedResponse(t, answer, stream).Get("output.0").Raw)
		owners := issue805Owners(t, clients())
		require.Len(t, owners, 1)
		for _, owner := range owners {
			require.True(t, issue805CompletedOwner(owner, account.ID))
		}
	}
	session := originalSession
	input, instructions := httpRebuildMessage("user", "An unrelated earlier request")+","+agent, ""
	switch scenario {
	case "instructions":
		input, instructions = agent, "Follow the project conventions"
	case "bare_unreadable", "native_owner_only":
		input = agent
	case "different_session":
		session = "fixture-http-agent-other"
	}
	status, contentType, answer := post(session, input, instructions)
	mutex.Lock()
	defer mutex.Unlock()
	switch scenario {
	case "old_user", "instructions", "bare_unreadable", "different_session":
		require.Equal(t, http.StatusUnprocessableEntity, status, "content type=%s, provider sends=%d, answer=%s", contentType, len(sent), answer)
		require.Contains(t, contentType, "application/json")
		require.Equal(t, "encrypted_agent_recovery_readable_history_unsupported", gjson.Get(answer, "error.code").String())
		require.NotContains(t, answer, "fixture-opaque-payload")
		if scenario == "different_session" {
			require.Len(t, sent, 1, "only the original session may reach the provider")
		} else {
			require.Empty(t, sent)
		}
	case "readable":
		require.Equal(t, http.StatusOK, status, answer)
		issue758CompletedResponse(t, answer, stream)
		require.Len(t, sent, 1)
		require.Contains(t, gjson.GetBytes(sent[0], "input").Raw, payload)
		require.NotContains(t, string(sent[0]), "fixture-opaque-payload")
	case "native_owner", "native_owner_only":
		require.Equal(t, http.StatusOK, status, answer)
		issue758CompletedResponse(t, answer, stream)
		require.Len(t, sent, 2)
		require.JSONEq(t, "["+input+"]", gjson.GetBytes(sent[1], "input").Raw, "the original owner must receive the intact envelope, not the seed shadow")
		require.NotContains(t, string(sent[1]), "Delegate a fixture task")
	}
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
		{"empty_reply_envelope", "Message Type: MESSAGE\nPayload:\n", "", result},
		{"past_assignment", task, `{"role":"assistant","content":"done"},{"role":"user","content":"new fixture task"},`, result},
		{"inline_image_output", "fixture delegated history", "", `[{"type":"input_image","image_url":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="}]`},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			clients := issue805Redis(t)
			oracle := &issue805Oracle{}
			headers := http.Header{"Session_id": {"fixture-history-session"}, "Thread-Id": {"fixture-history-thread"}}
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
			require.Equal(t, "error", event.Get("type").String(), event.Raw)
			require.EqualValues(t, http.StatusUnprocessableEntity, event.Get("status").Int())
			require.Equal(t, "encrypted_agent_recovery_readable_history_unsupported", event.Get("error.code").String())
			require.Equal(t, "before_dispatch", event.Get("phase").String())
			require.Equal(t, gjson.False, event.Get("request_written").Type)
			require.Empty(t, oracle.frames)
			require.Zero(t, oracle.ws)
			require.Zero(t, oracle.http)
		})
	}
}
