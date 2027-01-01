package repository

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

type wrappedSQLPayload struct {
	Summary   usagestats.UserAnnualWrappedSummary `json:"summary"`
	Monthly   []usagestats.UserAnnualWrappedMonth `json:"monthly"`
	TopModels []usagestats.UserAnnualWrappedModel `json:"top_models"`
}

// GetUserAnnualWrapped aggregates one user's site-only annual usage in a single
// index-backed CTE query over usage_logs(user_id, created_at).
func (r *usageLogRepository) GetUserAnnualWrapped(
	ctx context.Context,
	userID int64,
	year int,
	startTime, endTime time.Time,
	tz string,
) (*usagestats.UserAnnualWrapped, error) {
	modelExpr := resolveModelDimensionExpressionWithAlias(usagestats.ModelSourceRequested, "ul")

	// Fold by day and model before reusing the rows for each breakdown. Look up
	// wallet evidence by its unique request/key pair only for balance charges.
	// Refunds and releases are separate ledger events, not negative requests.
	query := fmt.Sprintf(`
WITH base AS (
	SELECT
		(ul.created_at AT TIME ZONE $4)::date AS local_day,
		%s AS display_model,
		COUNT(*) AS requests,
		SUM(ul.input_tokens) AS input_tokens,
		SUM(ul.output_tokens) AS output_tokens,
		SUM(ul.cache_creation_tokens) AS cache_creation_tokens,
		SUM(ul.cache_read_tokens) AS cache_read_tokens,
		SUM(ul.total_cost) AS total_cost,
		SUM(ul.actual_cost) AS actual_cost,
		SUM(ul.actual_cost) FILTER (WHERE ul.billing_type = %d) AS subscription_cost,
		SUM((SELECT q.wallet_debit FROM usage_billing_quotes q
			 WHERE q.request_id = ul.request_id AND q.api_key_id = ul.api_key_id
			   AND q.debited_user_id = $1 AND q.debited_team_id IS NULL AND q.wallet_debit > 0))
			 FILTER (WHERE ul.billing_type = %d AND ul.actual_cost > 0) AS wallet_debit,
		SUM(ul.image_count) AS image_count,
		SUM(ul.video_count) AS video_count,
		MIN(ul.created_at) AS created_at
	FROM usage_logs ul
	WHERE ul.user_id = $1
	  AND ul.created_at >= $2
	  AND ul.created_at <  $3
	  AND (ul.actual_cost > 0 OR ul.total_cost > 0 OR ul.input_tokens > 0 OR ul.output_tokens > 0
	       OR ul.cache_creation_tokens > 0 OR ul.cache_read_tokens > 0 OR ul.image_count > 0
	       OR ul.video_count > 0 OR ul.image_input_tokens > 0 OR ul.image_output_tokens > 0)
	GROUP BY local_day, display_model
),
buckets AS (
	SELECT *, EXTRACT(MONTH FROM local_day)::int AS local_month,
		input_tokens + output_tokens + cache_creation_tokens + cache_read_tokens AS row_tokens
	FROM base
),
daily AS (
	SELECT
		local_day,
		SUM(row_tokens) AS day_tokens,
		local_day - (ROW_NUMBER() OVER (ORDER BY local_day))::int AS streak_grp
	FROM buckets
	GROUP BY local_day
),
streaks AS (
	SELECT COALESCE(MAX(cnt), 0)::int AS longest_streak
	FROM (SELECT COUNT(*) AS cnt FROM daily GROUP BY streak_grp) s
),
peak_d AS (
	SELECT local_day, day_tokens
	FROM daily
	ORDER BY day_tokens DESC, local_day DESC
	LIMIT 1
),
monthly_models AS (
	SELECT
		local_month,
		display_model,
		ROW_NUMBER() OVER (PARTITION BY local_month ORDER BY SUM(row_tokens) DESC, SUM(requests) DESC, display_model ASC) AS rn
	FROM buckets
	GROUP BY local_month, display_model
),
monthly_agg AS (
	SELECT
		m.month,
		COALESCE(SUM(b.row_tokens), 0)::bigint AS tokens,
		COALESCE(SUM(b.requests), 0)::bigint AS requests,
		COALESCE(SUM(b.total_cost), 0) AS total_cost,
		COALESCE(SUM(b.actual_cost), 0) AS actual_cost,
		COALESCE(mm.display_model, '') AS top_model
	FROM generate_series(1, 12) AS m(month)
	LEFT JOIN buckets b ON b.local_month = m.month
	LEFT JOIN monthly_models mm ON mm.local_month = m.month AND mm.rn = 1
	GROUP BY m.month, mm.display_model
	ORDER BY m.month
),
top_m AS (
	SELECT
		display_model AS model,
		SUM(row_tokens)::bigint AS tokens,
		SUM(requests)::bigint AS requests,
		COALESCE(SUM(total_cost), 0) AS total_cost,
		COALESCE(SUM(actual_cost), 0) AS actual_cost
	FROM buckets
	GROUP BY display_model
	ORDER BY tokens DESC, requests DESC, display_model ASC
	LIMIT 5
)
SELECT jsonb_build_object(
	'summary', (
		SELECT jsonb_build_object(
			'total_tokens', COALESCE(SUM(row_tokens), 0)::bigint,
			'input_tokens', COALESCE(SUM(input_tokens), 0)::bigint,
			'cache_read_tokens', COALESCE(SUM(cache_read_tokens), 0)::bigint,
			'cache_creation_tokens', COALESCE(SUM(cache_creation_tokens), 0)::bigint,
			'output_tokens', COALESCE(SUM(output_tokens), 0)::bigint,
			'requests', COALESCE(SUM(requests), 0)::bigint,
			'active_days', (SELECT COUNT(*)::int FROM daily),
			'longest_streak', (SELECT longest_streak FROM streaks),
			'total_cost', COALESCE(SUM(total_cost), 0),
			'actual_cost', COALESCE(SUM(actual_cost), 0),
			'wallet_debit', COALESCE(SUM(wallet_debit), 0),
			'subscription_cost', COALESCE(SUM(subscription_cost), 0),
			'image_count', COALESCE(SUM(image_count), 0)::bigint,
			'video_count', COALESCE(SUM(video_count), 0)::bigint,
			'first_request_at', CASE WHEN MIN(created_at) IS NOT NULL THEN to_char(MIN(created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') ELSE NULL END,
			'peak_day', (SELECT to_char(local_day, 'YYYY-MM-DD') FROM peak_d),
			'peak_day_tokens', COALESCE((SELECT day_tokens::bigint FROM peak_d), 0)
		)
		FROM buckets
	),
	'monthly', COALESCE((SELECT jsonb_agg(monthly_agg ORDER BY month) FROM monthly_agg), '[]'::jsonb),
	'top_models', COALESCE((SELECT jsonb_agg(top_m ORDER BY tokens DESC, requests DESC, model) FROM top_m), '[]'::jsonb)
)::text
`, modelExpr, service.BillingTypeSubscription, service.BillingTypeBalance)

	rows, err := r.sql.QueryContext(ctx, query, userID, startTime, endTime, tz)
	if err != nil {
		return nil, err
	}
	defer func() {
		_ = rows.Close()
	}()

	var raw string
	if rows.Next() {
		if err := rows.Scan(&raw); err != nil {
			return nil, err
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if raw == "" {
		raw = `{"summary":{},"monthly":[],"top_models":[]}`
	}

	var payload wrappedSQLPayload
	if err := json.Unmarshal([]byte(raw), &payload); err != nil {
		return nil, fmt.Errorf("unmarshal user annual wrapped payload: %w", err)
	}

	return finalizeUserAnnualWrapped(year, tz, payload), nil
}

func finalizeUserAnnualWrapped(year int, tz string, payload wrappedSQLPayload) *usagestats.UserAnnualWrapped {
	sum := payload.Summary
	totalInput := sum.InputTokens + sum.CacheCreationTokens + sum.CacheReadTokens
	if totalInput > 0 {
		sum.CacheHitRate = math.Round(float64(sum.CacheReadTokens)/float64(totalInput)*1000) / 10
	}

	months := make([]usagestats.UserAnnualWrappedMonth, 12)
	for i := 0; i < 12; i++ {
		months[i].Month = i + 1
	}
	var peakMonth int
	var peakMonthTokens int64
	for _, m := range payload.Monthly {
		if m.Month < 1 || m.Month > 12 {
			continue
		}
		months[m.Month-1] = m
		if m.Tokens > peakMonthTokens {
			peakMonthTokens = m.Tokens
			peakMonth = m.Month
		}
	}
	sum.PeakMonth = peakMonth

	topModels := payload.TopModels
	if topModels == nil {
		topModels = []usagestats.UserAnnualWrappedModel{}
	}
	for i := range topModels {
		if sum.TotalTokens > 0 {
			topModels[i].Share = math.Round(float64(topModels[i].Tokens)/float64(sum.TotalTokens)*1000) / 10
		}
	}

	return &usagestats.UserAnnualWrapped{
		Scope:       "site_only",
		Year:        year,
		Timezone:    tz,
		GeneratedAt: time.Now().UTC(),
		Summary:     sum,
		Monthly:     months,
		TopModels:   topModels,
	}
}
