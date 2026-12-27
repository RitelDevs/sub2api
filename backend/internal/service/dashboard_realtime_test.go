//go:build unit

package service

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type realtimeLatencyProbe struct {
	UsageLogRepository
	calls int
}

func (r *realtimeLatencyProbe) GetDashboardAverageDuration(context.Context, time.Time, time.Time) (*float64, error) {
	r.calls++
	avg := 23.5
	return &avg, nil
}

func TestDashboardRealtimeDisabledSkipsCacheAndSampling(t *testing.T) {
	settings := newRuntimeSettingRepoStub()
	ops := &OpsService{settingRepo: settings}
	latency := &realtimeLatencyProbe{}
	dashboard := ProvideDashboardService(latency, nil, nil, nil, ops)
	read := func(svc *DashboardService) map[string]any {
		t.Helper()
		data, err := json.Marshal(svc.GetRealtimeMetrics(t.Context()))
		require.NoError(t, err)
		var sample map[string]any
		require.NoError(t, json.Unmarshal(data, &sample))
		return sample
	}
	measured := read(dashboard)
	require.Equal(t, true, measured["enabled"])
	require.Equal(t, 23.5, measured["average_response_time"])
	require.Equal(t, true, measured["partial"])

	checkUnavailable := func(explicitlyDisabled bool) {
		t.Helper()
		for _, svc := range []*DashboardService{dashboard, ProvideDashboardService(latency, nil, nil, nil, ops)} {
			got := read(svc)
			if explicitlyDisabled {
				require.Equal(t, false, got["enabled"])
			} else {
				require.NotContains(t, got, "enabled")
			}
			require.Equal(t, false, got["available"])
			require.Equal(t, 0.0, got["average_response_time"])
			require.Equal(t, map[string]any{
				"active_requests": "unavailable", "requests_per_minute": "unavailable",
				"average_response_time": "unavailable", "error_rate": "unavailable",
			}, got["availability"])
		}
		require.Equal(t, 1, latency.calls)
	}

	settings.getValueFn = func(string) (string, error) { return "", errors.New("settings unavailable") }
	require.True(t, ops.IsRealtimeMonitoringEnabled(t.Context()))
	checkUnavailable(false)
	settings.getValueFn = nil
	settings.values[SettingKeyOpsRealtimeMonitoringEnabled] = "false"
	require.False(t, ops.IsRealtimeMonitoringEnabled(t.Context()))
	checkUnavailable(true)
	settings.values[SettingKeyOpsRealtimeMonitoringEnabled] = "true"
	ops.cfg = &config.Config{}
	checkUnavailable(true)
}

type realtimeAccountProbe struct {
	AccountRepository
	lists int
}

func (r *realtimeAccountProbe) ListDashboardAccountIDs(context.Context, int64, int) ([]int64, error) {
	r.lists++
	return []int64{7}, nil
}

type realtimeReservedSlots struct {
	ConcurrencyCache
	reads int
}

func (*realtimeReservedSlots) ReportsGlobalAccountOccupancy() bool { return false }

func (s *realtimeReservedSlots) GetAccountConcurrencyBatch(context.Context, []int64) (map[int64]int, error) {
	s.reads++
	return map[int64]int{7: 4}, nil // Four grants, no active requests.
}

func TestDashboardRealtimeSkipsReservedSlots(t *testing.T) {
	accounts := &realtimeAccountProbe{}
	slots := &realtimeReservedSlots{}
	ops := &OpsService{accountRepo: accounts, concurrencyService: NewConcurrencyService(slots)}
	dashboard := ProvideDashboardService(&realtimeLatencyProbe{}, nil, nil, nil, ops)
	m := dashboard.GetRealtimeMetrics(t.Context())
	require.Zero(t, accounts.lists)
	require.Zero(t, slots.reads)
	require.Zero(t, m.ActiveRequests)
	require.Equal(t, metricUnavailable, m.Availability.ActiveRequests)
	require.True(t, m.Available)
	require.True(t, m.Partial)
	require.Equal(t, 23.5, m.AverageResponseTime)
}
