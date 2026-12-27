package service

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptrace"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/Wei-Shaw/sub2api/internal/pkg/requesttiming"
	"github.com/Wei-Shaw/sub2api/internal/util/transportdiag"
	"github.com/tidwall/gjson"
	"go.uber.org/zap"
)

// One request visits at most four backup records (including skipped records).
// The primary and a final explicitly authorized direct attempt are additional.
const maxRuntimeProxyFallbackHops = 4

type runtimeProxyEgress struct {
	url       string
	proxyID   int64 // zero explicitly means direct, not the account's bound proxy
	proxyName string
}

// A request-local cursor shares the lookup/cycle budget across all attempts.
// Resolving a new chain from each failed backup would reset that budget and
// could resend to an earlier failed or quarantined endpoint.
type runtimeProxyFallbackChain struct {
	current *Proxy
	visited map[int64]bool
	urls    map[string]bool
	hops    int
}

func newRuntimeProxyFallbackChain(primary *Proxy) *runtimeProxyFallbackChain {
	chain := &runtimeProxyFallbackChain{
		current: primary, visited: make(map[int64]bool), urls: make(map[string]bool),
	}
	if primary != nil {
		chain.visited[primary.ID] = true
		chain.urls[primary.URL()] = true
	}
	return chain
}

func (chain *runtimeProxyFallbackChain) next(ctx context.Context, s *OpenAIGatewayService, account *Account) (runtimeProxyEgress, bool) {
	for chain.current != nil && !chain.current.IsNativeIPv6() && ctx.Err() == nil {
		current := chain.current
		chain.current = nil
		switch current.FallbackMode {
		case FallbackModeDirect:
			return runtimeProxyEgress{}, true
		case FallbackModeProxy:
			id := current.BackupProxyID
			if s.proxyRepo == nil || id == nil || *id <= 0 || chain.visited[*id] ||
				chain.hops >= maxRuntimeProxyFallbackHops {
				return runtimeProxyEgress{}, false
			}
			chain.visited[*id] = true
			chain.hops++
			p, err := s.proxyRepo.GetByID(ctx, *id)
			if err != nil || p == nil || p.IsNativeIPv6() || p.ID != *id {
				return runtimeProxyEgress{}, false
			}
			chain.current = p
			url := p.URL()
			duplicate := chain.urls[url]
			chain.urls[url] = true
			now := time.Now()
			if !duplicate && p.IsActive() && !p.IsExpired(now) &&
				!s.getOpenAIProxyStreamCircuit().isBlocked(openAIProxyStreamCircuitKey{accountID: account.ID, proxyID: p.ID}, now) {
				return runtimeProxyEgress{url: url,
					proxyID: p.ID, proxyName: p.Name}, true
			}
			// A skipped record consumes the same budget as an attempted one.
		default:
			return runtimeProxyEgress{}, false
		}
	}
	return runtimeProxyEgress{}, false
}

// resolveRuntimeProxyFallback decides which egress a request should be
// retried through when the account's primary proxy connection fails at the
// transport layer (proxy down / unreachable). It reuses the per-proxy
// FallbackMode / BackupProxyID configuration that already drives proxy-expiry
// reassignment, so no new config is required:
//
//   - FallbackModeDirect: retry with a direct connection (empty proxy URL).
//   - FallbackModeProxy:  walk the BackupProxyID chain and return the first
//     active, non-expired backup proxy's URL.
//   - otherwise:          no runtime fallback.
//
// ok=false means there is nothing to fall back to (mode none, chain unresolved,
// cycle, or proxyRepo unavailable). The target carries the actual proxy identity
// for health/error attribution; zero explicitly identifies direct networking.
func (s *OpenAIGatewayService) resolveRuntimeProxyFallback(ctx context.Context, account *Account) (runtimeProxyEgress, bool) {
	if account == nil || account.RequiresFixedEgress() || account.Proxy == nil {
		return runtimeProxyEgress{}, false
	}
	return newRuntimeProxyFallbackChain(account.Proxy).next(ctx, s, account)
}

