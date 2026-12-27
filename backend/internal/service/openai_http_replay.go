package service

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/util/transportdiag"
	"github.com/gin-gonic/gin"
)

var ErrOpenAIStreamOutcomeUnknown = errors.New("Upstream response interrupted. The outcome is unknown. Do not automatically retry this request.")

// A lookup is a nonblocking read of an authoritative, immutable local receipt.
// A matching receipt can veto replay when the upstream already ran, settled, or
// produced a tool effect. The absence of a receipt does not veto the single
// recovery allowed by the no-visible-output scanner gates.
type OpenAINonExecutionReceipt struct {
	Dispatch                                          *ResponsesDispatch
	AccountID                                         int64
	RequestID                                         string
	Final, NeverExecuted, NoToolEffects, NoSettlement bool
}
type openAIReceiptSource interface {
	LookupOpenAINonExecution(accountID int64, requestID string) (OpenAINonExecutionReceipt, bool)
}

const replayGinKey = "openai_http_dispatch_budget"

type replayKey struct{}
type dispatchKey struct{}

// An opaque, process-local identity. Only the adapter actually given this
// dispatch can retain it in the receipt. Never derive it from a wire header.
type ResponsesDispatch struct{ consumed atomic.Bool }

func CurrentResponsesDispatch(ctx context.Context) *ResponsesDispatch {
	d, _ := ctx.Value(dispatchKey{}).(*ResponsesDispatch)
	return d
}

type observedReplayBody struct {
	io.ReadCloser
	d *ResponsesDispatch
}

func (r *observedReplayBody) Read(buf []byte) (int, error) {
	r.d.consumed.Store(true)
	return r.ReadCloser.Read(buf)
}

type responsesReplayBudget struct {
	*responsesReplayState
	client context.Context
	active *ResponsesDispatch
}

// Group switches release the previous admission owner and cancel its context.
// Share the counters and deadline, keeping cancellation and receipts local.
type responsesReplayState struct {
	mu         sync.Mutex
	until      time.Time
	used       int
	authorized bool
	admission  bool
}

// Only the authenticated handler opts in. Include queue, selection and backoff
// when deciding if a *new* submission may start. Never kill a healthy stream.
func BeginResponsesReplayBudget(c *gin.Context, started time.Time, window time.Duration) {
	if _, exists := c.Get(replayGinKey); exists {
		return
	}
	ctx := c.Request.Context()
	state := &responsesReplayState{until: started.Add(window), authorized: true}
	if groups := APIKeyGroupFailoverFromContext(ctx); groups != nil {
		groups.mu.Lock()
		if groups.replay != nil {
			state = groups.replay
		} else if groups.active {
			groups.replay = state
		}
		groups.mu.Unlock()
	}
	c.Set(replayGinKey, &responsesReplayBudget{responsesReplayState: state, client: ctx})
}

func replayFor(c *gin.Context) *responsesReplayBudget {
	if c == nil {
		return nil
	}
	v, _ := c.Get(replayGinKey)
	b, _ := v.(*responsesReplayBudget)
	return b
}

func (b *responsesReplayState) live(ctx context.Context) bool {
	if ctx.Err() != nil || !time.Now().Before(b.until) {
		return false
	}
	d, ok := ctx.Deadline()
	return !ok || time.Now().Before(d)
}

func (b *responsesReplayState) canTakeLocked(ctx context.Context, nested bool) bool {
	if ctx.Err() != nil || b.used >= 2 || ((b.used > 0 || b.admission) && !b.live(ctx)) {
		return false
	}
	if nested {
		return b.used == 1
	}
	return b.authorized
}

func (b *responsesReplayState) canSwitchGroup(ctx context.Context) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.canTakeLocked(ctx, false)
}

func (b *responsesReplayBudget) take(nested bool) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	if !b.canTakeLocked(b.client, nested) {
		return false
	}
	b.used++
	b.authorized = false
	return true
}

func (b *responsesReplayBudget) grant() bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.authorized = b.used == 1 && b.live(b.client)
	return b.authorized
}

// A non-200 response never entered a long-lived Responses stream. Return the
// reservation made before dispatch so the original account failover policy can
// continue without spending the 200-stream recovery budget.
func (b *responsesReplayBudget) releaseNonStreamAttempt() {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.used == 0 {
		return
	}
	b.used--
	b.authorized = true
	b.active = nil
	if b.used == 0 {
		b.admission = true
	}
}

