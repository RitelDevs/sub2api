package service

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"

	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

// A rejected upgrade precedes generation. A generic 401 can exclude this
// candidate for the current portable request without attributing the failure
// to its credential. Preserve explicit proxy and request policy rejections.
func isOpenAIWSHandshakeUnauthorized(account *Account, status int, headers http.Header, body []byte) bool {
	if status != http.StatusUnauthorized || headers.Get("Proxy-Authenticate") != "" ||
		isOpenAIIPUnauthorizedResponse(status, body) || isOpenAIUpstreamSessionBlocked(body) ||
		isOpenAIWrappedConcurrency401(account, status, body) {
		return false
	}
	if strings.Contains(strings.ToLower(string(body)), "proxy authentication required") {
		return false
	}
	fields := gjson.GetBytes(body, "error")
	for _, key := range []string{"code", "type"} {
		switch strings.ToLower(strings.TrimSpace(fields.Get(key).String())) {
		case "proxy_authentication_required", "content_policy_violation":
			return false
		}
	}
	policyHit, _, _ := detectOpenAICyberPolicy(body)
	return !policyHit
}

func (s *OpenAIGatewayService) openAIWSHandshakeAuthFailover(ctx context.Context, c *gin.Context, account *Account, payload []byte, model string, dialErr *openAIWSDialError, required openAIWSPortability, canFailover, canRecover bool) error {
	if !isOpenAIWSHandshakeUnauthorized(account, dialErr.StatusCode, dialErr.ResponseHeaders, dialErr.ResponseBody) {
		return nil
	}
	status, headers, body := dialErr.StatusCode, dialErr.ResponseHeaders, dialErr.ResponseBody
	canFailover = canFailover && required != openAIWSAccountBound && !openAIRecoveredHandshakePinned(ctx)
	if !isOpenAIExplicitAccountCredential401(status, headers, body) {
		if !canFailover {
			return nil
		}
		return openAIWSHandshakeUnauthorizedFailover(c, account, headers)
	}
	if model == "" {
		model, _, _ = extractOpenAIRequestMetaFromBody(payload)
	}
	ctx = withOpenAIRejectedTokenFingerprint(ctx, dialErr.rejectedTokenFingerprint)
	// Preserve the provider-specific public reason for a terminal credential denial.
	terminal := required == openAIWSAccountBound
	rejection := s.handlePassthroughAccountRejection(ctx, &http.Response{StatusCode: status, Header: headers}, c, account, payload, body, model, canFailover || terminal)
	if !terminal && canRecover && isOpenAIRecoverableToken401(status, headers, body) {
		if retry := s.openAIWSRecoveredHandshakeRetry(ctx, c, account, model); retry != nil {
			return retry
		}
	}
	var failover *UpstreamFailoverError
	if errors.As(rejection, &failover) {
		failover.RetryableOnSameAccount = false
		if terminal {
			failover.NextAccountAction = NextAccountStop
		}
	}
	return rejection
}

func (s *OpenAIGatewayService) openAIWSIngressHandshakeAuthFailover(ctx context.Context, c *gin.Context, account *Account, headers http.Header, payload []byte, err error, forcePreferredConn bool) error {
	canRecover := ctx.Err() == nil && OpenAIWSIngressCanFailover(ctx, c) && openAIWSIngressDrainError(ctx) == nil && openAIWSCanRefreshUnsentHandshake(ctx, account)
	original, _ := ctx.Value(openAIWSPortabilityClientSourceKey{}).(openAIWSPortability)
	var dial *openAIWSDialError
	if !errors.As(err, &dial) || dial == nil || dial.StatusCode != http.StatusUnauthorized {
		return nil
	}
	required := openAIWSRequiredHandshakePortability(dial)
	canFailover := canRecover && OpenAIWSAgentRecoveryCanRetry(ctx) && !forcePreferredConn && !smartProtocolStrict(ctx) && headers.Get(openAIWSTurnStateHeader) == "" &&
		codexWSAnchorFromContext(ctx) == nil && required != openAIWSAccountBound && original >= required && openAIWSPayloadPortability(payload) >= required
	rejection := s.openAIWSHandshakeAuthFailover(ctx, c, account, payload, "", dial, required, canFailover, canRecover)
	if rejection == nil {
		return nil
	}
	// A cancellation can arrive while the dial is in progress. Reuse the
	// connection's frame reader so other frames stay in their original order.
	if cancel := openAIWSIngressReaderFromContext(c).startTurnCancel(ctx, func(string) {}); cancel.finish() {
		return NewOpenAIWSClientCloseError(coderws.StatusNormalClosure, "pending response canceled", errOpenAIWSTurnCanceled)
	}
	return &openAIWSHandshakeAccountFailover{cause: rejection, meter: regionalMeterAttemptFrom(ctx)}
}

