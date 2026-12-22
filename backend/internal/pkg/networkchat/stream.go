package networkchat

import (
	"bytes"
	"encoding/json"
	"errors"
	"maps"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/Wei-Shaw/sub2api/internal/pkg/requestmodel"
	"github.com/Wei-Shaw/sub2api/internal/pkg/sse"
)

const networkStreamLimit = 4 << 20

var errNetworkStream = errors.New("invalid or incomplete network tool stream")

type streamObject = map[string]any

func streamJSON(data []byte) streamObject {
	var object streamObject
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	if !json.Valid(data) || decoder.Decode(&object) != nil {
		return nil
	}
	if _, conflict := requestmodel.ConflictingField("application/json", data); conflict {
		return nil
	}
	return object
}

func streamString(value any) string {
	text, _ := value.(string)
	return text
}

func collapseStream(protocol Protocol, raw []byte) ([]byte, error) {
	if len(raw) == 0 || len(raw) > networkStreamLimit || !utf8.Valid(raw) {
		return nil, errNetworkStream
	}
	var chat chatStream
	var messages messageStream
	var responses responseStream
	var gemini geminiStream
	var result streamObject
	var identity string
	done := false
	consume := func(event sse.Event) error {
		if event.Comment != nil {
			return nil
		}
		if done || event.Name == "error" || strings.HasSuffix(event.Name, ".error") || strings.HasSuffix(event.Name, ".failed") {
			return errNetworkStream
		}
		data := bytes.TrimSpace(event.Data)
		if bytes.Equal(data, []byte("[DONE]")) {
			if result == nil || (event.Name != "" && event.Name != "message" && event.Name != "done") {
				return errNetworkStream
			}
			done = true
			return nil
		}
		frame := streamJSON(data)
		if frame == nil || frame["error"] != nil || frame["type"] == "error" || protocol != Responses && streamRefusal(frame) {
			return errNetworkStream
		}
		kind := streamString(frame["type"])
		if event.Name != "" && event.Name != "message" {
			if kind != "" && kind != event.Name {
				return errNetworkStream
			}
			kind = event.Name
		}
		if kind == "response.error" || strings.HasSuffix(kind, ".failed") || kind == "response.cancelled" {
			return errNetworkStream
		}
		if result != nil {
			choices, ok := frame["choices"].([]any)
			if protocol == Chat && ok && len(choices) == 0 && frame["usage"] != nil && (frame["id"] == nil || frame["id"] == identity) {
				result["usage"] = frame["usage"]
				return nil
			}
			return errNetworkStream
		}
		var err error
		var id string
		switch protocol {
		case Chat:
			id = streamString(frame["id"])
			result, err = chat.accept(frame)
		case Messages:
			result, err = messages.accept(kind, frame)
		case Responses:
			response, _ := frame["response"].(streamObject)
			id = streamString(response["id"])
			result, err = responses.accept(kind, frame, response)
		case Gemini:
			id = streamString(frame["responseId"])
			result, err = gemini.accept(frame)
		default:
			return errNetworkStream
		}
		if id != "" {
			if identity != "" && identity != id {
				return errNetworkStream
			}
			identity = id
		}
		return err
	}
	decoder := sse.NewDecoder(networkStreamLimit)
	if err := decoder.Push(raw, consume); err != nil {
		return nil, err
	}
	if err := decoder.Finish(consume); err != nil || result == nil || (protocol == Chat && !done) {
		return nil, errNetworkStream
	}
	return json.Marshal(result)
}

type responseStream struct {
	refused   bool
	fragments []responseCallFragment
}

type responseCallFragment struct {
	index    json.Number
	id, name string
}

func streamRefusal(object streamObject) bool {
	if object["type"] == "refusal" || object["refusal"] != nil && object["refusal"] != "" {
		return true
	}
	content, _ := object["content"].([]any)
	for _, value := range content {
		part, _ := value.(streamObject)
		if part["type"] == "refusal" || part["refusal"] != nil {
			return true
		}
	}
	return false
}

