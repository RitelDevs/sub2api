//go:build unit

package handler

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/http/httptrace"
	"net/url"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

const (
	replyHeartbeat = "event: keepalive\ndata: {\"type\":\"keepalive\"}\n\n"
	replyDelta     = "data: {\"type\":\"response.output_text.delta\",\"delta\":\"fixture answer\",\"output_index\":0}\n\n"
	replyUsage     = "data: {\"type\":\"response.in_progress\",\"response\":{\"id\":\"resp_fixture\",\"usage\":{\"input_tokens\":12,\"output_tokens\":7}}}\n\n"
	replyDone      = "data: {\"type\":\"response.completed\",\"response\":{\"id\":\"resp_fixture\",\"status\":\"completed\",\"output\":[],\"usage\":{\"input_tokens\":12,\"output_tokens\":7}}}\n\n"
)

type replyReadFunc func([]byte) (int, error)

func (f replyReadFunc) Read(p []byte) (int, error) { return f(p) }

type replyAttempt struct {
	prefix string
	wait   time.Duration
	err    error
}

type replyScript struct {
	service.HTTPUpstream
	dispatch *service.ResponsesDispatch
	proof    string
	lookups  int
	steps    []replyAttempt
	cancelAt int
	cancel   context.CancelFunc
	accounts []int64
	starts   []time.Duration
	start    time.Time
}

func (s *replyScript) LookupOpenAINonExecution(account int64, id string) (service.OpenAINonExecutionReceipt, bool) {
	s.lookups++
	p := service.OpenAINonExecutionReceipt{Dispatch: s.dispatch, AccountID: account, RequestID: id, Final: true, NeverExecuted: true, NoToolEffects: true, NoSettlement: true}
	switch s.proof {
	case "ok":
	case "old_dispatch":
		p.Dispatch = new(service.ResponsesDispatch)
	case "wrong_id":
		p.RequestID = "another"
	case "wrong_owner":
		p.AccountID++
	case "ran":
		p.NeverExecuted = false
	case "billed":
		p.NoSettlement = false
	case "tool":
		p.NoToolEffects = false
	case "pending":
		p.Final = false
	case "cancel":
		s.cancel()
	default:
		return p, false
	}
	return p, true
}

