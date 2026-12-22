package handler

import (
	"context"
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ip"
	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/Wei-Shaw/sub2api/internal/securityaudit"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
	"go.uber.org/zap"
)

// AlphaSearch proxies the standalone search endpoint used by Codex Responses Lite.
func (h *OpenAIGatewayHandler) AlphaSearch(c *gin.Context) {
	h.alphaSearch(c, nil)
}

func (h *OpenAIGatewayHandler) alphaSearch(c *gin.Context, bridge *networkToolBridge) {
	streamStarted := false
	defer h.recoverResponsesPanic(c, &streamStarted)
	setOpenAIClientTransportHTTP(c)
	requestStart := time.Now()

	apiKey, ok := middleware2.GetAPIKeyFromContext(c)
	if !ok || apiKey == nil || apiKey.Group == nil {
		h.errorResponse(c, http.StatusUnauthorized, "authentication_error", "Invalid API key")
		return
	}
	if !alphaSearchGroupAllowed(apiKey, bridge) {
		h.errorResponse(c, http.StatusNotFound, "not_found_error", "Codex alpha search is only available for OpenAI and Composite groups")
		return
	}
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok {
		h.errorResponse(c, http.StatusInternalServerError, "api_error", "User context not found")
		return
	}
	reqLog := requestLogger(
		c,
		"handler.openai_gateway.alpha_search",
		zap.Int64("user_id", subject.UserID),
		zap.Int64("api_key_id", apiKey.ID),
		zap.Any("group_id", apiKey.GroupID),
	)
	if !h.ensureResponsesDependencies(c, reqLog) {
		return
	}

	var body []byte
	var err error
	if bridge != nil {
		body = bridge.alphaBody
	} else {
		body, err = pkghttputil.ReadRequestBodyWithPrealloc(c.Request)
	}
	if err != nil {
		if middleware2.RejectRequestBodyReadError(c, err) {
			return
		}
		if maxErr, ok := extractMaxBytesError(err); ok {
			h.errorResponse(c, http.StatusRequestEntityTooLarge, "invalid_request_error", buildBodyTooLargeMessage(maxErr.Limit))
			return
		}
		h.errorResponse(c, http.StatusBadRequest, "invalid_request_error", "Failed to read request body")
		return
	}
	if len(body) == 0 {
		h.errorResponse(c, http.StatusBadRequest, "invalid_request_error", "Request body is empty")
		return
	}
	if !gjson.ValidBytes(body) {
		logRequestBodyParseFailure(reqLog, body, nil)
		h.errorResponse(c, http.StatusBadRequest, "invalid_request_error", "Failed to parse request body")
		return
	}

	modelResult := gjson.GetBytes(body, "model")
	if !modelResult.Exists() || modelResult.Type != gjson.String || strings.TrimSpace(modelResult.String()) == "" {
		h.errorResponse(c, http.StatusBadRequest, "invalid_request_error", "model is required")
		return
	}
	requestedModel := strings.TrimSpace(modelResult.String())
	if bridge == nil && !compositeTargetPlatformAllowed(c, apiKey, requestedModel, service.PlatformOpenAI) {
		h.errorResponse(c, http.StatusNotFound, "not_found_error", "Codex alpha search only supports OpenAI models for Composite groups")
		return
	}
	reqLog = reqLog.With(zap.String("model", requestedModel))
	setOpsRequestContext(c, requestedModel, false)
	setOpsEndpointContext(c, "", int16(service.RequestTypeSync))
	if decision := h.checkSecurityAudit(c, reqLog, service.SubscriptionOverflowSourceAPIKey(apiKey), subject, "openai_alpha_search", requestedModel, body); decision != nil && !decision.AllowNextStage {
		h.openAISecurityAuditError(c, decision)
		return
	}

	service.SetOpsLatencyMs(c, service.OpsAuthLatencyMsKey, time.Since(requestStart).Milliseconds())
	routingStart := time.Now()
	finishRouteResolution := middleware2.BeginSubscriptionBillingRouteResolution(c)
	defer finishRouteResolution()
	userRelease, acquired := h.acquireResponsesUserSlot(c, subject.UserID, subject.Concurrency, apiKey.ID, apiKey.ConcurrencyLimit, false, &streamStarted, reqLog)
	if !acquired {
		return
	}
	if userRelease != nil {
		defer userRelease()
	}

	var subscription *service.UserSubscription
	policyBody := body
	if bridge != nil {
		policyBody = bridge.originalBody
	}
	apiKey, subscription, err = resolveRequestSubscriptionBilling(c, h.apiKeyService, h.billingCacheService, policyBody, h.checkRegionalBillingEligibility, func(key *service.APIKey) *securityaudit.Decision {
		return h.checkSecurityAudit(c, reqLog, key, subject, "openai_alpha_search", requestedModel, body)
	})
	if err != nil {
		if audit, ok := err.(*subscriptionOverflowAuditError); ok {
			h.openAISecurityAuditError(c, audit.decision)
			return
		}
		status, code, message, retryAfter := subscriptionBillingErrorDetails(err)
		if retryAfter > 0 {
			c.Header("Retry-After", strconv.Itoa(retryAfter))
		}
		h.errorResponse(c, status, code, message)
		return
	}
	if !alphaSearchGroupAllowed(apiKey, bridge) {
		h.errorResponse(c, http.StatusNotFound, "not_found_error", "Codex alpha search is only available for OpenAI and Composite groups")
		return
	}
	if bridge == nil {
		ensureCompositeTargetPlatform(c, apiKey, requestedModel)
	}
	if bridge == nil && !compositeTargetPlatformAllowed(c, apiKey, requestedModel, service.PlatformOpenAI) {
		h.errorResponse(c, http.StatusNotFound, "not_found_error", "Codex alpha search only supports OpenAI models for Composite groups")
		return
	}
	pricingCtx, _ := h.gatewayService.WithOpenAIRequestPricingContext(c.Request.Context(), apiKey.GroupID)
	c.Request = c.Request.WithContext(pricingCtx)

	inflightDone, inflightErr := h.reserveAlphaSearchCharge(c, apiKey, subscription, bridge, requestedModel, body)
	if inflightErr != nil {
		status, code, message, retryAfter := billingErrorDetails(inflightErr)
		if retryAfter > 0 {
			c.Header("Retry-After", strconv.Itoa(retryAfter))
		}
		h.errorResponse(c, status, code, message)
		return
	}
	defer inflightDone()
	h.dispatchAlphaSearch(c, apiKey, subscription, bridge, requestedModel, body, reqLog, routingStart)
}