// Capture the bearer on the actual attempt, after header construction.
func openAIRejectedBearerFingerprint(status int, headers http.Header) string {
	if status == http.StatusUnauthorized {
		scheme, token, ok := strings.Cut(headers.Get("Authorization"), " ")
		if ok && strings.EqualFold(scheme, "Bearer") {
			return openAIRejectedTokenFingerprint(strings.TrimSpace(token))
		}
	}
	return ""
}

func withOpenAIHTTPRejectedBearer(ctx context.Context, account *Account, resp *http.Response) context.Context {
	if resp.StatusCode != http.StatusUnauthorized || !account.IsOpenAIOAuth() {
		return ctx
	}
	var headers http.Header
	if resp.Request != nil {
		headers = resp.Request.Header
	}
	return withOpenAIRejectedTokenFingerprint(ctx, openAIRejectedBearerFingerprint(resp.StatusCode, headers))
}

// Updating account health or credentials requires explicit account evidence.
func isOpenAIExplicitAccountCredential401(status int, headers http.Header, body []byte) bool {
	if status != http.StatusUnauthorized || headers.Get("Proxy-Authenticate") != "" ||
		!openAIEncryptedJSONUnambiguous(body) {
		return false
	}
	fields := gjson.GetBytes(body, "error")
	if !fields.IsObject() {
		return false
	}
	if fields.Get("code").Type != gjson.String {
		return false
	}
	code := strings.ToLower(strings.TrimSpace(fields.Get("code").String()))
	// An explicit policy or entitlement type contradicts a credential code.
	// A mixed response is insufficient evidence for changing account health.
	if typ := fields.Get("type"); typ.Exists() && (typ.Type != gjson.String ||
		(typ.String() != "authentication_error" && typ.String() != "invalid_request_error" && typ.String() != code)) {
		return false
	}
	for _, path := range []string{"status", "status_code", "error.status", "error.status_code"} {
		if v := gjson.GetBytes(body, path); v.Exists() && (v.Type != gjson.Number || v.Raw != "401") {
			return false
		}
	}
	// A type such as authentication_error is also emitted by relays and policy
	// gateways. Only an explicit, allowlisted account code is sufficient.
	if isOpenAIUpstreamAccessStateCode(code) {
		return true
	}
	switch code {
	case "invalid_api_key", "api_key_disabled", "invalid_token", "access_token_invalid", "token_expired", "access_token_expired",
		"token_revoked", "token_invalidated", "invalid_credentials", "credential_invalid":
		return true
	default:
		return false
	}
}

const openAIWSHandshakeUnauthorizedReason GatewayFailureReason = "openai_ws_handshake_unauthorized"

func openAIWSHandshakeUnauthorizedFailover(c *gin.Context, account *Account, headers http.Header) *UpstreamFailoverError {
	const message = "Upstream WebSocket handshake returned 401"
	setOpsUpstreamError(c, http.StatusUnauthorized, message, "")
	proxyID, proxyName := opsUpstreamWSProxyAttribution(account)
	appendOpsUpstreamError(c, OpsUpstreamErrorEvent{
		ProxyID:            proxyID,
		ProxyName:          proxyName,
		Platform:           account.Platform,
		AccountID:          account.ID,
		AccountName:        account.Name,
		UpstreamStatusCode: http.StatusUnauthorized,
		UpstreamRequestID:  headers.Get("x-request-id"),
		Kind:               "failover",
		Message:            message,
	})
	return &UpstreamFailoverError{
		StatusCode:        http.StatusUnauthorized,
		Scope:             GatewayFailureScopeRequest,
		Reason:            openAIWSHandshakeUnauthorizedReason,
		NextAccountAction: NextAccountRetry,
	}
}