// Preserve errors.Is/As and the original message, while attributing failures
// without a Response to the actual egress, not the account's primary binding.
type runtimeProxyEgressError struct {
	error
	target runtimeProxyEgress
}

func (e *runtimeProxyEgressError) Unwrap() error { return e.error }

func runtimeProxyErrorAttribution(account *Account, err error) (*int64, string) {
	var attemptErr *runtimeProxyEgressError
	if !errors.As(err, &attemptErr) || attemptErr.target.proxyID < 0 {
		return opsUpstreamProxyAttribution(account)
	}
	if attemptErr.target.proxyID == 0 {
		return nil, opsProxyNameDirect
	}
	id := attemptErr.target.proxyID
	name := strings.TrimSpace(attemptErr.target.proxyName)
	if name == "" {
		name = opsProxyNameUnnamed
	}
	return &id, name
}

// Keep plugin routing inside each attempt, including a preselected healthy
// egress. No request is sent to both a plugin and the native transport.
func (s *OpenAIGatewayService) doOpenAIProxyAttempt(req *http.Request, account *Account, target runtimeProxyEgress) (resp *http.Response, err error) {
	latest, admissionErr := s.admitOpenAIHTTPRequest(req, account)
	if admissionErr != nil {
		return nil, admissionErr
	}
	account = latest
	if err := s.rejectRetiredGatewayRoute(req, account, s.httpUpstream); err != nil {
		return nil, err
	}
	if req != nil {
		APIKeyGroupFailoverFromContext(req.Context()).beginUpstreamAttempt()
		req = req.WithContext(s.withRequestTimezoneEgress(req.Context(), account))
	}
	if err := regionalMeterHTTPRequest(req); err != nil {
		return nil, err
	}
	if err := regionalMeterBeforeSend(req.Context()); err != nil {
		return nil, err
	}
	if err := s.acquireOpenAIRPMForSend(req.Context(), account); err != nil {
		return nil, err
	}
	if err := controlledSubmission(req.Context(), "native_http"); err != nil {
		return nil, err
	}
	if err := s.priorityLatencyBeforeSend(req.Context(), account); err != nil {
		return nil, err
	}
	observeAttempt := s.observePriorityAttempt(req, account)
	defer func() { observeAttempt(resp, err) }()
	defer func() { s.rateLimitService.observeQualityResponse(req.Context(), account, resp, err) }()
	defer func() { controlledHTTPResponse(req.Context(), resp) }()
	// The transport's fallback identity and the managed request lease are
	// independent. Only the trace should use the latter for historical stats.
	timingProxyID := target.proxyID
	if selected, ok := openAIRequestProxyFromContext(req.Context(), account.ID); ok {
		timingProxyID = -1
		if selected.lease != nil && selected.lease.ProxyID > 0 {
			timingProxyID = selected.lease.ProxyID
		}
	}
	req, timingTrace := requesttiming.StartAttempt(req, account.ID, timingProxyID)
	defer func() { timingTrace.Response(resp, err) }()
	defer func() {
		if err != nil && target.proxyID >= 0 {
			err = &runtimeProxyEgressError{error: err, target: target}
		}
	}()
	if err = s.fenceAuthConnectionEgress(req.Context(), req, account); err != nil {
		return nil, err
	}
	req, err = BindOpenAIRequestTimezone(req, target.url)
	if err != nil {
		return nil, err
	}
	if s.pluginManager != nil && !account.OpenAIRequestProxyEnabled() && account.AuthConnectionID == "" && !s.codexTicketRequestBound(req, account) {
		resp, handled, err := s.pluginManager.RoundTripOpenAIOAuth(req.Context(), req, target.url, account)
		if handled {
			APIKeyGroupFailoverFromContext(req.Context()).Close() // opaque plugin execution is not replayable
			if options, ok := pelicanTestOptionsFromContext(req.Context()); ok && options.nativeOAuthTransport != nil && !IsAstraSourceAcquisition(req.Context()) {
				*options.nativeOAuthTransport = false
			}
			return markOpenAIResponseEgress(resp, req, target.proxyID), err
		}
	}
	resp, err = sendWithFailover(req, account, func(attempt *http.Request) (*http.Response, error) {
		// Compress last: the failover rules read the body.
		before := attempt.ContentLength
		plain := strings.TrimSpace(attempt.Header.Get("Content-Encoding")) == ""
		compressStart := time.Now()
		if err := applyCodexRequestCompression(attempt, account); err != nil {
			return nil, err
		}
		if timingTrace != nil {
			elapsed := time.Since(compressStart)
			id, leased := observedOpenAIUploadProxy(attempt, account.ID, target)
			timingTrace.PrepareUpload(before, plain && attempt.Header.Get("Content-Encoding") == codexRequestContentEncoding, elapsed, id, leased)
		}
		return s.httpUpstream.Do(attempt, target.url, account.ID, account.Concurrency)
	})
	APIKeyGroupFailoverFromContext(req.Context()).observeUpstreamResult(req.Context(), resp, err)
	if options, ok := pelicanTestOptionsFromContext(req.Context()); ok && options.nativeOAuthTransport != nil && !IsAstraSourceAcquisition(req.Context()) {
		// Fail-open ticket admission may still send natively. Check the final
		// sent request too: fast admission can install a ticket in the adapter.
		*options.nativeOAuthTransport = err == nil && resp != nil && !IsAstraSourceAcquisition(req.Context()) && !s.codexTicketRequestBound(req, account) &&
			(resp.Request == nil || !s.codexTicketRequestBound(resp.Request, account))
	}
	return markOpenAIResponseEgress(resp, req, target.proxyID), err
}

