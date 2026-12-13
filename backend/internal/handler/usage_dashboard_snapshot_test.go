package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type dashboardSnapshotTestRepo struct {
	service.UsageLogRepository
	todayCalls  atomic.Int32
	trendCalls  atomic.Int32
	modelCalls  atomic.Int32
	groupCalls  atomic.Int32
	delay       time.Duration
	trendStart  chan struct{}
	trendBlock  chan struct{}
	trendErr    error
	modelsErr   error
	groupsErr   error
	todayByUser map[int64]usagestats.UsageStats
}

func (r *dashboardSnapshotTestRepo) GetUserStatsAggregated(_ context.Context, userID int64, _, _ time.Time) (*usagestats.UsageStats, error) {
	r.todayCalls.Add(1)
	if r.delay > 0 {
		time.Sleep(r.delay)
	}
	if stats, ok := r.todayByUser[userID]; ok {
		return &stats, nil
	}
	return &usagestats.UsageStats{TotalRequests: userID, TotalTokens: userID * 100, TotalActualCost: 0.25}, nil
}

func (r *dashboardSnapshotTestRepo) GetUsageTrendWithFilters(ctx context.Context, _, _ time.Time, _ string, userID, _, _, _ int64, _ string, _ *int16, _ *bool, _ *int8) ([]usagestats.TrendDataPoint, error) {
	if r.trendCalls.Add(1) == 1 && r.trendStart != nil {
		close(r.trendStart)
	}
	if r.trendBlock != nil {
		select {
		case <-r.trendBlock:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if r.delay > 0 {
		time.Sleep(r.delay)
	}
	if r.trendErr != nil {
		return nil, r.trendErr
	}
	return []usagestats.TrendDataPoint{{Date: "2026-03-01", Requests: userID, TotalTokens: 1200, ActualCost: 0.42}}, nil
}

func (r *dashboardSnapshotTestRepo) GetModelStatsWithFilters(_ context.Context, _, _ time.Time, userID, _, _, _ int64, _ *int16, _ *bool, _ *int8) ([]usagestats.ModelStat, error) {
	r.modelCalls.Add(1)
	if r.delay > 0 {
		time.Sleep(r.delay)
	}
	if r.modelsErr != nil {
		return nil, r.modelsErr
	}
	return []usagestats.ModelStat{{Model: "claude-sonnet-4-5", Requests: userID, TotalTokens: 1200, Cost: 0.5, ActualCost: 0.42, AccountCost: 0.31}}, nil
}

func (r *dashboardSnapshotTestRepo) GetGroupStatsWithFilters(_ context.Context, _, _ time.Time, userID, _, _, _ int64, _ *int16, _ *bool, _ *int8) ([]usagestats.GroupStat, error) {
	r.groupCalls.Add(1)
	if r.delay > 0 {
		time.Sleep(r.delay)
	}
	if r.groupsErr != nil {
		return nil, r.groupsErr
	}
	return []usagestats.GroupStat{{GroupID: 7, GroupName: "default", Requests: userID, TotalTokens: 1200, Cost: 0.5, ActualCost: 0.42, AccountCost: 0.31}}, nil
}

func newDashboardSnapshotTestRouter(repo *dashboardSnapshotTestRepo) *gin.Engine {
	gin.SetMode(gin.TestMode)
	h := NewUsageHandler(service.NewUsageService(repo, nil, nil, nil), nil, nil, nil, nil)
	router := gin.New()
	router.Use(func(c *gin.Context) {
		uid := int64(42)
		if raw := c.GetHeader("test-user"); raw != "" {
			if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil {
				uid = parsed
			}
		}
		if uid > 0 {
			c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: uid})
		}
		role := c.GetHeader("test-role")
		if role == "" {
			role = service.RoleUser
		}
		c.Set(string(middleware.ContextKeyUserRole), role)
		c.Next()
	})
	router.GET("/usage/dashboard/stats", h.DashboardStats)
	router.GET("/usage/dashboard/trend", h.DashboardTrend)
	router.GET("/usage/dashboard/models", h.DashboardModels)
	router.GET("/usage/dashboard/snapshot-v2", h.DashboardSnapshotV2)
	return router
}