// Only an unambiguous, non-conflicting quota envelope opens the pre-send
// account retry window. A Retry-After response is treated as short throttling;
// it must retain the existing rate-limit path.
func isOpenAIExplicitQuota429(status int, headers http.Header, body []byte) bool {
	if status != http.StatusTooManyRequests || headers.Get("Retry-After") != "" ||
		headers.Get("Proxy-Authenticate") != "" || !openAIEncryptedJSONUnambiguous(body) {
		return false
	}
	error := gjson.GetBytes(body, "error")
	if !error.IsObject() {
		return false
	}
	if code := error.Get("code"); code.Exists() && (code.Type != gjson.String || strings.TrimSpace(code.String()) == "") {
		return false
	}
	if typ := error.Get("type"); typ.Exists() && typ.Type != gjson.String {
		return false
	}
	code := strings.ToLower(strings.TrimSpace(error.Get("code").String()))
	typ := strings.ToLower(strings.TrimSpace(error.Get("type").String()))
	quotaCode := code == "usage_limit_reached" || code == "insufficient_quota" || code == "quota_exceeded"
	quotaType := typ == "usage_limit_reached" || typ == "quota_exceeded" || typ == "insufficient_quota"
	if code != "" && !quotaCode {
		return false
	}
	if typ != "" && !quotaType && (!quotaCode || typ != "rate_limit_error") {
		return false
	}
	return quotaCode || quotaType
}

// Only self-contained function declarations are portable across credentials.
// Hosted search, containers and vector stores carry account-owned state even
// when the current input is a plain string.
func openAIWSReplayToolsPortable(tools gjson.Result) bool {
	if !tools.Exists() || tools.Type == gjson.Null {
		return true
	}
	if !tools.IsArray() {
		return false
	}
	for _, tool := range tools.Array() {
		if !openAIWSReplayFunctionPortable(tool) {
			return false
		}
	}
	return true
}

func openAIWSReplayFunctionPortable(tool gjson.Result) bool {
	if !openAIWSOnlyFields(tool, "type", "name", "description", "parameters", "strict", "defer_loading") ||
		tool.Get("type").String() != "function" || tool.Get("name").Type != gjson.String || strings.TrimSpace(tool.Get("name").String()) == "" {
		return false
	}
	parameters := tool.Get("parameters")
	return !parameters.Exists() || parameters.IsObject()
}

// OpenAIWSSSEQuotaRejectedReason identifies only the certified HTTP acceleration retry.
const OpenAIWSSSEQuotaRejectedReason GatewayFailureReason = "openai_http_ws_quota_rejected"

type openAIWSHandshakeReplayKey struct{}
type openAIWSHandshakeClientSourceKey struct{}
type openAIWSFullHistoryClientSourceKey struct{}
type openAIWSPortabilityClientSourceKey struct{}

// PreserveOpenAIWSHandshakeClientSource freezes the portability decision before
// the HTTP handler can omit, recover, normalize or project any client history.
// No request body is retained in Gin or placed in a public header.
func PreserveOpenAIWSHandshakeClientSource(c *gin.Context, raw []byte) {
	if c != nil && c.Request != nil {
		c.Request = c.Request.WithContext(WithOpenAIWSHandshakeClientSource(c.Request.Context(), raw))
	}
}

// WithOpenAIWSHandshakeClientSource preserves the same proof for an ingress
// WebSocket, whose forwarding context follows the upgraded connection.
func WithOpenAIWSHandshakeClientSource(ctx context.Context, raw []byte) context.Context {
	handshake, fullHistory := false, false
	portability := openAIWSAccountBound
	if openAIEncryptedJSONUnambiguous(raw) {
		root := gjson.ParseBytes(raw)
		handshake = openAIWSHandshakeRootPortable(root)
		fullHistory = openAIWSFullHistoryRootPortable(root)
		portability = openAIWSPortabilityFromRoot(raw, root)
	}
	ctx = context.WithValue(ctx, openAIWSHandshakeClientSourceKey{}, handshake)
	ctx = context.WithValue(ctx, openAIWSFullHistoryClientSourceKey{}, fullHistory)
	return context.WithValue(ctx, openAIWSPortabilityClientSourceKey{}, portability)
}

// Freeze both boundaries before any account projection or history normalization.
// The quota boundary also applies after a frame was sent; it remains narrower.
type openAIWSPortability uint8

const (
	openAIWSAccountBound openAIWSPortability = iota
	openAIWSFirstDialPortable
	openAIWSQuotaPortable
)

