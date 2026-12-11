package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

// CodexModels serves the Codex models manifest for Codex clients.
//
// Codex CLI and the Codex desktop app refresh their model picker from
// GET {base_url}/models?client_version=... (custom provider mode) or
// GET /backend-api/codex/models (chatgpt_base_url mode). Both routes land
// here. Pinned discovery takes precedence over local account model mappings;
// when disabled, groups with explicit mappings are generated locally;
// otherwise ChatGPT manifests are proxied verbatim and custom API key manifests
// receive provider-compatibility normalization plus short-lived caching.
// When no upstream can serve /models (missing endpoint, 5xx, or an empty
// manifest), a local fallback manifest is generated instead of failing the
// request while the group still has a usable local model list (#5252).
func (h *OpenAIGatewayHandler) CodexModels(c *gin.Context) {
	if c.Request.Context().Err() != nil {
		return
	}
	apiKey, ok := middleware2.GetAPIKeyFromContext(c)
	if !ok || apiKey.Group == nil {
		h.errorResponse(c, http.StatusUnauthorized, "invalid_request_error", "API key group is required")
		return
	}
	if apiKey.Group.Platform != service.PlatformOpenAI && apiKey.Group.Platform != service.PlatformComposite {
		h.errorResponse(c, http.StatusNotFound, "not_found_error", "Codex models manifest is only available for OpenAI and Composite groups")
		return
	}
	if apiKey.ConcurrencyLimit > 0 {
		release, err := h.concurrencyHelper.AcquireAPIKeySlot(c.Request.Context(), apiKey.ID, apiKey.ConcurrencyLimit)
		if err != nil {
			h.handleConcurrencyError(c, err, "API key", false)
			return
		}
		defer release()
	}

	manifest, account, err := h.gatewayService.FetchGroupCodexModelsManifest(c.Request.Context(), apiKey.Group, c.Query("client_version"), modelsIfNoneMatch(c), h.maxAccountSwitches)
	if account != nil {
		setOpsSelectedAccount(c, account.ID, account.Platform)
	}
	if c.Request.Context().Err() != nil {
		return
	}
	if err != nil {
		errorType := "upstream_error"
		if infraerrors.Reason(err) == "api_error" {
			errorType = "api_error"
		}
		h.errorResponse(c, infraerrors.Code(err), errorType, infraerrors.Message(err))
		return
	}
	h.writeCodexModelsResponse(c, apiKey.Group, manifest)
}

// writeLocalCodexModelsFallback writes a locally generated Codex manifest when
// the selected upstreams cannot serve /models. It reports false when the local
// model list is empty so the caller can preserve the original upstream error.
func (h *OpenAIGatewayHandler) writeLocalCodexModelsFallback(c *gin.Context, group *service.Group, upstreamErr error) bool {
	if h == nil || h.gatewayService == nil {
		return false
	}
	var groupID int64
	if group != nil {
		groupID = group.ID
	}
	reqLog := requestLogger(c, "handler.openai_gateway.codex_models", zap.Int64("group_id", groupID))
	manifest, configured, err := h.gatewayService.BuildLocalCodexModelsFallbackManifest(
		c.Request.Context(),
		group,
		c.GetHeader("If-None-Match"),
	)
	if err != nil {
		reqLog.Warn("openai.codex_models_local_fallback_failed", zap.Error(err), zap.NamedError("upstream_error", upstreamErr))
		return false
	}
	if !configured || manifest == nil {
		return false
	}
	// The client gets a 200, so this is the only signal that the upstream
	// /models endpoint is unusable for the group.
	reqLog.Warn("openai.codex_models_local_fallback_served", zap.NamedError("upstream_error", upstreamErr))
	h.writeCodexModelsResponse(c, group, manifest)
	return true
}

// writeCodexModelsResponse records only the unfiltered group representation.
// User-filtered catalogs have no ETag and must not replace or clear a mapping
// used by unrestricted clients in the same group.
func (h *OpenAIGatewayHandler) writeCodexModelsResponse(c *gin.Context, group *service.Group, manifest *service.OpenAIModelsResponse) {
	if group != nil && h.gatewayService != nil && len(deniedModelsForRequest(c)) == 0 {
		h.gatewayService.RecordCodexModelsManifestETag(group.ID, manifest)
	}
	writeOpenAIModelsResponse(c, manifest)
}