// Repeat the final step so a second replay layer cannot silently pass the test.
func (s *replyScript) Do(req *http.Request, _ string, id int64, _ int) (*http.Response, error) {
	defer req.Body.Close()
	s.dispatch = service.CurrentResponsesDispatch(req.Context())
	s.accounts = append(s.accounts, id)
	s.starts = append(s.starts, time.Since(s.start))
	attempt := len(s.accounts)
	step := s.steps[min(attempt, len(s.steps))-1]
	if step.prefix == "consumed" || step.prefix == "dial" || step.prefix == "posted" {
		trace := httptrace.ContextClientTrace(req.Context())
		if trace != nil && trace.GetConn != nil {
			trace.GetConn("fixture.invalid")
		}
		if step.prefix == "consumed" {
			_, _ = io.Copy(io.Discard, req.Body)
		}
		if step.prefix == "posted" && trace != nil && trace.WroteRequest != nil {
			trace.WroteRequest(httptrace.WroteRequestInfo{})
		}
		return nil, io.ErrUnexpectedEOF
	}
	if step.prefix == "before_headers" {
		return nil, io.ErrUnexpectedEOF
	}
	if step.prefix == "429" || step.prefix == "ambiguous_429" {
		msg := `{"error":{"code":"route_rate_limit_exceeded","type":"rate_limit_error","message":"Rate limit exceeded"}}`
		if step.prefix == "ambiguous_429" {
			msg = `{"error":{"type":"unexpected_error","message":"unexpected upstream response"}}`
		}
		return poolCapacityResponse(429, "application/json", msg, ""), nil
	}
	if step.prefix == "401" {
		return poolCapacityResponse(401, "application/json", `{"error":{"type":"invalid_api_key","message":"invalid api key"}}`, ""), nil
	}
	if step.prefix == "nested" {
		if !service.TakeNestedResponsesRetry(req.Context()) {
			return nil, io.ErrUnexpectedEOF
		}
		s.accounts = append(s.accounts, id)
		step = replyAttempt{replyHeartbeat, 900 * time.Second, io.ErrUnexpectedEOF}
	}
	if step.prefix == "overloaded" {
		return &http.Response{StatusCode: http.StatusServiceUnavailable, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(`{"error":{"type":"server_error","message":"temporarily unavailable"}}`))}, nil
	}
	if step.prefix == "503_account" {
		return &http.Response{StatusCode: http.StatusServiceUnavailable, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(`{"error":{"type":"server_error","code":"deactivated_workspace","message":"workspace unavailable"}}`))}, nil
	}
	closed := make(chan struct{})
	wait := func(d time.Duration) bool {
		select {
		case <-closed:
			return false
		case <-time.After(d):
			return true
		}
	}
	finish := replyReadFunc(func(dest []byte) (int, error) {
		if step.prefix != "" && step.wait > 15*time.Second && len(dest) >= len(replyHeartbeat) {
			if !wait(15 * time.Second) {
				return 0, io.EOF
			}
			step.wait -= 15 * time.Second
			return copy(dest, replyHeartbeat), nil
		}
		if !wait(step.wait) {
			return 0, io.EOF
		}
		if attempt == s.cancelAt {
			s.cancel()
		}
		if step.err != nil {
			return 0, step.err
		}
		return 0, io.EOF
	})
	body := io.MultiReader(strings.NewReader(step.prefix), finish)
	if step.err == nil {
		body = io.MultiReader(body, strings.NewReader(replyDelta+replyDone))
	}
	return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"text/event-stream"}, "X-Request-Id": {"original-" + strconv.Itoa(attempt)}}, Body: &replyPipe{Reader: body, done: closed}}, nil
}

type replyPipe struct {
	io.Reader
	done   chan struct{}
	closed atomic.Bool
}

func (p *replyPipe) Close() error {
	if !p.closed.Swap(true) {
		close(p.done)
	}
	return nil
}

type replyGoneWriter struct{ gin.ResponseWriter }

func (w replyGoneWriter) Write([]byte) (int, error) { return 0, io.ErrClosedPipe }

