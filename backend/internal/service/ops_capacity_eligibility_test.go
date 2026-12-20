package service

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

const opsCapacityFixtureModel = "gpt-6.3-astra"

func opsCapacityFixtureBalance(observed time.Time, amount float64) *UpstreamBillingProbeSnapshot {
	return &UpstreamBillingProbeSnapshot{
		Status: UpstreamBillingProbeStatusUnsupported, LastAttemptAt: observed,
		Balance: &UpstreamBalanceSnapshot{
			Status: UpstreamBillingProbeStatusOK, LastAttemptAt: observed,
			ReceivedAt: probeTimePtr(observed), FreshUntil: probeTimePtr(observed.Add(time.Hour)),
			Data: map[string]any{"is_valid": true, "wallet_balance": amount, "remaining": amount},
		},
	}
}

func opsCapacityEligibilityFixture(kind string, now time.Time) (*Account, *Group) {
	group := &Group{ID: 71, Platform: PlatformOpenAI, Status: StatusActive}
	account := &Account{
		ID: 902, Platform: PlatformOpenAI, Type: kind, Status: StatusActive, Schedulable: true, Concurrency: 2,
		GroupIDs: []int64{group.ID}, AccountGroups: []AccountGroup{{GroupID: group.ID, AllowedModels: []string{"gpt-6.3-*"}}},
		Credentials: map[string]any{"model_mapping": map[string]any{opsCapacityFixtureModel: opsCapacityFixtureModel}},
		Extra:       map[string]any{},
	}
	if kind == AccountTypeAPIKey {
		account.Credentials["base_url"] = "https://fixture.invalid/v1"
		account.Credentials["api_key"] = "fixture"
		account.Extra["openai_responses_supported"] = true
		account.Extra[UpstreamBillingProbeExtraKey] = opsCapacityFixtureBalance(now, 4)
	} else {
		account.Credentials["access_token"] = "fixture"
	}
	return account, group
}

func TestOpsCapacityWalletState(test *testing.T) {
	now := time.Date(2026, 12, 19, 9, 0, 0, 0, time.UTC)
	account, _ := opsCapacityEligibilityFixture(AccountTypeAPIKey, now)
	require.Equal(test, "positive", opsCapacityWalletState(account, now))
	account.Extra[UpstreamBillingProbeExtraKey] = opsCapacityFixtureBalance(now, 0)
	require.Equal(test, "exhausted", opsCapacityWalletState(account, now))
	for _, amount := range []float64{0, 1} {
		snapshot := opsCapacityFixtureBalance(now, amount)
		account.Extra[UpstreamBillingProbeExtraKey] = snapshot
		require.Equal(test, "unknown", opsCapacityWalletState(account, now.Add(time.Hour)))
		require.Equal(test, "unknown", opsCapacityWalletState(account, now.Add(-time.Second)))
		snapshot.LastAttemptAt = now.Add(time.Second)
		require.Equal(test, "unknown", opsCapacityWalletState(account, now.Add(time.Minute)))
		snapshot.LastAttemptAt = now
		snapshot.Balance.Status = UpstreamBillingProbeStatusFailed
		require.Equal(test, "unknown", opsCapacityWalletState(account, now))
	}
	snapshot := opsCapacityFixtureBalance(now, 5)
	account.Extra[UpstreamBillingProbeExtraKey] = snapshot
	snapshot.Balance.Data["source"] = "new_api"
	require.Equal(test, "unknown", opsCapacityWalletState(account, now))
	snapshot.Balance.Data["recovery_ready"] = true
	require.Equal(test, "positive", opsCapacityWalletState(account, now))
	delete(snapshot.Balance.Data, "recovery_ready")
	snapshot.Balance.Data["token_quota_exhausted"] = true
	require.Equal(test, "exhausted", opsCapacityWalletState(account, now))
	delete(account.Extra, UpstreamBillingProbeExtraKey)
	account.Status, account.ErrorMessage = StatusError, "unrelated balance error"
	require.Equal(test, "unknown", opsCapacityWalletState(account, now))
	account.ErrorMessage = UpstreamBalanceExhaustedError
	account.Extra[UpstreamBillingProbeExtraKey] = opsCapacityFixtureBalance(now, 5)
	require.Equal(test, "exhausted", opsCapacityWalletState(account, now))
	account.Status, account.ErrorMessage = StatusActive, ""
	account.TempUnschedulableReason = string(OpenAIWalletExhaustedReason)
	account.TempUnschedulableUntil = probeTimePtr(now.Add(time.Minute))
	require.Equal(test, "exhausted", opsCapacityWalletState(account, now))
	require.Equal(test, "unknown", opsCapacityWalletState(account, now.Add(time.Minute)))
	account.Extra[UpstreamBillingProbeExtraKey] = opsCapacityFixtureBalance(now.Add(2*time.Minute), 7)
	require.Equal(test, "positive", opsCapacityWalletState(account, now.Add(2*time.Minute)))
	account.Type = AccountTypeOAuth
	require.Equal(test, "unknown", opsCapacityWalletState(account, now.Add(2*time.Minute)))
}