func (h *OpenAIGatewayHandler) fixedStandaloneTool(key *service.APIKey, bridge *networkToolBridge) bool {
	return bridge != nil && bridge.chat == nil && h.cfg != nil && h.cfg.Gateway.NetworkTools.EnabledForKey(key.ID)
}

func (h *OpenAIGatewayHandler) reserveAlphaSearchCharge(c *gin.Context, key *service.APIKey, subscription *service.UserSubscription, bridge *networkToolBridge, model string, body []byte) (func(), error) {
	if !h.fixedStandaloneTool(key, bridge) {
		return reserveInflightBalance(c, h.billingCacheService, h.gatewayService, key, subscription, service.InflightEstimateRequest{
			Model: model, BodyBytes: len(body), MaxTokens: requestMaxOutputTokens(body), Kind: service.InflightEstimateToken, SearchCalls: 1,
		})
	}
	ctx := c.Request.Context()
	amount, priced := h.gatewayService.EstimateInflightReservation(ctx, key, service.InflightEstimateRequest{Model: model, StandaloneWebSearch: true})
	if !priced || amount < 0 || math.IsNaN(amount) || math.IsInf(amount, 0) {
		return inflightNoop, service.ErrBillingServiceUnavailable
	}
	amount = service.QuantizeUsageBillingAmount(amount)
	reservation, err := h.billingCacheService.ReserveFixedCharge(ctx, key.User, key, key.Group, subscription, amount)
	if err != nil {
		return inflightNoop, err
	}
	if lease := service.TeamRequestFromContext(ctx); lease.Personal() {
		switch {
		case personalSubscriptionOnly(key, subscription):
			err = lease.ReservePersonalCharge(ctx, key.UserID, 0)
		case amount > 0 && (subscription == nil || !key.Group.IsSubscriptionType()):
			err = lease.EstimatePersonalCharge(ctx, key.UserID, amount)
		}
		if err != nil {
			reservation.HandlerDone()
			return inflightNoop, err
		}
	}
	c.Request = c.Request.WithContext(service.WithInflightReservation(ctx, reservation))
	return reservation.HandlerDone, nil
}