func TestResponsesLongStreamRetry(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const long = 900 * time.Second
	reset := replyAttempt{replyHeartbeat, long, io.ErrUnexpectedEOF}
	clean := replyAttempt{replyHeartbeat, long, io.EOF}
	quick := replyAttempt{replyHeartbeat, time.Second, io.ErrUnexpectedEOF}
	success := replyAttempt{}
	dial := replyAttempt{prefix: "dial"}
	tool := replyAttempt{`data: {"type":"response.output_item.added","item":{"type":"function_call","name":"fixture","call_id":"mock_action"}}` + "\n\n", long, io.ErrUnexpectedEOF}
	zero := replyAttempt{`data: {"type":"response.in_progress","response":{"usage":{"input_tokens":0,"output_tokens":0}}}` + "\n\n", long, io.ErrUnexpectedEOF}
	for _, tc := range []struct {
		name          string
		proof         string
		window        int
		ordinary      bool
		secondAccount bool
		idle          bool
		firstLimit    bool
		noLookup      bool
		disabled      bool
		otherKey      bool
		summary       bool
		writeFailed   bool
		apiAccount    bool
		passthrough   bool
		wantJSON      bool
		steps         []replyAttempt
		cancelAt      int
		wantCalls     int
		wantUsage     int
		wantUnknown   bool
		wantAnswer    bool
		wantAccounts  []int64
	}{
		{name: "nested_then_reset", proof: "ok", steps: []replyAttempt{{prefix: "nested"}, success}, wantCalls: 2, wantUnknown: true},
		{name: "two_rejections", steps: []replyAttempt{{prefix: "429"}, {prefix: "429"}, success}, wantCalls: 3, wantUsage: 1, wantAnswer: true},
		{name: "route_then_failed_recovery", proof: "ok", steps: []replyAttempt{{prefix: "429"}, reset, quick, success}, wantCalls: 3, wantUnknown: true},
		{name: "route_before_work", steps: []replyAttempt{{prefix: "429"}, success}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "ambiguous_429_failover", apiAccount: true, secondAccount: true, steps: []replyAttempt{{prefix: "ambiguous_429"}, success}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "401_failover", secondAccount: true, steps: []replyAttempt{{prefix: "401"}, success}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "reset_then_reject_then_success", proof: "ok", steps: []replyAttempt{reset, {prefix: "429"}, success}, wantCalls: 3, wantUsage: 1, wantAnswer: true},
		{name: "eof_429_eof_stops", proof: "ok", steps: []replyAttempt{reset, {prefix: "429"}, reset, reset, success}, wantCalls: 3, wantUnknown: true},
		{name: "baseline4", disabled: true, steps: []replyAttempt{reset}, cancelAt: 4, wantCalls: 4},
		{name: "baseline8", disabled: true, steps: []replyAttempt{reset}, wantCalls: 8},
		{name: "unknown", steps: []replyAttempt{reset, success}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "ordinary", ordinary: true, steps: []replyAttempt{reset, success}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "summary", summary: true, steps: []replyAttempt{reset, success}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "staged", steps: []replyAttempt{{`data: {"type":"response.created","response":{"id":"resp_unfinished"}}` + "\n\n" + replyHeartbeat, long, io.ErrUnexpectedEOF}}, wantCalls: 2, wantUnknown: true},
		{name: "other_key", otherKey: true, steps: []replyAttempt{reset, success}, wantCalls: 2, wantAnswer: true, wantUsage: 1},
		{name: "uncertain_short", steps: []replyAttempt{quick, success}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "two_200_eof_stops", proof: "ok", steps: []replyAttempt{reset, reset, success}, wantCalls: 2, wantUnknown: true},
		{name: "verified_mixed", proof: "ok", steps: []replyAttempt{reset, {replyHeartbeat, 771 * time.Second, io.ErrUnexpectedEOF}, success}, wantCalls: 2, wantUnknown: true},
		{name: "outer_to_inner", proof: "ok", steps: []replyAttempt{clean, quick, success}, wantCalls: 2, wantUnknown: true},
		{name: "inner_to_outer", proof: "ok", steps: []replyAttempt{quick, clean, success}, wantCalls: 2, wantUnknown: true},
		{name: "other_account", proof: "ok", apiAccount: true, secondAccount: true, steps: []replyAttempt{clean, reset, success}, wantCalls: 2, wantUnknown: true},
		{name: "passthrough", passthrough: true, secondAccount: true, steps: []replyAttempt{reset, success}, wantCalls: 2, wantUsage: 1, wantAnswer: true, wantJSON: true},
		{name: "passthrough_verified", proof: "ok", passthrough: true, secondAccount: true, steps: []replyAttempt{clean, reset, success}, wantCalls: 2, wantUnknown: true, wantJSON: true},
		{name: "unsent", steps: []replyAttempt{dial, success}, wantCalls: 2, wantAnswer: true, wantUsage: 1},
		{name: "unsent_then_eof", proof: "ok", steps: []replyAttempt{dial, reset, success}, wantCalls: 2, wantUnknown: true},
		{name: "consumed_no_callbacks", steps: []replyAttempt{{prefix: "consumed"}, success}, wantCalls: 1, wantUnknown: true, wantJSON: true},
		{name: "stale_same_id", proof: "old_dispatch", steps: []replyAttempt{reset, success}, wantCalls: 1, wantUnknown: true},
		{name: "no_trace", steps: []replyAttempt{{prefix: "before_headers"}, success}, wantCalls: 1, wantUnknown: true, wantJSON: true},
		{name: "written_no_headers", steps: []replyAttempt{{prefix: "posted"}, success}, wantCalls: 1, wantUnknown: true, wantJSON: true},
		{name: "503_transient_success", steps: []replyAttempt{{prefix: "overloaded"}, success}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "503_failover", secondAccount: true, steps: []replyAttempt{{prefix: "503_account"}, success}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "503_then_eof_recovery", secondAccount: true, steps: []replyAttempt{{prefix: "503_account"}, reset, success}, wantCalls: 3, wantUsage: 1, wantAnswer: true, wantAccounts: []int64{1, 2, 2}},
		{name: "dead_reader", proof: "ok", writeFailed: true, steps: []replyAttempt{reset, success}, wantCalls: 1, noLookup: true},
		{name: "canceled", proof: "ok", cancelAt: 1, steps: []replyAttempt{reset, success}, wantCalls: 1, noLookup: true},
		{name: "proof_race", proof: "cancel", steps: []replyAttempt{reset, success}, wantCalls: 1},
		{name: "exact_window", window: 900, proof: "ok", steps: []replyAttempt{reset, success}, wantCalls: 1, wantUnknown: true},
		{name: "within_window", window: 901, proof: "ok", steps: []replyAttempt{reset, success}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "backoff_expires", window: 901, proof: "ok", steps: []replyAttempt{{replyHeartbeat, 900800 * time.Millisecond, io.EOF}, success}, wantCalls: 1, wantUnknown: true},
		{name: "partial_answer", proof: "ok", steps: []replyAttempt{{replyDelta, long, io.ErrUnexpectedEOF}, success}, wantCalls: 1, wantAnswer: true, noLookup: true},
		{name: "partial_meter", proof: "ok", steps: []replyAttempt{{replyUsage, long, io.ErrUnexpectedEOF}, success}, wantCalls: 1, wantUsage: 1, noLookup: true},
		{name: "meter_and_gone", proof: "ok", writeFailed: true, steps: []replyAttempt{{replyHeartbeat + replyUsage, long, io.ErrUnexpectedEOF}}, wantCalls: 1, wantUsage: 1, noLookup: true},
		{name: "tool_call", proof: "ok", steps: []replyAttempt{tool, success}, wantCalls: 1, noLookup: true},
		{name: "zero_report", wantUsage: 1, proof: "ok", steps: []replyAttempt{zero, success}, wantCalls: 1, noLookup: true},
		{name: "healthy_long", window: 900, steps: []replyAttempt{{replyHeartbeat, 1802 * time.Second, nil}}, wantCalls: 1, wantAnswer: true, wantUsage: 1},
		{name: "idle", wantJSON: true, idle: true, steps: []replyAttempt{{"", long, io.ErrUnexpectedEOF}, success}, wantCalls: 1, wantUnknown: true},
		{name: "first_limit", firstLimit: true, steps: []replyAttempt{reset, success}, wantCalls: 1, wantUnknown: true},
		{name: "receipt_wrong_id", proof: "wrong_id", steps: []replyAttempt{reset, success}, wantCalls: 1, wantUnknown: true},
		{name: "receipt_wrong_owner", proof: "wrong_owner", steps: []replyAttempt{reset, success}, wantCalls: 1, wantUnknown: true},
		{name: "receipt_ran", proof: "ran", steps: []replyAttempt{reset, success}, wantCalls: 1, wantUnknown: true},
		{name: "receipt_billed", proof: "billed", steps: []replyAttempt{reset, success}, wantCalls: 1, wantUnknown: true},
		{name: "receipt_tool", proof: "tool", steps: []replyAttempt{reset, success}, wantCalls: 1, wantUnknown: true},
		{name: "receipt_pending", proof: "pending", steps: []replyAttempt{reset, success}, wantCalls: 1, wantUnknown: true},
		{name: "legacy741", proof: "", disabled: true, steps: []replyAttempt{reset, {replyHeartbeat, 741 * time.Second, nil}}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "legacy831", proof: "", disabled: true, steps: []replyAttempt{reset, {replyHeartbeat, 831 * time.Second, nil}}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "legacy901", proof: "", disabled: true, steps: []replyAttempt{reset, {replyHeartbeat, 901 * time.Second, nil}}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "verified741", proof: "ok", disabled: false, steps: []replyAttempt{reset, {replyHeartbeat, 741 * time.Second, nil}}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "verified831", proof: "ok", disabled: false, steps: []replyAttempt{reset, {replyHeartbeat, 831 * time.Second, nil}}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
		{name: "verified901", proof: "ok", disabled: false, steps: []replyAttempt{reset, {replyHeartbeat, 901 * time.Second, nil}}, wantCalls: 2, wantUsage: 1, wantAnswer: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			upstream := &replyScript{proof: tc.proof, steps: tc.steps, cancelAt: tc.cancelAt}
			usage := &readable409UsageRepo{}
			accounts := issue715Accounts()
			if tc.apiAccount || tc.passthrough {
				accounts = issue715AccountsOfType(service.AccountTypeAPIKey)
				for i := range accounts {
					accounts[i].Extra = map[string]any{"openai_passthrough": tc.passthrough}
				}
			}
			h := newOpenAIResponsesFailoverTestHandlerWithUsage(t, upstream, nil, nil, usage, accounts...)
			h.cfg.Gateway.StreamDataIntervalTimeout = 180
			if tc.firstLimit {
				h.cfg.Gateway.OpenAIFirstOutputTimeoutSeconds = 60
			}
			if !tc.disabled {
				h.cfg.Gateway.ResponsesRetryAPIKeyID = 99
				h.cfg.Gateway.ResponsesRetryWindowSeconds = 1800
				if tc.window != 0 {
					h.cfg.Gateway.ResponsesRetryWindowSeconds = tc.window
				}
			}
			synctest.Test(t, func(t *testing.T) {
				ctx, cancel := context.WithCancel(context.Background())
				defer cancel()
				upstream.cancel = cancel
				c, rec := newOpenAIResponsesFailoverTestContext(t, ctx)
				c.Request.Header.Set("User-Agent", "Huanyu/synthetic")
				if tc.ordinary {
					c.Request.Header.Set("User-Agent", "Synthetic/1")
				}
				if tc.summary {
					c.Request.Header.Set("User-Agent", "HuanyuContext/synthetic")
				}
				if tc.otherKey {
					key, _ := c.Get("api_key")
					key.(*service.APIKey).ID = 1001
				}
				if tc.writeFailed {
					c.Writer = replyGoneWriter{c.Writer}
				}
				const body = "{\"model\":\"gpt-6.3-astra\",\"stream\":true,\"input\":\"synthetic\"}"
				c.Request.Body = io.NopCloser(strings.NewReader(body))
				c.Request.ContentLength = int64(len(body))
				upstream.start = time.Now()
				h.Responses(c)
				rows := usage.snapshot()
				payload := rec.Body.String()
				deltas := strings.Count(payload, `"type":"response.output_text.delta"`)
				unknown := strings.Contains(payload, "upstream_result_unknown")
				t.Logf("accounts=%v starts=%v elapsed=%s status=%d usage=%d answers=%d unknown=%t",
					upstream.accounts, upstream.starts, time.Since(upstream.start), c.Writer.Status(), len(rows), deltas, unknown)
				require.Len(t, upstream.accounts, tc.wantCalls)
				if len(tc.wantAccounts) > 0 {
					require.Equal(t, tc.wantAccounts, upstream.accounts)
				} else if tc.secondAccount {
					require.Equal(t, []int64{1, 2}, upstream.accounts)
				} else {
					for _, id := range upstream.accounts {
						require.Equal(t, int64(1), id)
					}
				}
				if tc.noLookup {
					require.Zero(t, upstream.lookups)
				}
				if tc.idle {
					require.Equal(t, 180*time.Second, time.Since(upstream.start))
				}
				if tc.firstLimit {
					require.Equal(t, 60*time.Second, time.Since(upstream.start))
				}
				require.Len(t, rows, tc.wantUsage)
				if tc.wantUsage > 0 && tc.wantAnswer {
					require.Equal(t, 1, strings.Count(payload, `"type":"response.completed"`), payload)
				}
				if tc.name == "zero_report" {
					require.Zero(t, rows[0].InputTokens)
					require.Zero(t, rows[0].OutputTokens)
				} else if tc.wantUsage > 0 {
					require.Equal(t, 12, rows[0].InputTokens)
					require.Equal(t, 7, rows[0].OutputTokens)
				}
				require.Equal(t, tc.wantAnswer, strings.Contains(payload, "fixture answer"), payload)
				if tc.wantAnswer {
					require.Equal(t, 1, deltas)
				}
				require.Equal(t, tc.wantUnknown, unknown, payload)
				if tc.wantUnknown {
					require.NotContains(t, payload, "resp_unfinished")
					require.NotContains(t, payload, "server_error")
					require.NotContains(t, payload, "response.completed")
					if tc.wantJSON {
						require.Equal(t, http.StatusBadGateway, rec.Code)
						require.Equal(t, "false", rec.Header().Get("X-Should-Retry"))
					} else {
						require.Equal(t, 1, strings.Count(payload, "event: response.failed"), payload)
					}
				}
			})
		})
	}
}

