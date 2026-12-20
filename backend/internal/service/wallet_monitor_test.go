package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestWalletMonitorPolicyCompatibility(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	probe, _, transport := newWalletRunner(test, &now, map[int64]WalletMonitorEnrollment{17: {Role: "cold"}})
	ctx := context.Background()
	require.NoError(test, probe.UpdateSettings(ctx, &UpstreamBillingProbeSettings{Enabled: true, IntervalMinutes: 70}))
	settings, err := probe.GetSettings(ctx)
	require.NoError(test, err)
	require.Equal(test, 70, settings.IntervalMinutes)
	require.True(test, settings.WalletMonitor.Enabled)
	require.Equal(test, "cold", settings.WalletMonitor.Accounts[17].Role)
	for _, enrollment := range []WalletMonitorEnrollment{{Role: "not-yet-defined"}, {VerifiedWallet: "unsafe tag"}, {AccountRevision: "stale"}, {VerifiedWallet: "shared"}} {
		settings.WalletMonitor.Accounts[17] = enrollment
		require.Error(test, probe.UpdateSettings(ctx, settings))
	}
	settings.WalletMonitor = &WalletMonitorPolicy{}
	require.NoError(test, probe.UpdateSettings(ctx, settings))
	require.NoError(test, probe.RunDue(ctx))
	require.Empty(test, transport.paths)
}

func TestWalletMonitorBusinessScope(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	account := walletRunnerAccount(101, now)
	policy := &WalletMonitorPolicy{Enabled: true, Accounts: map[int64]WalletMonitorEnrollment{}}
	require.Equal(test, walletNormal, walletBusinessInterval(account, policy, now))
	account.Schedulable = false
	require.Zero(test, walletBusinessInterval(account, policy, now))
	policy.ActiveSince = now.Add(-time.Hour)
	account.LastUsedAt = probeTimePtr(policy.ActiveSince)
	require.Equal(test, walletNormal, walletBusinessInterval(account, policy, now))
	account.LastUsedAt = probeTimePtr(now.Add(time.Second))
	require.Zero(test, walletBusinessInterval(account, policy, now))
	account.RateLimitResetAt = probeTimePtr(now.Add(time.Hour))
	require.Equal(test, walletNormal, walletBusinessInterval(account, policy, now))
	for _, role := range []string{"disabled", "retired"} {
		policy.Accounts[101] = WalletMonitorEnrollment{Role: role}
		require.Zero(test, walletBusinessInterval(account, policy, now))
	}
	policy.Accounts[101] = WalletMonitorEnrollment{Role: "cold"}
	require.Equal(test, walletCold, walletBusinessInterval(account, policy, now))
	account.Status = StatusError
	account.ErrorMessage = "manual"
	require.Zero(test, walletBusinessInterval(account, policy, now))
	account.Status, account.ErrorMessage, account.Schedulable = StatusActive, "", true
	pin := WalletMonitorEnrollment{VerifiedWallet: "fixture", AccountRevision: NewAPIAccountFingerprint(account)}
	require.NotEmpty(test, walletMonitorScope(account, pin, nil))
	account.Extra[UpstreamBillingProviderExtraKey] = "another"
	require.Empty(test, walletMonitorScope(account, pin, nil))
	delete(account.Extra, UpstreamBillingProviderExtraKey)
	account.Extra[UpstreamBillingUserIDExtraKey] = 2
	require.Empty(test, walletMonitorScope(account, pin, nil))
	delete(account.Extra, UpstreamBillingUserIDExtraKey)
	account.Credentials["base_url"] = "https://changed.invalid/v1"
	require.Empty(test, walletMonitorScope(account, pin, nil))
}

func walletSampleAt(now time.Time, unit string, amount float64) *UpstreamBalanceSnapshot {
	return &UpstreamBalanceSnapshot{Status: UpstreamBillingProbeStatusOK, LastAttemptAt: now, ReceivedAt: &now, HTTPStatus: 200,
		Data: map[string]any{"mode": "unrestricted", "is_valid": true, "remaining": amount, "wallet_balance": amount, "unit": unit}}
}

