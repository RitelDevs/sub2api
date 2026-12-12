package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type dashboardTodayRepo struct {
	service.UsageLogRepository
	dayCalls, fullCalls int
	userID              int64
	start, end          time.Time
	stats               usagestats.UsageStats
	err                 error
}

func (r *dashboardTodayRepo) GetUserStatsAggregated(ctx context.Context, userID int64, start, end time.Time) (*usagestats.UsageStats, error) {
	r.dayCalls++
	r.userID, r.start, r.end = userID, start, end
	return &r.stats, r.err
}

func (r *dashboardTodayRepo) GetUserDashboardStats(ctx context.Context, userID int64) (*usagestats.UserDashboardStats, error) {
	r.fullCalls++
	r.userID = userID
	r.start, r.end = timezone.DayRange(ctx)
	return &usagestats.UserDashboardStats{TotalRequests: 234}, nil
}

func TestDashboardTodayStats(t *testing.T) {
	for _, tc := range []struct {
		name, zone string
		stats      usagestats.UsageStats
	}{
		{"zero", "Pacific/Kiritimati", usagestats.UsageStats{}},
		{"cost_and_all_tokens", "America/New_York", usagestats.UsageStats{TotalRequests: 41, TotalTokens: 6543210123, TotalCost: 1.00, TotalActualCost: 0.0123456789}},
		{"server_fallback", "invalid/zone", usagestats.UsageStats{}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &dashboardTodayRepo{stats: tc.stats}
			h := NewUsageHandler(service.NewUsageService(repo, nil, nil, nil), nil, nil, nil, nil)
			router := newUserUsageRequestTypeTestRouter(&userUsageRepoCapture{})
			router.GET("/usage/dashboard/stats", h.DashboardStats)
			rec := httptest.NewRecorder()
			start, end := timezone.DayRange(timezone.WithUserDay(context.Background(), tc.zone))
			router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/usage/dashboard/stats?scope=today&timezone="+tc.zone+"&user_id=8", nil))
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			require.Equal(t, 1, repo.dayCalls)
			require.Zero(t, repo.fullCalls)
			require.EqualValues(t, 42, repo.userID)
			require.True(t, start.Equal(repo.start) && end.Equal(repo.end))
			require.Equal(t, start.Location().String(), repo.start.Location().String())
			var result struct{ Data map[string]float64 }
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
			require.Equal(t, map[string]float64{"today_requests": float64(tc.stats.TotalRequests), "today_tokens": float64(tc.stats.TotalTokens), "today_actual_cost": tc.stats.TotalActualCost}, result.Data)
		})
	}
}

func TestDashboardTodayStatsErrorAndDefaultScope(t *testing.T) {
	repo := &dashboardTodayRepo{err: errors.New("query failed")}
	h := NewUsageHandler(service.NewUsageService(repo, nil, nil, nil), nil, nil, nil, nil)
	router := newUserUsageRequestTypeTestRouter(&userUsageRepoCapture{})
	router.GET("/usage/dashboard/stats", h.DashboardStats)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/usage/dashboard/stats?scope=today", nil))
	require.Equal(t, http.StatusInternalServerError, rec.Code)
	require.NotContains(t, rec.Body.String(), "today_requests")
	require.Zero(t, repo.fullCalls)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/usage/dashboard/stats?timezone=Asia/Kathmandu", nil))
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), `"total_requests":234`)
	require.Equal(t, 1, repo.fullCalls)
	require.Equal(t, 1, repo.dayCalls)
	require.Equal(t, "Asia/Kathmandu", repo.start.Location().String())
	anonymous := gin.New()
	anonymous.GET("/usage/dashboard/stats", h.DashboardStats)
	rec = httptest.NewRecorder()
	anonymous.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/usage/dashboard/stats?scope=today", nil))
	require.Equal(t, http.StatusUnauthorized, rec.Code)
	require.Equal(t, 1, repo.dayCalls)
}