// A real socket and real HTTP parser test, separate from the virtual clock.
type localReplayEndpoint struct {
	service.HTTPUpstream
	server   *httptest.Server
	verified bool
	dispatch *service.ResponsesDispatch
}

func (u *localReplayEndpoint) Do(req *http.Request, _ string, _ int64, _ int) (*http.Response, error) {
	u.dispatch = service.CurrentResponsesDispatch(req.Context())
	r := req.Clone(req.Context())
	r.Host = ""
	r.URL, _ = url.Parse(u.server.URL + "/v1/responses")
	return u.server.Client().Do(r)
}
func (u *localReplayEndpoint) LookupOpenAINonExecution(a int64, id string) (service.OpenAINonExecutionReceipt, bool) {
	return service.OpenAINonExecutionReceipt{Dispatch: u.dispatch, AccountID: a, RequestID: id, Final: true, NeverExecuted: true, NoToolEffects: true, NoSettlement: true}, u.verified && id == "local-1"
}
func TestResponsesReplayLoopback(t *testing.T) {
	for _, tc := range []struct {
		name                            string
		enabled, proof, success, posted bool
		calls, rows                     int
	}{
		{"baseline", false, false, true, false, 2, 1}, {"unknown", true, false, true, false, 2, 1}, {"proved", true, true, true, false, 2, 1}, {"second_eof", true, true, false, false, 2, 0}, {"consumed_before_headers", true, false, true, true, 1, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var calls atomic.Int32
			u := &localReplayEndpoint{verified: tc.proof}
			u.server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				_, _ = io.Copy(io.Discard, r.Body)
				n := calls.Add(1)
				if tc.posted && n == 1 {
					panic(http.ErrAbortHandler)
				}
				w.Header().Set("Content-Type", "text/event-stream")
				w.Header().Set("X-Request-Id", fmt.Sprintf("local-%d", n))
				if n > 1 && tc.success {
					_, _ = io.WriteString(w, replyDelta+replyDone)
					return
				}
				w.Header().Set("Content-Length", "9999")
				_, _ = io.WriteString(w, replyHeartbeat)
				w.(http.Flusher).Flush()
			}))
			defer u.server.Close()
			usage := &readable409UsageRepo{}
			h := newOpenAIResponsesFailoverTestHandlerWithUsage(t, u, nil, nil, usage, issue715Accounts()...)
			if tc.enabled {
				h.cfg.Gateway.ResponsesRetryAPIKeyID = 99
				h.cfg.Gateway.ResponsesRetryWindowSeconds = 60
			}
			c, rec := newOpenAIResponsesFailoverTestContext(t, context.Background())
			const body = `{"model":"gpt-6.3-astra","stream":true,"input":"synthetic"}`
			c.Request.Body = io.NopCloser(strings.NewReader(body))
			c.Request.ContentLength = int64(len(body))
			h.Responses(c)
			t.Logf("posts=%d rows=%d delta=%d failure=%d", calls.Load(), len(usage.snapshot()), strings.Count(rec.Body.String(), `"type":"response.output_text.delta"`), strings.Count(rec.Body.String(), "upstream_result_unknown"))
			require.Equal(t, tc.calls, int(calls.Load()))
			require.Len(t, usage.snapshot(), tc.rows)
			require.Equal(t, tc.rows, strings.Count(rec.Body.String(), `"type":"response.output_text.delta"`))
			require.Equal(t, tc.rows == 0, strings.Contains(rec.Body.String(), "upstream_result_unknown"))
		})
	}
}

