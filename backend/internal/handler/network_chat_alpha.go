package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/pkg/deepseektools"
	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ip"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"go.uber.org/zap"
)

type chatNetworkCall struct {
	mainAccountID int64
	requestID     string
	quotaPlatform string
	completed     bool
	uncertain     bool
}

func networkChildRequestID(ctx context.Context, callID string) string {
	parent, _ := ctx.Value(ctxkey.ClientRequestID).(string)
	if strings.TrimSpace(parent) == "" {
		parent, _ = ctx.Value(ctxkey.RequestID).(string)
	}
	if strings.TrimSpace(parent) == "" {
		parent = uuid.NewString()
	}
	return "web_search:" + service.HashUsageRequestPayload([]byte(parent+"\x00"+callID))
}

func (h *OpenAIGatewayHandler) executeChatNetworkTool(ctx context.Context, c *gin.Context, key *service.APIKey, subscription *service.UserSubscription, mainAccountID int64, callID, operation string, arguments []byte) ([]byte, error) {
	if c == nil || c.Request == nil || ctx == nil || len(h.missingResponsesDependencies()) != 0 || h.cfg == nil || key == nil || !h.cfg.Gateway.NetworkTools.ChatEnabledForKey(key.ID) || h.gatewayService.RegionalFundsReadiness() != nil || h.cfg.Runtime.RegionalFundsFile != "" {
		return nil, errors.New("chat network tools unavailable")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	bound, boundOK := middleware.GetAPIKeyFromContext(c)
	subject, subjectOK := middleware.GetAuthSubjectFromContext(c)
	if !boundOK || bound == nil || !subjectOK || key == nil || key.ID <= 0 || key.ID != bound.ID || key.User == nil || key.UserID <= 0 || key.UserID != bound.UserID || key.UserID != key.User.ID || key.UserID != subject.UserID || key.GroupID == nil || key.Group == nil || *key.GroupID != key.Group.ID || *key.GroupID <= 0 || key.TeamID != nil || key.User.Team != nil {
		return nil, errors.New("chat network tool identity unavailable")
	}
	if subscription != nil && (subscription.UserID != key.UserID || subscription.GroupID != *key.GroupID) {
		return nil, errors.New("chat network tool subscription mismatch")
	}
	if mainAccountID <= 0 || strings.TrimSpace(callID) == "" || len(callID) > 512 || service.NetworkToolOperation("/v1/tools/"+operation) == "" {
		return nil, errors.New("invalid chat network tool call")
	}
	pools, model := h.cfg.Gateway.NetworkToolPools(key.Group.Platform, key.ID)
	quotaPlatform := service.QuotaPlatform(ctx, key)
	if len(pools) == 0 || model == "" || quotaPlatform == "" {
		return nil, errors.New("chat network tool route unavailable")
	}
	request, err := deepseektools.ParseRequest(operation, arguments)
	if err != nil {
		return nil, err
	}
	alpha, err := request.AlphaBody(model)
	if err != nil {
		return nil, err
	}
	canonical, err := json.Marshal(request)
	if err != nil {
		return nil, err
	}
	call := &chatNetworkCall{mainAccountID: mainAccountID, requestID: networkChildRequestID(ctx, callID), quotaPlatform: quotaPlatform}
	bridge := &networkToolBridge{request: request, originalBody: canonical, alphaBody: alpha, platform: key.Group.Platform, pools: pools, chat: call}
	childCtx, cancel := context.WithTimeout(service.NetworkToolChildContext(ctx, key, call.requestID), 30*time.Second)
	defer cancel()
	if service.OpenAIPricingAtFromContext(childCtx).IsZero() {
		childCtx, _ = h.gatewayService.WithOpenAIRequestPricingContext(childCtx, key.GroupID)
	}
	childRequest, err := http.NewRequestWithContext(childCtx, http.MethodPost, "/v1/tools/"+operation, bytes.NewReader(arguments))
	if err != nil {
		return nil, err
	}
	childRequest.Header.Set("Content-Type", "application/json")
	childRequest.RemoteAddr = c.Request.RemoteAddr
	if err := pkghttputil.ReserveRequestBodyMemory(ctx, networkCaptureLimit); err != nil {
		return nil, err
	}
	defer pkghttputil.ReleaseRequestBodyMemory(ctx, networkCaptureLimit)
	output := newNetworkCapture(c.Writer)
	child := c.Copy()
	child.Keys = make(map[string]any)
	child.Params = nil
	child.Writer = output
	child.Request = childRequest
	child.Set(string(middleware.ContextKeyAPIKey), key)
	child.Set(string(middleware.ContextKeyUser), subject)
	ip.SetVerifiedForwardedIP(child, ip.GetSecurityClientIP(c, false))
	if subscription != nil {
		child.Set(string(middleware.ContextKeySubscription), subscription)
	}
	setOpenAIClientTransportHTTP(child)
	setOpsRequestContext(child, model, false)
	setOpsEndpointContext(child, "", int16(service.RequestTypeSync))
	reqLog := requestLogger(child, "handler.chat.network_tool", zap.Int64("api_key_id", key.ID), zap.String("operation", operation))
	for _, auditKey := range []*service.APIKey{service.SubscriptionOverflowSourceAPIKey(key), key} {
		if decision := h.checkSecurityAudit(child, reqLog, auditKey, subject, "openai_alpha_search", model, alpha); decision != nil && !decision.AllowNextStage {
			return nil, errNetworkAudit
		}
		if auditKey == key {
			break
		}
	}
	childCtx = child.Request.Context()
	if err := h.apiKeyService.CheckAPIKeyQuotaAndExpiry(key); err != nil {
		return nil, err
	}
	if err := h.billingCacheService.CheckBillingEligibilityWithoutRPM(childCtx, key.User, key, key.Group, subscription, quotaPlatform); err != nil {
		return nil, err
	}
	amount, priced := h.gatewayService.EstimateInflightReservation(childCtx, key, service.InflightEstimateRequest{Model: model, StandaloneWebSearch: true})
	if !priced {
		return nil, service.ErrBillingServiceUnavailable
	}
	reservation, err := h.billingCacheService.ReserveFixedCharge(childCtx, key.User, key, key.Group, subscription, amount)
	if err != nil {
		return nil, err
	}
	defer func() {
		if call.uncertain {
			reservation.HoldUntilExpiry()
			service.TeamRequestFromContext(childCtx).Hold()
		}
		reservation.HandlerDone()
	}()
	child.Request = child.Request.WithContext(service.WithInflightReservation(childCtx, reservation))
	h.dispatchAlphaSearch(child, key, subscription, bridge, model, alpha, reqLog, time.Now())
	if !call.completed || output.err != nil || output.Status() < 200 || output.Status() >= 300 || !json.Valid(output.Bytes()) {
		return nil, errors.New("chat network tool failed")
	}
	return output.Bytes(), nil
}