func holdNetworkToolCharge(ctx context.Context) {
	service.InflightReservationFromContext(ctx).HoldUntilExpiry()
	service.TeamRequestFromContext(ctx).Hold()
}

func (h *OpenAIGatewayHandler) dispatchAlphaSearch(c *gin.Context, apiKey *service.APIKey, subscription *service.UserSubscription, bridge *networkToolBridge, requestedModel string, body []byte, reqLog *zap.Logger, routingStart time.Time) {
	baseCtx := c.Request.Context()
	fixed := h.fixedStandaloneTool(apiKey, bridge)
	uncertain := false
	if fixed {
		defer func() {
			if uncertain {
				holdNetworkToolCharge(baseCtx)
			}
		}()
	}
	streamStarted := false
	profitVetoCount := 0
	failedAccountIDs := make(map[int64]struct{})
	var chat *chatNetworkCall
	if bridge != nil {
		chat = bridge.chat
	}
	sessionHash := ""
	if chat != nil {
		failedAccountIDs[chat.mainAccountID] = struct{}{}
	} else {
		searchID := strings.TrimSpace(gjson.GetBytes(body, "id").String())
		sessionHash = h.gatewayService.GenerateSessionHashWithFallback(c, nil, searchID)
	}
	sameAccountRetryCount := make(map[int64]int)
	var lastFailoverErr *service.UpstreamFailoverError
	var rpmAdmission openAIRPMAdmission
	switchCount := 0
	var oauth429FailoverState service.OpenAIOAuth429FailoverState
	poolIndex := 0
	route, routeErr := h.alphaSearchRoute(baseCtx, apiKey.GroupID, requestedModel, body, bridge, poolIndex)
	for {
		if baseCtx.Err() != nil {
			return
		}
		if routeErr != nil {
			h.errorResponse(c, http.StatusServiceUnavailable, "api_error", "Search backend is unavailable")
			return
		}
		c.Request = c.Request.WithContext(route.ctx)
		selection, _, err := h.gatewayService.SelectAccountWithSchedulerForCapability(
			route.ctx,
			route.groupID,
			"",
			sessionHash,
			requestedModel,
			failedAccountIDs,
			service.OpenAIUpstreamTransportHTTPSSE,
			service.OpenAIEndpointCapabilityAlphaSearch,
			false,
			false,
			false,
			service.PlatformOpenAI,
		)
		if err != nil || selection == nil || selection.Account == nil {
			err = rpmAdmission.selectionError(err)
			if bridge.canAdvance(c, poolIndex, err, lastFailoverErr) {
				poolIndex++
				route, routeErr = h.alphaSearchRoute(baseCtx, apiKey.GroupID, requestedModel, body, bridge, poolIndex)
				rpmAdmission = openAIRPMAdmission{}
				continue
			}
			if isOpenAIRPMError(err) {
				rpmAdmission.retryAfter(c, err)
				cls := classifySelectionFailureError(err, noAccountErrorClassification{})
				h.handleStreamingAwareError(c, cls.Status, cls.ErrType, cls.Message, streamStarted)
				return
			}
			if failoverClientGone(c) {
				reqLog.Info("openai_alpha_search.account_select_aborted_client_disconnected", zap.Error(err))
				return
			}
			if bridge != nil {
				if lastFailoverErr != nil {
					h.handleAlphaSearchFailoverExhausted(c, lastFailoverErr, false, bridge)
				} else {
					h.errorResponse(c, http.StatusServiceUnavailable, "api_error", "Search backend is unavailable")
				}
				return
			}
			if len(failedAccountIDs) == 0 {
				cls := classifyNoAccountErrorFromGin(c, h.gatewayService, apiKey, requestedModel, requestedModel, service.PlatformOpenAI)
				if !cls.ModelNotFound {
					markOpsRoutingCapacityLimitedIfNoAvailable(c, err)
				}
				h.errorResponse(c, cls.Status, cls.ErrType, cls.Message)
				return
			}
			if lastFailoverErr != nil {
				h.handleAlphaSearchFailoverExhausted(c, lastFailoverErr, false, bridge)
			} else {
				h.errorResponse(c, http.StatusBadGateway, "upstream_error", "Upstream request failed")
			}
			return
		}

		account := selection.Account
		if !bridge.allows(account) {
			if selection.ReleaseFunc != nil {
				selection.ReleaseFunc()
			}
			failedAccountIDs[account.ID] = struct{}{}
			continue
		}
		if rejectSelectedAccountIfModerated(c, account.ID, selectionReleaseFunc(selection), h.openAISecurityAuditError) {
			return
		}
		setOpsSelectedAccount(c, account.ID, account.Platform)
		accountRelease, slotResult := h.acquireResponsesAccountSlot(c, route.groupID, sessionHash, selection, false, &streamStarted, reqLog)
		if slotResult == openAISlotAcquireProfitVetoed {
			// 利润终检否决：排除该账号重新选号；否决次数达上限则按无可用账号终止。
			if !recordOpenAIProfitVeto(failedAccountIDs, account.ID, &profitVetoCount) {
				h.handleOpenAIProfitVetoExhausted(c, streamStarted, reqLog, profitVetoCount)
				return
			}
			continue
		}
		if slotResult != openAISlotAcquireOK {
			return
		}
		account = selection.Account
		if !bridge.allows(account) || (chat != nil && account.ID == chat.mainAccountID) || route.ctx.Err() != nil {
			if accountRelease != nil {
				accountRelease()
			}
			h.errorResponse(c, http.StatusServiceUnavailable, "api_error", "Search backend is unavailable")
			return
		}
		retryRPM, rpmErr := rpmAdmission.acquire(c.Request.Context(), h.gatewayService, account, accountRelease, failedAccountIDs)
		if retryRPM {
			continue
		}
		if rpmErr != nil {
			cls := classifySelectionFailureError(rpmErr, noAccountErrorClassification{})
			h.handleStreamingAwareError(c, cls.Status, cls.ErrType, cls.Message, streamStarted)
			return
		}
		service.SetOpsLatencyMs(c, service.OpsRoutingLatencyMsKey, time.Since(routingStart).Milliseconds())
		writerSizeBeforeForward := c.Writer.Size()
		forwardStart := time.Now()
		var result *service.OpenAIForwardResult
		result, err = func() (*service.OpenAIForwardResult, error) {
			if accountRelease != nil {
				defer accountRelease()
			}
			forwardCtx := bridge.forwardContext(route.ctx, account)
			if fixed {
				service.ClearActualOpenAIUpstreamEndpoint(c)
				uncertain = true
			}
			if chat != nil {
				chat.uncertain = true
			}
			return h.gatewayService.ForwardAlphaSearch(rpmAdmission.forwardContext(forwardCtx, account), c, account, route.body)
		}()
		if chat != nil || fixed {
			var rejection *service.UpstreamFailoverError
			known := err == nil || service.IsUpstreamModerationDenied(err) || isOpenAIRPMError(err) || (errors.As(err, &rejection) && explicitToolRejection(rejection))
			if chat != nil && known {
				chat.uncertain = false
			}
			if fixed {
				uncertain = !known && service.GetActualOpenAIUpstreamEndpoint(c) != ""
				if err == nil && result == nil {
					status := c.Writer.Status()
					uncertain = status == http.StatusRequestTimeout || status >= http.StatusInternalServerError
				}
			}
		}
		if service.IsUpstreamModerationDenied(err) {
			return
		}
		if h.handleOpenAIRPMForwardError(c, err, streamStarted, false) {
			return
		}
		service.SetOpsLatencyMs(c, service.OpsResponseLatencyMsKey, time.Since(forwardStart).Milliseconds())

		if err == nil {
			h.gatewayService.ReportOpenAIAccountScheduleResult(account, openAIAccountScheduleModel(c, account, requestedModel, false, result), true, nil)
			if result != nil && (bridge == nil || result.WebSearchCalls > 0) {
				if bridge != nil {
					result.Model = bridge.billingModel()
					requestedModel = result.Model
					body = bridge.originalBody
					route.mapping = service.ChannelMappingResult{}
					if result.UpstreamEndpoint == "" {
						result.UpstreamEndpoint = "/v1/alpha/search"
					}
				}
				h.recordAlphaSearchUsage(c, apiKey, account, subscription, route.mapping, requestedModel, body, result, bridge)
			}
			if chat != nil {
				chat.completed = result != nil && !chat.uncertain
			}
			return
		}

		var failoverErr *service.UpstreamFailoverError
		if !errors.As(err, &failoverErr) {
			h.gatewayService.ReportOpenAIAccountScheduleResult(account, openAIAccountScheduleModel(c, account, requestedModel, false, result), false, nil, err)
			if failoverClientGone(c) {
				reqLog.Info("openai_alpha_search.forward_aborted_client_disconnected", zap.Int64("account_id", account.ID), zap.Error(err))
				return
			}
			if c.Writer.Size() == writerSizeBeforeForward {
				h.errorResponse(c, http.StatusBadGateway, "upstream_error", "Upstream request failed")
			}
			reqLog.Warn("openai_alpha_search.forward_failed", zap.Int64("account_id", account.ID), zap.Error(err))
			return
		}

		if failoverErr.Reason != service.OpenAIAlphaSearchRejectedReason {
			h.gatewayService.ReportOpenAIAccountScheduleResult(account, openAIAccountScheduleModel(c, account, requestedModel, false, result), false, nil, err)
		}
		if c.Writer.Size() != writerSizeBeforeForward {
			h.handleAlphaSearchFailoverExhausted(c, failoverErr, true, bridge)
			return
		}
		if failoverClientGone(c) {
			reqLog.Info("openai_alpha_search.failover_aborted_client_disconnected",
				zap.Int64("account_id", account.ID),
				zap.Int("upstream_status", failoverErr.StatusCode),
			)
			return
		}
		if !failoverErr.ShouldRetryNextAccount() || (bridge != nil && !explicitToolRejection(failoverErr)) {
			h.handleAlphaSearchFailoverExhausted(c, failoverErr, false, bridge)
			return
		}
		if failoverErr.RetryableOnSameAccount {
			retryLimit := account.GetPoolModeRetryCount()
			if sameAccountRetryAllowed(failoverErr, sameAccountRetryCount[account.ID], retryLimit) {
				sameAccountRetryCount[account.ID]++
				retryDelay := sameAccountRetryDelayFor(failoverErr, sameAccountRetryCount[account.ID])
				retryFields := appendUpstreamRetryAfterField([]zap.Field{
					zap.Int64("account_id", account.ID),
					zap.Int("upstream_status", failoverErr.StatusCode),
					zap.Int("retry_limit", sameAccountRetryLogLimit(failoverErr, retryLimit)),
					zap.Int("retry_count", sameAccountRetryCount[account.ID]),
					zap.Duration("retry_delay", retryDelay),
					zap.Duration("retry_budget_remaining", sameAccountRetryBudgetRemaining(failoverErr)),
				}, failoverErr)
				reqLog.Warn("openai_alpha_search.same_account_retry", retryFields...)
				select {
				case <-c.Request.Context().Done():
					return
				case <-time.After(retryDelay):
				}
				continue
			}
		}
		h.gatewayService.RecordOpenAIAccountSwitch()
		failedAccountIDs[account.ID] = struct{}{}
		lastFailoverErr = failoverErr
		if switchCount >= h.maxAccountSwitches {
			h.handleAlphaSearchFailoverExhausted(c, failoverErr, false, bridge)
			return
		}
		switchCount++
		if h.gatewayService.ShouldStopOpenAIOAuth429Failover(account, failoverErr.StatusCode, switchCount, &oauth429FailoverState) {
			h.handleAlphaSearchFailoverExhausted(c, failoverErr, false, bridge)
			return
		}
		switchFields := appendUpstreamRetryAfterField([]zap.Field{
			zap.Int64("account_id", account.ID),
			zap.Int("upstream_status", failoverErr.StatusCode),
			zap.Int("switch_count", switchCount),
		}, failoverErr)
		reqLog.Warn("openai_alpha_search.upstream_failover_switching", switchFields...)
	}
}

