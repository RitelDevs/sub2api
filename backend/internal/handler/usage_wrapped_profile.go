package handler

import (
	"github.com/Wei-Shaw/sub2api/internal/handler/dto"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// Keep session capabilities off the general-purpose User and AdminUser DTOs.
type sessionUserResponse struct {
	dto.User
	UsageWrappedEnabled bool `json:"usage_wrapped_enabled"`
}

func wrappedMainSite(c *gin.Context, subject middleware.AuthSubject) bool {
	return subject.UserID > 0 && c.GetInt64(middleware.ContextKeyJWTMainSiteUserID) == subject.UserID && service.SubsiteIDFromContext(c.Request.Context()) == nil
}

// Login has just issued a token for user. A profile refresh must also match
// the identity authenticated for this request, even after a membership change.
func sessionUserFromService(c *gin.Context, user *service.User) *sessionUserResponse {
	base := dto.UserFromService(user)
	if base == nil {
		return nil
	}
	c.Header("Cache-Control", "private, no-store")
	enabled := user.ID > 0 && user.IsActive() && user.DeletedAt == nil && user.SupplierID == nil && user.SubsiteID == nil
	if subject, ok := middleware.GetAuthSubjectFromContext(c); ok {
		enabled = enabled && subject.UserID == user.ID && wrappedMainSite(c, subject)
	} else {
		enabled = enabled && service.SubsiteIDFromContext(c.Request.Context()) == nil
	}
	return &sessionUserResponse{User: *base, UsageWrappedEnabled: enabled}
}
