package service

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func walletMonitorEvidenceFixture(observed time.Time, amount float64) (*Account, *UpstreamBillingProbeSnapshot) {
	account, _ := opsCapacityEligibilityFixture(AccountTypeAPIKey, observed)
	snapshot := opsCapacityFixtureBalance(observed, amount)
	snapshot.LastAttemptAt = observed.Add(-time.Minute)
	snapshot.Balance.MonitorAttemptAt = probeTimePtr(observed)
	snapshot.Balance.HTTPStatus = 200
	snapshot.Balance.FreshUntil = probeTimePtr(observed.Add(10 * time.Minute))
	snapshot.Balance.Data["unit"] = "USD"
	snapshot.Balance.Data["mode"] = "unrestricted"
	account.Extra[UpstreamBillingProbeEnabledExtraKey] = true
	account.Extra[UpstreamBillingProbeExtraKey] = snapshot
	return account, snapshot
}

func TestWalletMonitorEvidenceIndependentClockIsReadOnly(test *testing.T) {
	observed := time.Unix(1800000000, 0).UTC()
	now := observed.Add(2 * time.Minute)
	for _, amount := range []float64{0, 12} {
		account, snapshot := walletMonitorEvidenceFixture(observed, amount)
		expected := "positive"
		if amount == 0 {
			expected = "exhausted"
		}
		for _, price := range []*UpstreamBillingProbeSnapshot{snapshot, upstreamBillingProbeFailureSnapshot(account, 30, now, 429, "http_error", 0)} {
			account.Extra[UpstreamBillingProbeExtraKey] = price
			before, err := json.Marshal(price)
			require.NoError(test, err)
			item := opsBalanceAccount(account, now)
			require.Equal(test, "ok", item.BalanceStatus)
			require.NotNil(test, item.Balance)
			require.Equal(test, amount, *item.Balance)
			require.True(test, item.ReceivedAt.Equal(observed))
			require.Equal(test, expected, opsCapacityWalletState(account, now))
			require.False(test, UpstreamBalanceAllowsRecovery(price, now))
			require.False(test, UpstreamBalanceConfirmsExhaustion(price, now))
			after, err := json.Marshal(price)
			require.NoError(test, err)
			require.Equal(test, before, after)
			require.Equal(test, "unknown", opsCapacityWalletState(account, *price.Balance.FreshUntil))
			require.Nil(test, opsBalanceAccount(account, *price.Balance.FreshUntil).Balance)
		}
	}
	account, snapshot := walletMonitorEvidenceFixture(observed, 12)
	account.TempUnschedulableReason = string(OpenAIWalletExhaustedReason)
	account.TempUnschedulableUntil = probeTimePtr(observed.Add(time.Minute))
	snapshot.LastAttemptAt = now
	require.Equal(test, "unknown", opsCapacityWalletState(account, now))
}

func TestWalletMonitorEvidenceLegacyAndInitialCollection(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	account, snapshot := walletMonitorEvidenceFixture(now, 12)
	account.Extra[UpstreamBillingProbeExtraKey] = map[string]any{"balance": snapshot.Balance}
	require.Nil(test, decodeUpstreamBillingProbeSnapshot(account.Extra))
	require.Equal(test, "positive", opsCapacityWalletState(account, now))
	require.NotNil(test, opsBalanceAccount(account, now).Balance)
	snapshot.Balance.MonitorAttemptAt = nil
	payload, err := json.Marshal(snapshot)
	require.NoError(test, err)
	require.NotContains(test, string(payload), "monitor_attempt_at")
	require.Equal(test, "unknown", opsCapacityWalletState(account, now))
	require.Nil(test, opsBalanceAccount(account, now).Balance)
	account.Extra[UpstreamBillingProbeExtraKey] = snapshot
	require.Equal(test, "unknown", opsCapacityWalletState(account, now))
	require.Equal(test, "stale", opsBalanceAccount(account, now).BalanceStatus)
	snapshot.LastAttemptAt = now
	require.Equal(test, "positive", opsCapacityWalletState(account, now))
	require.True(test, UpstreamBalanceAllowsRecovery(snapshot, now))
	require.Equal(test, "ok", opsBalanceAccount(account, now).BalanceStatus)
}