func TestOpsCapacityEligibilityAccountAndModel(test *testing.T) {
	now := time.Date(2026, 12, 19, 9, 0, 0, 0, time.UTC)
	until := now.Add(time.Minute)
	gateway := &OpenAIGatewayService{}
	for _, scenario := range []struct {
		name string
		edit func(*Account, *Group)
		want string
	}{
		{"native responses", func(*Account, *Group) {}, "available"},
		{"binding only", func(account *Account, _ *Group) { account.GroupIDs = nil }, "available"},
		{"wrong group", func(_ *Account, group *Group) { group.ID++ }, "unavailable"},
		{"disallowed target", func(account *Account, _ *Group) {
			account.AccountGroups[0].AllowedModels = []string{"gpt-public"}
		}, "unavailable"},
		{"privacy", func(_ *Account, group *Group) { group.RequirePrivacySet = true }, "unavailable"},
		{"oauth only", func(_ *Account, group *Group) { group.RequireOAuthOnly = true }, "unavailable"},
		{"manually paused", func(account *Account, _ *Group) { account.Schedulable = false }, "unavailable"},
		{"inactive", func(account *Account, _ *Group) { account.Status = "inactive" }, "unavailable"},
		{"performance", func(account *Account, _ *Group) { account.PerformancePaused = true }, "unavailable"},
		{"zero concurrency", func(account *Account, _ *Group) { account.Concurrency = 0 }, "unavailable"},
		{"expired", func(account *Account, _ *Group) { account.AutoPauseOnExpired, account.ExpiresAt = true, &now }, "unavailable"},
		{"overload", func(account *Account, _ *Group) { account.OverloadUntil = &until }, "unavailable"},
		{"temporary hold", func(account *Account, _ *Group) { account.TempUnschedulableUntil = &until }, "unavailable"},
		{"rate limited", func(account *Account, _ *Group) { account.RateLimitResetAt = &until }, "unavailable"},
		{"reset now", func(account *Account, _ *Group) { account.RateLimitResetAt = &now }, "available"},
		{"not responses", func(account *Account, _ *Group) { account.Extra["openai_responses_mode"] = "force_chat_completions" }, "unavailable"},
		{"different model", func(account *Account, _ *Group) {
			account.Credentials["model_mapping"] = map[string]any{opsCapacityFixtureModel: "gpt-6.1-sol"}
		}, "unavailable"},
		{"missing model", func(account *Account, _ *Group) {
			account.Credentials["model_mapping"] = map[string]any{"gpt-6.1-sol": "gpt-6.1-sol"}
		}, "unavailable"},
		{"persistent isolation", func(account *Account, _ *Group) {
			account.Extra[QualityModelIsolationKey] = map[string]any{opsCapacityFixtureModel: map[string]any{}}
		}, "unavailable"},
		{"expired quality timer is not clearance", func(account *Account, _ *Group) {
			account.Extra[modelRateLimitsKey] = map[string]any{opsCapacityFixtureModel: map[string]any{"reason": "quality_rule:9", "rate_limit_reset_at": now.Format(time.RFC3339)}}
		}, "unavailable"},
		{"model cooldown", func(account *Account, _ *Group) {
			account.Extra[modelRateLimitsKey] = map[string]any{opsCapacityFixtureModel: map[string]any{"rate_limit_reset_at": until.Format(time.RFC3339)}}
		}, "unavailable"},
		{"other model cooldown", func(account *Account, _ *Group) {
			account.Extra[modelRateLimitsKey] = map[string]any{"gpt-6.1-sol": map[string]any{"rate_limit_reset_at": until.Format(time.RFC3339)}}
		}, "available"},
		{"cost guard", func(account *Account, _ *Group) {
			account.Extra[UpstreamCostGuardStateExtraKey] = map[string]any{"held": true}
		}, "unavailable"},
		{"local quota", func(account *Account, _ *Group) {
			account.Extra["quota_limit"], account.Extra["quota_used"] = 10.0, 10.0
		}, "unavailable"},
		{"daily quota", func(account *Account, _ *Group) {
			account.Extra["quota_daily_limit"], account.Extra["quota_daily_used"] = 10.0, 10.0
			account.Extra["quota_daily_start"] = now.Format(time.RFC3339)
		}, "unavailable"},
		{"expired weekly quota", func(account *Account, _ *Group) {
			account.Extra["quota_weekly_limit"], account.Extra["quota_weekly_used"] = 10.0, 10.0
			account.Extra["quota_weekly_start"] = now.Add(-7 * 24 * time.Hour).Format(time.RFC3339)
		}, "available"},
		{"missing api key", func(account *Account, _ *Group) { delete(account.Credentials, "api_key") }, "unknown"},
		{"unknown wallet", func(account *Account, _ *Group) { delete(account.Extra, UpstreamBillingProbeExtraKey) }, "unknown"},
		{"depleted wallet", func(account *Account, _ *Group) {
			account.Extra[UpstreamBillingProbeExtraKey] = opsCapacityFixtureBalance(now, 0)
		}, "unavailable"},
	} {
		test.Run(scenario.name, func(test *testing.T) {
			account, group := opsCapacityEligibilityFixture(AccountTypeAPIKey, now)
			scenario.edit(account, group)
			before := *account
			require.Equal(test, scenario.want, gateway.opsCapacityEligibility(context.Background(), account, group, "gpt-public", opsCapacityFixtureModel, now))
			require.Equal(test, before, *account)
		})
	}
}

