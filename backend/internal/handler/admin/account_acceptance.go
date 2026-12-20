package admin

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func acceptanceSubject(ctx *gin.Context) (int64, int64, bool) {
	ctx.Header("Cache-Control", "no-store")
	actor, ok := middleware.GetAuthSubjectFromContext(ctx)
	role, hasRole := middleware.GetUserRoleFromContext(ctx)
	if !ok || actor.UserID <= 0 || !hasRole || role != service.RoleAdmin {
		response.Forbidden(ctx, "Administrator required")
		return 0, 0, false
	}
	id, err := strconv.ParseInt(ctx.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(ctx, "Invalid account")
		return 0, 0, false
	}
	return id, actor.UserID, true
}

func acceptanceReply(ctx *gin.Context, result any, err error) {
	switch {
	case err == nil:
		response.Success(ctx, result)
	case errors.Is(err, service.ErrAcceptanceChanged):
		response.Error(ctx, http.StatusConflict, "Refresh acceptance preview")
	case errors.Is(err, service.ErrAcceptanceScope):
		response.BadRequest(ctx, "Invalid acceptance scope")
	default:
		response.Error(ctx, http.StatusServiceUnavailable, "Check acceptance history before retrying")
	}
}

func (handler *AccountHandler) Acceptance(ctx *gin.Context) {
	id, _, ok := acceptanceSubject(ctx)
	if !ok {
		return
	}
	result, err := handler.acceptance.View(ctx.Request.Context(), id, service.AcceptanceScope{Model: ctx.Query("model"), Protocol: ctx.Query("protocol"), Suite: "basic"})
	acceptanceReply(ctx, result, err)
}

func (handler *AccountHandler) PreviewAcceptance(ctx *gin.Context) {
	id, actor, ok := acceptanceSubject(ctx)
	if !ok {
		return
	}
	var scope service.AcceptanceScope
	if ctx.ShouldBindJSON(&scope) != nil {
		response.BadRequest(ctx, "Invalid preview")
		return
	}
	result, err := handler.acceptance.Preview(ctx.Request.Context(), id, actor, scope)
	acceptanceReply(ctx, result, err)
}

func (handler *AccountHandler) ConfirmAcceptance(ctx *gin.Context) {
	id, actor, ok := acceptanceSubject(ctx)
	if !ok {
		return
	}
	var req struct {
		service.AcceptanceScope
		ID        string `json:"id"`
		Confirmed bool   `json:"confirmed"`
	}
	if ctx.ShouldBindJSON(&req) != nil {
		response.BadRequest(ctx, "Invalid confirmation")
		return
	}
	result, err := handler.acceptance.Confirm(ctx.Request.Context(), id, actor, req.AcceptanceScope, req.ID, req.Confirmed)
	acceptanceReply(ctx, result, err)
}