func TestWalletMonitorEvidenceRejectsAmbiguousObservation(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	for _, scenario := range []struct {
		name string
		edit func(*UpstreamBalanceSnapshot)
	}{
		{"foreign collection", func(balance *UpstreamBalanceSnapshot) { balance.MonitorAttemptAt = probeTimePtr(now.Add(-time.Minute)) }},
		{"missing receipt", func(balance *UpstreamBalanceSnapshot) { balance.ReceivedAt = nil }},
		{"retained", func(balance *UpstreamBalanceSnapshot) { balance.LastAttemptAt = now.Add(time.Second) }},
		{"future", func(balance *UpstreamBalanceSnapshot) {
			balance.LastAttemptAt = now.Add(time.Second)
			balance.MonitorAttemptAt, balance.ReceivedAt = &balance.LastAttemptAt, &balance.LastAttemptAt
		}},
		{"failed", func(balance *UpstreamBalanceSnapshot) { balance.Status = UpstreamBillingProbeStatusFailed }},
		{"error", func(balance *UpstreamBalanceSnapshot) { balance.LastError = "reading_failed" }},
		{"no status", func(balance *UpstreamBalanceSnapshot) { balance.HTTPStatus = 0 }},
		{"limited", func(balance *UpstreamBalanceSnapshot) { balance.HTTPStatus = 429 }},
		{"invalid", func(balance *UpstreamBalanceSnapshot) { balance.Data["is_valid"] = false }},
		{"mismatched amount", func(balance *UpstreamBalanceSnapshot) { balance.Data["remaining"] = -1.0 }},
		{"expired key", func(balance *UpstreamBalanceSnapshot) { balance.Data["expires_at"] = now.Format(time.RFC3339) }},
		{"conflicting quota", func(balance *UpstreamBalanceSnapshot) { balance.Data["quota_limit"] = 10 }},
		{"unknown provider", func(balance *UpstreamBalanceSnapshot) { balance.Data["source"] = "unknown" }},
	} {
		test.Run(scenario.name, func(test *testing.T) {
			for _, amount := range []float64{0, 12} {
				account, snapshot := walletMonitorEvidenceFixture(now, amount)
				snapshot.LastAttemptAt = now
				scenario.edit(snapshot.Balance)
				require.Equal(test, "unknown", opsCapacityWalletState(account, now))
				require.Nil(test, opsBalanceAccount(account, now).Balance)
			}
		})
	}
}

func TestWalletMonitorEvidenceWalletAloneIsNotTokenEligibility(test *testing.T) {
	now := time.Unix(1800000000, 0).UTC()
	account, snapshot := walletMonitorEvidenceFixture(now, 12)
	data := newAPIWalletBalanceData(&newAPIData{wallet: 12, rawWallet: 12, walletUnit: "USD", walletRate: 1})
	snapshot.Balance.Data = data
	require.NotNil(test, opsBalanceAccount(account, now).Balance)
	require.Equal(test, "unknown", opsCapacityWalletState(account, now))
	data["recovery_ready"] = true
	require.Equal(test, "positive", opsCapacityWalletState(account, now))
	data["token_quota_exhausted"] = true
	require.Equal(test, "unknown", opsCapacityWalletState(account, now))
	require.Nil(test, opsBalanceAccount(account, now).Balance)
	delete(data, "recovery_ready")
	require.Equal(test, "exhausted", opsCapacityWalletState(account, now))
	data["raw_wallet_balance"] = 0
	require.Equal(test, "unknown", opsCapacityWalletState(account, now))
	require.Nil(test, opsBalanceAccount(account, now).Balance)
}
