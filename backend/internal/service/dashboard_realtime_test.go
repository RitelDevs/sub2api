//go:build unit

package service

import (
	"context"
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
	measured := dashboard.GetRealtimeMetrics(t.Context())
	require.True(t, measured.Enabled)
	require.Equal(t, 23.5, measured.AverageResponseTime)
	require.True(t, measured.Partial)

	settings.values[SettingKeyOpsRealtimeMonitoringEnabled] = "false"
	for _, svc := range []*DashboardService{dashboard, ProvideDashboardService(latency, nil, nil, nil, ops)} {
		disabled := svc.GetRealtimeMetrics(t.Context())
		require.False(t, disabled.Enabled)
		require.False(t, disabled.Available)
		require.False(t, disabled.Partial)
		require.Zero(t, disabled.AverageResponseTime)
		require.Equal(t, metricUnavailable, disabled.Availability.AverageResponseTime)
	}
	settings.values[SettingKeyOpsRealtimeMonitoringEnabled] = "true"
	ops.cfg = &config.Config{}
	require.False(t, dashboard.GetRealtimeMetrics(t.Context()).Enabled)
	require.Equal(t, 1, latency.calls)
}
