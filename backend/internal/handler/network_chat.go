package handler

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/pkg/googleapi"
	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ip"
	"github.com/Wei-Shaw/sub2api/internal/pkg/networkchat"
	"github.com/Wei-Shaw/sub2api/internal/pkg/requestmodel"
	"github.com/Wei-Shaw/sub2api/internal/pkg/requesttiming"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

const networkCaptureLimit = 4 << 20

type networkCapture struct {
	gin.ResponseWriter
	header  http.Header
	buffer  bytes.Buffer
	status  int
	written bool
	err     error
}

func newNetworkCapture(parent gin.ResponseWriter) *networkCapture {
	return &networkCapture{ResponseWriter: parent, header: make(http.Header), status: http.StatusOK}
}

func (capture *networkCapture) Header() http.Header { return capture.header }
func (capture *networkCapture) Status() int         { return capture.status }
func (capture *networkCapture) Written() bool       { return capture.written }
func (capture *networkCapture) WriteHeaderNow()     { capture.written = true }
func (capture *networkCapture) Flush()              { capture.WriteHeaderNow() }
func (capture *networkCapture) Bytes() []byte       { return capture.buffer.Bytes() }
func (capture *networkCapture) Size() int {
	if !capture.written {
		return -1
	}
	return capture.buffer.Len()
}
func (capture *networkCapture) WriteHeader(status int) {
	if !capture.written && status > 0 {
		capture.status = status
	}
}
func (capture *networkCapture) WriteString(text string) (int, error) {
	return capture.Write([]byte(text))
}
func (capture *networkCapture) Write(payload []byte) (int, error) {
	capture.WriteHeaderNow()
	if capture.err != nil || len(payload) > networkCaptureLimit-capture.buffer.Len() {
		capture.err = errors.New("network tool response too large")
		return 0, capture.err
	}
	return capture.buffer.Write(payload)
}

func (capture *networkCapture) deliver(parent *gin.Context, stream bool) error {
	for key, values := range capture.header {
		parent.Writer.Header()[key] = values
	}
	parent.Writer.WriteHeader(capture.status)
	written, err := parent.Writer.Write(capture.Bytes())
	if err != nil {
		return err
	}
	if written != capture.Size() {
		return io.ErrShortWrite
	}
	if stream {
		parent.Writer.Flush()
		requesttiming.DeliveredSSE(parent.Request.Context(), capture.Bytes())
	} else {
		requesttiming.Delivered(parent.Request.Context(), capture.Bytes())
	}
	return nil
}

type networkChatAttempt struct {
	tools        *OpenAIGatewayHandler
	shared       *service.GatewayService
	key          *service.APIKey
	subscription *service.UserSubscription
	account      *service.Account
	mapping      service.ChannelMappingResult
	model        string
	protocol     networkchat.Protocol
	stream       bool
	forceCache   bool
}

func (h *OpenAIGatewayHandler) networkChatAttempt(key *service.APIKey, subscription *service.UserSubscription, account *service.Account, mapping service.ChannelMappingResult, model string, protocol networkchat.Protocol, stream bool) networkChatAttempt {
	return networkChatAttempt{tools: h, key: key, subscription: subscription, account: account, mapping: mapping, model: model, protocol: protocol, stream: stream}
}

func (h *GatewayHandler) networkChatAttempt(key *service.APIKey, subscription *service.UserSubscription, account *service.Account, mapping service.ChannelMappingResult, model string, protocol networkchat.Protocol, stream bool) networkChatAttempt {
	attempt := h.openAIHandler.networkChatAttempt(key, subscription, account, mapping, model, protocol, stream)
	attempt.shared = h.gatewayService
	return attempt
}

func networkTurnParsed(original *service.ParsedRequest, payload []byte) *service.ParsedRequest {
	if original == nil || original.Body != nil && bytes.Equal(original.Body.Bytes(), payload) {
		return original
	}
	parsed, err := original.CloneForBody(payload)
	if err != nil {
		return nil
	}
	parsed.OnUpstreamAccepted = original.OnUpstreamAccepted
	return parsed
}