// Called only after existing TLS / proxy rules independently prove no send.
func TakeNestedResponsesRetry(ctx context.Context) bool {
	b, _ := ctx.Value(replayKey{}).(*responsesReplayBudget)
	if b == nil {
		return true
	}
	if d := CurrentResponsesDispatch(ctx); d != nil && d.consumed.Load() {
		return false
	}
	return b.take(true)
}

func ResponsesReplayBlocked(c *gin.Context, err error) bool {
	b := replayFor(c)
	if b == nil {
		return false
	}
	var f *UpstreamFailoverError
	if !errors.As(err, &f) {
		return false
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.used > 0 && (!b.canTakeLocked(b.client, false) || OpenAIHeaderWaitDisconnected(c) || OpenAIStreamSemanticOutputStarted(c))
}

func (s *OpenAIGatewayService) dispatchResponsesHTTP(c *gin.Context, req *http.Request, proxy string, a *Account, stream bool) (*http.Response, error) {
	send := func(req *http.Request) (*http.Response, error) {
		stop := s.startOpenAIHeaderWaitKeepalive(c, stream)
		defer stop()
		return s.doOpenAIUpstream(req, proxy, a)
	}
	b := replayFor(c)
	if b == nil || a.Platform != PlatformOpenAI {
		return send(req)
	}
	if c.Request.Context().Err() != nil || OpenAIHeaderWaitDisconnected(c) || OpenAIStreamSemanticOutputStarted(c) || !b.take(false) {
		if req.Body != nil {
			_ = req.Body.Close()
		}
		return nil, ErrOpenAIStreamOutcomeUnknown
	}
	var tr transportdiag.Trace
	d := new(ResponsesDispatch)
	b.mu.Lock()
	b.active = d
	b.mu.Unlock()
	ctx := WithHTTPUpstreamRedirectsDisabled(context.WithValue(req.Context(), replayKey{}, b))
	req = tr.Request(req.WithContext(context.WithValue(ctx, dispatchKey{}, d)))
	if req.Body != nil && req.Body != http.NoBody {
		req.Body = &observedReplayBody{req.Body, d}
	}
	if get := req.GetBody; get != nil {
		req.GetBody = func() (io.ReadCloser, error) {
			body, err := get()
			if err != nil || body == nil || body == http.NoBody {
				return body, err
			}
			return &observedReplayBody{body, d}, nil
		}
	}

	resp, err := send(req)
	if resp != nil && resp.StatusCode != http.StatusOK {
		b.releaseNonStreamAttempt()
	}
	if err != nil && resp == nil && req.GetBody != nil && tr.DefinitelyUnsent() && !d.consumed.Load() && !openAIUpstreamRequestMayHaveReachedUpstreamViaPlugin(err) && !OpenAIHeaderWaitDisconnected(c) {
		b.grant()
	}
	return resp, err
}

// Called only inside the original pre-output/no-usage/no-tools scanner gates.
func (s *OpenAIGatewayService) denyReadReplay(c *gin.Context, a *Account, resp *http.Response, disconnected bool) bool {
	b := replayFor(c)
	if b == nil || a.Platform != PlatformOpenAI {
		return false
	}
	if disconnected || !b.live(b.client) || c.Request.Context().Err() != nil || OpenAIHeaderWaitDisconnected(c) || IsResponseCommitted(c) || OpenAIStreamSemanticOutputStarted(c) || resp.StatusCode != 200 {
		return true
	}
	b.mu.Lock()
	d := b.active
	allowed := b.used == 1 && d != nil
	b.mu.Unlock()
	if !allowed {
		return true
	}
	if source, ok := s.httpUpstream.(openAIReceiptSource); ok {
		ids := resp.Header.Values("X-Request-Id")
		if len(ids) == 1 {
			requestID := strings.TrimSpace(ids[0])
			if requestID != "" {
				if proof, found := source.LookupOpenAINonExecution(a.ID, requestID); found &&
					(proof.Dispatch != d || proof.AccountID != a.ID || proof.RequestID != requestID ||
						!proof.Final || !proof.NeverExecuted || !proof.NoToolEffects || !proof.NoSettlement) {
					return true
				}
			}
		}
	}
	return !b.grant()
}

func (s *OpenAIGatewayService) interruptedResponses(c *gin.Context, account *Account, passthrough bool, requestID, message string) error {
	s.handleOpenAIStreamTerminalAccountSideEffects(c, account, nil, message, nil)
	s.recordOpenAIStreamUpstreamError(c, account, passthrough, requestID, "transport_error", nil, message)
	return ErrOpenAIStreamOutcomeUnknown
}