func TestWalletMonitorIndependentEvidence(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	for _, invalid := range []string{"stale", "non200", "unknown_status", "conflict", "unit", "future", "old", "source", "quota"} {
		test.Run(invalid, func(test *testing.T) {
			plan := &walletMonitorPlan{base: walletCold}
			plan.observe(walletSampleAt(now, "USD", 20), time.Time{}, now, now)
			require.True(test, plan.Balance.MonitorAttemptAt.Equal(now))
			require.Equal(test, now.Add(walletCold), plan.dueAt())
			started := now.Add(walletCold)
			balance := walletSampleAt(started, "USD", 0)
			switch invalid {
			case "stale":
				balance.FreshUntil = &started
			case "unknown_status":
				balance.HTTPStatus = 0
			case "non200":
				balance.HTTPStatus = 403
			case "conflict":
				balance.Data["wallet_balance"] = 100
			case "unit":
				balance.Data["unit"] = "points"
			case "future":
				balance.ReceivedAt = probeTimePtr(started.Add(time.Second))
			case "old":
				balance.LastAttemptAt = now
			case "source":
				balance.Data["source"] = "unknown"
			case "quota":
				balance.Data["quota_limit"] = 30
			}
			plan.observe(balance, time.Time{}, started, started)
			require.False(test, plan.State.Depleted)
			require.False(test, plan.State.Risk.Valid)
			require.Nil(test, plan.Event)
			require.Nil(test, plan.Balance.MonitorAttemptAt)
			require.False(test, plan.ConfirmedWalletEmpty(started))
		})
	}
}

func TestWalletMonitorColdDepletedAndBackoff(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	plan := &walletMonitorPlan{base: walletCold}
	plan.observe(walletSampleAt(now, "USD", 10), time.Time{}, now, now)
	require.Equal(test, now.Add(walletFast), plan.dueAt())
	require.Equal(test, "warning", plan.Event.Stage)
	require.False(test, plan.State.Depleted)
	for _, level := range []float64{3, 0} {
		now = plan.dueAt()
		plan.observe(walletSampleAt(now, "USD", level), time.Time{}, now, now)
		require.Equal(test, now.Add(walletFast), plan.dueAt())
		require.Equal(test, level == 0, plan.State.Depleted)
	}
	for _, delay := range []time.Duration{walletFast, 2 * walletFast, 4 * walletFast} {
		now = plan.dueAt()
		plan.observe(walletMonitorFailure(now, 0, "timeout"), time.Time{}, now, now)
		require.Equal(test, now.Add(delay), plan.dueAt())
		require.True(test, plan.State.Depleted)
		require.False(test, plan.State.Risk.Valid)
		require.Nil(test, plan.Event)
	}
	now = plan.dueAt()
	plan.observe(walletSampleAt(now, "USD", 15), time.Time{}, now, now)
	require.Equal(test, now.Add(walletCold), plan.dueAt())
	require.Equal(test, "recovered", plan.Event.Stage)
	plan.pending = true
	require.Equal(test, now.Add(walletFast), plan.dueAt())
}