func networkChatHasClientFunctions(body []byte) bool {
	for _, tool := range gjson.GetBytes(body, "tools").Array() {
		if tool.Get("functionDeclarations.0").Exists() || tool.Get("function_declarations.0").Exists() {
			return true
		}
		switch tool.Get("type").Str {
		case "function", "custom":
			return true
		case "":
			if tool.Get("name").Str != "" {
				return true
			}
		}
	}
	return false
}

func (attempt networkChatAttempt) prepare(c *gin.Context, body []byte) (*networkchat.Plan, error) {
	handler := attempt.tools
	if handler == nil || handler.cfg == nil || attempt.key == nil || !handler.cfg.Gateway.NetworkTools.ChatEnabledForKey(attempt.key.ID) || attempt.account == nil ||
		(!bytes.Contains(body, []byte(`"tools"`)) && !bytes.Contains(body, []byte(`"web_search_options"`))) {
		return nil, nil
	}
	model := gjson.GetBytes(body, "model").Str
	if model == "" {
		model = attempt.model
	}
	native := func(operation, declaration string) bool {
		return attempt.account.NativeChatNetworkTool(string(attempt.protocol), model, operation, declaration)
	}
	plan, err := networkchat.Prepare(attempt.protocol, body, native)
	if err == nil && shouldUseAntigravityCompat(attempt.account) && (plan != nil || networkChatHasClientFunctions(body)) {
		plan, err = networkchat.Prepare(attempt.protocol, body, func(operation, declaration string) bool {
			return operation != "search" && native(operation, declaration)
		})
	}
	if err != nil || plan == nil {
		return plan, err
	}
	key := attempt.key
	if key == nil || key.Group == nil || key.User == nil || key.TeamID != nil || key.User.Team != nil || handler.cfg.Runtime.RegionalFundsFile != "" ||
		attempt.account.ProbePenaltyMinimum() > 0 || attempt.account.UnsafeNetworkChatHistory(body) ||
		attempt.protocol == networkchat.Responses && !strings.HasSuffix(c.Request.URL.Path, "/responses") ||
		gjson.GetBytes(body, "previous_response_id").Str != "" || gjson.GetBytes(body, "background").Bool() ||
		gjson.GetBytes(body, "conversation").Exists() || gjson.GetBytes(body, "n").Int() > 1 ||
		gjson.GetBytes(body, "generationConfig.candidateCount").Int() > 1 || gjson.GetBytes(body, "generation_config.candidate_count").Int() > 1 {
		return nil, errors.New("network tool continuation unavailable for this request")
	}
	return plan, nil
}

var errNetworkChat = service.ErrNetworkToolTurn

var errNetworkAudit = errors.New("network tool not permitted")

const networkContinuationReservation = "gateway.network_chat.reservation"

func networkErrorStatus(err error) int {
	switch {
	case errors.Is(err, errNetworkAudit), errors.Is(err, service.ErrInsufficientBalance), errors.Is(err, service.ErrAPIKeyExpired), errors.Is(err, service.ErrAPIKeyQuotaExhausted):
		return http.StatusForbidden
	case errors.Is(err, service.ErrDailyLimitExceeded), errors.Is(err, service.ErrWeeklyLimitExceeded), errors.Is(err, service.ErrMonthlyLimitExceeded):
		return http.StatusTooManyRequests
	}
	status, _, _, _ := billingErrorDetails(err)
	if status == http.StatusTooManyRequests || status == http.StatusServiceUnavailable {
		return status
	}
	return http.StatusBadGateway
}