func (state *responseStream) accept(kind string, frame, response streamObject) (streamObject, error) {
	if !strings.HasPrefix(kind, "response.") || response["error"] != nil {
		return nil, errNetworkStream
	}
	item, _ := frame["item"].(streamObject)
	part, _ := frame["part"].(streamObject)
	if strings.HasPrefix(kind, "response.output_item.") && streamString(item["type"]) == "" || item["error"] != nil || part["error"] != nil || item["type"] == "error" || part["type"] == "error" {
		return nil, errNetworkStream
	}
	state.refused = state.refused || strings.HasPrefix(kind, "response.refusal.") || streamRefusal(frame) || streamRefusal(item) || streamRefusal(part) || streamRefusal(response)
	if kind != "response.completed" && kind != "response.incomplete" {
		prior, _ := response["output"].([]any)
		for _, value := range prior {
			priorItem, _ := value.(streamObject)
			state.refused = state.refused || streamRefusal(priorItem)
			if priorItem["type"] == "function_call" {
				state.fragments = append(state.fragments, responseCallFragment{id: streamString(priorItem["id"]), name: streamString(priorItem["name"])})
			}
		}
	}
	if item["type"] == "function_call" || strings.HasPrefix(kind, "response.function_call_arguments.") {
		index, _ := frame["output_index"].(json.Number)
		id := streamString(frame["item_id"])
		if item["type"] == "function_call" {
			id = streamString(item["id"])
		}
		state.fragments = append(state.fragments, responseCallFragment{index: index, id: id, name: streamString(item["name"])})
	}
	if kind != "response.completed" && kind != "response.incomplete" {
		return nil, nil
	}
	incomplete := kind == "response.incomplete"
	if response["status"] != strings.TrimPrefix(kind, "response.") || !incomplete && response["incomplete_details"] != nil {
		return nil, errNetworkStream
	}
	output, ok := response["output"].([]any)
	if !ok && response["output"] != nil || !incomplete && !state.refused && len(output) == 0 {
		return nil, errNetworkStream
	}
	callsByID := make(map[string]streamObject)
	callsByName := make(map[string]bool)
	for _, value := range output {
		final, _ := value.(streamObject)
		if final == nil || final["error"] != nil || final["type"] == "error" || !incomplete && final["status"] != nil && final["status"] != "completed" {
			return nil, errNetworkStream
		}
		state.refused = state.refused || streamRefusal(final)
		if final["type"] != "function_call" {
			continue
		}
		name := streamString(final["name"])
		if incomplete || streamString(final["call_id"]) == "" || name == "" || streamJSON([]byte(streamString(final["arguments"]))) == nil {
			return nil, errNetworkStream
		}
		callsByName[name] = true
		if id := streamString(final["id"]); id != "" {
			if callsByID[id] != nil {
				return nil, errNetworkStream
			}
			callsByID[id] = final
		}
	}
	if state.refused && len(callsByName) > 0 {
		return nil, errNetworkStream
	}
	for _, fragment := range state.fragments {
		var match streamObject
		switch {
		case fragment.index != "":
			index, err := strconv.Atoi(string(fragment.index))
			if err != nil || index < 0 || index >= len(output) {
				return nil, errNetworkStream
			}
			match, _ = output[index].(streamObject)
		case fragment.id != "":
			match = callsByID[fragment.id]
		case callsByName[fragment.name]:
			continue
		}
		if match["type"] != "function_call" || fragment.id != "" && fragment.id != match["id"] || fragment.name != "" && fragment.name != match["name"] {
			return nil, errNetworkStream
		}
	}
	return response, nil
}

type chatStream struct {
	fields      map[string]*strings.Builder
	calls       []*streamCall
	annotations []any
	refused     bool
}

type streamCall struct {
	id, name, arguments strings.Builder
	kind                string
	extra               streamObject
}

func appendStreamText(dest *strings.Builder, value any) bool {
	text, ok := value.(string)
	if ok {
		dest.WriteString(text)
	}
	return ok
}

