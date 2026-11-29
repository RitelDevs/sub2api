package service

import (
	"encoding/json"
	"errors"
	"strings"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/tidwall/gjson"
)

// This local protocol refusal must never count against the upstream account.
var ErrOpenAIWSUnsupportedWarmup = errors.New("unsupported websocket HTTP bridge warmup")

const (
	openAIWSHTTPWarmupLimit  = 8 << 20
	openAIWSHTTPWarmupPrefix = "resp_sub2api_prewarm_"
)

// IsOpenAIWSHTTPWarmupResponseID reports whether a response ID belongs to the
// namespace for bridge prefill IDs. These IDs never have an upstream owner.
func IsOpenAIWSHTTPWarmupResponseID(responseID string) bool {
	return strings.HasPrefix(responseID, openAIWSHTTPWarmupPrefix)
}

type openAIWSHTTPWarmup struct {
	responseID string
	defaults   []byte
	identity   openAIWSBridgeIdentity
	windowID   string
}

func openAIWSWarmupRefusal() error {
	return NewOpenAIWSClientCloseError(coderws.StatusPolicyViolation,
		"unsupported websocket prefill or continuation; no generation was sent", ErrOpenAIWSUnsupportedWarmup)
}

// A non-generating prefill has no provider response or owner to publish.
// Acknowledge it locally and retain its bounded, same-socket context.
func (w *openAIWSHTTPWarmup) accept(c *gin.Context, source []byte, model, windowID string, turn int, write func([]byte) error) (*OpenAIForwardResult, bool, error) {
	generate := gjson.GetBytes(source, "generate")
	if !generate.Exists() {
		return nil, false, nil
	}
	if !openAIEncryptedJSONUnambiguous(source) || (generate.Type != gjson.True && generate.Type != gjson.False) {
		return nil, true, openAIWSWarmupRefusal()
	}
	if generate.Type == gjson.True {
		return nil, false, nil
	}
	input := gjson.GetBytes(source, "input")
	hasReference := func(field string) bool {
		value := gjson.GetBytes(source, field)
		return value.Exists() && value.Type != gjson.Null && (value.Type != gjson.String || value.String() != "")
	}
	if turn != 1 || len(source) > openAIWSHTTPWarmupLimit || (input.Type != gjson.Null && !input.IsArray()) ||
		hasReference("previous_response_id") || hasReference("conversation") || hasReference("prompt") {
		return nil, true, openAIWSWarmupRefusal()
	}
	w.responseID = openAIWSHTTPWarmupPrefix + uuid.NewString()
	w.defaults = source // The ingress owns an immutable source copy.
	w.identity = openAIWSBridgeFrameIdentity(c, source)
	w.windowID = windowID
	response := map[string]any{"id": w.responseID, "object": "response", "created_at": time.Now().Unix(), "model": model, "status": "in_progress", "output": []any{}, "error": nil}
	for n, event := range []string{"response.created", "response.completed"} {
		if n == 1 {
			response["status"] = "completed"
			response["usage"] = map[string]int{"input_tokens": 0, "output_tokens": 0, "total_tokens": 0}
		}
		raw, err := json.Marshal(map[string]any{"type": event, "sequence_number": n, "response": response})
		if err != nil {
			return nil, true, err
		}
		if err = write(raw); err != nil {
			return nil, true, NewOpenAIWSClientCloseError(coderws.StatusNormalClosure, "client disconnected during local warmup", err)
		}
	}
	return &OpenAIForwardResult{RequestID: w.responseID, Model: model, Stream: true, OpenAIWSMode: true}, true, nil
}

// Resolve only the private warmup anchor returned on this socket. Unknown
// pointers retain their existing owner checks; nothing is learned in Redis.
func (w *openAIWSHTTPWarmup) nextFrame(c *gin.Context, raw []byte, limit int64) ([]byte, error) {
	previousID := strings.TrimSpace(gjson.GetBytes(raw, "previous_response_id").String())
	usesWarmup := IsOpenAIWSHTTPWarmupResponseID(previousID)
	if usesWarmup && previousID != w.responseID {
		return nil, openAIWSWarmupRefusal()
	}
	if w.defaults == nil {
		return raw, nil
	}
	warmup := *w
	*w = openAIWSHTTPWarmup{}
	windowID := openAIWSPayloadCodexWindowID(raw)
	if warmup.identity.conflicts(openAIWSBridgeFrameIdentity(c, raw)) ||
		(warmup.windowID != "" && windowID != "" && windowID != warmup.windowID) {
		if usesWarmup {
			return nil, openAIWSWarmupRefusal()
		}
		return raw, nil
	}
	if !openAIEncryptedJSONUnambiguous(raw) {
		return nil, openAIWSWarmupRefusal()
	}
	var previous, current map[string]json.RawMessage
	if json.Unmarshal(warmup.defaults, &previous) != nil || json.Unmarshal(raw, &current) != nil || current == nil {
		return nil, openAIWSWarmupRefusal()
	}
	for key, value := range previous {
		switch key {
		case "type", "generate", "input", "previous_response_id", "conversation", "prompt":
			continue
		}
		if _, present := current[key]; !present {
			current[key] = value
		}
	}
	if usesWarmup {
		prefillModel := strings.TrimSpace(gjson.GetBytes(warmup.defaults, "model").String())
		currentModel := strings.TrimSpace(gjson.GetBytes(raw, "model").String())
		if currentModel != "" && prefillModel != "" && currentModel != prefillModel {
			return nil, openAIWSWarmupRefusal()
		}
		delete(current, "previous_response_id")
		var prefix []json.RawMessage
		if input := previous["input"]; len(input) > 0 && json.Unmarshal(input, &prefix) != nil {
			return nil, openAIWSWarmupRefusal()
		}
		if len(prefix) > 0 {
			var delta []json.RawMessage
			if input := current["input"]; len(input) > 0 && json.Unmarshal(input, &delta) != nil {
				return nil, openAIWSWarmupRefusal()
			}
			merged, err := json.Marshal(append(prefix, delta...))
			if err != nil {
				return nil, err
			}
			current["input"] = merged
		}
	}
	next, err := json.Marshal(current)
	if err != nil {
		return nil, err
	}
	if limit > 0 && int64(len(next)) > limit {
		return nil, NewOpenAIWSClientCloseError(coderws.StatusMessageTooBig, "expanded websocket prefill exceeds the message limit", ErrOpenAIWSUnsupportedWarmup)
	}
	return next, nil
}
