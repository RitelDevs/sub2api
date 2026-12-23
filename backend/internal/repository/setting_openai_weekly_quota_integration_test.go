//go:build integration

package repository

import (
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestWeeklyQuotaSettingsHotReloadAcrossInstances(t *testing.T) {
	ctx := t.Context()
	// The writer commits real upserts. Keep both connections in a private migrated database.
	_, client := newImageUpgradeDatabase(t, ctx)
	writer := service.NewSettingService(NewSettingRepository(client), nil)
	tx, err := client.Tx(ctx)
	require.NoError(t, err)
	defer tx.Rollback()
	reader := service.NewSettingService(NewSettingRepository(tx.Client()), nil)
	load := func() *service.OpenAIWeeklyQuotaPolicy {
		t.Helper()
		policy, err := reader.GetOpenAIWeeklyQuotaPolicy(ctx)
		require.NoError(t, err)
		return policy
	}
	const plan = "self_serve_business_prolite"
	now := time.Now().UTC()
	account := &service.Account{
		Platform: service.PlatformOpenAI, Type: service.AccountTypeOAuth, Status: service.StatusActive, Schedulable: true,
		Credentials: map[string]any{"plan_type": plan},
		Extra: map[string]any{
			"codex_7d_window_minutes": 10080, "codex_7d_used_percent": 40,
			"codex_usage_updated_at": now.Format(time.RFC3339), "codex_7d_reset_at": now.Add(time.Hour).Format(time.RFC3339),
		},
	}
	original := load().Estimate(account, now)
	require.True(t, original.Eligible)
	require.Positive(t, original.WeeklyLimit)
	require.InDelta(t, original.WeeklyLimit*0.6, original.Remaining, 0.00001)

	require.NoError(t, writer.SetOpenAIWeeklyQuotaLimit(ctx, "prolite", 730.55))
	before := load()
	require.Equal(t, original.WeeklyLimit, before.Estimate(account, now).WeeklyLimit)
	for _, tc := range []struct{ limit, remaining float64 }{{2025.25, 1215.15}, {2345.67, 1407.402}} {
		require.NoError(t, writer.SetOpenAIWeeklyQuotaLimit(ctx, plan, tc.limit))
		current := load()
		got := current.Estimate(account, now)
		require.NotEqual(t, before.Version(), got.PolicyVersion)
		require.Equal(t, tc.limit, got.WeeklyLimit)
		require.Equal(t, tc.remaining, got.Remaining)
		want := before.Tiers()
		for i := range want {
			if want[i].Plan == plan {
				want[i].WeeklyLimit = tc.limit
			}
		}
		require.Equal(t, want, current.Tiers(), "editing one plan must preserve the others")
		before = current
	}
}
