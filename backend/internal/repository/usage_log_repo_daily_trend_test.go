package repository

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

func TestPersonalTrendBoundedDailyScans(t *testing.T) {
	const zone = "America/New_York"
	ctx := timezone.WithUserDay(context.Background(), zone)
	for _, tc := range []struct {
		name, from, first, second, to string
	}{
		{"spring", "2026-03-07T23:15:00-05:00", "2026-03-08T00:00:00-05:00", "2026-03-09T00:00:00-04:00", "2026-03-09T01:00:00-04:00"},
		{"fall", "2026-10-31T23:15:00-04:00", "2026-11-01T00:00:00-04:00", "2026-11-02T00:00:00-05:00", "2026-11-02T01:00:00-05:00"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var bounds []time.Time
			for _, raw := range []string{tc.from, tc.first, tc.second, tc.to} {
				at, err := time.Parse(time.RFC3339, raw)
				require.NoError(t, err)
				bounds = append(bounds, at.UTC())
			}
			db, mock := newSQLMock(t)
			repo := newUsageLogRepositoryWithSQL(nil, db)
			filters := usagestats.UsageLogFilters{UserID: 42, APIKeyID: 15, Model: "test-model", ModelFilterSource: usagestats.ModelSourceRequested}
			mock.ExpectQuery(`(?s)CROSS JOIN LATERAL.*FROM usage_logs.*created_at >= bucket.start_at AND created_at < bucket.end_at.*user_id = \$4.*api_key_id = \$5.*requested_model.* = \$6.*HAVING COUNT\(\*\) > 0.*ORDER BY bucket.start_at`).
				WithArgs(pq.Array(bounds[:3]), pq.Array(bounds[1:]), zone, int64(42), int64(15), "test-model").
				WillReturnRows(sqlmock.NewRows([]string{"date", "requests", "input", "output", "creation", "read", "tokens", "cost", "actual"}).
					AddRow(tc.first[:10], 21, 5, 8, 99, 12, 124, 2.45, 0.0123456789))
			points, err := repo.GetUsageTrendWithUsageFilters(ctx, bounds[0], bounds[3], "day", filters)
			require.NoError(t, err)
			require.Len(t, points, 1)
			require.Equal(t, tc.first[:10], points[0].Date)
			require.Equal(t, 0.0123456789, points[0].ActualCost)
			require.NoError(t, mock.ExpectationsWereMet())
		})
	}
}

func TestPersonalTrendDailyQueryError(t *testing.T) {
	db, mock := newSQLMock(t)
	repo := newUsageLogRepositoryWithSQL(nil, db)
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	queryErr := errors.New("query canceled")
	mock.ExpectQuery(`CROSS JOIN LATERAL`).WillReturnError(queryErr)
	points, err := repo.GetUsageTrendWithUsageFilters(context.Background(), start, start.AddDate(0, 0, 90), "day", UsageLogFilters{UserID: 42})
	require.ErrorIs(t, err, queryErr)
	require.Nil(t, points)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestPersonalTrendDailyPostgres(t *testing.T) {
	dsn := os.Getenv("SUB2API_TEST_USAGE_FILTERS_DSN")
	if dsn == "" {
		t.Skip("isolated local PostgreSQL DSN required")
	}
	db, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	defer db.Close()
	db.SetMaxOpenConns(1)
	ctx := timezone.WithUserDay(context.Background(), "America/New_York")
	_, err = db.ExecContext(ctx, `CREATE TEMP TABLE usage_logs (
		user_id bigint, api_key_id bigint, created_at timestamptz, input_tokens integer DEFAULT 10,
		output_tokens integer DEFAULT 20, cache_creation_tokens integer DEFAULT 30, cache_read_tokens integer DEFAULT 40,
		total_cost numeric DEFAULT 4, actual_cost numeric, duration_ms integer);
		INSERT INTO usage_logs(user_id,api_key_id,created_at,actual_cost) VALUES
		(1,2,'2026-11-01T03:59:59.999999Z',999),
		(1,2,'2026-11-01T04:00:00Z',0),
		(1,2,'2026-11-01T05:25:00Z',0.0000000001),
		(1,2,'2026-11-01T06:25:00Z',0.0000000002),
		(1,2,'2026-11-02T04:59:59.999999Z',1),
		(1,2,'2026-11-02T05:00:00Z',999),
		(8,2,'2026-11-01T06:25:00Z',999);`)
	require.NoError(t, err)
	repo := newUsageLogRepositoryWithSQL(nil, db)
	start := time.Date(2026, 11, 1, 4, 0, 0, 0, time.UTC)
	end := start.Add(25 * time.Hour)
	filters := UsageLogFilters{UserID: 1, APIKeyID: 2}
	points, err := repo.GetUsageTrendWithUsageFilters(ctx, start, end, "day", filters)
	require.NoError(t, err)
	require.Equal(t, []TrendDataPoint{{Date: "2026-11-01", Requests: 4, InputTokens: 40, OutputTokens: 80, CacheCreationTokens: 120, CacheReadTokens: 160, TotalTokens: 400, Cost: 16, ActualCost: 1.0000000003}}, points)
	_, err = db.ExecContext(ctx, `INSERT INTO usage_logs(user_id,api_key_id,created_at,actual_cost,cache_creation_tokens,cache_read_tokens)
		VALUES (1,3,'2026-11-01T06:00:00Z',2,2000000000,2000000000)`)
	require.NoError(t, err)
	filtered, err := repo.GetUsageTrendWithUsageFilters(ctx, start, end, "day", filters)
	require.NoError(t, err)
	require.Equal(t, points, filtered, "a different key must not change the filtered trend")
	points, err = repo.GetUsageTrendWithUsageFilters(ctx, start, end, "day", UsageLogFilters{UserID: 1})
	require.NoError(t, err)
	require.Len(t, points, 1)
	stats, err := repo.GetUserStatsAggregated(ctx, 1, start, end)
	require.NoError(t, err)
	require.EqualValues(t, 5, stats.TotalRequests)
	require.Equal(t, int64(4000000430), stats.TotalTokens)
	require.Equal(t, 3.0000000003, stats.TotalActualCost)
	require.Equal(t, stats.TotalTokens, points[0].TotalTokens)
	require.Equal(t, stats.TotalActualCost, points[0].ActualCost)
	missing, err := repo.GetUsageTrendWithUsageFilters(ctx, start, end, "day", UsageLogFilters{UserID: 9})
	require.NoError(t, err)
	require.Empty(t, missing)
	empty, err := repo.GetUserStatsAggregated(ctx, 9, start, end)
	require.NoError(t, err)
	require.Zero(t, empty.TotalRequests)
	require.Zero(t, empty.TotalTokens)
	require.Zero(t, empty.TotalActualCost)
}
