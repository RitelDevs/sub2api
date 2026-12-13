package handler

import (
	"context"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/gin-gonic/gin"
)

func shouldBypassUsageCache(c *gin.Context) bool {
	for _, param := range []string{"nocache", "refresh"} {
		switch strings.ToLower(strings.TrimSpace(c.Query(param))) {
		case "1", "true", "yes", "on":
			return true
		}
	}
	return false
}

func usageCacheScope(isObserver bool) string {
	if isObserver {
		return "observer"
	}
	return "user"
}

func setUsageCacheHeader(c *gin.Context, bypass, hit bool) {
	if bypass {
		c.Header("X-Usage-Stats-Cache", "bypass")
		return
	}
	if hit {
		c.Header("X-Usage-Stats-Cache", "hit")
		return
	}
	c.Header("X-Usage-Stats-Cache", "miss")
}

// Called only after parseUserUsageFilters has authenticated the subject,
// checked key ownership and applied observer restrictions. Keep rolling ranges
// uncached: rounding now or explicit boundaries would change the time contract.
func (h *UsageHandler) historicalStats(c *gin.Context, parsed *userUsageFilters) (*usagestats.UsageStats, error) {
	reqCtx := c.Request.Context()
	load := func(loadCtx context.Context) (*usagestats.UsageStats, error) {
		return h.usageService.GetStatsWithFilters(loadCtx, parsed.Filters)
	}
	if shouldBypassUsageCache(c) || strings.TrimSpace(c.Query("start_date")) == "" || strings.TrimSpace(c.Query("end_date")) == "" || parsed.EndTime.After(time.Now()) {
		c.Header("X-Usage-Stats-Cache", "bypass")
		return load(reqCtx)
	}
	scope := usageCacheScope(isObserverUsageRequest(c))
	stats, hit, err := h.statsCache.GetOrLoad(reqCtx, scope, parsed.Filters, load)
	setUsageCacheHeader(c, false, hit)
	return stats, err
}

func (h *UsageHandler) loadDashboardTrend(
	ctx context.Context,
	bypass, isObserver bool,
	tz, granularity string,
	parsed *userUsageFilters,
) ([]usagestats.TrendDataPoint, bool, error) {
	load := func(loadCtx context.Context) ([]usagestats.TrendDataPoint, error) {
		return h.usageService.GetUsageTrendWithFilters(loadCtx, parsed.StartTime, parsed.EndTime, granularity, parsed.Filters)
	}
	if bypass || h.statsCache == nil {
		points, err := load(ctx)
		return points, false, err
	}
	return h.statsCache.GetOrLoadTrend(ctx, usageCacheScope(isObserver), tz, granularity, parsed.StartTime, parsed.EndTime, parsed.Filters, load)
}

func (h *UsageHandler) loadDashboardModels(
	ctx context.Context,
	bypass, isObserver bool,
	modelSource string,
	parsed *userUsageFilters,
) ([]usagestats.ModelStat, bool, error) {
	load := func(loadCtx context.Context) ([]usagestats.ModelStat, error) {
		return h.usageService.GetModelStatsWithFiltersBySource(loadCtx, parsed.StartTime, parsed.EndTime, parsed.Filters, modelSource)
	}
	if bypass || h.statsCache == nil {
		models, err := load(ctx)
		return models, false, err
	}
	return h.statsCache.GetOrLoadModels(ctx, usageCacheScope(isObserver), modelSource, parsed.StartTime, parsed.EndTime, parsed.Filters, load)
}

func (h *UsageHandler) loadDashboardGroups(
	ctx context.Context,
	bypass, isObserver bool,
	parsed *userUsageFilters,
) ([]usagestats.GroupStat, bool, error) {
	load := func(loadCtx context.Context) ([]usagestats.GroupStat, error) {
		return h.usageService.GetGroupStatsWithFilters(loadCtx, parsed.StartTime, parsed.EndTime, parsed.Filters)
	}
	if bypass || h.statsCache == nil {
		groups, err := load(ctx)
		return groups, false, err
	}
	return h.statsCache.GetOrLoadGroups(ctx, usageCacheScope(isObserver), parsed.StartTime, parsed.EndTime, parsed.Filters, load)
}