// A bare 401 and a recoverable token rejection precede generation. A policy,
// entitlement, permanent access-state or ambiguous error cannot authorize a
// second upstream identity, even for plain text.
func openAIWSRequiredHandshakePortability(dial *openAIWSDialError) openAIWSPortability {
	if dial.StatusCode == http.StatusTooManyRequests {
		return openAIWSQuotaPortable
	}
	if dial.StatusCode != http.StatusUnauthorized || dial.ResponseHeaders.Get("Proxy-Authenticate") != "" {
		return openAIWSAccountBound
	}
	if challenge := dial.ResponseHeaders.Get("WWW-Authenticate"); challenge != "" && !strings.EqualFold(strings.TrimSpace(challenge), "Bearer") {
		return openAIWSAccountBound
	}
	switch strings.ToLower(strings.TrimSpace(string(dial.ResponseBody))) {
	case "", "unauthorized", "401 unauthorized", "401: unauthorized":
		return openAIWSFirstDialPortable
	}
	if !isOpenAIExplicitAccountCredential401(dial.StatusCode, dial.ResponseHeaders, dial.ResponseBody) {
		// Some relays emit only this type for a bare 401. Preserve the original
		// portable request boundary and reject any additional error evidence.
		root := gjson.ParseBytes(dial.ResponseBody)
		err := root.Get("error")
		if err.Get("type").String() == "authentication_error" && openAIWSOnlyFields(err, "type") &&
			openAIWSOnlyFields(root, "error") && openAIEncryptedJSONUnambiguous(dial.ResponseBody) {
			return openAIWSQuotaPortable
		}
		return openAIWSAccountBound
	}
	switch strings.ToLower(strings.TrimSpace(gjson.GetBytes(dial.ResponseBody, "error.code").String())) {
	case "invalid_token", "access_token_invalid", "token_expired", "access_token_expired":
		return openAIWSFirstDialPortable
	case "invalid_api_key", "invalid_credentials", "credential_invalid":
		return openAIWSQuotaPortable
	default:
		return openAIWSAccountBound
	}
}

func openAIWSPayloadPortability(raw []byte) openAIWSPortability {
	if !openAIEncryptedJSONUnambiguous(raw) {
		return openAIWSAccountBound
	}
	return openAIWSPortabilityFromRoot(raw, gjson.ParseBytes(raw))
}

// Share only validation and the parsed root of this unchanged client body.
// Nothing is cached across calls or retained in context except the two bools.
// Any rewritten body must enter the byte predicates again, including at send.
func openAIWSClientSourcePortability(raw []byte) (handshake, fullHistory bool) {
	if !openAIEncryptedJSONUnambiguous(raw) {
		return false, false
	}
	root := gjson.ParseBytes(raw)
	return openAIWSHandshakeRootPortable(root), openAIWSFullHistoryRootPortable(root)
}

// Capture this before any account projection or history normalization. Both
// the immutable client request and the exact outgoing payload must be portable.
// This predicate examines only payload bytes. Recovery/owner/anchor policy stays
// at the live forwarding boundary, which owns those context APIs.
func openAIWSHandshakePayloadPortable(raw []byte) bool {
	if !openAIEncryptedJSONUnambiguous(raw) {
		return false
	}
	return openAIWSHandshakeRootPortable(gjson.ParseBytes(raw))
}

