package handler

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/deepseektools"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	pkghttputil "github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

type networkToolBridge struct {
	request      *deepseektools.Request
	originalBody []byte
	alphaBody    []byte
	platform     string
	pools        []int64
	chat         *chatNetworkCall
}

func (h *OpenAIGatewayHandler) NetworkTool(c *gin.Context, operation string) {
	if c.Writer.Written() || service.IsResponseCommitted(c) || c.Request.Context().Err() != nil {
		return
	}
	key, ok := middleware2.GetAPIKeyFromContext(c)
	if !ok || key == nil || key.Group == nil {
		h.errorResponse(c, http.StatusUnauthorized, "authentication_error", "Invalid API key")
		return
	}
	platform := key.Group.Platform
	shared := h.cfg != nil && h.cfg.Gateway.NetworkTools.EnabledForKey(key.ID)
	native := service.HasNativeNetworkTool(platform, operation)
	if !shared {
		if !native {
			h.errorResponse(c, http.StatusNotFound, "not_found_error", "Network tool is not supported for this platform")
			return
		}
		if platform == service.PlatformComposite || h.cfg == nil || !h.cfg.Gateway.DeepSeekTools.Enabled {
			h.DeepseekTools(c, operation)
			return
		}
	} else if native {
		nativeCtx := service.WithNativeNetworkOperation(c.Request.Context(), operation)
		available, err := h.apiKeyService.NativeNetworkToolsAvailable(nativeCtx, key.Group)
		if err != nil {
			h.errorResponse(c, http.StatusServiceUnavailable, "api_error", "Network tool availability is unknown")
			return
		}
		if available {
			c.Request = c.Request.WithContext(nativeCtx)
			h.DeepseekTools(c, operation)
			return
		}
	}
	pools, model := h.cfg.Gateway.NetworkToolPools(platform, key.ID)
	if len(pools) == 0 || pools[0] <= 0 || strings.TrimSpace(model) == "" {
		h.errorResponse(c, http.StatusServiceUnavailable, "api_error", "Search backend is not configured")
		return
	}
	body, err := pkghttputil.ReadRequestBodyWithPrealloc(c.Request)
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
	if err := middleware2.CheckDeepseekSessionPenalty(c, h.apiKeyService, key, body); err != nil {
		failure := infraerrors.FromError(err)
		h.errorResponse(c, int(failure.Code), failure.Reason, failure.Message)
		return
	}
	request, err := deepseektools.ParseRequest(operation, body)
	if err != nil {
		h.errorResponse(c, http.StatusBadRequest, "invalid_request_error", err.Error())
		return
	}
	alpha, err := request.AlphaBody(model)
	if err != nil {
		h.errorResponse(c, http.StatusBadRequest, "invalid_request_error", "Invalid network tool request")
		return
	}
	if platform == service.PlatformComposite && service.QuotaPlatform(c.Request.Context(), key) == "" {
		c.Request = c.Request.WithContext(service.WithResolvedTargetPlatform(c.Request.Context(), service.PlatformOpenAI))
	}
	c.Header("X-Search-Provider", "openai")
	h.alphaSearch(c, &networkToolBridge{request: request, originalBody: body, alphaBody: alpha, platform: platform, pools: pools})
}

func alphaSearchGroupAllowed(key *service.APIKey, bridge *networkToolBridge) bool {
	if key == nil || key.Group == nil {
		return false
	}
	if bridge != nil {
		return bridge.platform != "" && key.Group.Platform == bridge.platform
	}
	return key.Group.Platform == service.PlatformOpenAI || key.Group.Platform == service.PlatformComposite
}

func (bridge *networkToolBridge) billingModel() string {
	if bridge.platform == service.PlatformDeepseek && (bridge.request.Operation == "search" || bridge.request.Operation == "fetch") {
		return "deepseek-" + bridge.request.Operation
	}
	return "network-" + bridge.request.Operation
}

func (bridge *networkToolBridge) allows(account *service.Account) bool {
	return bridge == nil || (account != nil && (!account.IsOpenAIPersonalAccessToken() ||
		(bridge.request.Operation == "search" && !bridge.request.NeedContent)))
}

func (bridge *networkToolBridge) forwardContext(ctx context.Context, account *service.Account) context.Context {
	if bridge == nil {
		return ctx
	}
	backend := deepseektools.BackendNativeAlpha
	if account.IsOpenAIPersonalAccessToken() {
		backend = deepseektools.BackendResponsesWebSearch
	}
	return service.WithAlphaSearchResponseTransform(ctx, func(raw []byte) ([]byte, bool, error) {
		return deepseektools.AdaptResponseFrom(raw, bridge.request, backend)
	})
}

type alphaSearchRoute struct {
	ctx     context.Context
	groupID *int64
	mapping service.ChannelMappingResult
	body    []byte
}

func (h *OpenAIGatewayHandler) alphaSearchRoute(ctx context.Context, caller *int64, model string, body []byte, bridge *networkToolBridge, index int) (alphaSearchRoute, error) {
	groupID := caller
	if bridge != nil {
		groupID = &bridge.pools[index]
		var err error
		ctx, err = h.gatewayService.NetworkToolSchedulingContext(ctx, *groupID, model)
		if err != nil {
			return alphaSearchRoute{}, err
		}
	}
	mapping, _ := h.gatewayService.ResolveChannelMappingAndRestrict(ctx, groupID, model)
	return alphaSearchRoute{
		ctx:     service.WithOpenAIAlphaSearchForwardModel(ctx, openAIChannelForwardModel(mapping, model)),
		groupID: groupID,
		mapping: mapping,
		body:    openAIModelMappedBody(body, mapping.Mapped, mapping.MappedModel, h.gatewayService.ReplaceModelInBody),
	}, nil
}

func (bridge *networkToolBridge) canAdvance(c *gin.Context, poolIndex int, selectionErr error, last *service.UpstreamFailoverError) bool {
	if bridge == nil || poolIndex+1 >= len(bridge.pools) || c.Request.Context().Err() != nil || c.Writer.Written() || service.IsResponseCommitted(c) {
		return false
	}
	if !errors.Is(selectionErr, service.ErrNoAvailableAccounts) && !errors.Is(selectionErr, service.ErrOpenAIRPMExhausted) {
		return false
	}
	return last == nil || explicitToolRejection(last)
}

func explicitToolRejection(failure *service.UpstreamFailoverError) bool {
	if failure == nil || failure.Scope == service.GatewayFailureScopeRequest || failure.RequestScopedTransient || failure.ErrorBodyTruncated || failure.HeaderTimeoutSubmitted || !failure.ShouldRetryNextAccount() {
		return false
	}
	switch failure.StatusCode {
	case http.StatusForbidden:
		return failure.IsCredentialFailure() || failure.QuotaRejectedBeforeExecution
	case http.StatusUnauthorized, http.StatusTooManyRequests:
		return true
	case http.StatusBadRequest, http.StatusNotFound, http.StatusMethodNotAllowed:
		return failure.Reason == service.OpenAIAlphaSearchRejectedReason
	}
	return false
}

func (h *OpenAIGatewayHandler) handleAlphaSearchFailoverExhausted(c *gin.Context, failure *service.UpstreamFailoverError, started bool, bridge *networkToolBridge) {
	if bridge == nil {
		h.handleFailoverExhausted(c, failure, started)
		return
	}
	if started || c.Writer.Written() || service.IsResponseCommitted(c) {
		return
	}
	h.errorResponse(c, http.StatusBadGateway, "upstream_error", "Search backend is unavailable")
}