// Never use a default ID for a selected request route. Preserve the existing
// routing/error IDs and let the repository validate the lease as before.
func observedOpenAIUploadProxy(req *http.Request, accountID int64, target runtimeProxyEgress) (int64, bool) {
	if route, _ := req.Context().Value(openAIRequestProxyContextKey{}).(*openAIRequestProxyRoute); route != nil {
		route.mu.Lock()
		defer route.mu.Unlock()
		if !route.finished && route.accountID == accountID && target.url != "" && route.proxy == target.url && route.lease != nil && route.lease.ProxyURL == target.url && route.lease.ProxyID > 0 {
			return route.lease.ProxyID, true
		}
		return 0, false
	}
	if target.url != "" && target.proxyID > 0 {
		return target.proxyID, false
	}
	return 0, false
}

// doUpstreamWithProxyFallback executes the upstream request through the account's
// configured, bounded egress chain. Every failed attempt must independently prove
// that HTTP never received a connection before another egress may be tried.
// A response (including its later stream failures) always ends this loop.
func (s *OpenAIGatewayService) doUpstreamWithProxyFallback(ctx context.Context, req *http.Request, account *Account, primaryProxyURL string) (*http.Response, error) {
	if account.RequiresFixedEgress() {
		if err := account.ValidateInitialProxy(); err != nil {
			return nil, err
		}
		if primaryProxyURL != account.Proxy.URL() {
			return nil, ErrOAuthInitialProxyUnavailable
		}
		return s.doOpenAIProxyAttempt(req, account, runtimeProxyEgress{url: primaryProxyURL, proxyID: account.Proxy.ID, proxyName: account.Proxy.Name})
	}
	primary := runtimeProxyEgress{url: primaryProxyURL, proxyID: -1}
	if primaryProxyURL == "" {
		primary.proxyID = 0
	} else if account.Proxy != nil && primaryProxyURL == account.Proxy.URL() {
		primary.proxyID = account.Proxy.ID
		primary.proxyName = account.Proxy.Name
	}
	if account.OpenAIRequestProxyEnabled() || isControlledExperiment(ctx) || s.codexTicketPinsEgress(req, account) || account.Proxy == nil || primaryProxyURL == "" ||
		primaryProxyURL != account.Proxy.URL() ||
		(account.Proxy.FallbackMode != FallbackModeDirect && account.Proxy.FallbackMode != FallbackModeProxy) {
		return s.doOpenAIProxyAttempt(req, account, primary)
	}
	chain := newRuntimeProxyFallbackChain(account.Proxy)
	target := primary
	// A new request can select an authorized alternative before sending any
	// bytes. This is not a replay and also works for non-rewindable bodies.
	if account.Platform == PlatformOpenAI && primary.proxyID > 0 &&
		s.getOpenAIProxyStreamCircuit().isBlocked(openAIProxyStreamCircuitKey{accountID: account.ID, proxyID: primary.proxyID}, time.Now()) {
		if fallback, ok := chain.next(ctx, s, account); ok {
			target = fallback
			logger.L().With(zap.String("component", "service.openai_gateway")).Warn(
				"openai.proxy_quarantine_fallback",
				zap.Int64("account_id", account.ID),
				zap.Int64("primary_proxy_id", primary.proxyID),
				zap.Int64("egress_proxy_id", target.proxyID),
				zap.Bool("fallback_direct", target.proxyID == 0),
			)
		}
	}
	attemptReq := req
	for {
		resp, err, unsent := s.doOpenAIProxyAttemptWithTrace(attemptReq, account, target)
		if err == nil || resp != nil || !unsent || target.proxyID == 0 ||
			ctx.Err() != nil || req.Context().Err() != nil || req.GetBody == nil ||
			!runtimeProxyConnectionFailure(err) {
			return resp, err
		}
		// A plugin may report having sent a request even when it did not emit
		// standard net/http trace callbacks. Its positive signal is a veto.
		var pluginErr *PluginTransportError
		if errors.As(err, &pluginErr) && pluginErr.RequestSent {
			return resp, err
		}
		next, ok := chain.next(ctx, s, account)
		if !ok {
			return resp, err
		}
		if !TakeNestedResponsesRetry(req.Context()) {
			return resp, err
		}
		retry, cloneErr := cloneUpstreamRequestForRetry(req.Context(), req)
		if cloneErr != nil {
			return resp, err
		}
		logger.L().With(zap.String("component", "service.openai_gateway")).Warn(
			"openai.proxy_runtime_fallback",
			zap.Int64("account_id", account.ID),
			zap.Int64("primary_proxy_id", account.Proxy.ID),
			zap.Int64("failed_proxy_id", target.proxyID),
			zap.Int64("egress_proxy_id", next.proxyID),
			zap.Bool("fallback_direct", next.proxyID == 0),
			zap.String("reason", "persistent_connection_failure_before_http"),
		)
		attemptReq, target = retry, next
	}
}