// The caller must validate the exact, unchanged body before sharing its root.
func openAIWSHandshakeRootPortable(root gjson.Result) bool {
	if !root.IsObject() || openAIWSHandshakeHasOpaqueResource(root, 0) {
		return false
	}
	for _, key := range []string{"previous_response_id", "conversation", "conversation_id"} {
		if v := root.Get(key); v.Exists() && v.Type != gjson.Null && v.String() != "" {
			return false
		}
	}
	input := root.Get("input")
	if input.Type != gjson.String && !input.IsArray() {
		return false
	}
	if !openAIWSReplayToolsPortable(root.Get("tools")) {
		return false
	}
	choice := root.Get("tool_choice")
	if choice.Exists() && choice.Type != gjson.Null && choice.Type != gjson.String &&
		(!choice.IsObject() || choice.Get("type").String() != "function" || choice.Get("name").Type != gjson.String) {
		return false
	}
	var items []gjson.Result
	if input.IsArray() {
		items = input.Array()
	}
	for _, item := range items {
		if !item.IsObject() || (item.Get("type").String() != "" && item.Get("type").String() != "message") {
			return false
		}
		switch item.Get("role").String() {
		case "user", "system", "developer":
		default:
			return false
		}
		content := item.Get("content")
		if content.Type != gjson.String && !content.IsArray() {
			return false
		}
		known := true
		item.ForEach(func(key, _ gjson.Result) bool {
			known = key.String() == "type" || key.String() == "role" || key.String() == "content"
			return known
		})
		if !known {
			return false
		}
		if content.Type == gjson.String {
			continue
		}
		for _, part := range content.Array() {
			if !part.IsObject() || part.Get("text").Type != gjson.String || (part.Get("type").String() != "text" && part.Get("type").String() != "input_text") {
				return false
			}
			part.ForEach(func(key, _ gjson.Result) bool {
				known = key.String() == "type" || key.String() == "text"
				return known
			})
			if !known {
				return false
			}
		}
	}
	allowed := map[string]bool{"type": true, "model": true, "input": true, "instructions": true,
		"stream": true, "store": true, "tools": true, "tool_choice": true, "parallel_tool_calls": true,
		"max_output_tokens": true, "temperature": true, "top_p": true, "reasoning": true,
		"text": true, "include": true, "truncation": true, "metadata": true,
		"prompt_cache_key": true, "prompt_cache_retention": true, "service_tier": true,
		"client_metadata": true, "safety_identifier": true}
	portable := true
	root.ForEach(func(key, value gjson.Result) bool {
		portable = allowed[key.String()] || ((key.String() == "previous_response_id" || key.String() == "conversation" || key.String() == "conversation_id") && (value.Type == gjson.Null || value.String() == ""))
		return portable
	})
	return portable
}

// The caller must validate the exact, unchanged body before sharing its root.
func openAIWSPortabilityFromRoot(raw []byte, root gjson.Result) openAIWSPortability {
	if !root.IsObject() || openAIWSHandshakeHasOpaqueResource(root, 0) {
		return openAIWSAccountBound
	}
	scope := openAIWSQuotaPortable
	root.ForEach(func(key, value gjson.Result) bool {
		switch key.String() {
		case "type", "model", "input", "instructions", "stream", "store", "tools", "tool_choice", "parallel_tool_calls",
			"max_output_tokens", "temperature", "top_p", "reasoning", "text", "include", "truncation", "metadata",
			"prompt_cache_key", "prompt_cache_retention", "service_tier", "client_metadata", "safety_identifier":
		case "generate":
			if value.Type == gjson.False {
				scope = openAIWSFirstDialPortable
			} else {
				scope = openAIWSAccountBound
			}
		case "previous_response_id", "conversation", "conversation_id":
			if value.Type != gjson.Null && (value.Type != gjson.String || value.String() != "") {
				scope = openAIWSAccountBound
			}
		default:
			scope = openAIWSAccountBound
		}
		return scope != openAIWSAccountBound
	})
	if scope == openAIWSAccountBound {
		return scope
	}
	tools := root.Get("tools")
	if !openAIWSReplayToolsPortable(tools) {
		if !tools.IsArray() {
			return openAIWSAccountBound
		}
		for _, tool := range tools.Array() {
			if tool.Get("type").String() == "image_generation" && openAIWSOnlyFields(tool, "type", "output_format") &&
				(!tool.Get("output_format").Exists() || tool.Get("output_format").Type == gjson.String) {
				continue
			}
			if !openAIWSReplayFunctionPortable(tool) {
				return openAIWSAccountBound
			}
		}
		scope = openAIWSFirstDialPortable
	}
	choice := root.Get("tool_choice")
	if choice.Exists() && choice.Type != gjson.Null && choice.Type != gjson.String &&
		(!choice.IsObject() || choice.Get("type").String() != "function" || choice.Get("name").Type != gjson.String) {
		return openAIWSAccountBound
	}
	input := root.Get("input")
	if input.Type == gjson.String || (!input.Exists() && root.Get("generate").Type == gjson.False) {
		return scope
	}
	if !input.IsArray() {
		return openAIWSAccountBound
	}
	hasCalls := false
	for _, item := range input.Array() {
		switch item.Get("type").String() {
		case "function_call":
			// A complete call can echo its local call ID as an item ID. A distinct
			// item ID is still a reference whose origin has not been established.
			if id := item.Get("id"); id.Exists() && (id.Type != gjson.String || id.String() != item.Get("call_id").String()) {
				return openAIWSAccountBound
			}
			if !openAIWSOnlyFields(item, "type", "id", "name", "call_id", "arguments", "status") ||
				item.Get("name").Type != gjson.String || strings.TrimSpace(item.Get("name").String()) == "" || item.Get("arguments").Type != gjson.String {
				return openAIWSAccountBound
			}
			hasCalls = true
			scope = openAIWSFirstDialPortable
		case "function_call_output":
			if !openAIWSOnlyFields(item, "type", "call_id", "output", "status") || item.Get("output").Type != gjson.String {
				return openAIWSAccountBound
			}
			hasCalls = true
			scope = openAIWSFirstDialPortable
		case "", "message":
			scope = min(scope, openAIWSMessagePortability(item))
			if scope == openAIWSAccountBound {
				return scope
			}
		default:
			return openAIWSAccountBound
		}
	}
	if hasCalls && !openAIWSCompletedToolInputs(raw) {
		return openAIWSAccountBound
	}
	return scope
}