func TestDashboardTodayStatsCacheSingleflightAndUserIsolation(t *testing.T) {
	repo := &dashboardSnapshotTestRepo{
		delay: 25 * time.Millisecond,
		todayByUser: map[int64]usagestats.UsageStats{
			42: {TotalRequests: 12, TotalTokens: 3400, TotalActualCost: 0.75},
			99: {TotalRequests: 88, TotalTokens: 9100, TotalActualCost: 2.5},
		},
	}
	router := newDashboardSnapshotTestRouter(repo)

	var wg sync.WaitGroup
	responses := make([]*httptest.ResponseRecorder, 6)
	for i := range responses {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			req := httptest.NewRequest(http.MethodGet, "/usage/dashboard/stats?scope=today&timezone=UTC", nil)
			req.Header.Set("test-user", "42")
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			responses[idx] = rec
		}(i)
	}
	wg.Wait()

	require.Equal(t, int32(1), repo.todayCalls.Load(), "concurrent identical today requests must coalesce via singleflight")
	for _, rec := range responses {
		require.Equal(t, http.StatusOK, rec.Code)
		require.Contains(t, rec.Body.String(), `"today_requests":12`)
	}

	// Second user gets strictly isolated cache key and payload.
	reqOther := httptest.NewRequest(http.MethodGet, "/usage/dashboard/stats?scope=today&timezone=UTC", nil)
	reqOther.Header.Set("test-user", "99")
	recOther := httptest.NewRecorder()
	router.ServeHTTP(recOther, reqOther)
	require.Equal(t, http.StatusOK, recOther.Code)
	require.Equal(t, "miss", recOther.Header().Get("X-Usage-Stats-Cache"))
	require.Contains(t, recOther.Body.String(), `"today_requests":88`)
	require.Equal(t, int32(2), repo.todayCalls.Load())

	// Subsequent request for user 42 hits cache; nocache=1 bypasses cache.
	reqHit := httptest.NewRequest(http.MethodGet, "/usage/dashboard/stats?scope=today&timezone=UTC", nil)
	reqHit.Header.Set("test-user", "42")
	recHit := httptest.NewRecorder()
	router.ServeHTTP(recHit, reqHit)
	require.Equal(t, http.StatusOK, recHit.Code)
	require.Equal(t, "hit", recHit.Header().Get("X-Usage-Stats-Cache"))
	require.Equal(t, int32(2), repo.todayCalls.Load())

	reqBypass := httptest.NewRequest(http.MethodGet, "/usage/dashboard/stats?scope=today&timezone=UTC&nocache=1", nil)
	reqBypass.Header.Set("test-user", "42")
	recBypass := httptest.NewRecorder()
	router.ServeHTTP(recBypass, reqBypass)
	require.Equal(t, http.StatusOK, recBypass.Code)
	require.Equal(t, "bypass", recBypass.Header().Get("X-Usage-Stats-Cache"))
	require.Equal(t, int32(3), repo.todayCalls.Load())
}

func TestDashboardSnapshotV2RunsSectionsConcurrentlyAndSharesCache(t *testing.T) {
	sectionDelay := 60 * time.Millisecond
	repo := &dashboardSnapshotTestRepo{delay: sectionDelay}
	router := newDashboardSnapshotTestRouter(repo)

	url := "/usage/dashboard/snapshot-v2?start_date=2026-03-01&end_date=2026-03-07&include_trend=true&include_model_stats=true&include_group_stats=true"
	started := time.Now()
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, url, nil))
	elapsed := time.Since(started)

	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "miss", rec.Header().Get("X-Usage-Stats-Cache"))
	require.Less(t, elapsed, 150*time.Millisecond, "3 sections at 60ms each should execute concurrently well below 3x serial 180ms")
	require.Equal(t, int32(1), repo.trendCalls.Load())
	require.Equal(t, int32(1), repo.modelCalls.Load())
	require.Equal(t, int32(1), repo.groupCalls.Load())
	require.NotContains(t, rec.Body.String(), "account_cost")

	// Follow-up snapshot and standalone trend/models endpoints reuse the cached slices.
	recHit := httptest.NewRecorder()
	router.ServeHTTP(recHit, httptest.NewRequest(http.MethodGet, url, nil))
	require.Equal(t, http.StatusOK, recHit.Code)
	require.Equal(t, "hit", recHit.Header().Get("X-Usage-Stats-Cache"))

	recTrend := httptest.NewRecorder()
	router.ServeHTTP(recTrend, httptest.NewRequest(http.MethodGet, "/usage/dashboard/trend?start_date=2026-03-01&end_date=2026-03-07&granularity=day", nil))
	require.Equal(t, http.StatusOK, recTrend.Code)
	require.Equal(t, "hit", recTrend.Header().Get("X-Usage-Stats-Cache"))

	recModels := httptest.NewRecorder()
	router.ServeHTTP(recModels, httptest.NewRequest(http.MethodGet, "/usage/dashboard/models?start_date=2026-03-01&end_date=2026-03-07", nil))
	require.Equal(t, http.StatusOK, recModels.Code)
	require.Equal(t, "hit", recModels.Header().Get("X-Usage-Stats-Cache"))

	require.Equal(t, int32(1), repo.trendCalls.Load())
	require.Equal(t, int32(1), repo.modelCalls.Load())
	require.Equal(t, int32(1), repo.groupCalls.Load())
}

