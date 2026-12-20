package service

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/tidwall/gjson"
)

const acceptanceMaxOutput = 1024
const acceptanceReadLimit = 512 << 10

func acceptanceError(status int, body []byte) string {
	if status == 429 || status >= 500 || status == 401 || status == 403 {
		return "temporary"
	}
	code := gjson.GetBytes(body, "error.code").String()
	param := gjson.GetBytes(body, "error.param").String()
	if status == 400 || status == 422 {
		if code == "unsupported_parameter" || code == "unsupported_value" {
			switch param {
			case "reasoning.effort":
				return "unsupported_effort"
			case "tools", "tool_choice":
				return "unsupported_tool"
			case "stream":
				return "unsupported_stream"
			}
		}
	}
	return "unverified"
}

func acceptanceEvent(raw []byte) (gjson.Result, string) {
	if !gjson.ValidBytes(raw) {
		return gjson.Result{}, "incomplete"
	}
	event := gjson.ParseBytes(raw)
	switch event.Get("type").String() {
	case "response.completed", "response.done":
		return event.Get("response"), ""
	case "error":
		return gjson.Result{}, acceptanceError(int(event.Get("status").Int()), raw)
	case "response.incomplete", "response.failed", "response.cancelled":
		return gjson.Result{}, "incomplete"
	}
	return gjson.Result{}, ""
}

func acceptanceHTTP(response *http.Response, stream bool) (gjson.Result, string) {
	defer response.Body.Close()
	reader := io.LimitReader(response.Body, acceptanceReadLimit+1)
	if response.StatusCode != http.StatusOK || !stream {
		body, err := io.ReadAll(reader)
		if err != nil || len(body) > acceptanceReadLimit {
			return gjson.Result{}, "incomplete"
		}
		if response.StatusCode != http.StatusOK {
			return gjson.Result{}, acceptanceError(response.StatusCode, body)
		}
		if !gjson.ValidBytes(body) {
			return gjson.Result{}, "incomplete"
		}
		return gjson.ParseBytes(body), ""
	}
	if !strings.HasPrefix(strings.ToLower(response.Header.Get("Content-Type")), "text/event-stream") {
		return gjson.Result{}, "incomplete"
	}
	scanner := bufio.NewScanner(reader)
	scanner.Buffer(make([]byte, 4096), acceptanceReadLimit)
	for scanner.Scan() {
		line := scanner.Bytes()
		if !bytes.HasPrefix(line, []byte("data:")) {
			continue
		}
		answer, reason := acceptanceEvent(bytes.TrimSpace(line[5:]))
		if answer.Exists() || reason != "" {
			return answer, reason
		}
	}
	return gjson.Result{}, "incomplete"
}

func acceptanceText(answer gjson.Result) string {
	var text strings.Builder
	for _, item := range answer.Get("output").Array() {
		if item.Get("type").String() != "message" || item.Get("role").String() != "assistant" {
			continue
		}
		for _, part := range item.Get("content").Array() {
			if part.Get("type").String() == "output_text" {
				text.WriteString(part.Get("text").String())
			}
		}
	}
	return strings.TrimSpace(text.String())
}

