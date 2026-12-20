package handler

import (
	"context"
	"sync"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/tidwall/gjson"
)

type openAIRitelWSReceipt interface {
	Context(context.Context) context.Context
	Selected(*service.Account, service.OpenAIAccountScheduleDecision)
	Finish(*service.OpenAIForwardResult, bool)
}

type openAIRitelSessionWS struct {
	mu           sync.Mutex
	begin        func([]byte, string) openAIRitelWSReceipt
	current      openAIRitelWSReceipt
	turn         int
	model        string
	canLearn     bool
	attemptEnded bool
	deliveredID  string
	terminal     string
	pending      *service.OpenAIForwardResult
}

func (session *openAIRitelSessionWS) start(turn int, frame []byte, model string) {
	session.mu.Lock()
	defer session.mu.Unlock()
	session.finishLocked(nil)
	session.current = session.begin(frame, model)
	session.turn, session.model = turn, model
	generate := gjson.GetBytes(frame, "generate")
	session.canLearn = !generate.Exists() || generate.Type == gjson.True
}

func (session *openAIRitelSessionWS) selectionContext(ctx context.Context) context.Context {
	session.mu.Lock()
	defer session.mu.Unlock()
	if session.current == nil {
		return ctx
	}
	return session.current.Context(ctx)
}

func (session *openAIRitelSessionWS) selected(account *service.Account, decision service.OpenAIAccountScheduleDecision) {
	session.mu.Lock()
	defer session.mu.Unlock()
	if session.current != nil {
		session.current.Selected(account, decision)
	}
}

func (session *openAIRitelSessionWS) attempt() {
	session.mu.Lock()
	defer session.mu.Unlock()
	session.turn = 1
	session.resetAttemptLocked()
}

func (session *openAIRitelSessionWS) mapped(turn int, model string) {
	session.mu.Lock()
	defer session.mu.Unlock()
	if session.turn == turn && model != session.model {
		session.canLearn = false
	}
}

func (session *openAIRitelSessionWS) delivery(payload []byte, writeErr error) {
	session.mu.Lock()
	defer session.mu.Unlock()
	if session.current == nil || session.attemptEnded {
		return
	}
	if writeErr != nil {
		session.finishLocked(nil)
		return
	}
	event := gjson.GetBytes(payload, "type").String()
	switch event {
	case "response.completed", "response.done":
	case "error", "response.failed", "response.incomplete", "response.cancelled", "response.canceled":
		session.finishLocked(nil)
		return
	default:
		return
	}
	responseID := service.OpenAIRitelSessionWSCompletedID(payload)
	if !session.canLearn || responseID == "" || session.terminal != "" {
		session.finishLocked(nil)
		return
	}
	session.deliveredID, session.terminal = responseID, event
	if session.pending != nil {
		session.finishLocked(session.pending)
	}
}

func (session *openAIRitelSessionWS) end(turn int, result *service.OpenAIForwardResult, turnErr error, blocked bool) {
	session.mu.Lock()
	defer session.mu.Unlock()
	if session.current == nil || session.attemptEnded {
		return
	}
	if session.pending != nil {
		session.finishLocked(nil)
		return
	}
	if session.turn != turn {
		session.canLearn = false
		if session.terminal != "" {
			session.finishLocked(nil)
		}
		return
	}
	if turnErr != nil && result == nil && session.terminal == "" && !blocked {
		session.attemptEnded = true
		return
	}
	if !session.canLearn || blocked || turnErr != nil || result == nil || result.ClientDisconnect || result.WSClientCanceled ||
		result.SLAExcluded || !result.SucceededForScheduling() || result.UpstreamResponseModelConflict ||
		(result.UpstreamTerminalEvent != "response.completed" && result.UpstreamTerminalEvent != "response.done") ||
		result.RequestID == "" || service.IsOpenAIWSHTTPWarmupResponseID(result.RequestID) {
		session.finishLocked(nil)
		return
	}
	if session.terminal != "" {
		session.finishLocked(result)
		return
	}
	snapshot := *result
	session.pending = &snapshot
}

func (session *openAIRitelSessionWS) resetAttemptLocked() {
	session.attemptEnded = false
	session.deliveredID, session.terminal, session.pending = "", "", nil
}

func (session *openAIRitelSessionWS) finishLocked(result *service.OpenAIForwardResult) {
	if session.current != nil {
		if result == nil || session.deliveredID != result.RequestID || session.terminal != result.UpstreamTerminalEvent {
			session.current.Finish(nil, false)
		} else {
			session.current.Finish(result, true)
		}
	}
	session.current = nil
	session.resetAttemptLocked()
}

func (session *openAIRitelSessionWS) close() {
	session.mu.Lock()
	defer session.mu.Unlock()
	session.finishLocked(nil)
}
