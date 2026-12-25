//go:build unit

package service

import (
	"context"
	"errors"
	"math"
	"testing"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/stretchr/testify/require"
)

type weeklyEstimateAccounts []Account

func (a weeklyEstimateAccounts) ListAccounts(context.Context, int, int, string, string, string, string, int64, string, string, string) ([]Account, int64, error) {
	return a, int64(len(a)), nil
}

func weeklyEstimateAccount(now time.Time, id int64, plan string, used float64) Account {
	reset := now.Add(time.Hour)
	// A short rate limit prevents scheduling but does not erase weekly capacity.
	return Account{ID: id, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true, RateLimitResetAt: &reset,
		Credentials: map[string]any{"plan_type": plan}, Extra: map[string]any{
			"codex_7d_window_minutes": 10080, "codex_7d_used_percent": used,
			"codex_7d_reset_at": reset.Format(time.RFC3339), "codex_usage_updated_at": now.Format(time.RFC3339),
		}}
}

const business5xPlan = "self_serve_business_prolite"

func TestOpenAIWeeklyQuotaBusiness5xEstimate(t *testing.T) {
	now := time.Now().UTC()
	account := func(id int64, plan string, used float64) Account { return weeklyEstimateAccount(now, id, plan, used) }
	const business5x = business5xPlan
	accounts := weeklyEstimateAccounts{account(1, business5x, 40), account(2, business5x, 100), account(3, "prolite", 40), account(4, "business", 40), account(5, business5x, 0)}
	accounts[4].Extra["quality_candy"] = map[string]any{"state": "degraded"}
	settings := &SettingService{settingRepo: &weeklyQuotaRepo{}}
	policy, err := settings.GetOpenAIWeeklyQuotaPolicy(t.Context())
	require.NoError(t, err)
	got, err := policy.Collect(t.Context(), accounts, nil, now)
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

type weeklyQuotaRepo struct {
	SettingRepository
	values map[string]string
	reads  int
	err    error
}

func (r *weeklyQuotaRepo) GetMultiple(_ context.Context, keys []string) (map[string]string, error) {
	r.reads++
	out := make(map[string]string)
	for _, key := range keys {
		if v, ok := r.values[key]; ok {
			out[key] = v
		}
	}
	return out, r.err
}

func (r *weeklyQuotaRepo) Set(_ context.Context, key, value string) error {
	if r.err != nil {
		return r.err
	}
	if r.values == nil {
		r.values = make(map[string]string)
	}
	r.values[key] = value
	return nil
}

func TestOpenAIWeeklyQuotaHotUpdate(t *testing.T) {
	repo := &weeklyQuotaRepo{}
	reader, writer := &SettingService{settingRepo: repo}, &SettingService{settingRepo: repo}
	ctx, now := t.Context(), time.Now().UTC()
	load := func() *OpenAIWeeklyQuotaPolicy {
		t.Helper()
		policy, err := reader.GetOpenAIWeeklyQuotaPolicy(ctx)
		require.NoError(t, err)
		return policy
	}
	business := weeklyEstimateAccount(now, 1, business5xPlan, 40)
	team := weeklyEstimateAccount(now, 2, "self_serve_business_usage_based", 5.5)
	first := load()
	require.NotEmpty(t, first.Version())
	require.NoError(t, writer.SetOpenAIWeeklyQuotaLimit(ctx, business5xPlan, 1999.99))
	second := load()
	require.NotEqual(t, first.Version(), second.Version())
	require.NoError(t, writer.SetOpenAIWeeklyQuotaLimit(ctx, "team", 0.01))
	third := load()
	require.NotEqual(t, second.Version(), third.Version())
	require.Equal(t, third.Version(), load().Version())
	require.Equal(t, map[string]string{openAIWeeklyQuotaLimitPrefix + business5xPlan: "1999.99", openAIWeeklyQuotaLimitPrefix + "team": "0.01"}, repo.values)
	// The original view stays pinned across a later edit and callers cannot mutate it.
	require.Equal(t, 1200.0, first.Estimate(&business, now).Remaining)
	require.Equal(t, 140.0, second.Estimate(&team, now).WeeklyLimit)
	businessView := third.Estimate(&business, now)
	require.Equal(t, &OpenAIWeeklyQuotaEstimate{Eligible: true, WeeklyLimit: 1999.99, Remaining: 1199.994, UsedPercent: 40, PolicyVersion: third.Version()}, businessView)
	teamView := third.Estimate(&team, now)
	require.Equal(t, businessView.PolicyVersion, teamView.PolicyVersion)
	require.Equal(t, 0.0095, teamView.Remaining)
	accounts := weeklyEstimateAccounts{business, team}
	got, err := third.Collect(ctx, accounts, nil, now)
	require.NoError(t, err)
	require.Equal(t, 2000.0, got.TotalWeeklyLimit)
	require.Equal(t, 1200.0035, got.TotalRemaining)
	require.Equal(t, 2, got.IncludedAccounts)
	for i := range got.Tiers {
		got.Tiers[i].WeeklyLimit = 0
	}
	again, err := third.Collect(ctx, accounts, nil, now)
	require.NoError(t, err)
	require.Equal(t, got.TotalWeeklyLimit, again.TotalWeeklyLimit)
	require.Equal(t, got.TotalRemaining, again.TotalRemaining)
	require.Equal(t, 4, repo.reads)
}

func TestOpenAIWeeklyQuotaEstimateEligibility(t *testing.T) {
	settings := &SettingService{settingRepo: &weeklyQuotaRepo{}}
	now := time.Now().UTC()
	policy, err := settings.GetOpenAIWeeklyQuotaPolicy(t.Context())
	require.NoError(t, err)
	sample := func() Account { return weeklyEstimateAccount(now, 1, business5xPlan, 50) }
	a := sample()
	a.Platform = PlatformAnthropic
	require.Nil(t, policy.Estimate(&a, now))
	a = sample()
	a.Type = AccountTypeAPIKey
	require.Nil(t, policy.Estimate(&a, now))
	require.Nil(t, policy.Estimate(nil, now))
	for name, mutate := range map[string]func(*Account){
		"inactive":         func(a *Account) { a.Schedulable = false },
		"degraded":         func(a *Account) { a.Extra["quality_candy"] = map[string]any{"state": "degraded"} },
		"unsupported":      func(a *Account) { a.Credentials["plan_type"] = "pro5x" },
		"nonweekly":        func(a *Account) { a.Extra["codex_7d_window_minutes"] = 43200 },
		"expired snapshot": func(a *Account) { a.Extra["codex_7d_reset_at"] = now.Add(-time.Minute).Format(time.RFC3339) },
		"invalid":          func(a *Account) { a.Extra["codex_7d_used_percent"] = 101 },
		"missing":          func(a *Account) { delete(a.Extra, "codex_usage_updated_at") },
	} {
		t.Run(name, func(t *testing.T) {
			a := sample()
			mutate(&a)
			estimate := policy.Estimate(&a, now)
			require.NotNil(t, estimate)
			require.Equal(t, policy.Version(), estimate.PolicyVersion)
			require.False(t, estimate.Eligible)
			require.Zero(t, estimate.Remaining)
			summary, err := policy.Collect(t.Context(), weeklyEstimateAccounts{a}, nil, now)
			require.NoError(t, err)
			require.Zero(t, summary.IncludedAccounts)
			require.Zero(t, summary.TotalWeeklyLimit)
			require.Zero(t, summary.TotalRemaining)
		})
	}
}

func TestOpenAIWeeklyQuotaSettingValidation(t *testing.T) {
	ctx := t.Context()
	repo := &weeklyQuotaRepo{}
	s := &SettingService{settingRepo: repo}
	for _, plan := range []string{"", "plus ", "PRO", "business", "unrecognized"} {
		require.True(t, infraerrors.IsBadRequest(s.SetOpenAIWeeklyQuotaLimit(ctx, plan, 1)), plan)
	}
	for _, value := range []float64{-1, 0, 0.001, 12.345, 1000000.01, math.NaN(), math.Inf(1), math.Inf(-1)} {
		require.True(t, infraerrors.IsBadRequest(s.SetOpenAIWeeklyQuotaLimit(ctx, "team", value)), "limit %v", value)
	}
	require.Empty(t, repo.values)
	require.NoError(t, s.SetOpenAIWeeklyQuotaLimit(ctx, "plus", 1_000_000))
	require.NoError(t, s.SetOpenAIWeeklyQuotaLimit(ctx, "pro", 0.29))
	_, err := s.GetOpenAIWeeklyQuotaPolicy(ctx)
	require.NoError(t, err)
	for _, raw := range []string{"", "bad", "-3", "0", "1.111", "NaN", "+Inf", "1000001"} {
		repo.values[openAIWeeklyQuotaLimitPrefix+"plus"] = raw
		policy, err := s.GetOpenAIWeeklyQuotaPolicy(ctx)
		require.Error(t, err, raw)
		require.Nil(t, policy)
	}
	repo.err = errors.New("storage unavailable")
	_, err = s.GetOpenAIWeeklyQuotaPolicy(ctx)
	require.ErrorIs(t, err, repo.err)
	require.ErrorIs(t, s.SetOpenAIWeeklyQuotaLimit(ctx, "team", 100), repo.err)
}