func (runner *AccountAcceptance) probe(ctx context.Context, account *Account, scope AcceptanceScope, revision, estimate string) (string, int) {
	service := runner.tests
	base, err := service.validateUpstreamBaseURL(account.GetOpenAIBaseURL())
	if err != nil {
		return "configuration", 0
	}
	endpoint := buildOpenAIResponsesURL(base)
	proxy := ""
	if account.ProxyID != nil {
		proxy = account.Proxy.URL()
		if proxy == "" {
			return "configuration", 0
		}
	}
	challenge := uuid.NewString()
	tools := scope.count() == 2
	high := scope.Suite == "quick" || scope.Suite == "xhigh"
	input := []any{map[string]any{"role": "user", "content": "Reply with exactly OK."}}
	if tools {
		input[0] = map[string]any{"role": "user", "content": "Call verify with nonce " + challenge + ". Then reply with only the returned value."}
	}
	var conn openAIWSClientConn
	var requests int
	var expected, previousID string
	for round := 0; round < scope.count(); round++ {
		current, loadErr := runner.load(ctx, account.ID)
		if loadErr != nil || runner.revision(current, scope) != revision || runner.estimate(scope) != estimate || ctx.Err() != nil {
			return "changed", requests
		}
		payload := map[string]any{"model": scope.Model, "input": input, "store": false, "max_output_tokens": acceptanceMaxOutput}
		if high {
			payload["reasoning"] = map[string]string{"effort": "xhigh"}
		}
		if tools {
			payload["tools"] = []any{map[string]any{"type": "function", "name": "verify", "strict": true, "parameters": map[string]any{"type": "object", "properties": map[string]any{"nonce": map[string]string{"type": "string"}}, "required": []string{"nonce"}, "additionalProperties": false}}}
			payload["tool_choice"] = "required"
			payload["parallel_tool_calls"] = false
			if round == 1 {
				payload["tool_choice"] = "none"
			}
		}
		headers := make(http.Header)
		headers.Set("Authorization", "Bearer "+account.GetOpenAIApiKey())
		applyOpenAIAPIKeyIdentityHeaders(headers, account, account.GetOpenAIUserAgent())
		account.ApplyHeaderOverridesWithContext(ctx, headers)
		var answer gjson.Result
		var reason string
		if scope.Protocol == "ws" {
			if conn == nil {
				gateway := service.openaiGatewayService
				wsURL, urlErr := gateway.buildOpenAIResponsesWSURL(account)
				if urlErr != nil {
					return "configuration", requests
				}
				headers.Set("OpenAI-Beta", "responses_websockets=2026-02-06")
				conn, _, _, err = gateway.getOpenAIWSPassthroughDialer().Dial(ctx, wsURL, headers, proxy)
				if err != nil {
					return "temporary", requests
				}
				defer conn.Close()
			}
			payload["type"] = "response.create"
			requests++
			if conn.WriteJSON(ctx, payload) != nil {
				return "unknown", requests
			}
			for remaining := acceptanceReadLimit; remaining > 0; {
				frame, readErr := conn.ReadMessage(ctx)
				if readErr != nil || len(frame) == 0 || len(frame) > remaining {
					return "incomplete", requests
				}
				remaining -= len(frame)
				answer, reason = acceptanceEvent(frame)
				if answer.Exists() || reason != "" {
					break
				}
			}
		} else {
			stream := scope.Protocol == "sse"
			payload["stream"] = stream
			body, marshalErr := json.Marshal(payload)
			if marshalErr != nil {
				return "configuration", requests
			}
			request, requestErr := http.NewRequestWithContext(WithHTTPUpstreamRedirectsDisabled(WithHTTPUpstreamProfile(ctx, HTTPUpstreamProfileOpenAI)), http.MethodPost, endpoint, bytes.NewReader(body))
			if requestErr != nil || service.httpUpstream == nil {
				return "configuration", requests
			}
			request.Header = headers
			headers.Set("Content-Type", "application/json")
			headers.Set("Accept", "application/json")
			if stream {
				headers.Set("Accept", "text/event-stream")
			}
			requests++
			response, sendErr := service.httpUpstream.DoWithTLS(request, proxy, account.ID, account.Concurrency, service.tlsFPProfileService.ResolveTLSProfile(account))
			if sendErr != nil || response == nil {
				if response != nil && response.Body != nil {
					response.Body.Close()
				}
				return "unknown", requests
			}
			answer, reason = acceptanceHTTP(response, stream)
		}
		if reason != "" {
			return reason, requests
		}
		responseID := answer.Get("id").String()
		if responseID == "" || responseID == previousID || answer.Get("status").String() != "completed" {
			return "incomplete", requests
		}
		if answer.Get("model").String() != scope.Model {
			return "model_unverified", requests
		}
		if high && answer.Get("reasoning.effort").String() != "" && answer.Get("reasoning.effort").String() != "xhigh" {
			return "effort_mismatch", requests
		}
		calls := answer.Get(`output.#(type=="function_call")#`).Array()
		if tools && round == 0 {
			if len(calls) != 1 || calls[0].Get("name").String() != "verify" {
				return "tool_unverified", requests
			}
			callID := calls[0].Get("call_id").String()
			arguments := calls[0].Get("arguments").String()
			var args map[string]string
			if !acceptanceModel.MatchString(callID) || len(arguments) > 256 || json.Unmarshal([]byte(arguments), &args) != nil || len(args) != 1 || args["nonce"] != challenge {
				return "tool_unverified", requests
			}
			expected = uuid.NewString()
			previousID = responseID
			input = append(input, map[string]string{"type": "function_call", "call_id": callID, "name": "verify", "arguments": arguments}, map[string]string{"type": "function_call_output", "call_id": callID, "output": expected})
			continue
		}
		if len(calls) != 0 {
			return "incomplete", requests
		}
		if tools {
			if acceptanceText(answer) != expected {
				return "loop_unverified", requests
			}
			return "loop_verified", requests
		}
		if acceptanceText(answer) != "OK" {
			return "incomplete", requests
		}
		if high {
			return "parameter_only", requests
		}
		return "verified", requests
	}
	return "unknown", requests
}