func TestDashboardSnapshotV2PartialDegradationAndTotalFailure(t *testing.T) {
	t.Run("partial_degradation_preserves_succeeded_sections", func(t *testing.T) {
		repo := &dashboardSnapshotTestRepo{
			groupsErr: errors.New("pq: canceling statement due to statement timeout"),
		}
		router := newDashboardSnapshotTestRouter(repo)

		url := "/usage/dashboard/snapshot-v2?start_date=2026-03-01&end_date=2026-03-07&include_trend=true&include_model_stats=true&include_group_stats=true"
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, url, nil))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

		var body struct {
			Data struct {
				Trend         []usagestats.TrendDataPoint `json:"trend"`
				Models        []map[string]any            `json:"models"`
				Groups        []map[string]any            `json:"groups"`
				PartialErrors map[string]string           `json:"partial_errors"`
			} `json:"data"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Data.Trend, 1)
		require.Len(t, body.Data.Models, 1)
		require.Empty(t, body.Data.Groups)
		require.Contains(t, body.Data.PartialErrors, "groups")
		require.NotContains(t, body.Data.PartialErrors["groups"], "pq:", "internal DB error details must be sanitized")
	})

	t.Run("all_requested_sections_failing_returns_http_error", func(t *testing.T) {
		repo := &dashboardSnapshotTestRepo{
			trendErr:  errors.New("db timeout"),
			modelsErr: errors.New("db timeout"),
		}
		router := newDashboardSnapshotTestRouter(repo)

		url := "/usage/dashboard/snapshot-v2?start_date=2026-03-01&end_date=2026-03-07&include_trend=true&include_model_stats=true&include_group_stats=false"
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, url, nil))
		require.Equal(t, http.StatusInternalServerError, rec.Code)
	})
}

func TestDashboardSnapshotV2SharedLoadSurvivesFirstCallerCancel(t *testing.T) {
	repo := &dashboardSnapshotTestRepo{
		trendStart: make(chan struct{}),
		trendBlock: make(chan struct{}),
	}
	router := newDashboardSnapshotTestRouter(repo)
	url := "/usage/dashboard/snapshot-v2?start_date=2026-03-01&end_date=2026-03-07&include_trend=true&include_model_stats=false&include_group_stats=false"

	// An already-canceled request must fail fast without starting any repository query.
	preCanceledCtx, preCancel := context.WithCancel(context.Background())
	preCancel()
	recPreCanceled := httptest.NewRecorder()
	router.ServeHTTP(recPreCanceled, httptest.NewRequest(http.MethodGet, url, nil).WithContext(preCanceledCtx))
	require.NotEqual(t, http.StatusOK, recPreCanceled.Code)
	require.Equal(t, int32(0), repo.trendCalls.Load())

	// Tab 1 starts the query; Tab 2 joins the same singleflight key; Tab 1 cancels mid-flight.
	ctx1, cancel1 := context.WithCancel(context.Background())
	tab1Done := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, url, nil).WithContext(ctx1))
		tab1Done <- rec
	}()
	<-repo.trendStart

	tab2Done := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, url, nil))
		tab2Done <- rec
	}()
	time.Sleep(15 * time.Millisecond)

	cancel1()
	rec1 := <-tab1Done
	require.NotEqual(t, http.StatusOK, rec1.Code)

	// Unblock the shared repository read; Tab 2 must succeed and populate the cache.
	close(repo.trendBlock)
	rec2 := <-tab2Done
	require.Equal(t, http.StatusOK, rec2.Code, rec2.Body.String())
	require.Equal(t, int32(1), repo.trendCalls.Load())

	rec3 := httptest.NewRecorder()
	router.ServeHTTP(rec3, httptest.NewRequest(http.MethodGet, url, nil))
	require.Equal(t, http.StatusOK, rec3.Code)
	require.Equal(t, "hit", rec3.Header().Get("X-Usage-Stats-Cache"))
	require.Equal(t, int32(1), repo.trendCalls.Load())
}
