//go:build integration

package repository

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

// Exercise PostgreSQL JSONB ownership, request-mode membership and timing in a
// rollback-only transaction. The same client request ID can span distinct traces.
func TestProxyStatsHistoricalEgress(t *testing.T) {
	ctx := t.Context()
	tx := testEntTx(t)
	repo := newProxyRepositoryWithSQL(tx.Client(), tx)
	p := mustCreateProxy(t, tx.Client(), &service.Proxy{Name: "observed"})
	other := mustCreateProxy(t, tx.Client(), &service.Proxy{Name: "rebound"})
	total, active, err := repo.GetProxyAccountCounts(ctx, p.ID)
	require.NoError(t, err)
	require.Zero(t, total)
	require.Zero(t, active)
	_, _, err = repo.GetProxyAccountCounts(ctx, -1)
	require.ErrorIs(t, err, service.ErrProxyNotFound)

	mustCreateAccount(t, tx.Client(), &service.Account{Name: "both", Platform: service.PlatformOpenAI, ProxyID: &p.ID,
		Extra: map[string]any{"openai_proxy_mode": "request", "openai_proxy_ids": []int64{p.ID, p.ID}}})
	mustCreateAccount(t, tx.Client(), &service.Account{Name: "request only", Platform: service.PlatformOpenAI, Status: service.StatusDisabled,
		Extra: map[string]any{"openai_proxy_mode": "request", "openai_proxy_ids": []int64{p.ID}}})
	moved := mustCreateAccount(t, tx.Client(), &service.Account{Name: "moved", ProxyID: &other.ID})
	total, active, err = repo.GetProxyAccountCounts(ctx, p.ID)
	require.NoError(t, err)
	require.EqualValues(t, 2, total)
	require.EqualValues(t, 1, active)

	start := time.Now().UTC().Truncate(time.Second)
	end := start.Add(time.Hour)
	snapshot := proxyStatsHTTPTrace(t, moved.ID, other.ID, p.ID)
	for _, tc := range []struct {
		outcome string
		ms      float64
		owner   int
		source  string
		at      time.Time
	}{
		{"completed", 0, 2, "application", start},  // recovered on p after an earlier failure
		{"failed", 21, 2, "application", start},    // HTTP 200 with a failed operation
		{"unknown", -1, 2, "application", start},   // independent denominators
		{"completed", 90, 1, "application", start}, // another proxy
		{"completed", 90, 3, "application", start}, // child cannot be a logical owner
		{"completed", 90, 0, "application", start}, // missing attribution
		{"completed", 90, 2, "nginx", start},
		{"completed", 90, 2, "application", end},
	} {
		snapshot.FinalResponseAttempt = tc.owner
		snapshot.Operation.FinalOutcome = tc.outcome
		snapshot.Operation.ServerElapsedMS = tc.ms
		detail, err := json.Marshal(snapshot)
		require.NoError(t, err)
		_, err = tx.ExecContext(ctx, `INSERT INTO request_connection_traces
			(trace_id,started_at,source,request_id,client_request_id,user_id,api_key_id,account_id,path,stream,detail)
			VALUES ($1,$2,$3,'synthetic','reused',0,0,$4,'/v1/responses',true,$5::jsonb)`, uuid.NewString(), tc.at, tc.source, moved.ID, string(detail))
		require.NoError(t, err)
	}
	got, err := repo.GetProxyOperationStats(ctx, p.ID, start, end)
	require.NoError(t, err)
	require.Equal(t, service.ProxyOperationStats{TotalRequests: 3, SuccessfulRequests: 1, SuccessRateSamples: 2,
		AverageLatency: 10.5, AverageLatencySamples: 2}, got)
}