// recordAlphaSearchUsage 为一次成功的 alpha/search 网页搜索落按次计费用量行
// （上游不返回 usage 字段，按 WebSearchCalls 走分组单价 × 倍率的按次口径）。
// 与 images 一致使用 mandatory 池提交，池满时同步兜底执行，保证扣费不丢。
func (h *OpenAIGatewayHandler) recordAlphaSearchUsage(
	c *gin.Context,
	apiKey *service.APIKey,
	account *service.Account,
	subscription *service.UserSubscription,
	channelMapping service.ChannelMappingResult,
	requestedModel string,
	body []byte,
	result *service.OpenAIForwardResult,
	bridge *networkToolBridge,
) {
	parent := c.Request.Context()
	snapshot := *result
	snapshot.UpstreamHeaders = result.UpstreamHeaders.Clone()
	input := &service.OpenAIRecordUsageInput{
		Result:                        &snapshot,
		PreserveCallerGroupMultiplier: bridge != nil,
		APIKey:                        apiKey,
		User:                          apiKey.User,
		Account:                       account,
		Subscription:                  subscription,
		InboundEndpoint:               GetInboundEndpoint(c),
		UpstreamEndpoint:              GetUpstreamEndpoint(c, account.Platform),
		UserAgent:                     c.GetHeader("User-Agent"),
		IPAddress:                     ip.GetClientIP(c),
		RequestPayloadHash:            service.HashUsageRequestPayload(body),
		APIKeyService:                 h.apiKeyService,
		QuotaPlatform:                 service.QuotaPlatform(parent, apiKey),
		SessionID:                     service.ExtractClientSessionID(c),
		ChannelUsageFields:            channelMapping.ToUsageFields(requestedModel, result.UpstreamModel),
		PricingAt:                     service.OpenAIPricingAtFromContext(parent),
	}
	if bridge != nil && bridge.chat != nil {
		chat := bridge.chat
		snapshot.RequestID = chat.requestID
		input.QuotaPlatform = chat.quotaPlatform
		input.UpstreamEndpoint = snapshot.UpstreamEndpoint
		ctx, cancel := context.WithTimeout(context.WithoutCancel(parent), 10*time.Second)
		defer cancel()
		chat.uncertain = true
		if err := h.gatewayService.RecordUsage(ctx, input); err != nil {
			logger.L().Error("network_tool.chat_usage_failed", zap.String("request_id", chat.requestID), zap.Error(err))
			return
		}
		chat.uncertain = false
		return
	}
	fixed := h.fixedStandaloneTool(apiKey, bridge)
	h.submitMandatoryUsageRecordTask(parent, func(ctx context.Context) {
		settled := false
		if fixed {
			defer func() {
				if !settled {
					holdNetworkToolCharge(parent)
				}
			}()
		}
		if err := h.gatewayService.RecordUsage(ctx, input); err != nil {
			logger.L().With(
				zap.String("component", "handler.openai_gateway.alpha_search"),
				zap.Int64("user_id", apiKey.UserID),
				zap.Int64("api_key_id", apiKey.ID),
				zap.Any("group_id", apiKey.GroupID),
				zap.String("model", requestedModel),
				zap.Int64("account_id", account.ID),
			).Error("openai_alpha_search.record_usage_failed", zap.Error(err))
			return
		}
		settled = true
	})
}
