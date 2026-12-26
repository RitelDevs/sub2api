package service

import (
	"context"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

var ErrProxyStatsUnavailable = infraerrors.ServiceUnavailable("PROXY_STATS_UNAVAILABLE", "Proxy statistics unavailable")

// ProxyStatsRepository keeps diagnostic reads independent of proxy management.
// The account query also verifies that the proxy still exists.
type ProxyStatsRepository interface {
	GetProxyAccountCounts(ctx context.Context, proxyID int64) (total, active int64, err error)
	GetProxyOperationStats(ctx context.Context, proxyID int64, start, end time.Time) (ProxyOperationStats, error)
}

// ProxyOperationStats counts observed application operations, once per trace.
// Both denominators are explicit: a measured zero must survive JSON encoding.
type ProxyOperationStats struct {
	TotalRequests         int64   `json:"total_requests"`
	SuccessfulRequests    int64   `json:"successful_requests"`
	SuccessRateSamples    int64   `json:"success_rate_samples"`
	AverageLatency        float64 `json:"average_latency"`
	AverageLatencySamples int64   `json:"average_latency_samples"`
}

// ProxyStats separates current account configuration from historical observations.
// Completion and server elapsed time include application/upstream behavior. Neither
// is a health probe of the proxy or a measurement of the network hop alone.
type ProxyStats struct {
	TotalAccounts  int64 `json:"total_accounts"`
	ActiveAccounts int64 `json:"active_accounts"`
	ProxyOperationStats
	SuccessRate         float64   `json:"success_rate"`
	RequestStatsStatus  string    `json:"request_stats_status"`
	RequestScope        string    `json:"request_scope"`
	SuccessRateBasis    string    `json:"success_rate_basis"`
	AverageLatencyBasis string    `json:"average_latency_basis"`
	RequestWindowStart  time.Time `json:"request_window_start"`
	RequestWindowEnd    time.Time `json:"request_window_end"`
}

func (s *adminServiceImpl) GetProxyStats(ctx context.Context, proxyID int64) (ProxyStats, error) {
	repo, ok := s.proxyRepo.(ProxyStatsRepository)
	if !ok {
		return ProxyStats{}, ErrProxyStatsUnavailable
	}
	total, active, err := repo.GetProxyAccountCounts(ctx, proxyID)
	if err != nil {
		return ProxyStats{}, err
	}
	// Match the raw operation summary's maximum window. The diagnostic writer
	// is best effort and there is no index on historical proxy IDs in the JSON.
	end := time.Now().UTC()
	stats := ProxyStats{
		TotalAccounts:       total,
		ActiveAccounts:      active,
		RequestScope:        "observed_application_operations_by_final_egress",
		SuccessRateBasis:    "completed_over_known_final_outcomes",
		AverageLatencyBasis: "operation_server_elapsed_ms",
		RequestWindowStart:  end.Add(-time.Hour),
		RequestWindowEnd:    end,
	}
	queryCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	ops, err := repo.GetProxyOperationStats(queryCtx, proxyID, stats.RequestWindowStart, end)
	if err != nil {
		if ctx.Err() != nil {
			return ProxyStats{}, ctx.Err()
		}
		// A diagnostic timeout or outage does not invalidate current bindings.
		stats.RequestStatsStatus = "unavailable"
		return stats, nil
	}
	stats.ProxyOperationStats = ops
	if ops.SuccessRateSamples > 0 {
		stats.SuccessRate = 100 * float64(ops.SuccessfulRequests) / float64(ops.SuccessRateSamples)
	}
	switch {
	case ops.TotalRequests == 0:
		stats.RequestStatsStatus = "no_data"
	case ops.SuccessRateSamples < ops.TotalRequests || ops.AverageLatencySamples < ops.TotalRequests:
		stats.RequestStatsStatus = "partial"
	default:
		stats.RequestStatsStatus = "observed"
	}
	return stats, nil
}