func (attempt networkChatAttempt) canDispatch(c *gin.Context) bool {
	if c.Request.Context().Err() != nil || service.IsResponseCommitted(c) {
		return false
	}
	if !c.Writer.Written() {
		return true
	}
	mediaType, _, _ := strings.Cut(c.Writer.Header().Get("Content-Type"), ";")
	return attempt.stream && c.Writer.Status() == http.StatusOK && strings.EqualFold(strings.TrimSpace(mediaType), "text/event-stream") && gatewayStreamHasOnlyHeartbeats(c)
}

func (attempt networkChatAttempt) reject(c *gin.Context, status int) error {
	if !attempt.canDispatch(c) {
		return errNetworkChat
	}
	kind, message := "upstream_error", "Network tool turn failed"
	if status == http.StatusBadRequest {
		kind, message = "invalid_request_error", "Network tool declaration or request mode is not supported"
	} else if status == http.StatusForbidden {
		kind, message = "permission_error", "Network tool request not permitted"
	} else if status == http.StatusTooManyRequests {
		kind, message = "rate_limit_exceeded", "Network tool limit exceeded"
	}
	if c.Writer.Written() {
		service.MarkResponseCommitted(c)
		service.MarkOpsStreamError(c, kind, message, status)
		switch attempt.protocol {
		case networkchat.Responses:
			writeResponsesFailedSSE(c, kind, "", message)
		case networkchat.Messages:
			attempt.tools.anthropicStreamingAwareError(c, status, kind, message, true)
		case networkchat.Gemini:
			c.SSEvent("", gin.H{"error": gin.H{"code": status, "message": message, "status": googleapi.HTTPStatusToGoogleStatus(status)}})
			c.Writer.Flush()
		default:
			c.SSEvent("error", gin.H{"error": gin.H{"type": kind, "message": message}})
			c.Writer.Flush()
		}
		return errNetworkChat
	}
	switch attempt.protocol {
	case networkchat.Gemini:
		googleError(c, status, message)
	case networkchat.Messages:
		c.JSON(status, gin.H{"type": "error", "error": gin.H{"type": kind, "message": message}})
	default:
		c.JSON(status, gin.H{"error": gin.H{"type": kind, "message": message}})
	}
	return errNetworkChat
}

type networkModelResult interface {
	*service.OpenAIForwardResult | *service.ForwardResult
}

