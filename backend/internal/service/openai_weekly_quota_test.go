//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type weeklyEstimateAccounts []Account

func (a weeklyEstimateAccounts) ListAccounts(context.Context, int, int, string, string, string, string, int64, string, string, string) ([]Account, int64, error) {
	return a, int64(len(a)), nil
}

func TestOpenAIWeeklyQuotaBusiness5xEstimate(t *testing.T) {
	now := time.Now().UTC()
	reset := now.Add(time.Hour)
	account := func(id int64, plan string, used float64) Account {
		// A short rate limit prevents scheduling but does not erase weekly capacity.
		return Account{ID: id, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true, RateLimitResetAt: &reset,
			Credentials: map[string]any{"plan_type": plan}, Extra: map[string]any{
				"codex_7d_window_minutes": 10080, "codex_7d_used_percent": used,
				"codex_7d_reset_at": reset.Format(time.RFC3339), "codex_usage_updated_at": now.Format(time.RFC3339),
			}}
	}
	const business5x = "self_serve_business_prolite"
	accounts := weeklyEstimateAccounts{account(1, business5x, 40), account(2, business5x, 100), account(3, "prolite", 40), account(4, "business", 40), account(5, business5x, 0)}
	accounts[4].Extra["quality_candy"] = map[string]any{"state": "degraded"}
	got, err := CollectOpenAIWeeklyQuota(t.Context(), accounts, nil, now)
	require.NoError(t, err)
	byPlan := map[string]OpenAIWeeklyQuotaTier{}
	for _, tier := range got.Tiers {
		byPlan[tier.Plan] = tier
	}
	require.Equal(t, 2000.0, byPlan[business5x].WeeklyLimit)
	require.Equal(t, 2, byPlan[business5x].AccountCount)
	require.Equal(t, 1200.0, byPlan[business5x].Remaining)
	require.Equal(t, 700.0, byPlan["prolite"].WeeklyLimit)
	require.Equal(t, 420.0, byPlan["prolite"].Remaining)
	require.Equal(t, 140.0, byPlan["team"].WeeklyLimit)
	require.Equal(t, 84.0, byPlan["team"].Remaining)
	require.Equal(t, 1, got.Excluded.Degraded)
	require.Equal(t, 4, got.IncludedAccounts)
	require.Equal(t, 4840.0, got.TotalWeeklyLimit)
	require.Equal(t, 1704.0, got.TotalRemaining)
}