func openAIWSOnlyFields(obj gjson.Result, fields ...string) bool {
	if !obj.IsObject() {
		return false
	}
	valid := true
	obj.ForEach(func(key, _ gjson.Result) bool {
		valid = slices.Contains(fields, key.String())
		return valid
	})
	return valid
}

func openAIWSMessagePortability(item gjson.Result) openAIWSPortability {
	if !openAIWSOnlyFields(item, "type", "role", "content") {
		return openAIWSAccountBound
	}
	scope := openAIWSQuotaPortable
	switch item.Get("role").String() {
	case "user", "system", "developer":
	case "assistant":
		scope = openAIWSFirstDialPortable
	default:
		return openAIWSAccountBound
	}
	content := item.Get("content")
	if content.Type == gjson.String {
		return scope
	}
	if !content.IsArray() {
		return openAIWSAccountBound
	}
	for _, part := range content.Array() {
		switch part.Get("type").String() {
		case "output_text":
			if item.Get("role").String() != "assistant" {
				return openAIWSAccountBound
			}
			fallthrough
		case "text", "input_text":
			if !openAIWSOnlyFields(part, "type", "text") || part.Get("text").Type != gjson.String {
				return openAIWSAccountBound
			}
		case "input_image":
			url := part.Get("image_url")
			if !openAIWSOnlyFields(part, "type", "image_url", "detail") || url.Type != gjson.String || !strings.HasPrefix(url.String(), "data:image/") {
				return openAIWSAccountBound
			}
			scope = openAIWSFirstDialPortable
		default:
			return openAIWSAccountBound
		}
	}
	return scope
}

// This private wrapper is minted only after a pool handshake failed before
// prewarm/response.create. It cannot be inferred from missing output.
type openAIWSHandshakeAccountFailover struct {
	cause error
	meter *regionalMeterAttempt
}

func (e *openAIWSHandshakeAccountFailover) Error() string { return e.cause.Error() }
func (e *openAIWSHandshakeAccountFailover) Unwrap() error { return e.cause }

func isOpenAIExplicitStreamQuota(raw []byte) bool {
	return openAIEncryptedJSONUnambiguous(raw) && isOpenAIExplicitQuota429(http.StatusTooManyRequests, nil, openAICapacityShedRuleBody(raw))
}

// An explicit contradictory status is not certified quota rejection evidence.
// response.status is the Responses lifecycle string, not an HTTP status.
func openAIWSStreamQuotaReplayStatus(raw []byte) bool {
	for _, path := range []string{"status_code", "status", "error.status_code", "error.status", "response.status_code", "response.error.status_code", "response.error.status"} {
		if value := gjson.GetBytes(raw, path); value.Exists() &&
			(value.Type != gjson.Number || value.Raw != "429") {
			return false
		}
	}
	return true
}

func openAIWSHandshakeHasOpaqueResource(value gjson.Result, depth int) bool {
	if depth > 64 {
		return true
	}
	if !value.IsObject() && !value.IsArray() {
		return false
	}
	bound := false
	value.ForEach(func(key, child gjson.Result) bool {
		switch key.String() {
		case "encrypted_content", "file_id", "vector_store_ids", "container", "computer", "environment":
			bound = true
		default:
			bound = openAIWSHandshakeHasOpaqueResource(child, depth+1)
		}
		return !bound
	})
	return bound
}
