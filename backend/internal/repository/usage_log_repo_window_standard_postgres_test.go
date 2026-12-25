//go:build unit

package repository

import (
	"context"
	"database/sql"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// Explicitly targeted at a disposable local PostgreSQL fixture. Every table is
// session-local; no production configuration or usage record is accessed.
func TestAccountWindowStandard_ExactRangeStoredPricesPostgres(t *testing.T) {
	dsn := os.Getenv("SUB2API_WINDOW_STANDARD_TEST_DSN")
	if dsn == "" {
		t.Skip("set SUB2API_WINDOW_STANDARD_TEST_DSN to the disposable local PostgreSQL fixture")
	}
	db, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	defer db.Close()
	db.SetMaxOpenConns(1)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	// Use the real fallback formula inside this session. The temporary table and
	// function also work on a blank, unmigrated fixture.
	migration, err := os.ReadFile("../../migrations/402_free_service_tier_statistics.sql")
	require.NoError(t, err)
	quote, _, ok := strings.Cut(string(migration), "CREATE OR REPLACE VIEW")
	require.True(t, ok)
	tx, err := db.BeginTx(ctx, nil)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback() }()
	_, err = tx.ExecContext(ctx, `CREATE SCHEMA window_standard_fixture;
 SET LOCAL search_path TO window_standard_fixture, pg_catalog;
 CREATE TEMP TABLE usage_logs (
 account_id bigint, created_at timestamptz, total_cost numeric DEFAULT 0,
 actual_cost numeric DEFAULT 0, account_stats_cost numeric, account_rate_multiplier numeric,
 model text DEFAULT 'gpt-6-astra', upstream_model text, upstream_response_model text,
 input_tokens bigint DEFAULT 0, output_tokens bigint DEFAULT 0,
 cache_creation_tokens bigint DEFAULT 0, cache_read_tokens bigint DEFAULT 0,
 cache_creation_5m_tokens bigint DEFAULT 0, cache_creation_1h_tokens bigint DEFAULT 0,
 image_input_tokens bigint DEFAULT 0, image_output_tokens bigint DEFAULT 0,
 image_count bigint DEFAULT 0, video_count bigint DEFAULT 0,
 cache_creation_30m_tokens bigint DEFAULT 0, cache_creation_12h_tokens bigint DEFAULT 0,
 customer_cost_details jsonb, rate_multiplier numeric DEFAULT 1, upstream_model_mismatch boolean,
 billing_mode text DEFAULT 'token', service_tier text
 ); CREATE INDEX ON usage_logs(account_id,created_at);
 INSERT INTO usage_logs(account_id,created_at,total_cost,actual_cost,account_stats_cost,account_rate_multiplier,input_tokens) VALUES
 (42,'2026-10-28T09:59:59Z',500,500,500,1,1000000),
 (42,'2026-10-28T10:00:00Z',12.34,1.23,40,3,1000000),
 (42,'2026-10-28T11:00:00Z',600,600,600,1,1000000),
 (43,'2026-10-28T10:30:00Z',999,999,999,1,1000000);
 INSERT INTO usage_logs(account_id,created_at,total_cost,actual_cost,account_stats_cost,account_rate_multiplier,input_tokens,model) VALUES
 (42,'2026-10-28T10:15:00Z',2,0.20,2,1,1000000,'missing-catalog-model'),
 (42,'2026-10-28T10:30:00Z',1.11,0.50,1.11,1,10,'codex-auto-review');`+quote)
	require.NoError(t, err)
	repo := newUsageLogRepositoryWithSQL(nil, tx)
	start := time.Date(2026, 10, 28, 10, 0, 0, 0, time.UTC)
	end := start.Add(time.Hour)
	stats, err := repo.GetAccountWindowStatsRange(ctx, 42, start, end)
	require.NoError(t, err)
	require.Equal(t, int64(3), stats.Requests)
	require.InDelta(t, 15.45, stats.StandardCost, 0.0000001)
	require.InDelta(t, 123.11, stats.Cost, 0.0000001)
	require.InDelta(t, 1.93, stats.UserCost, 0.0000001)
	require.NotNil(t, stats.APIEquivalentCost)
	require.InDelta(t, 21.11, *stats.APIEquivalentCost, 0.0000001)
	require.Equal(t, int64(1), stats.APIEquivalentUnpricedRequests)
	require.Equal(t, int64(1), stats.APIEquivalentInternalPricedRequests)
	require.NotNil(t, stats.ReferenceCost)
	require.Equal(t, 10.0, *stats.ReferenceCost)
	require.Equal(t, int64(2), stats.ReferenceUnpricedRequests)
	require.Zero(t, stats.ReferenceExcludedRequests)
	// Regression: Terra was billable but missing from the independent official
	// equivalence catalogue. These seven historical rows retain their charges.
	_, err = tx.ExecContext(ctx, `INSERT INTO usage_logs
 (account_id,created_at,model,input_tokens,cache_read_tokens,output_tokens,total_cost,actual_cost)
 VALUES
 (44,'2026-10-28T10:01:00Z','gpt-6.1-terra',15890,13312,88,0.0169956,0.0084978),
 (44,'2026-10-28T10:02:00Z','gpt-6.1-terra',8452,29056,235,0.0110798,0.0055399),
 (44,'2026-10-28T10:03:00Z','gpt-6.1-terra',11108,37504,326,0.0146132,0.0073066),
 (44,'2026-10-28T10:04:00Z','gpt-6.1-terra',4297,48768,2936,0.0214154,0.0107077),
 (44,'2026-10-28T10:05:00Z','gpt-6.1-terra',217,55808,876,0.0073874,0.0036937),
 (44,'2026-10-28T10:06:00Z','gpt-6.1-terra',221,56704,411,0.0051112,0.0025556),
 (44,'2026-10-28T10:07:00Z','gpt-6.1-terra',833,57216,116,0.0042738,0.0021369);`)
	require.NoError(t, err)
	const digest = `SELECT MD5(STRING_AGG(TO_JSONB(ul)::text, ',' ORDER BY created_at)) FROM usage_logs ul WHERE account_id=44`
	var beforeTerra, afterTerra string
	require.NoError(t, tx.QueryRowContext(ctx, digest).Scan(&beforeTerra))
	terra, err := repo.GetAccountWindowStatsRange(ctx, 44, start, end)
	require.NoError(t, err)
	require.Equal(t, int64(7), terra.Requests)
	require.NotNil(t, terra.APIEquivalentCost)
	require.InDelta(t, 0.0808764, *terra.APIEquivalentCost, 1e-10)
	require.Zero(t, terra.APIEquivalentUnpricedRequests)
	require.InDelta(t, 0.0808764, terra.StandardCost, 1e-10)
	require.InDelta(t, 0.0404382, terra.UserCost, 1e-10)
	require.NoError(t, tx.QueryRowContext(ctx, digest).Scan(&afterTerra))
	require.Equal(t, beforeTerra, afterTerra, "official-equivalence reads must preserve historical charges")

	// Newly arriving Terra usage is covered by the same read path, without backfill.
	_, err = tx.ExecContext(ctx, `INSERT INTO usage_logs
 (account_id,created_at,model,input_tokens,cache_read_tokens,output_tokens,total_cost,actual_cost)
 VALUES (44,'2026-10-28T10:08:00Z','gpt-6.1-terra',1000,1000,100,0.00155,0.000775)`)
	require.NoError(t, err)
	terra, err = repo.GetAccountWindowStatsRange(ctx, 44, start, end)
	require.NoError(t, err)
	require.Equal(t, int64(8), terra.Requests)
	require.NotNil(t, terra.APIEquivalentCost)
	require.InDelta(t, 0.0824264, *terra.APIEquivalentCost, 1e-10)
	require.Zero(t, terra.APIEquivalentUnpricedRequests)
	require.InDelta(t, 0.0412132, terra.UserCost, 1e-10)

	// Same recorded tokens despite different historical sales, customer rates,
	// tier, retry factor, alias and long-context rules. Only the reference
	// ignores all of those factors. Cache writes cost ordinary input once.
	_, err = tx.ExecContext(ctx, `INSERT INTO usage_logs
 (account_id,created_at,model,upstream_model,input_tokens,cache_read_tokens,cache_creation_tokens,
  cache_creation_12h_tokens,output_tokens,service_tier,total_cost,actual_cost)
 VALUES
 (45,$1,'gpt-6.3-astra',NULL,300000,100000,10000,10000,20000,'standard',1.032,.6192),
 (45,$1,'gpt-6.2-astra','openai/GPT_6.3_ASTRA-max',300000,100000,10000,10000,20000,'priority',8.256,2.064),
 (45,$1,'gpt-6.3-astra','gpt-6.3-astra-2026-12-11',300000,100000,10000,10000,20000,'fast',4.128,1.032),
 (46,$1,'gpt-6.3-astra','gpt-5.6-sol',1000000,1000000,0,0,1000000,'fast',99,55),
 (47,$1,'gpt-6.3-astra','gpt-6.3-astra-pro',1000,0,0,0,0,NULL,30,20),
 (47,$1,'gpt-6.3-astra','gpt-6.3-astra',1000,0,1,2,0,NULL,30,20)`, start)
	require.NoError(t, err)
	_, err = tx.ExecContext(ctx, `INSERT INTO usage_logs
 (account_id,created_at,model,billing_mode,input_tokens,upstream_model_mismatch,image_count,total_cost) VALUES
 (45,$1,'gpt-6.3-astra','per_request',0,NULL,0,.01),
 (45,$1,'gpt-6.3-astra','token',5000,true,0,9),
 (47,$1,'gpt-6.3-astra','per_request',0,NULL,0,.01),
 (47,$1,'gpt-6.3-astra','token',-1,NULL,0,1),
 (47,$1,'gpt-6.3-astra','token',1000,false,1,2),
 (47,$1,'gpt-image-2.5','image',0,NULL,0,2)`, start)
	require.NoError(t, err)
	astra, err := repo.GetAccountWindowStatsRange(ctx, 45, start, end)
	require.NoError(t, err)
	require.Equal(t, int64(5), astra.Requests)
	require.NotNil(t, astra.ReferenceCost)
	require.InDelta(t, 9.96, *astra.ReferenceCost, 1e-9) // 3 × (2.40 + .04 + .08 + .80)
	require.Equal(t, int64(1), astra.ReferenceExcludedRequests)
	require.Equal(t, int64(1), astra.ReferenceUnpricedRequests)
	require.InDelta(t, 22.426, astra.StandardCost, 1e-9)
	mapped, err := repo.GetAccountWindowStatsRange(ctx, 46, start, end)
	require.NoError(t, err)
	require.NotNil(t, mapped.ReferenceCost)
	require.Equal(t, 35.5, *mapped.ReferenceCost) // Current public 5.6 Sol Standard prices.
	require.NotNil(t, mapped.APIEquivalentCost)
	require.InDelta(t, 77.6, *mapped.APIEquivalentCost, 1e-9) // Existing API catalogue and surcharge unchanged.
	unpriced, err := repo.GetAccountWindowStatsRange(ctx, 47, start, end)
	require.NoError(t, err)
	require.Nil(t, unpriced.ReferenceCost)
	require.Equal(t, int64(1), unpriced.ReferenceExcludedRequests)
	require.Equal(t, int64(5), unpriced.ReferenceUnpricedRequests)
	rolling, err := repo.GetAccountWindowStats(ctx, 45, start)
	require.NoError(t, err)
	require.Nil(t, rolling.ReferenceCost)
	require.Equal(t, astra.StandardCost, rolling.StandardCost)
	require.Equal(t, astra.UserCost, rolling.UserCost)
	require.Equal(t, astra.Cost, rolling.Cost)

	// Empty future cycles are known zero, not inferred from quota utilization.
	empty, err := repo.GetAccountWindowStatsRange(ctx, 42, end.Add(time.Hour), end.Add(2*time.Hour))
	require.NoError(t, err)
	require.Zero(t, empty.StandardCost)
	require.Zero(t, empty.Requests)
	require.NotNil(t, empty.ReferenceCost)
	require.Zero(t, *empty.ReferenceCost)
}
