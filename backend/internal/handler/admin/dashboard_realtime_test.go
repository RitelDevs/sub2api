//go:build unit

package admin

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

type realtimeWindowRepo struct {
	service.OpsRepository
	filter service.OpsDashboardFilter
	window service.OpsWindowStats
	calls  int
	err    error
}

func (r *realtimeWindowRepo) GetWindowStats(_ context.Context, f *service.OpsDashboardFilter) (*service.OpsWindowStats, error) {
	r.filter = *f
	r.calls++
	return &r.window, r.err
}

type realtimeSlots struct {
	service.ConcurrencyCache
	batches []int
	missing int64
}

func (c *realtimeSlots) GetAccountConcurrencyBatch(_ context.Context, ids []int64) (map[int64]int, error) {
	c.batches = append(c.batches, len(ids))
	counts := make(map[int64]int, len(ids))
	for _, id := range ids {
		if id != c.missing {
			counts[id] = 0
			if id == 1 || id == 1002 {
				counts[id] = 3
			}
		}
	}
	return counts, nil
}

func TestDashboardRealtimeHTTP(t *testing.T) {
	db, err := sql.Open("sqlite", ":memory:")
	require.NoError(t, err)
	db.SetMaxOpenConns(1)
	t.Cleanup(func() { _ = db.Close() })
	_, err = db.Exec(`CREATE TABLE accounts (id INTEGER PRIMARY KEY, deleted_at TIMESTAMP);
		WITH RECURSIVE ids(id) AS (SELECT 1 UNION ALL SELECT id+1 FROM ids WHERE id < 1002)
		INSERT INTO accounts SELECT id, CASE WHEN id=2 THEN CURRENT_TIMESTAMP END FROM ids;
		CREATE TABLE usage_logs (created_at TIMESTAMP, duration_ms INTEGER)`)
	require.NoError(t, err)
	now := time.Now().UTC()
	_, err = db.Exec(`INSERT INTO usage_logs VALUES ($1,100), ($1,121), ($1,NULL), ($2,900), ($3,900)`,
		now.Add(-10*time.Second), now.Add(-2*time.Minute), now.Add(time.Minute))
	require.NoError(t, err)
	window := &realtimeWindowRepo{window: service.OpsWindowStats{SuccessCount: 9, ErrorCountTotal: 3, ErrorCountSLA: 1, RequestCountSLA: 10}}
	slots := &realtimeSlots{}
	ops := service.NewOpsService(window, nil, nil, repository.NewAccountRepository(nil, db, nil), nil,
		service.NewConcurrencyService(slots), nil, nil, nil, nil, nil)
	usage := repository.NewUsageLogRepository(nil, db)
	newDashboard := func() *service.DashboardService { return service.ProvideDashboardService(usage, nil, nil, nil, ops) }
	dashboard := newDashboard()
	const path = "/api/v1/admin/dashboard/realtime"
	router := gin.New()
	router.GET(path, NewDashboardHandler(dashboard, nil).GetRealtimeMetrics)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	require.Equal(t, http.StatusOK, rec.Code)
	var body struct {
		Data map[string]any `json:"data"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, float64(6), body.Data["active_requests"])
	require.Equal(t, float64(12), body.Data["requests_per_minute"])
	require.Equal(t, 110.5, body.Data["average_response_time"])
	require.Equal(t, 0.1, body.Data["error_rate"])
	require.Equal(t, true, body.Data["available"])
	require.Equal(t, false, body.Data["partial"])
	require.Equal(t, time.Minute, window.filter.EndTime.Sub(window.filter.StartTime))
	require.Equal(t, window.filter.EndTime.Format(time.RFC3339Nano), body.Data["window_end"])
	cached := dashboard.GetRealtimeMetrics(t.Context())
	require.Equal(t, window.filter.EndTime, cached.WindowEnd)
	require.Equal(t, 1, window.calls)
	require.Equal(t, []int{250, 250, 250, 250, 1}, slots.batches)

	// A missing count on the last page invalidates the whole concurrency
	// measurement. A measured zero duration and zero errors remain valid.
	slots.missing = 1002
	_, err = db.Exec(`UPDATE usage_logs SET duration_ms = 0`)
	require.NoError(t, err)
	window.window = service.OpsWindowStats{SuccessCount: 1, RequestCountSLA: 1}
	partial := newDashboard().GetRealtimeMetrics(t.Context())
	require.True(t, partial.Partial)
	require.Zero(t, partial.ActiveRequests)
	require.Equal(t, "unavailable", partial.Availability.ActiveRequests)
	require.Zero(t, partial.AverageResponseTime)
	require.Equal(t, "available", partial.Availability.AverageResponseTime)
	require.Zero(t, partial.ErrorRate)
	require.Equal(t, "available", partial.Availability.ErrorRate)

	_, err = db.Exec(`UPDATE usage_logs SET duration_ms = NULL; DELETE FROM accounts WHERE id IN (1,1002)`)
	require.NoError(t, err)
	window.window = service.OpsWindowStats{}
	empty := newDashboard().GetRealtimeMetrics(t.Context())
	require.False(t, empty.Partial)
	require.Equal(t, "no_data", empty.Availability.AverageResponseTime)
	require.Equal(t, "no_data", empty.Availability.ErrorRate)
	require.Zero(t, empty.ActiveRequests)
	require.Equal(t, "available", empty.Availability.ActiveRequests)
	require.Zero(t, empty.RequestsPerMinute)
	require.Equal(t, "available", empty.Availability.RequestsPerMinute)

	window.err = errors.New("Ops read failed")
	degraded := newDashboard().GetRealtimeMetrics(t.Context())
	require.True(t, degraded.Partial)
	require.Equal(t, "unavailable", degraded.Availability.RequestsPerMinute)
	require.Equal(t, "unavailable", degraded.Availability.ErrorRate)
	require.Equal(t, "available", degraded.Availability.ActiveRequests)
}