func forwardNetworkChat[Result networkModelResult](attempt networkChatAttempt, ctx context.Context, c *gin.Context, body []byte, forward func(context.Context, *gin.Context, []byte) (Result, error)) (Result, error) {
	plan, err := attempt.prepare(c, body)
	if err != nil {
		return nil, attempt.reject(c, http.StatusBadRequest)
	}
	if plan == nil {
		return forward(ctx, c, body)
	}
	if service.TeamRequestFromContext(ctx).Personal() || service.TeamRequestFromContext(c.Request.Context()).Personal() {
		return nil, attempt.reject(c, http.StatusBadRequest)
	}
	if ctx.Err() != nil || !attempt.canDispatch(c) {
		return nil, errNetworkChat
	}
	if err := pkghttputil.ReserveRequestBodyMemory(ctx, networkCaptureLimit); err != nil {
		return nil, attempt.reject(c, http.StatusServiceUnavailable)
	}
	defer pkghttputil.ReleaseRequestBodyMemory(ctx, networkCaptureLimit)
	if err := attempt.checkContext(ctx, plan.First); err != nil {
		return nil, attempt.reject(c, http.StatusBadRequest)
	}
	decisionCtx := requesttiming.WithOuterDelivery(ctx)
	turn := c.Copy()
	turn.Request = c.Request.Clone(decisionCtx)
	requestmodel.ResetRequestBody(turn.Request, plan.First)
	turn.Request.Header.Del("Idempotency-Key")
	capture := newNetworkCapture(c.Writer)
	turn.Writer = capture
	first, forwardErr := forward(decisionCtx, turn, plan.First)
	if forwardErr != nil || capture.Status() >= 300 || first == nil || capture.err != nil {
		if capture.err == nil && capture.Status() >= 400 && capture.Written() {
			if c.Writer.Written() || !attempt.canDispatch(c) {
				return first, attempt.reject(c, capture.Status())
			}
			_ = capture.deliver(c, attempt.stream)
		} else if !capture.Written() && first == nil {
			var rejection *service.UpstreamFailoverError
			if errors.As(forwardErr, &rejection) && rejection.QuotaRejectedBeforeExecution && !rejection.HeaderTimeoutSubmitted {
				return nil, forwardErr
			}
			service.InflightReservationFromContext(ctx).HoldUntilExpiry()
		}
		return first, attempt.reject(c, http.StatusBadGateway)
	}
	settled := false
	settle := func() error {
		if settled {
			return nil
		}
		settled = true
		if err := attempt.billDecision(ctx, turn, first, plan.First); err != nil {
			service.InflightReservationFromContext(ctx).HoldUntilExpiry()
			return service.ErrBillingServiceUnavailable
		}
		service.InflightReservationFromContext(ctx).HandlerDone()
		return nil
	}
	continuation, err := plan.Continue(capture.Bytes(), attempt.stream, func(id, operation string, args []byte) ([]byte, error) {
		if err := settle(); err != nil {
			return nil, err
		}
		if ctx.Err() != nil || !attempt.canDispatch(c) {
			return nil, errNetworkChat
		}
		return attempt.tools.executeChatNetworkTool(ctx, c, attempt.key, attempt.subscription, attempt.account.ID, id, operation, args)
	})
	if err != nil {
		if billingErr := settle(); billingErr != nil {
			err = billingErr
		}
		return nil, attempt.reject(c, networkErrorStatus(err))
	}
	if continuation == nil {
		if !attempt.canDispatch(c) {
			return first, errNetworkChat
		}
		if endpoint := service.GetActualOpenAIUpstreamEndpoint(turn); endpoint != "" {
			service.SetActualOpenAIUpstreamEndpoint(c, endpoint)
		}
		return first, capture.deliver(c, attempt.stream)
	}
	if ctx.Err() != nil || !attempt.canDispatch(c) {
		return nil, errNetworkChat
	}
	if err := attempt.checkContext(ctx, continuation); err != nil {
		return nil, attempt.reject(c, http.StatusBadRequest)
	}
	reservation, err := attempt.reserveContinuation(ctx, continuation, first)
	if err != nil {
		return nil, attempt.reject(c, networkErrorStatus(err))
	}
	if reservation != nil {
		c.Set(networkContinuationReservation, reservation)
	}
	continuationCtx := service.WithInflightReservation(service.WithoutInflightReservation(ctx), reservation)
	parentCtx := service.WithInflightReservation(service.WithoutInflightReservation(c.Request.Context()), reservation)
	c.Request = c.Request.Clone(parentCtx)
	requestmodel.ResetRequestBody(c.Request, continuation)
	if ctx.Err() != nil || !attempt.canDispatch(c) {
		return nil, errNetworkChat
	}
	result, err := forward(continuationCtx, c, continuation)
	if err != nil {
		if result == nil {
			reservation.HoldUntilExpiry()
		}
		return result, attempt.reject(c, http.StatusBadGateway)
	}
	return result, nil
}

func (attempt networkChatAttempt) reserveContinuation(ctx context.Context, body []byte, first any) (*service.InflightReservation, error) {
	key := attempt.key
	billing := attempt.tools.billingCacheService
	if err := attempt.tools.apiKeyService.CheckAPIKeyQuotaAndExpiry(key); err != nil {
		return nil, err
	}
	if err := billing.CheckBillingEligibilityWithoutRPM(ctx, key.User, key, key.Group, attempt.subscription, service.QuotaPlatform(ctx, key)); err != nil {
		return nil, err
	}
	var estimator inflightReservationEstimator = attempt.tools.gatewayService
	if _, ok := first.(*service.ForwardResult); ok {
		estimator = attempt.shared
	}
	estimate := tokenInflightEstimate(attempt.model, body)
	estimate.ServiceTier = gjson.GetBytes(body, "service_tier").Str
	if effort := service.CanonicalRequestedReasoningEffort(body, attempt.model); effort != nil {
		estimate.ReasoningEffort = *effort
	}
	amount, priced := estimator.EstimateInflightReservation(ctx, key, estimate)
	if !priced {
		return nil, service.ErrBillingServiceUnavailable
	}
	if amount > 0 {
		if err := service.TeamRequestFromContext(ctx).EstimatePersonalCharge(ctx, key.UserID, amount); err != nil {
			return nil, err
		}
	}
	return billing.ReserveFixedCharge(ctx, key.User, key, key.Group, attempt.subscription, amount)
}

