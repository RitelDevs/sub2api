package handler

import (
	"context"
	"errors"
	"net/http"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

type openAIServiceImpactFailure struct {
	cause    error
	initial  bool
	ordinary bool
	observe  func(context.Context, *service.APIKey, string, string, string, error)
}

func (failure openAIServiceImpactFailure) report(request *gin.Context, key *service.APIKey, mapped, effective string, classification noAccountErrorClassification) {
	if failure.observe == nil || !failure.initial || !failure.ordinary || classification.ModelNotFound ||
		(classification.Code != "" && classification.Code != "model_capacity_exhausted") {
		return
	}
	if failure.cause == service.ErrNoAvailableAccounts || (!errors.Is(failure.cause, service.ErrOpenAIRPMExhausted) && !errors.Is(failure.cause, service.ErrNoAvailableAccounts)) ||
		errors.Is(failure.cause, context.Canceled) || errors.Is(failure.cause, context.DeadlineExceeded) ||
		errors.Is(failure.cause, service.ErrOpenAIRPMUnavailable) || errors.Is(failure.cause, service.ErrOpenAIMediaUnavailable) {
		return
	}
	if request == nil || request.Request == nil || request.Request.URL == nil || request.Writer == nil || request.IsAborted() ||
		request.Request.Method != http.MethodPost || request.FullPath() != EndpointResponses || request.Request.URL.Path != EndpointResponses ||
		GetInboundEndpoint(request) != EndpointResponses || service.GetOpenAIClientTransport(request) != service.OpenAIClientTransportHTTP ||
		isOpenAIWSUpgradeRequest(request.Request) || request.GetHeader("X-Codex-Turn-State") != "" ||
		service.OpenAIHeaderWaitDisconnected(request) || service.OpenAIStreamSemanticOutputStarted(request) || service.HasOpsClientBusinessLimited(request) {
		return
	}
	ctx := request.Request.Context()
	if ctx.Err() != nil || service.IsOpenAICodexStateProbeRequest(ctx) || service.OpenAIAgentRecoveryNoReplay(ctx) {
		return
	}
	if _, rejected := middleware.GetIngressRejectReason(request); rejected {
		return
	}
	if _, app := request.Get("oauth.principal"); app {
		return
	}
	bound, authenticated := middleware.GetAPIKeyFromContext(request)
	subject, identified := middleware.GetAuthSubjectFromContext(request)
	role, roleKnown := middleware.GetUserRoleFromContext(request)
	userID, _ := ctx.Value(ctxkey.UserID).(int64)
	if !authenticated || key == nil || bound != key || key.ID <= 0 || !identified || !roleKnown || role != service.RoleUser ||
		userID <= 0 || subject.UserID != userID || key.UserID != userID || key.User == nil || key.User.ID != userID ||
		key.User.Role != role || key.User.DeletedAt != nil || !key.User.IsActive() || !key.IsActive() || key.IsExpired() || key.IsQuotaExhausted() ||
		key.TeamID != nil || key.Team != nil || key.TeamMember != nil || key.User.Team != nil || key.Group == nil || key.Group.Platform != service.PlatformOpenAI {
		return
	}
	failure.observe(ctx, key, clientRequestedModel(request, mapped), mapped, effective, failure.cause)
}
