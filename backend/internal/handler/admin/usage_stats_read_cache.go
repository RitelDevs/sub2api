package admin

import (
	"context"
	"slices"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
)

// UsageStatsReadCache exposes the existing bounded stats cache to the user
// handler without duplicating eviction, singleflight, key or cloning logic.
// Each instance owns its entries; callers must authenticate and resolve all
// authorization filters before lookup. It never stores balances or billing writes.
type UsageStatsReadCache struct {
	cache     *snapshotCache
	liveCache *snapshotCache
}

func NewUsageStatsReadCache() *UsageStatsReadCache {
	return &UsageStatsReadCache{
		cache:     newSnapshotCache(30 * time.Second),
		liveCache: newBoundedSnapshotCache(15*time.Second, 512),
	}
}

func (c *UsageStatsReadCache) selectWindowCache(end time.Time) *snapshotCache {
	if c == nil {
		return nil
	}
	if !end.IsZero() && !end.After(time.Now()) {
		return c.cache
	}
	return c.liveCache
}

const sharedUsageStatsLoadTimeout = 30 * time.Second

func (c *UsageStatsReadCache) GetOrLoad(ctx context.Context, scope string, filters usagestats.UsageLogFilters, load func(context.Context) (*usagestats.UsageStats, error)) (*usagestats.UsageStats, bool, error) {
	if c == nil {
		stats, err := load(ctx)
		return cloneUsageStats(stats), false, err
	}
	key := mustMarshalDashboardCacheKey(struct {
		Scope   string `json:"scope"`
		Filters string `json:"filters"`
	}{scope, usageStatsCacheKey(filters)})
	return loadUsageStatsShared(c.cache, ctx, key, load)
}

func (c *UsageStatsReadCache) GetOrLoadTodayStats(ctx context.Context, userID int64, start, end time.Time, load func(context.Context) (*usagestats.UsageStats, error)) (*usagestats.UsageStats, bool, error) {
	if c == nil || c.liveCache == nil {
		stats, err := load(ctx)
		return cloneUsageStats(stats), false, err
	}
	key := mustMarshalDashboardCacheKey(struct {
		Kind      string `json:"kind"`
		UserID    int64  `json:"user_id"`
		StartTime string `json:"start_time"`
		EndTime   string `json:"end_time"`
	}{
		Kind:      "today",
		UserID:    userID,
		StartTime: start.UTC().Format(time.RFC3339Nano),
		EndTime:   end.UTC().Format(time.RFC3339Nano),
	})
	return loadUsageStatsShared(c.liveCache, ctx, key, load)
}

func (c *UsageStatsReadCache) GetOrLoadTrend(
	ctx context.Context,
	scope, tz, granularity string,
	start, end time.Time,
	filters usagestats.UsageLogFilters,
	load func(context.Context) ([]usagestats.TrendDataPoint, error),
) ([]usagestats.TrendDataPoint, bool, error) {
	target := c.selectWindowCache(end)
	if target == nil {
		points, err := load(ctx)
		return slices.Clone(points), false, err
	}
	key := mustMarshalDashboardCacheKey(struct {
		Kind        string `json:"kind"`
		Scope       string `json:"scope"`
		Timezone    string `json:"timezone"`
		Granularity string `json:"granularity"`
		StartTime   string `json:"start_time"`
		EndTime     string `json:"end_time"`
		Filters     string `json:"filters"`
	}{
		Kind:        "trend",
		Scope:       scope,
		Timezone:    tz,
		Granularity: granularity,
		StartTime:   start.UTC().Format(time.RFC3339Nano),
		EndTime:     end.UTC().Format(time.RFC3339Nano),
		Filters:     usageStatsCacheKey(filters),
	})
	return loadSliceCached(target, ctx, key, load)
}

func (c *UsageStatsReadCache) GetOrLoadModels(
	ctx context.Context,
	scope, modelSource string,
	start, end time.Time,
	filters usagestats.UsageLogFilters,
	load func(context.Context) ([]usagestats.ModelStat, error),
) ([]usagestats.ModelStat, bool, error) {
	target := c.selectWindowCache(end)
	if target == nil {
		models, err := load(ctx)
		return slices.Clone(models), false, err
	}
	key := mustMarshalDashboardCacheKey(struct {
		Kind        string `json:"kind"`
		Scope       string `json:"scope"`
		ModelSource string `json:"model_source"`
		StartTime   string `json:"start_time"`
		EndTime     string `json:"end_time"`
		Filters     string `json:"filters"`
	}{
		Kind:        "models",
		Scope:       scope,
		ModelSource: usagestats.NormalizeModelSource(modelSource),
		StartTime:   start.UTC().Format(time.RFC3339Nano),
		EndTime:     end.UTC().Format(time.RFC3339Nano),
		Filters:     usageStatsCacheKey(filters),
	})
	return loadSliceCached(target, ctx, key, load)
}

