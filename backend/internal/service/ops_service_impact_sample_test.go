package service

import (
	"context"
	"encoding/json"
	"math"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func opsServiceImpactFixture(now time.Time) (*Account, *Account, *Group, OpsCapacityDemand) {
	oauth, group := opsCapacityEligibilityFixture(AccountTypeOAuth, now)
	backup, _ := opsCapacityEligibilityFixture(AccountTypeAPIKey, now)
	backup.ID++
	oauth.Credentials["expires_at"] = now.Add(time.Hour).Format(time.RFC3339)
	oauth.Extra = map[string]any{
		"codex_usage_updated_at": now.Format(time.RFC3339Nano),
		"codex_5h_used_percent":  5.0, "codex_5h_window_minutes": 5 * 60, "codex_5h_reset_at": now.Add(time.Hour).Format(time.RFC3339),
		"codex_7d_used_percent": 10.0, "codex_7d_window_minutes": 7 * 24 * 60, "codex_7d_reset_at": now.Add(24 * time.Hour).Format(time.RFC3339),
	}
	demand := OpsCapacityDemand{GroupID: group.ID, RequestedModel: "private-alias", MappedModel: opsCapacityFixtureModel}
	return oauth, backup, group, demand
}

func TestOpsServiceImpactSameDemandNotCrossPoolMinimum(test *testing.T) {
	now := time.Now().UTC().Truncate(time.Second)
	oauth, backup, group, primaryOnly := opsServiceImpactFixture(now)
	primaryOnly.AllowedAccountIDs = []int64{oauth.ID}
	backupOnly := primaryOnly
	backupOnly.AllowedAccountIDs = []int64{backup.ID}
	gateway := &OpenAIGatewayService{}
	read := func() opsCapacitySnapshot {
		snapshot, err := gateway.measureOpsCapacity(context.Background(), []Group{*group}, []*Account{oauth, backup}, []OpsCapacityDemand{primaryOnly, backupOnly}, now)
		require.NoError(test, err)
		return snapshot
	}
	snapshot := read()
	for _, metric := range []string{opsOAuthCapacity, opsAPICapacity} {
		worst := snapshot.forRule(&OpsAlertRule{MetricType: metric, Operator: "<", Threshold: 1}, nil)
		require.Len(test, worst, 1)
		require.Zero(test, worst[0].Value)
		require.Nil(test, worst[0].Impact)
	}
	primaryScope := opsServiceImpactScope(primaryOnly, opsCapacityFixtureModel, group, now)
	backupScope := opsServiceImpactScope(backupOnly, opsCapacityFixtureModel, group, now)
	require.NotEqual(test, primaryScope, backupScope)
	expected := []OpsServiceImpactSample{
		{Scope: primaryScope, GroupID: group.ID, Model: opsCapacityFixtureModel, State: "available"},
		{Scope: backupScope, GroupID: group.ID, Model: opsCapacityFixtureModel, State: "available"},
	}
	require.Equal(test, expected, snapshot.impactSamples())
	payload, err := json.Marshal(snapshot)
	require.NoError(test, err)
	for _, private := range []string{primaryScope, backupScope, primaryOnly.RequestedModel, "Impact", "allowed_account_ids"} {
		require.NotContains(test, string(payload), private)
	}
	oauth.Schedulable = false
	expected[0].State = "exhausted"
	require.Equal(test, expected, read().impactSamples())
	backup.Extra[UpstreamBillingProbeExtraKey] = opsCapacityFixtureBalance(now, 0)
	expected[1].State = "exhausted"
	require.Equal(test, expected, read().impactSamples())
	delete(backup.Extra, UpstreamBillingProbeExtraKey)
	expected[1].State = "unknown"
	require.Equal(test, expected, read().impactSamples())
}

func TestOpsServiceImpactIncompleteIsNeitherFailureNorRecovery(test *testing.T) {
	now := time.Now().UTC().Truncate(time.Second)
	gateway := &OpenAIGatewayService{}
	for _, scenario := range []struct {
		name string
		edit func(*Account, *Account)
	}{
		{"expired balance", func(_ *Account, backup *Account) {
			backup.Extra[UpstreamBillingProbeExtraKey] = opsCapacityFixtureBalance(now.Add(-time.Hour), 0)
		}},
		{"missing profile", func(_ *Account, backup *Account) { delete(backup.Extra, "openai_responses_supported") }},
		{"chat bridge", func(_ *Account, backup *Account) { backup.Extra["openai_responses_mode"] = "force_chat_completions" }},
		{"missing OAuth window", func(oauth *Account, _ *Account) { delete(oauth.Extra, "codex_5h_used_percent") }},
		{"expired OAuth window", func(oauth *Account, _ *Account) { oauth.Extra["codex_7d_reset_at"] = now.Format(time.RFC3339) }},
		{"stale quota", func(oauth *Account, _ *Account) {
			oauth.Extra["codex_usage_updated_at"] = now.Add(-opsOAuthCapacityFreshness - time.Second).Format(time.RFC3339)
		}},
		{"stale quota cannot prove zero", func(oauth *Account, backup *Account) {
			backup.Schedulable = false
			oauth.Extra["codex_5h_used_percent"] = 100.0
			oauth.Extra["codex_usage_updated_at"] = now.Add(-opsOAuthCapacityFreshness - time.Second).Format(time.RFC3339)
		}},
		{"mixed generations", func(oauth *Account, _ *Account) {
			versions := CodexUsageFieldVersions(oauth.Extra, now)
			versions["codex_5h_used_percent"] = "1"
			oauth.Extra[CodexUsageFieldVersionsKey] = versions
		}},
	} {
		test.Run(scenario.name, func(test *testing.T) {
			oauth, backup, group, demand := opsServiceImpactFixture(now)
			scenario.edit(oauth, backup)
			snapshot, err := gateway.measureOpsCapacity(context.Background(), []Group{*group}, []*Account{oauth, backup}, []OpsCapacityDemand{demand}, now)
			require.NoError(test, err)
			impacts := snapshot.impactSamples()
			require.Len(test, impacts, 1)
			require.Equal(test, "unknown", impacts[0].State)
		})
	}
	oauth, backup, group, demand := opsServiceImpactFixture(now)
	oauth.Schedulable, backup.Schedulable = false, false
	snapshot, err := gateway.measureOpsCapacity(context.Background(), []Group{*group}, []*Account{oauth, nil, backup}, []OpsCapacityDemand{demand}, now)
	require.NoError(test, err)
	require.Equal(test, "unknown", snapshot.impactSamples()[0].State)
	group.RequireOAuthOnly, demand.RequireOAuthOnly = true, true
	snapshot, err = gateway.measureOpsCapacity(context.Background(), []Group{*group}, []*Account{oauth, backup}, []OpsCapacityDemand{demand}, now)
	require.NoError(test, err)
	require.Len(test, snapshot[opsOAuthCapacity], 1)
	require.Empty(test, snapshot.impactSamples())
}

func TestOpsServiceImpactUnrelatedBridgeCannotHideExhaustion(test *testing.T) {
	now := time.Now().UTC().Truncate(time.Second)
	oauth, backup, group, demand := opsServiceImpactFixture(now)
	oauth.Extra["codex_5h_used_percent"] = 100.0
	backup.AccountGroups[0].AllowedModels = []string{"gpt-image-*"}
	backup.Extra["openai_responses_mode"] = "force_chat_completions"
	gateway := &OpenAIGatewayService{}
	snapshot, err := gateway.measureOpsCapacity(context.Background(), []Group{*group}, []*Account{oauth, backup}, []OpsCapacityDemand{demand}, now)
	require.NoError(test, err)
	require.Equal(test, "exhausted", snapshot.impactSamples()[0].State)
}

func TestOpsServiceImpactScopeUsesEffectiveEligibility(test *testing.T) {
	now := time.Now().UTC().Truncate(time.Second)
	_, backup, group, demand := opsServiceImpactFixture(now)
	demand.AllowedAccountIDs = []int64{backup.ID, 11, backup.ID}
	scope := func() string { return opsServiceImpactScope(demand, opsCapacityFixtureModel, group, now) }
	base := scope()
	require.Regexp(test, `^[0-9a-f]{32}$`, base)
	require.Equal(test, []int64{backup.ID, 11, backup.ID}, demand.AllowedAccountIDs)
	demand.AllowedAccountIDs = []int64{11, backup.ID}
	demand.DownstreamRate = float64Ptr(1)
	require.Equal(test, base, scope())
	require.NotEqual(test, base, opsServiceImpactScope(demand, "gpt-6.2-sol", group, now))
	demand.MappedModel = "gpt-alias"
	require.NotEqual(test, base, scope())
	demand.MappedModel = opsCapacityFixtureModel
	demand.RequestedModel = "another-alias"
	require.NotEqual(test, base, scope())
	demand.RequestedModel = "private-alias"
	demand.RequirePrivacySet = true
	require.Empty(test, scope())
	group.RequirePrivacySet = true
	require.NotEqual(test, base, scope())
	demand.RequirePrivacySet, group.RequirePrivacySet = false, false
	group.ProfitControlEnabled = true
	backup.RateMultiplier = float64Ptr(2)
	denied := demand
	allowed := demand
	allowed.DownstreamRate = float64Ptr(3)
	unknown := demand
	unknown.DownstreamRate = nil
	gateway := &OpenAIGatewayService{}
	snapshot, err := gateway.measureOpsCapacity(context.Background(), []Group{*group}, []*Account{backup}, []OpsCapacityDemand{denied, allowed, unknown, allowed}, now)
	require.NoError(test, err)
	require.Len(test, snapshot[opsAPICapacity], 4)
	impacts := snapshot.impactSamples()
	require.Len(test, impacts, 2)
	require.Equal(test, "exhausted", impacts[0].State)
	require.Equal(test, "available", impacts[1].State)
	require.NotEqual(test, impacts[0].Scope, impacts[1].Scope)
	for _, invalid := range []*float64{nil, float64Ptr(-1), float64Ptr(math.NaN()), float64Ptr(math.Inf(1))} {
		demand.DownstreamRate = invalid
		require.Empty(test, scope())
	}
	group.ProfitControlEnabled = false
	demand.AllowedAccountIDs = []int64{-2}
	require.Empty(test, scope())
	demand.AllowedAccountIDs = nil
	unrestricted := scope()
	demand.AllowedAccountIDs = []int64{}
	require.Equal(test, unrestricted, scope())
	require.Empty(test, opsServiceImpactScope(demand, "gpt-image-2", group, now))
	require.Empty(test, opsServiceImpactScope(demand, opsCapacityFixtureModel, group, time.Time{}))
}

func TestOpsServiceImpactConflictsRemainUnknown(test *testing.T) {
	now := time.Now().UTC()
	_, _, group, demand := opsServiceImpactFixture(now)
	scope := opsServiceImpactScope(demand, opsCapacityFixtureModel, group, now)
	oauth := OpsCapacitySample{GroupID: group.ID, Platform: PlatformOpenAI, Model: opsCapacityFixtureModel}
	backup := oauth
	snapshot := opsCapacitySnapshot{}
	snapshot.addServiceImpact(scope, oauth, backup, true)
	require.Equal(test, "exhausted", snapshot.impactSamples()[0].State)
	backup.Value = 1
	snapshot.addServiceImpact(scope, oauth, backup, true)
	impacts := snapshot.impactSamples()
	require.Len(test, impacts, 1)
	require.Equal(test, "unknown", impacts[0].State)
	impacts[0].State = "available"
	require.Equal(test, "unknown", snapshot.impactSamples()[0].State)
}