// The health classifier also considers credential rejection persistent. Only
// a network failure, not a policy denial or its diagnostic text, permits retry.
func runtimeProxyConnectionFailure(err error) bool {
	if IsOpenAITurnAdmissionError(err) || IsUpstreamModerationDenied(err) {
		return false
	}
	var dns *net.DNSError
	return errors.Is(err, syscall.ECONNREFUSED) || errors.Is(err, syscall.EHOSTUNREACH) ||
		errors.Is(err, syscall.ENETUNREACH) || (errors.As(err, &dns) && dns.IsNotFound)
}

// Never reuse the previous attempt's trace state or context. Otherwise a
// failure before GetConn on a later hop could inherit an earlier safety proof.
func (s *OpenAIGatewayService) doOpenAIProxyAttemptWithTrace(req *http.Request, account *Account, target runtimeProxyEgress) (*http.Response, error, bool) {
	var mu sync.Mutex
	var connecting, handedToHTTP bool
	markHTTP := func() {
		mu.Lock()
		handedToHTTP = true
		mu.Unlock()
	}
	trace := &httptrace.ClientTrace{
		GetConn: func(string) {
			mu.Lock()
			connecting = true
			mu.Unlock()
		},
		GotConn:              func(httptrace.GotConnInfo) { markHTTP() },
		WroteHeaderField:     func(string, []string) { markHTTP() },
		WroteHeaders:         markHTTP,
		WroteRequest:         func(httptrace.WroteRequestInfo) { markHTTP() },
		GotFirstResponseByte: markHTTP,
	}
	attempt := req.Clone(httptrace.WithClientTrace(req.Context(), trace))
	resp, err := s.doOpenAIProxyAttempt(attempt, account, target)
	mu.Lock()
	safeToRetry := connecting && !handedToHTTP
	mu.Unlock()
	return resp, err, safeToRetry
}

