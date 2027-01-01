//go:build unit

package repository

import (
	"context"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/stretchr/testify/require"
)

func TestGetUserAnnualWrapped_ComputesRatesPeakAndMonths(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer db.Close()

	repo := newUsageLogRepositoryWithSQL(nil, db)
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	end := time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)

	payload := `{
	  "summary": {
	    "total_tokens": 1000000,
	    "input_tokens": 100000,
	    "cache_read_tokens": 800000,
	    "cache_creation_tokens": 50000,
	    "output_tokens": 50000,
	    "requests": 42,
	    "active_days": 12,
	    "longest_streak": 5,
	    "total_cost": 18.5,
	    "actual_cost": 7.4,
	    "image_count": 3,
	    "video_count": 0,
	    "first_request_at": "2026-03-04T08:00:00Z",
	    "peak_day": "2026-12-19",
	    "peak_day_tokens": 250000
	  },
	  "monthly": [
	    {"month": 3, "tokens": 300000, "requests": 12, "total_cost": 5.5, "actual_cost": 2.2, "top_model": "claude-opus-4.6"},
	    {"month": 12, "tokens": 700000, "requests": 30, "total_cost": 13.0, "actual_cost": 5.2, "top_model": "gpt-6.3-astra"}
	  ],
	  "top_models": [
	    {"model": "gpt-6.3-astra", "tokens": 700000, "requests": 30, "total_cost": 13.0, "actual_cost": 5.2},
	    {"model": "claude-opus-4.6", "tokens": 300000, "requests": 12, "total_cost": 5.5, "actual_cost": 2.2}
	  ]
	}`

	mock.ExpectQuery(`(?s)WITH base AS.*FROM usage_logs ul.*WHERE ul\.user_id = \$1`).
		WithArgs(int64(77), start, end, "Asia/Shanghai").
		WillReturnRows(sqlmock.NewRows([]string{"jsonb_build_object"}).AddRow(payload))

	got, err := repo.GetUserAnnualWrapped(context.Background(), 77, 2026, start, end, "Asia/Shanghai")
	require.NoError(t, err)
	require.Equal(t, "site_only", got.Scope)
	require.Equal(t, 2026, got.Year)
	require.Equal(t, "Asia/Shanghai", got.Timezone)
	require.Equal(t, 84.2, got.Summary.CacheHitRate)
	require.Equal(t, 12, got.Summary.PeakMonth)
	require.Len(t, got.Monthly, 12)
	require.Equal(t, int64(0), got.Monthly[0].Tokens)
	require.Equal(t, int64(300000), got.Monthly[2].Tokens)
	require.Equal(t, int64(700000), got.Monthly[11].Tokens)
	require.Len(t, got.TopModels, 2)
	require.Equal(t, 70.0, got.TopModels[0].Share)
	require.Equal(t, 30.0, got.TopModels[1].Share)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestGetUserAnnualWrapped_EmptyYearReturnsTwelveZeroMonths(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer db.Close()

	repo := newUsageLogRepositoryWithSQL(nil, db)
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	end := time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)

	mock.ExpectQuery(`(?s)WITH base AS.*FROM usage_logs ul`).
		WithArgs(int64(99), start, end, "UTC").
		WillReturnRows(sqlmock.NewRows([]string{"jsonb_build_object"}).AddRow(`{"summary":{},"monthly":[],"top_models":[]}`))

	got, err := repo.GetUserAnnualWrapped(context.Background(), 99, 2026, start, end, "UTC")
	require.NoError(t, err)
	require.Zero(t, got.Summary.Requests)
	require.Zero(t, got.Summary.PeakMonth)
	require.Zero(t, got.Summary.CacheHitRate)
	require.Len(t, got.Monthly, 12)
	require.Empty(t, got.TopModels)
	require.NoError(t, mock.ExpectationsWereMet())
}
