package service

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/requestcapture"
	coderws "github.com/coder/websocket"
	"github.com/google/uuid"
	"github.com/tidwall/gjson"
)

var errOpenAIWSTurnCanceled = errors.New("websocket response canceled by client")

// openAIWSTurnCancel belongs to one generation. The ingress reader uses it to
// route controls without another socket reader. The reader's waitMu protects
// all mutable fields.
type openAIWSTurnCancel struct {
	reader     *openAIWSIngressReader
	responseID string
	requested  bool
	onCancel   func(string)
	captureCtx context.Context
}

func openAIWSCancelFrame(frame openAIWSClientRead) (string, bool) {
	if frame.messageType != coderws.MessageText && frame.messageType != coderws.MessageBinary {
		return "", false
	}
	if strings.TrimSpace(gjson.GetBytes(frame.payload, "type").String()) != "response.cancel" || !gjson.ValidBytes(frame.payload) {
		return "", false
	}
	id := gjson.GetBytes(frame.payload, "response_id")
	if id.Exists() && id.Type != gjson.String {
		return "", false
	}
	return strings.TrimSpace(id.String()), true
}

func (r *openAIWSIngressReader) startTurnCancel(ctx context.Context, onCancel func(string)) *openAIWSTurnCancel {
	if r == nil {
		return nil
	}
	scope := &openAIWSTurnCancel{reader: r, onCancel: onCancel, captureCtx: ctx}
	r.waitMu.Lock()
	defer r.waitMu.Unlock()
	r.turnCancel = scope
	// Admission can finish after the reader queued a cancel. Keep ordinary
	// frames in their original order and route controls already received.
	kept := r.waitFrames[:0]
	for _, frame := range r.waitFrames {
		if !scope.consumeLocked(frame) {
			kept = append(kept, frame)
		}
	}
	clear(r.waitFrames[len(kept):])
	r.waitFrames = kept
	for pending := len(r.frames); pending > 0; pending-- {
		frame := <-r.frames
		if !scope.consumeLocked(frame) {
			r.frames <- frame
		}
	}
	return scope
}

func (t *openAIWSTurnCancel) consumeLocked(frame openAIWSClientRead) bool {
	if t == nil {
		return false
	}
	id, ok := openAIWSCancelFrame(frame)
	if !ok {
		return false
	}
	capture := requestcapture.FromContext(t.captureCtx)
	capture.SetProtocol("websocket")
	capture.ClientFrame(frame.payload)
	if frame.release != nil {
		frame.release()
	}
	if !t.requested && (id == "" || id == t.responseID) {
		t.requested = true
		t.onCancel(id)
	}
	return true
}

func (t *openAIWSTurnCancel) observeResponseID(id string) {
	if t == nil || id == "" {
		return
	}
	t.reader.waitMu.Lock()
	t.responseID = id
	t.reader.waitMu.Unlock()
}

func (t *openAIWSTurnCancel) finish() bool {
	if t == nil {
		return false
	}
	t.reader.waitMu.Lock()
	defer t.reader.waitMu.Unlock()
	if t.reader.turnCancel == t {
		t.reader.turnCancel = nil
	}
	return t.requested
}

func writeOpenAIWSLocalCancellation(write func([]byte) error, responseID, model string) error {
	if responseID == "" {
		responseID = "resp_ws_cancelled_" + uuid.NewString()
	}
	response := map[string]string{"id": responseID, "object": "response", "status": "cancelled", "model": model}
	message, err := json.Marshal(map[string]any{"type": "response.cancelled", "response": response})
	if err != nil {
		return err
	}
	return write(message)
}

// watchOpenAIWSNativeCancel starts the cancel writer only after
// response.create was sent. Cleanup joins the writer before lease reuse.
func watchOpenAIWSNativeCancel(ctx, requested context.Context, abort context.CancelCauseFunc, lease *openAIWSConnLease, responseID *string) func() {
	done := make(chan struct{})
	stop := context.AfterFunc(requested, func() {
		defer close(done)
		if ctx.Err() != nil {
			return
		}
		frame := map[string]string{"type": "response.cancel"}
		if *responseID != "" {
			frame["response_id"] = *responseID
		}
		if err := lease.WriteJSONWithContextTimeout(ctx, frame, openAIWSUsageDrainTimeout); err != nil {
			abort(errOpenAIWSTurnCanceled)
			return
		}
		// Let the provider return an authoritative terminal and any usage.
		timer := time.NewTimer(openAIWSUsageDrainTimeout)
		defer timer.Stop()
		select {
		case <-ctx.Done():
		case <-timer.C:
			abort(errOpenAIWSTurnCanceled)
		}
	})
	return func() {
		abort(nil)
		if !stop() {
			<-done
		}
	}
}
