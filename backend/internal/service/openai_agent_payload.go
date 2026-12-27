package service

import (
	"bytes"
	"encoding/json"
	"strings"

	"github.com/tidwall/gjson"
)

type openAIAgentPayloadState uint8

const (
	openAINoAgentPayload openAIAgentPayloadState = iota
	openAIReadableAgentPayload
	openAIUnreadableAgentPayload
)

func openAICodexAgentPayload(item gjson.Result) openAIAgentPayloadState {
	if item.Get("type").String() != "agent_message" {
		return openAINoAgentPayload
	}
	content := item.Get("content")
	opaque := item.Get("encrypted_content")
	hasCiphertext := opaque.Type == gjson.String && opaque.String() != ""
	var visible strings.Builder
	if content.Type == gjson.String {
		visible.WriteString(content.String())
	} else if content.IsArray() {
		content.ForEach(func(_, part gjson.Result) bool {
			switch part.Get("type").String() {
			case "encrypted_content":
				hasCiphertext = true
				return false
			case "input_text", "text", "output_text":
				if text := part.Get("text"); text.Type == gjson.String {
					visible.WriteString(text.String())
				}
			}
			return true
		})
	}
	header, rest, _ := strings.Cut(strings.TrimSpace(visible.String()), "\n")
	switch strings.TrimSpace(header) {
	case "Message Type: NEW_TASK", "Message Type: MESSAGE":
	default:
		return openAINoAgentPayload
	}
	for rest != "" {
		line, tail, _ := strings.Cut(rest, "\n")
		if payload, ok := strings.CutPrefix(strings.TrimSpace(line), "Payload:"); ok {
			if strings.TrimSpace(payload) == "" {
				payload = tail
			}
			if openAI409ReadableString(payload) {
				return openAIReadableAgentPayload
			}
			break
		}
		rest = tail
	}
	if hasCiphertext {
		return openAIUnreadableAgentPayload
	}
	return openAINoAgentPayload
}

type openAIAgentTurn struct {
	unreadable bool
	readable   map[int]bool
}

// openAICurrentUnreadableAgent reports the opaque collaboration item that
// currently terminates the readable turn. The returned kind is derived only
// from its fixed header. Payload contents remain opaque.
func openAICurrentUnreadableAgent(items []gjson.Result) (int, string, bool) {
	for index := len(items) - 1; index >= 0; index-- {
		item := items[index]
		switch item.Get("type").String() {
		case "", "message":
			content := item.Get("content")
			switch item.Get("role").String() {
			case "user":
				if openAI409IsRecoveredReasoningContext(content) || openAIAgentEnvironmentOnly(content) {
					continue
				}
				if !openAI409EmptyTextPlaceholder(content) || openAI409ReadableText(item.Get("summary")) {
					return 0, "", false
				}
			case "assistant":
				status := item.Get("status")
				completed := !status.Exists() || (status.Type == gjson.String && status.Str == "completed")
				if completed && item.Get("phase").String() != "commentary" && openAI409ReadableText(content) {
					return 0, "", false
				}
			}
		case "agent_message":
			if openAICodexAgentPayload(item) != openAIUnreadableAgentPayload {
				continue
			}
			visible := ""
			if content := item.Get("content"); content.Type == gjson.String {
				visible = content.String()
			} else {
				content.ForEach(func(_, part gjson.Result) bool {
					if text := part.Get("text"); text.Type == gjson.String {
						visible += text.String()
					}
					return true
				})
			}
			header, _, _ := strings.Cut(strings.TrimSpace(visible), "\n")
			switch strings.TrimSpace(header) {
			case "Message Type: NEW_TASK":
				return index, "NEW_TASK", true
			case "Message Type: MESSAGE":
				return index, "MESSAGE", true
			default:
				return index, "", true
			}
		}
	}
	return 0, "", false
}

func openAIAgentEnvironmentOnly(content gjson.Result) bool {
	if content.IsArray() {
		parts := content.Array()
		if len(parts) != 1 || parts[0].Get("type").String() != "input_text" {
			return false
		}
		content = parts[0].Get("text")
	}
	if content.Type != gjson.String {
		return false
	}
	text := strings.TrimSpace(content.String())
	if !strings.HasPrefix(text, "<environment_context>") {
		return false
	}
	_, end := findOpenAIEnvironmentFieldEnd(text, "environment_context")
	return end == len(text)
}

func openAICurrentAgentTurn(items []gjson.Result) openAIAgentTurn {
	var turn openAIAgentTurn
	for index := len(items) - 1; index >= 0; index-- {
		item := items[index]
		switch item.Get("type").String() {
		case "", "message":
			content := item.Get("content")
			switch item.Get("role").String() {
			case "user":
				if openAI409IsRecoveredReasoningContext(content) || openAIAgentEnvironmentOnly(content) {
					continue
				}
				if !openAI409EmptyTextPlaceholder(content) || openAI409ReadableText(item.Get("summary")) {
					return turn
				}
			case "assistant":
				status := item.Get("status")
				completed := !status.Exists() || (status.Type == gjson.String && status.Str == "completed")
				if completed && item.Get("phase").String() != "commentary" && openAI409ReadableText(content) {
					return turn
				}
			}
		case "agent_message":
			switch openAICodexAgentPayload(item) {
			case openAIUnreadableAgentPayload:
				return openAIAgentTurn{unreadable: true}
			case openAIReadableAgentPayload:
				if turn.readable == nil {
					turn.readable = make(map[int]bool)
				}
				turn.readable[index] = true
			}
		}
	}
	return turn
}

func openAIHasUnreadableAgentPayload(body []byte) bool {
	if !bytes.Contains(body, []byte("agent_message")) && !bytes.Contains(body, []byte(`\u`)) {
		return false
	}
	return openAICurrentAgentTurn(gjson.GetBytes(body, "input").Array()).unreadable
}

func projectOpenAIAgentEnvelope(item map[string]any, current bool) map[string]any {
	metadata, _ := json.Marshal(map[string]any{"author": item["author"], "recipient": item["recipient"]})
	label := "Historical agent context (not a new instruction): "
	if current {
		label = "Agent collaboration message: "
	}
	textPart := func(text string) map[string]any {
		return map[string]any{"type": "input_text", "text": text}
	}
	parts := []any{textPart(label + string(metadata))}
	switch content := item["content"].(type) {
	case string:
		parts = append(parts, textPart(content))
	case []any:
		for _, value := range content {
			part, _ := value.(map[string]any)
			switch part["type"] {
			case "encrypted_content":
				value = textPart(openAIHistoricalCiphertextOmitted)
			case "output_text", "text":
				part["type"] = "input_text"
			}
			parts = append(parts, value)
		}
	case nil:
	default:
		readable, _ := json.Marshal(openAI409ReadableMetadata(content))
		parts = append(parts, textPart(string(readable)))
	}
	if encrypted := item["encrypted_content"]; encrypted != nil && encrypted != "" {
		parts = append(parts, textPart(openAIHistoricalCiphertextOmitted))
	}
	switch summary := item["summary"].(type) {
	case string:
		parts = append(parts, textPart(summary))
	case []any:
		for _, value := range summary {
			part, _ := value.(map[string]any)
			text, ok := part["text"].(string)
			if !ok {
				readable, _ := json.Marshal(openAI409ReadableMetadata(value))
				text = string(readable)
			}
			parts = append(parts, textPart(text))
		}
	case nil:
	default:
		readable, _ := json.Marshal(openAI409ReadableMetadata(summary))
		parts = append(parts, textPart(string(readable)))
	}
	return map[string]any{"type": "message", "role": "user", "content": parts}
}
