package admin

import (
	"context"
	"net/http"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/adminaccess"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// GetOpenAIWeeklyQuota returns aggregate persisted quota for the entire OAuth
// pool in a single bounded scan, not a transactional point-in-time snapshot.
// Query parameters intentionally have no effect. No upstream or model call
// and no credential/account identity is included, even when a list call fails.
// GET /api/v1/admin/accounts/openai-weekly-quota
func (h *AccountHandler) GetOpenAIWeeklyQuota(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if h.adminService == nil {
		response.Error(c, http.StatusServiceUnavailable, "weekly quota unavailable; account service unavailable")
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 15*time.Second)
	defer cancel()
	policy, err := h.settingService.GetOpenAIWeeklyQuotaPolicy(ctx)
	if err != nil {
		response.Error(c, http.StatusServiceUnavailable, "weekly quota settings unavailable")
		return
	}
	summary, err := policy.Collect(ctx, h.adminService, h.concurrencyService, time.Now().UTC())
	if err != nil {
		// List errors may contain account metadata; keep the public error generic.
		response.Error(c, http.StatusServiceUnavailable, "weekly quota unavailable; account list failed or changed, retry later")
		return
	}
	response.Success(c, summary)
}

// Only the full admin list can request per-account estimates. Use one policy and
// one cutoff for the entire page. An unavailable estimate must never block the
// pool scheduler or be reported as zero capacity.
func (h *AccountHandler) enrichOpenAIWeeklyQuota(ctx context.Context, accounts []service.Account, result []AccountWithConcurrency) {
	if _, observer := service.ObserverGroupIDs(ctx); observer || adminaccess.RestrictedFromContext(ctx) != nil {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	policy, err := h.settingService.GetOpenAIWeeklyQuotaPolicy(ctx)
	if err != nil {
		return
	}
	now := time.Now().UTC()
	for i := range accounts {
		result[i].WeeklyQuota = policy.Estimate(&accounts[i], now)
	}
}