// cloneUpstreamRequestForRetry produces an independent copy of req with a fresh,
// rewound body so it can be re-sent through a different proxy. The caller must
// have verified req.GetBody != nil.
func cloneUpstreamRequestForRetry(ctx context.Context, req *http.Request) (*http.Request, error) {
	body, err := req.GetBody()
	if err != nil {
		return nil, err
	}
	clone := req.Clone(ctx)
	clone.Body = body
	return clone, nil
}

func (s *OpenAIGatewayService) rejectRetiredGatewayRoute(req *http.Request, a *Account, upstream HTTPUpstream) error {
	_, required, err := gatewayBorrowRequiredUpstreamRequest(req, a)
	if err != nil {
		return err
	}
	if required || IsAstraSourceAcquisition(req.Context()) {
		return denyOpenAITurn("gateway_borrow_retired")
	}
	// Plugins may handle the request without ever entering the repository adapter.
	if policy, ok := upstream.(interface {
		CheckRetiredAstraRoute(*http.Request, int64) error
	}); ok {
		if err := policy.CheckRetiredAstraRoute(req, a.ID); err != nil {
			return err
		}
	}
	if ticket := s.boundCodexTicket(req, a); ticket != nil && (ticket.Acquisition == "gateway_borrow" || (ticket.SourceAccountID != 0 && ticket.SourceAccountID != a.ID)) {
		return denyOpenAITurn("gateway_borrow_retired")
	}
	return nil
}

// Only requests with a readable complete outbound model can use a plugin when
// the account owns a protected borrow policy. Missing/large bodies fail closed.
func gatewayBorrowRequiredUpstreamRequest(req *http.Request, a *Account) (string, bool, error) {
	if model, required := GatewayBorrowRequiredModelFromContext(req.Context()); required {
		return model, true, nil
	}
	if !a.gatewayBorrowPolicyActive() {
		return "", false, nil
	}
	if scope, ok := req.Context().Value(openAIFinalSendScopeKey{}).(openAIFinalSendScope); ok && scope.model != "" {
		if !a.RequiresGatewayBorrowUpstream(scope.model) {
			return "", false, nil
		}
		return config.CanonicalGatewayBorrowModel(normalizeExcelBPSIsolationModel(scope.model)), true, nil
	}
	if req.GetBody == nil {
		return "", false, denyOpenAITurn("gateway_borrow_request_model_unavailable")
	}
	body, err := transportdiag.LocalBodyCopy(req)
	if err != nil {
		return "", false, denyOpenAITurn("gateway_borrow_request_model_unavailable")
	}
	defer func() { _ = body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(body, (4<<20)+1))
	if err != nil || len(raw) > 4<<20 || !gjson.ValidBytes(raw) {
		return "", false, denyOpenAITurn("gateway_borrow_request_model_unavailable")
	}
	model := gjson.GetBytes(raw, "model")
	if model.Type != gjson.String || strings.TrimSpace(model.String()) == "" {
		return "", false, denyOpenAITurn("gateway_borrow_request_model_unavailable")
	}
	if !a.RequiresGatewayBorrowUpstream(model.String()) {
		return "", false, nil
	}
	return config.CanonicalGatewayBorrowModel(normalizeExcelBPSIsolationModel(model.String())), true, nil
}