func (c *UsageStatsReadCache) GetOrLoadGroups(
	ctx context.Context,
	scope string,
	start, end time.Time,
	filters usagestats.UsageLogFilters,
	load func(context.Context) ([]usagestats.GroupStat, error),
) ([]usagestats.GroupStat, bool, error) {
	target := c.selectWindowCache(end)
	if target == nil {
		groups, err := load(ctx)
		return slices.Clone(groups), false, err
	}
	key := mustMarshalDashboardCacheKey(struct {
		Kind      string `json:"kind"`
		Scope     string `json:"scope"`
		StartTime string `json:"start_time"`
		EndTime   string `json:"end_time"`
		Filters   string `json:"filters"`
	}{
		Kind:      "groups",
		Scope:     scope,
		StartTime: start.UTC().Format(time.RFC3339Nano),
		EndTime:   end.UTC().Format(time.RFC3339Nano),
		Filters:   usageStatsCacheKey(filters),
	})
	return loadSliceCached(target, ctx, key, load)
}

func loadUsageStatsShared(cache *snapshotCache, ctx context.Context, key string, load func(context.Context) (*usagestats.UsageStats, error)) (*usagestats.UsageStats, bool, error) {
	entry, hit, err := cache.GetOrLoadShared(ctx, sharedUsageStatsLoadTimeout, key, func(loadCtx context.Context) (any, error) {
		stats, err := load(loadCtx)
		if err != nil {
			return nil, err
		}
		return cloneUsageStats(stats), nil
	})
	if err != nil {
		return nil, hit, err
	}
	stats, err := snapshotPayloadAs[*usagestats.UsageStats](entry.Payload)
	return cloneUsageStats(stats), hit, err
}

func loadSliceCached[T any](cache *snapshotCache, ctx context.Context, key string, load func(context.Context) ([]T, error)) ([]T, bool, error) {
	entry, hit, err := cache.GetOrLoadShared(ctx, sharedUsageStatsLoadTimeout, key, func(loadCtx context.Context) (any, error) {
		items, err := load(loadCtx)
		if err != nil {
			return nil, err
		}
		return slices.Clone(items), nil
	})
	if err != nil {
		return nil, hit, err
	}
	items, err := snapshotPayloadAs[[]T](entry.Payload)
	return slices.Clone(items), hit, err
}

func (c *UsageStatsReadCache) GetOrLoadWrapped(
	ctx context.Context,
	userID int64,
	year int,
	tz string,
	start, end time.Time,
	load func(context.Context) (*usagestats.UserAnnualWrapped, error),
) (*usagestats.UserAnnualWrapped, bool, error) {
	target := c.selectWindowCache(end)
	if target == nil {
		res, err := load(ctx)
		return res.Clone(), false, err
	}
	key := mustMarshalDashboardCacheKey(struct {
		Kind      string `json:"kind"`
		UserID    int64  `json:"user_id"`
		Year      int    `json:"year"`
		Timezone  string `json:"timezone"`
		StartTime string `json:"start_time"`
		EndTime   string `json:"end_time"`
	}{
		Kind:      "wrapped",
		UserID:    userID,
		Year:      year,
		Timezone:  tz,
		StartTime: start.UTC().Format(time.RFC3339Nano),
		EndTime:   end.UTC().Format(time.RFC3339Nano),
	})
	entry, hit, err := target.GetOrLoadShared(ctx, sharedUsageStatsLoadTimeout, key, func(loadCtx context.Context) (any, error) {
		res, err := load(loadCtx)
		if err != nil {
			return nil, err
		}
		return res.Clone(), nil
	})
	if err != nil {
		return nil, hit, err
	}
	val, err := snapshotPayloadAs[*usagestats.UserAnnualWrapped](entry.Payload)
	return val.Clone(), hit, err
}