func (attempt networkChatAttempt) checkContext(ctx context.Context, body []byte) error {
	if limit := attempt.tools.cfg.Gateway.MaxBodySize; limit > 0 && int64(len(body)) > limit {
		return errNetworkChat
	}
	if attempt.shared != nil {
		return attempt.shared.CheckAPIKeyLongContext(ctx, attempt.key, body, attempt.model)
	}
	return attempt.tools.gatewayService.CheckAPIKeyLongContext(ctx, attempt.key, body, attempt.model)
}

func (attempt networkChatAttempt) billDecision(parent context.Context, turn *gin.Context, first any, body []byte) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(service.WithoutInflightReservation(parent)), 15*time.Second)
	defer cancel()
	ctx = context.WithValue(ctx, ctxkey.ClientRequestID, "network-decision:"+strings.TrimPrefix(networkChildRequestID(ctx, "decision"), "web_search:"))
	key := attempt.key
	quota := service.QuotaPlatform(ctx, key)
	pricingAt := service.RequestPricingAtFromContext(ctx)
	hash := service.HashUsageRequestPayload(body)
	switch result := first.(type) {
	case *service.OpenAIForwardResult:
		if result == nil || result.UsageUnavailable || result.RegionalMetered {
			return errNetworkChat
		}
		stampOpenAIRequestedReasoningEffort(result, turn)
		return attempt.tools.gatewayService.RecordUsage(ctx, &service.OpenAIRecordUsageInput{
			Result: result, APIKey: key, User: key.User, Account: attempt.account, Subscription: attempt.subscription,
			InboundEndpoint: GetInboundEndpoint(turn), UpstreamEndpoint: resolveOpenAIUpstreamEndpoint(turn, attempt.account, result),
			UserAgent: turn.GetHeader("User-Agent"), IPAddress: ip.GetClientIP(turn), SessionID: service.ExtractClientSessionID(turn),
			QuotaPlatform: quota, PricingAt: pricingAt, RequestPayloadHash: hash, APIKeyService: attempt.tools.apiKeyService,
			ChannelUsageFields: clientRequestedUsageFields(turn, attempt.mapping, attempt.model, result.UpstreamModel),
		})
	case *service.ForwardResult:
		if result == nil || result.UsageUnavailable || result.UsageIncomplete || attempt.shared == nil {
			return errNetworkChat
		}
		return attempt.shared.RecordUsage(ctx, &service.RecordUsageInput{
			ForceCacheBilling: attempt.forceCache || service.IsForceCacheBilling(ctx),
			Result:            result, APIKey: key, User: key.User, Account: attempt.account, Subscription: attempt.subscription,
			InboundEndpoint: GetInboundEndpoint(turn), UpstreamEndpoint: GetUpstreamEndpoint(turn, attempt.account.Platform),
			UserAgent: turn.GetHeader("User-Agent"), IPAddress: ip.GetClientIP(turn), SessionID: service.ExtractClientSessionID(turn),
			QuotaPlatform: quota, PricingAt: pricingAt, RequestPayloadHash: hash, APIKeyService: attempt.tools.apiKeyService,
			ChannelUsageFields: clientRequestedUsageFields(turn, attempt.mapping, attempt.model, result.UpstreamModel),
		})
	}
	return errNetworkChat
}
