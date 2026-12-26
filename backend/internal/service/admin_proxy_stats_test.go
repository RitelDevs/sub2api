//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type proxyStatsRepoStub struct {
	ProxyRepository
	ops         ProxyOperationStats
	accountsErr error
	opsErr      error
	queriedID   int64
	start, end  time.Time
}

func (r *proxyStatsRepoStub) GetProxyAccountCounts(context.Context, int64) (int64, int64, error) {
	return 3, 1, r.accountsErr
}

func (r *proxyStatsRepoStub) GetProxyOperationStats(_ context.Context, id int64, start, end time.Time) (ProxyOperationStats, error) {
	r.queriedID, r.start, r.end = id, start, end
	return r.ops, r.opsErr
}

func TestAdminProxyStats(t *testing.T) {
	for _, tc := range []struct {
		name, status string
		ops          ProxyOperationStats
		opsErr       error
		rate         float64
	}{
		{name: "no observations", status: "no_data"},
		{name: "measured zero completion and latency", status: "observed", ops: ProxyOperationStats{TotalRequests: 2, SuccessRateSamples: 2, AverageLatencySamples: 2}},
		{name: "mixed outcomes", status: "observed", rate: 75, ops: ProxyOperationStats{TotalRequests: 4, SuccessfulRequests: 3, SuccessRateSamples: 4, AverageLatency: 10.5, AverageLatencySamples: 4}},
		{name: "unknown outcome and missing timing", status: "partial", rate: 50, ops: ProxyOperationStats{TotalRequests: 3, SuccessfulRequests: 1, SuccessRateSamples: 2, AverageLatency: 22, AverageLatencySamples: 1}},
		{name: "all outcomes unknown", status: "partial", ops: ProxyOperationStats{TotalRequests: 1, AverageLatencySamples: 1}},
		{name: "diagnostics unavailable", status: "unavailable", opsErr: context.DeadlineExceeded},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &proxyStatsRepoStub{ops: tc.ops, opsErr: tc.opsErr}
			got, err := (&adminServiceImpl{proxyRepo: repo}).GetProxyStats(context.Background(), 9)
			require.NoError(t, err)
			require.EqualValues(t, 9, repo.queriedID)
			require.Equal(t, time.Hour, repo.end.Sub(repo.start))
			require.Equal(t, repo.start, got.RequestWindowStart)
			require.Equal(t, repo.end, got.RequestWindowEnd)
			require.EqualValues(t, 3, got.TotalAccounts)
			require.EqualValues(t, 1, got.ActiveAccounts)
			require.Equal(t, tc.status, got.RequestStatsStatus)
			require.Equal(t, tc.rate, got.SuccessRate)
			require.Equal(t, tc.ops, got.ProxyOperationStats)
		})
	}
	repo := &proxyStatsRepoStub{accountsErr: ErrProxyNotFound}
	_, err := (&adminServiceImpl{proxyRepo: repo}).GetProxyStats(context.Background(), 9)
	require.ErrorIs(t, err, ErrProxyNotFound)
	require.Zero(t, repo.queriedID)
}