func (state *chatStream) accept(frame streamObject) (streamObject, error) {
	choices, _ := frame["choices"].([]any)
	if len(choices) != 1 {
		return nil, errNetworkStream
	}
	choice, _ := choices[0].(streamObject)
	delta, _ := choice["delta"].(streamObject)
	state.refused = state.refused || streamRefusal(choice) || streamRefusal(delta)
	if choice == nil || choice["error"] != nil || choice["message"] != nil || (choice["index"] != nil && choice["index"] != json.Number("0")) || (delta == nil && (choice["delta"] != nil || choice["finish_reason"] == nil)) {
		return nil, errNetworkStream
	}
	if state.fields == nil {
		state.fields = make(map[string]*strings.Builder)
	}
	for field, value := range delta {
		if value == nil {
			continue
		}
		switch field {
		case "role":
			if value != "assistant" {
				return nil, errNetworkStream
			}
		case "content", "reasoning", "reasoning_content", "refusal", "name":
			text, ok := value.(string)
			if !ok {
				return nil, errNetworkStream
			}
			if state.fields[field] == nil {
				state.fields[field] = new(strings.Builder)
			}
			state.fields[field].WriteString(text)
		case "annotations":
			items, ok := value.([]any)
			if !ok {
				return nil, errNetworkStream
			}
			state.annotations = append(state.annotations, items...)
		case "tool_calls":
			items, ok := value.([]any)
			if !ok {
				return nil, errNetworkStream
			}
			for _, item := range items {
				fragment, _ := item.(streamObject)
				index, _ := fragment["index"].(json.Number)
				position, err := strconv.Atoi(string(index))
				if err != nil || position < 0 || position > len(state.calls) {
					return nil, errNetworkStream
				}
				if position == len(state.calls) {
					state.calls = append(state.calls, new(streamCall))
				}
				call := state.calls[position]
				if fragment["type"] != nil {
					if fragment["type"] != "function" {
						return nil, errNetworkStream
					}
					call.kind = "function"
				}
				function, _ := fragment["function"].(streamObject)
				if fragment["error"] != nil || function["error"] != nil || streamRefusal(fragment) || streamRefusal(function) || (fragment["function"] != nil && function == nil) {
					return nil, errNetworkStream
				}
				if fragment["id"] != nil && !appendStreamText(&call.id, fragment["id"]) ||
					function["name"] != nil && !appendStreamText(&call.name, function["name"]) ||
					function["arguments"] != nil && !appendStreamText(&call.arguments, function["arguments"]) {
					return nil, errNetworkStream
				}
				if fragment["extra_content"] != nil {
					call.extra, _ = fragment["extra_content"].(streamObject)
				}
			}
		default:
			return nil, errNetworkStream
		}
	}
	if choice["finish_reason"] == nil {
		return nil, nil
	}
	switch choice["finish_reason"] {
	case "stop", "length", "content_filter", "refusal":
		if len(state.calls) != 0 {
			return nil, errNetworkStream
		}
	case "tool_calls":
		if len(state.calls) == 0 || state.refused {
			return nil, errNetworkStream
		}
	default:
		return nil, errNetworkStream
	}
	message := streamObject{"role": "assistant", "content": nil}
	for field, value := range state.fields {
		message[field] = value.String()
	}
	if len(state.annotations) != 0 {
		message["annotations"] = state.annotations
	}
	if len(state.calls) > 0 {
		calls := make([]streamObject, 0, len(state.calls))
		ids := make(map[string]bool)
		for _, call := range state.calls {
			id, name, arguments := call.id.String(), call.name.String(), call.arguments.String()
			if id == "" || ids[id] || name == "" || call.kind == "" || streamJSON([]byte(arguments)) == nil {
				return nil, errNetworkStream
			}
			ids[id] = true
			tool := streamObject{"id": id, "type": call.kind, "function": streamObject{"name": name, "arguments": arguments}}
			if call.extra != nil {
				tool["extra_content"] = call.extra
			}
			calls = append(calls, tool)
		}
		message["tool_calls"] = calls
	}
	delete(choice, "delta")
	choice["message"] = message
	frame["object"] = "chat.completion"
	return frame, nil
}

type messageStream struct {
	message, block         streamObject
	content                []streamObject
	text, signature, input strings.Builder
	tools                  map[string]bool
	refused                bool
}