// Both an originating server and a truncating intermediate hop can present
// the exact same HTTP status, bytes and EOF to the client. Compare the hidden
// completion counter with what the handler can know on the receiving side.
func TestReplayHopAmbiguity(t *testing.T) {
	for _, cut := range []string{"origin", "intermediary", "neither"} {
		t.Run(cut, func(t *testing.T) {
			var posts, complete atomic.Int32
			origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				posts.Add(1)
				_, _ = io.Copy(io.Discard, r.Body)
				w.Header().Set("Content-Type", "text/event-stream")
				w.Header().Set("Content-Length", strconv.Itoa(len(replyHeartbeat+replyDelta+replyDone)))
				_, _ = io.WriteString(w, replyHeartbeat)
				w.(http.Flusher).Flush()
				if cut == "origin" {
					return
				}
				_, _ = io.WriteString(w, replyDelta+replyDone)
				complete.Add(1)
			}))
			defer origin.Close()
			relay := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				res, e := origin.Client().Post(origin.URL, "application/json", r.Body)
				if e != nil {
					t.Error(e)
					return
				}
				defer res.Body.Close()
				data, e := io.ReadAll(res.Body)
				if (cut == "origin") != (e == io.ErrUnexpectedEOF) {
					t.Errorf("unexpected origin error %v", e)
				}
				if cut == "intermediary" {
					data = data[:len(replyHeartbeat)]
				}
				w.Header().Set("Content-Type", "text/event-stream")
				w.Header().Set("Content-Length", strconv.Itoa(int(res.ContentLength)))
				_, _ = w.Write(data)
			}))
			defer relay.Close()
			u := &localReplayEndpoint{server: relay}
			usage := &readable409UsageRepo{}
			h := newOpenAIResponsesFailoverTestHandlerWithUsage(t, u, nil, nil, usage, issue715Accounts()...)
			h.cfg.Gateway.ResponsesRetryAPIKeyID = 99
			h.cfg.Gateway.ResponsesRetryWindowSeconds = 1800
			c, rec := newOpenAIResponsesFailoverTestContext(t, context.Background())
			const body = `{"model":"gpt-6.3-astra","stream":true,"input":"synthetic"}`
			c.Request.Body = io.NopCloser(strings.NewReader(body))
			c.Request.ContentLength = int64(len(body))
			h.Responses(c)
			result := rec.Body.String()
			t.Logf("posts=%d origin_complete=%d written=%d usage=%d unknown=%t", posts.Load(), complete.Load(), strings.Count(result, `"type":"response.completed"`), len(usage.snapshot()), strings.Contains(result, "upstream_result_unknown"))
			wantPosts := int32(1)
			if cut != "neither" {
				wantPosts = 2
			}
			require.Equal(t, wantPosts, posts.Load())
			switch cut {
			case "origin":
				require.Zero(t, complete.Load())
			case "intermediary":
				require.Equal(t, int32(2), complete.Load())
			default:
				require.Equal(t, int32(1), complete.Load())
			}
			require.Equal(t, cut == "neither", len(usage.snapshot()) == 1)
			require.Equal(t, cut != "neither", strings.Contains(result, "upstream_result_unknown"))
			require.Equal(t, cut != "neither", strings.Count(result, "event: response.failed") == 1)
		})
	}
}
