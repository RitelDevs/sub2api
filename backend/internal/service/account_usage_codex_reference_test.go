package service

import (
	"context"
	"encoding/json"
	"maps"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/stretchr/testify/require"
)

func codexLongOnlyFixture(observed time.Time, minutes int) map[string]any {
	zero := 0
	none, used := 0.0, 40.0
	seconds := minutes*60 - 3600
	return buildCodexUsageExtraUpdates(&OpenAICodexUsageSnapshot{
		PrimaryWindowMinutes: &minutes, PrimaryUsedPercent: &used, PrimaryResetAfterSeconds: &seconds,
		SecondaryWindowMinutes: &zero, SecondaryUsedPercent: &none, SecondaryResetAfterSeconds: &zero,
	}, observed)
}

func TestCodexLongWindowOnlyRequiresExplicitPlaceholder(t *testing.T) {
	now := time.Date(2026, 12, 23, 14, 18, 22, 345678901, time.UTC)
	for _, tc := range []struct {
		name     string
		minutes  int
		override map[string]any
		hide     bool
	}{
		{"weekly", 10080, nil, true},
		{"daily", 1440, nil, true},
		{"monthly", 43200, nil, true},
		{"numeric strings", 10080, map[string]any{"codex_5h_used_percent": "0.00", "codex_5h_window_minutes": "0"}, true},
		{"real idle short window", 10080, map[string]any{"codex_5h_window_minutes": 300, "codex_secondary_window_minutes": 300}, false},
		{"missing duration", 10080, map[string]any{"codex_5h_window_minutes": nil}, false},
		{"invalid duration", 10080, map[string]any{"codex_5h_window_minutes": "bogus"}, false},
		{"invalid long duration", 10080, map[string]any{"codex_7d_window_minutes": 1440.5}, false},
		{"unobserved long limit", 10080, map[string]any{"codex_7d_used_percent": nil}, false},
		{"invalid counter", 10080, map[string]any{"codex_5h_used_percent": "bogus"}, false},
		{"zeroed by expired reset only", 10080, map[string]any{"codex_5h_used_percent": 28}, false},
		{"real countdown", 10080, map[string]any{"codex_5h_reset_after_seconds": 99}, false},
		{"missing reset", 10080, map[string]any{"codex_5h_reset_at": nil}, false},
		{"mismatched observation", 10080, map[string]any{"codex_usage_updated_at": now.Add(-time.Minute).Format(time.RFC3339)}, false},
		{"conflicting raw window", 10080, map[string]any{"codex_primary_window_minutes": 300}, false},
		{"expired long window", 10080, map[string]any{"codex_7d_reset_at": now.Format(time.RFC3339)}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			extra := codexLongOnlyFixture(now, tc.minutes)
			for key, value := range tc.override {
				if value == nil {
					delete(extra, key)
				} else {
					extra[key] = value
				}
			}
			before := maps.Clone(extra)
			info := &UsageInfo{}
			applyExtraToUsage(info, extra, now.Add(time.Minute))
			require.Equal(t, tc.hide, info.LongWindowOnly)
			if tc.hide {
				require.Equal(t, tc.minutes, info.SevenDay.WindowMinutes)
				require.NotNil(t, info.FiveHour, "presentation must not affect refresh decisions")
			}
			require.Equal(t, before, extra)
		})
	}
}

type codexReferenceWindowRepo struct {
	UsageLogRepository
	calls  int
	result usagestats.AccountStats
}

func (r *codexReferenceWindowRepo) GetAccountWindowStatsRange(context.Context, int64, time.Time, time.Time) (*usagestats.AccountStats, error) {
	r.calls++
	return &r.result, nil
}

func TestCodexWindowReferenceSingleAndBatch(t *testing.T) {
	extra := codexLongOnlyFixture(time.Now().UTC().Add(-time.Minute), 10080)
	account := Account{ID: 42, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Extra: extra}
	price := 898.40
	repo := &codexReferenceWindowRepo{result: usagestats.AccountStats{
		Requests: 7, StandardCost: 1132.15, UserCost: 395.93, ReferenceCost: &price, ReferenceUnpricedRequests: 3, ReferenceExcludedRequests: 2,
	}}
	svc := &AccountUsageService{accountRepo: &stubOpenAIAccountRepo{accounts: []Account{account}}, usageLogRepo: repo, cache: NewUsageCache()}
	single, err := svc.GetUsage(t.Context(), account.ID)
	require.NoError(t, err)
	batch, failed, err := svc.GetUsageBatch(t.Context(), []int64{account.ID}, false)
	require.NoError(t, err)
	require.Empty(t, failed)
	for _, usage := range []*UsageInfo{single, batch[account.ID]} {
		body, err := json.Marshal(usage)
		require.NoError(t, err)
		var wire map[string]any
		require.NoError(t, json.Unmarshal(body, &wire))
		require.Equal(t, true, wire["long_window_only"])
		week := wire["seven_day"].(map[string]any)
		require.Equal(t, 10080.0, week["window_minutes"])
		stats := week["window_stats"].(map[string]any)
		require.Equal(t, 1132.15, stats["standard_cost"])
		require.Equal(t, 395.93, stats["user_cost"])
		require.Equal(t, 898.4, stats["reference_cost"])
		require.Equal(t, 3.0, stats["reference_unpriced_requests"])
		require.Equal(t, 2.0, stats["reference_excluded_requests"])
	}
	require.Equal(t, 1, repo.calls, "no placeholder query, same interval reuses cached stats")
}

func TestCodexWindowReferenceNullAndKnownZero(t *testing.T) {
	now := time.Now().UTC().Add(-time.Minute)
	extra := codexLongOnlyFixture(now, 10080)
	extra["codex_5h_window_minutes"] = 300
	extra["codex_secondary_window_minutes"] = 300
	extra["codex_5h_reset_after_seconds"] = 3600
	extra["codex_5h_reset_at"] = now.Add(time.Hour).Format(time.RFC3339)
	account := &Account{ID: 42, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Extra: extra}
	zero := 0.0
	for _, price := range []*float64{nil, &zero} {
		repo := &codexReferenceWindowRepo{result: usagestats.AccountStats{ReferenceCost: price}}
		svc := &AccountUsageService{usageLogRepo: repo}
		usage, err := svc.GetUsageForAccount(t.Context(), account)
		require.NoError(t, err)
		require.False(t, usage.LongWindowOnly)
		require.Equal(t, 300, usage.FiveHour.WindowMinutes)
		require.Equal(t, 2, repo.calls)
		b, err := json.Marshal(usage.FiveHour.WindowStats)
		require.NoError(t, err)
		if price == nil {
			require.Contains(t, string(b), `"reference_cost":null`)
		} else {
			require.Contains(t, string(b), `"reference_cost":0`)
		}
		// Neither today stats nor another platform may inherit OpenAI semantics.
		b, err = json.Marshal(windowStatsFromAccountStats(&repo.result))
		require.NoError(t, err)
		require.NotContains(t, string(b), `"reference_cost"`)
	}
}