func (state *messageStream) accept(kind string, frame streamObject) (streamObject, error) {
	if kind == "ping" {
		return nil, nil
	}
	if kind == "message_start" {
		message, _ := frame["message"].(streamObject)
		if content, ok := message["content"].([]any); message["content"] != nil && (!ok || len(content) > 0) {
			return nil, errNetworkStream
		}
		if state.message != nil || message == nil || message["error"] != nil || message["stop_reason"] != nil || (message["role"] != nil && message["role"] != "assistant") {
			return nil, errNetworkStream
		}
		state.message = message
		state.tools = make(map[string]bool)
		return nil, nil
	}
	if state.message == nil || (state.message["stop_reason"] != nil && kind != "message_stop") {
		return nil, errNetworkStream
	}
	if strings.HasPrefix(kind, "content_block_") && frame["index"] != json.Number(strconv.Itoa(len(state.content))) {
		return nil, errNetworkStream
	}
	delta, _ := frame["delta"].(streamObject)
	state.refused = state.refused || streamRefusal(delta) || streamRefusal(state.message)
	if delta["error"] != nil {
		return nil, errNetworkStream
	}
	switch kind {
	case "content_block_start":
		block, _ := frame["content_block"].(streamObject)
		if state.block != nil || block == nil || block["error"] != nil || streamString(block["type"]) == "" {
			return nil, errNetworkStream
		}
		state.block = block
		state.refused = state.refused || streamRefusal(block)
	case "content_block_delta":
		if state.block == nil || delta == nil {
			return nil, errNetworkStream
		}
		var valid bool
		switch {
		case state.block["type"] == "thinking" && delta["type"] == "thinking_delta":
			valid = appendStreamText(&state.text, delta["thinking"])
		case state.block["type"] == "thinking" && delta["type"] == "signature_delta":
			valid = appendStreamText(&state.signature, delta["signature"])
		case state.block["type"] == "text" && delta["type"] == "text_delta":
			valid = appendStreamText(&state.text, delta["text"])
		case state.block["type"] == "tool_use" && delta["type"] == "input_json_delta":
			valid = appendStreamText(&state.input, delta["partial_json"])
		}
		if !valid {
			return nil, errNetworkStream
		}
	case "content_block_stop":
		block := state.block
		if block == nil {
			return nil, errNetworkStream
		}
		switch block["type"] {
		case "tool_use":
			id := streamString(block["id"])
			input, ok := block["input"].(streamObject)
			if !ok && block["input"] != nil {
				return nil, errNetworkStream
			}
			if state.input.Len() > 0 {
				if len(input) > 0 {
					return nil, errNetworkStream
				}
				input = streamJSON([]byte(state.input.String()))
			}
			if id == "" || state.tools[id] || streamString(block["name"]) == "" || input == nil {
				return nil, errNetworkStream
			}
			state.tools[id] = true
			block["input"] = input
		case "thinking":
			block["thinking"] = streamString(block["thinking"]) + state.text.String()
			if state.signature.Len() > 0 {
				block["signature"] = streamString(block["signature"]) + state.signature.String()
			}
		case "text":
			block["text"] = streamString(block["text"]) + state.text.String()
		}
		state.content = append(state.content, block)
		state.block = nil
		state.text.Reset()
		state.input.Reset()
		state.signature.Reset()
	case "message_delta":
		if state.block != nil || delta == nil || delta["stop_reason"] == nil {
			return nil, errNetworkStream
		}
		state.message["stop_reason"] = delta["stop_reason"]
		state.message["stop_sequence"] = delta["stop_sequence"]
		if usage, ok := frame["usage"].(streamObject); ok {
			if current, ok := state.message["usage"].(streamObject); ok {
				maps.Copy(current, usage)
			} else {
				state.message["usage"] = usage
			}
		}
	case "message_stop":
		reason := state.message["stop_reason"]
		if state.block != nil {
			return nil, errNetworkStream
		}
		switch reason {
		case "tool_use":
			if len(state.tools) == 0 || state.refused {
				return nil, errNetworkStream
			}
		case "end_turn", "stop_sequence", "max_tokens", "model_context_window_exceeded", "refusal":
			if len(state.tools) > 0 {
				return nil, errNetworkStream
			}
		default:
			return nil, errNetworkStream
		}
		state.message["content"] = state.content
		return state.message, nil
	default:
		return nil, errNetworkStream
	}
	return nil, nil
}

type geminiStream struct {
	parts           []any
	called, blocked bool
}

func (state *geminiStream) accept(frame streamObject) (streamObject, error) {
	candidates, _ := frame["candidates"].([]any)
	feedback, _ := frame["promptFeedback"].(streamObject)
	if feedback["blockReason"] != nil {
		if len(candidates) == 0 && !state.called && streamString(feedback["blockReason"]) != "" {
			return frame, nil
		}
		state.blocked = true
	}
	if len(candidates) != 1 {
		return nil, errNetworkStream
	}
	candidate, _ := candidates[0].(streamObject)
	if candidate == nil || candidate["error"] != nil || candidate["index"] != nil && candidate["index"] != json.Number("0") {
		return nil, errNetworkStream
	}
	ratings, _ := candidate["safetyRatings"].([]any)
	for _, value := range ratings {
		rating, _ := value.(streamObject)
		if rating["blocked"] == true {
			state.blocked = true
		}
	}
	content, _ := candidate["content"].(streamObject)
	state.blocked = state.blocked || streamRefusal(candidate) || streamRefusal(content)
	if (candidate["content"] != nil && content == nil) || content["error"] != nil || content["role"] != nil && content["role"] != "model" {
		return nil, errNetworkStream
	}
	items, ok := content["parts"].([]any)
	if !ok && content["parts"] != nil {
		return nil, errNetworkStream
	}
	for _, item := range items {
		part, _ := item.(streamObject)
		if part == nil || part["error"] != nil || part["function_call"] != nil {
			return nil, errNetworkStream
		}
		if part["functionCall"] != nil {
			state.called = true
			call, _ := part["functionCall"].(streamObject)
			args, _ := call["args"].(streamObject)
			if streamString(call["name"]) == "" || args == nil || call["partialArgs"] != nil || call["willContinue"] == true {
				return nil, errNetworkStream
			}
		}
		state.parts = append(state.parts, part)
	}
	if candidate["finishReason"] == nil {
		return nil, nil
	}
	if state.blocked && state.called {
		return nil, errNetworkStream
	}
	switch candidate["finishReason"] {
	case "STOP":
		if len(state.parts) == 0 && !state.blocked {
			return nil, errNetworkStream
		}
	case "MAX_TOKENS", "SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT", "IMAGE_RECITATION":
		if state.called {
			return nil, errNetworkStream
		}
	default:
		return nil, errNetworkStream
	}
	candidate["content"] = streamObject{"role": "model", "parts": state.parts}
	return frame, nil
}