func TestWalletMonitorTokenLimitedAfterWalletSuccess(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	probe, account, transport := walletCollectorFixture(now)
	account.Status, account.ErrorMessage = StatusError, UpstreamBalanceExhaustedError
	binding := walletCollectorBinding(account)
	ctx := withWalletMonitorBinding(withWalletMonitorRun(context.Background()), binding)
	transport.routes["/relay/api/token/"] = walletCollectorResponse{status: 429, retryAfter: "3600"}
	plan := &walletMonitorPlan{base: walletNormal, pending: true}
	plan.Representative, plan.Accounts = account, []*Account{account}
	plan.Bindings = map[int64]*NewAPIAccountBinding{account.ID: binding}
	balance, retryAt := probe.collectWalletOnly(ctx, account, now)
	plan.observe(balance, retryAt, now, probe.currentTime())
	require.True(test, plan.State.Risk.Valid)
	require.True(test, plan.State.RateLimited)
	require.Equal(test, probe.currentTime().Add(time.Hour), plan.dueAt())
	require.True(test, plan.pending)
	require.Nil(test, plan.Event)
	require.False(test, plan.ConfirmedWalletEmpty(now))
	now = plan.dueAt()
	contradictory := walletSampleAt(now, "CNY", 0)
	contradictory.Data["source"], contradictory.Data["raw_unit"] = "new_api", "USD"
	contradictory.Data["raw_wallet_balance"], contradictory.Data["display_exchange_rate"] = 1.0, 7.0
	plan.observe(contradictory, time.Time{}, now, now)
	require.False(test, plan.State.Risk.Valid)
	require.False(test, plan.ConfirmedWalletEmpty(now))
}

func TestWalletMonitorLegacyQuotaCadence(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	account := walletRunnerAccount(101, now)
	policy := &WalletMonitorPolicy{Enabled: true, Accounts: map[int64]WalletMonitorEnrollment{}}
	cycle := &walletCycle{policy: policy}
	ctx := context.WithValue(context.Background(), walletCycleKey{}, cycle)
	for _, mode := range []string{"quota_limited", "windows", "unknown", "disabled"} {
		data := map[string]any{"mode": mode}
		if mode == "windows" || mode == "disabled" {
			data["windows"] = []any{map[string]any{"limit": 6, "used": 2}}
		}
		if mode == "disabled" {
			policy.Accounts[account.ID] = WalletMonitorEnrollment{Role: "disabled"}
		}
		account.Extra[UpstreamBillingProbeExtraKey].(*UpstreamBillingProbeSnapshot).Balance.Data = data
		require.Empty(test, walletMonitorScope(account, WalletMonitorEnrollment{}, nil))
		rate, allowed := walletRateContext(ctx, account, nil, now)
		require.True(test, allowed)
		require.Equal(test, mode == "unknown" || mode == "disabled", rate.Value(walletMonitorRateOnlyKey) == true)
	}
	cycle.blocked = map[string]time.Time{"https://wallet.invalid": now.Add(time.Hour)}
	require.True(test, cycle.rateBlocked(account, now))
	require.False(test, cycle.rateBlocked(account, now.Add(time.Hour)))
}

func TestWalletMonitorForecastResetsAfterGap(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	plan := &walletMonitorPlan{base: walletNormal}
	for index, amount := range []float64{26, 25, 23} {
		stamp := now.Add([]time.Duration{0, walletNormal, 3 * walletNormal}[index])
		plan.observe(walletSampleAt(stamp, "USD", amount), time.Time{}, stamp, stamp)
		require.Nil(test, plan.Event)
		require.Empty(test, plan.State.Risk.ForecastSource)
	}
}

func TestWalletMonitorPolicyFence(test *testing.T) {
	policy := &WalletMonitorPolicy{Enabled: true, Accounts: map[int64]WalletMonitorEnrollment{101: {Role: "active"}}}
	require.True(test, WalletMonitorPolicyMatches(`{"enabled":true,"wallet_monitor":{"enabled":true,"accounts":{"101":{"role":"active"}}}}`, policy))
	for _, raw := range []string{
		`{"enabled":false,"wallet_monitor":{"enabled":true,"accounts":{"101":{"role":"active"}}}}`,
		`{"enabled":true,"wallet_monitor":{"enabled":false,"accounts":{"101":{"role":"active"}}}}`,
		`{"enabled":true,"wallet_monitor":{"enabled":true,"accounts":{"101":{"role":"retired"}}}}`,
		`{"enabled":true,"wallet_monitor":{"enabled":true,"accounts":{"102":{"role":"active"}}}}`,
		`{"enabled":true}`, `{`,
	} {
		require.False(test, WalletMonitorPolicyMatches(raw, policy))
	}
}