func TestOpsCapacityEligibilityOAuthThresholdsAndQuality(test *testing.T) {
	now := time.Date(2026, 12, 19, 9, 0, 0, 0, time.UTC)
	gateway := &OpenAIGatewayService{}
	account, group := opsCapacityEligibilityFixture(AccountTypeOAuth, now)
	ctx := context.Background()
	read := func() string {
		return gateway.opsCapacityEligibility(ctx, account, group, opsCapacityFixtureModel, opsCapacityFixtureModel, now)
	}
	require.Equal(test, "available", read())
	account.Extra["base_rpm"] = 100
	require.Equal(test, "unknown", read())
	ctx = context.WithValue(ctx, rpmPrefetchContextKey, map[int64]int{account.ID: 100})
	require.Equal(test, "unavailable", read())
	ctx = context.WithValue(ctx, rpmPrefetchContextKey, map[int64]int{account.ID: 99})
	require.Equal(test, "available", read())
	account.Extra["codex_5h_reset_at"] = now.Add(time.Hour).Format(time.RFC3339)
	account.Extra["codex_5h_used_percent"] = 100.0
	require.Equal(test, "unavailable", read())
	account.Extra["codex_5h_used_percent"] = 85.0
	ctx = withOpsCapacitySchedulingThresholds(ctx, map[string]int{PlatformOpenAI: 85})
	require.Equal(test, "unavailable", read())
	require.Nil(test, account.TempUnschedulableUntil)
	account.Credentials[accountSchedulingThresholdCredentialKey] = 90
	require.Equal(test, "available", read())
	ctx = withOpenAIQuotaAutoPauseSettings(ctx, OpsOpenAIAccountQuotaAutoPauseSettings{DefaultThreshold5h: 0.8})
	require.Equal(test, "unavailable", read())
	account.Extra[OpenAIAutoResetCreditEnabledExtraKey] = true
	account.Extra[OpenAIAutoResetCreditStateExtraKey] = map[string]any{"status": OpenAIAutoResetStatusAvailable, "available_count": 1, "checked_at": now.Format(time.RFC3339)}
	require.Equal(test, "available", read())
	account.Extra[OpenAIAutoResetCredit5hThresholdExtraKey] = 0.85
	require.Equal(test, "unavailable", read())
	account.Extra["codex_5h_reset_at"] = now.Format(time.RFC3339)
	require.Equal(test, "available", read())
	account.Extra["codex_7d_used_percent"] = 100.0
	require.Equal(test, "unavailable", read())
	account.Extra = map[string]any{"quality_candy": map[string]any{"state": "degraded"}}
	require.Equal(test, "unavailable", read())
	account.Extra = map[string]any{QualityGroupIsolationKey: map[string]any{"version": 1, "isolation_group_id": group.ID}}
	require.Equal(test, "unavailable", read())
	account.Extra = map[string]any{ExcelBPSRequiredGroupIDsKey: []int64{group.ID}, ExcelBPSRequiredModelsKey: []string{opsCapacityFixtureModel}}
	require.Equal(test, "unavailable", read())
	account.Extra = map[string]any{OAuthInitialProxyRequiredExtraKey: true}
	require.Equal(test, "unavailable", read())
	account.Extra = map[string]any{}
	account.Credentials["expires_at"] = now.Format(time.RFC3339)
	require.Equal(test, "unknown", read())
	delete(account.Credentials, "expires_at")
	delete(account.Credentials, "access_token")
	require.Equal(test, "unknown", read())
}

func TestOpsCapacityEligibilityRuntimeReadOnly(test *testing.T) {
	now := time.Date(2026, 12, 19, 9, 0, 0, 0, time.UTC)
	account, group := opsCapacityEligibilityFixture(AccountTypeOAuth, now)
	gateway := &OpenAIGatewayService{openaiModelTransient: newOpenAIAccountModelTransientState(8)}
	ctx := context.Background()
	read := func(at time.Time) string {
		return gateway.opsCapacityEligibility(ctx, account, group, opsCapacityFixtureModel, opsCapacityFixtureModel, at)
	}
	until := now.Add(time.Minute)
	gateway.openaiAccountRuntimeBlockUntil.Store(account.ID, until)
	account.RateLimitResetAt = &until
	require.Equal(test, "unavailable", read(now))
	account.RateLimitResetAt = nil
	require.Equal(test, "available", read(now))
	require.Equal(test, "available", read(until))
	stored, exists := gateway.openaiAccountRuntimeBlockUntil.Load(account.ID)
	require.True(test, exists)
	require.Equal(test, until, stored)
	gateway.openaiAccountRuntimeBlockUntil.Delete(account.ID)
	key, ok := openAIAccountModelTransientKey(account.ID, opsCapacityFixtureModel)
	require.True(test, ok)
	entry := openAIAccountModelTransientEntry{lastFailure: now, lastTouched: now, blockUntil: until}
	gateway.openaiModelTransient.entries[key] = entry
	require.Equal(test, "unavailable", read(now.Add(time.Second)))
	require.Equal(test, "available", read(now.Add(time.Hour)))
	require.Equal(test, entry, gateway.openaiModelTransient.entries[key])
	delete(gateway.openaiModelTransient.entries, key)
	proxyID := int64(34)
	account.ProxyID = &proxyID
	proxyKey, ok := openAIProxyStreamCircuitKeyForAccount(account)
	require.True(test, ok)
	circuit := gateway.getOpenAIProxyStreamCircuit()
	circuit.entries[proxyKey] = openAIProxyStreamCircuitEntry{blockedUntil: until}
	require.Equal(test, "unavailable", read(now))
	require.Equal(test, "available", read(until))
	require.Contains(test, circuit.entries, proxyKey)
	ctx = withOpsCapacityTicketConfig(ctx, config.OpenAICodexTicketConfig{Enabled: true, FailClosed: true, Models: []string{opsCapacityFixtureModel}})
	require.Equal(test, "unavailable", read(until))
	account.Extra[OpenAICodexSkipHarvestExtraKey] = true
	require.Equal(test, "available", read(until))
}

func TestOpsCapacityEligibilityLinkedQualityAndProfitGate(test *testing.T) {
	now := time.Date(2026, 12, 19, 9, 0, 0, 0, time.UTC)
	account, group := opsCapacityEligibilityFixture(AccountTypeOAuth, now)
	account.Credentials["model_mapping"] = map[string]any{"gpt-6-astra": "gpt-6-astra", "gpt-6.1-sol": "gpt-6.1-sol"}
	account.AccountGroups[0].AllowedModels = []string{"gpt-6*"}
	account.Extra[GatewayBorrowAccountQualityModeKey] = GatewayBorrowAccountQualityMode
	account.Extra[GatewayBorrowAccountQualityPendingKey] = true
	gateway := &OpenAIGatewayService{}
	ctx := context.Background()
	read := func() string {
		return gateway.opsCapacityEligibility(ctx, account, group, "gpt-public", "gpt-6.1-sol", now)
	}
	require.Equal(test, "unavailable", read())
	account.Extra[GatewayBorrowAccountQualityPendingKey] = false
	account.Extra[GatewayBorrowModelsKey] = []string{"gpt-6-sol"}
	require.Equal(test, "unavailable", read())
	delete(account.Extra, GatewayBorrowModelsKey)
	group.ProfitControlEnabled = true
	require.Equal(test, "available", read())
	account.Type = AccountTypeAPIKey
	account.Credentials = map[string]any{"base_url": "https://fixture.invalid/v1", "api_key": "fixture"}
	account.Extra = map[string]any{UpstreamBillingProbeExtraKey: opsCapacityFixtureBalance(now, 1)}
	require.Equal(test, "unavailable", read())
	rate := 1.0
	account.RateMultiplier = &rate
	require.Equal(test, "unknown", read())
	gate := &openAIProfitControlGate{groupID: group.ID, platform: PlatformOpenAI, threshold: 1}
	ctx = context.WithValue(ctx, openAIProfitControlGateCtxKey{}, gate)
	require.Equal(test, "available", read())
	rate = 1.01
	require.Equal(test, "unavailable", read())
}
