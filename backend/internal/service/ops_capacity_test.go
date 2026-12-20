//go:build unit

package service

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type capacityGroups struct {
	GroupRepository
	groups []Group
}

func (source capacityGroups) ListActiveByPlatform(context.Context, string) ([]Group, error) {
	return source.groups, nil
}

type capacityInventory struct {
	AccountRepository
	pool       []*Account
	projection int
	broken     bool
}

func (source *capacityInventory) ListOpsAccountsForStats(context.Context, string, *int64) ([]Account, error) {
	source.projection++
	var result []Account
	for _, account := range source.pool {
		result = append(result, Account{ID: account.ID, Type: account.Type, Platform: account.Platform})
	}
	if source.broken {
		result[0].Type = ""
	}
	return result, nil
}

func (source *capacityInventory) GetByIDs(context.Context, []int64) ([]*Account, error) {
	return source.pool, nil
}

type capacityEvaluatorRepo struct {
	opsRepoMock
	rules     []*OpsAlertRule
	demands   []OpsCapacityDemand
	samples   map[int64][]OpsCapacitySample
	muted     int64
	reads     int
	failed    bool
	heartbeat *OpsUpsertJobHeartbeatInput
}

func (repo *capacityEvaluatorRepo) ListAlertRules(context.Context) ([]*OpsAlertRule, error) {
	return repo.rules, nil
}

func (repo *capacityEvaluatorRepo) IsAlertSilenced(_ context.Context, _ int64, _ string, groupID *int64, _ *string, _ time.Time) (bool, error) {
	return groupID != nil && *groupID == repo.muted, nil
}

func (repo *capacityEvaluatorRepo) ListOpsCapacityDemand(context.Context, time.Time, time.Time) ([]OpsCapacityDemand, error) {
	repo.reads++
	if repo.failed {
		return nil, errors.New("private observation failure")
	}
	return repo.demands, nil
}

func (repo *capacityEvaluatorRepo) AdvanceOpsCapacityEvents(_ context.Context, rule *OpsAlertRule, samples []OpsCapacitySample, now time.Time, interval time.Duration) ([]*OpsAlertEvent, error) {
	repo.samples[rule.ID] = samples
	_, changes := AdvanceOpsCapacity(rule, OpsCapacityState{}, samples, now, interval)
	var events []*OpsAlertEvent
	for _, change := range changes {
		events = append(events, &OpsAlertEvent{ID: rule.ID, Status: change.Kind})
	}
	return events, nil
}

func (repo *capacityEvaluatorRepo) UpsertJobHeartbeat(_ context.Context, heartbeat *OpsUpsertJobHeartbeatInput) error {
	repo.heartbeat = heartbeat
	return nil
}

func TestOpsCapacityRulePipeline(test *testing.T) {
	now := time.Now().UTC().Add(-time.Second)
	oauth, group := opsCapacityEligibilityFixture(AccountTypeOAuth, now)
	key, _ := opsCapacityEligibilityFixture(AccountTypeAPIKey, now)
	key.ID = 901
	unknown, _ := opsCapacityEligibilityFixture(AccountTypeAPIKey, now)
	unknown.ID = 903
	delete(unknown.Extra, UpstreamBillingProbeExtraKey)
	exhausted, _ := opsCapacityEligibilityFixture(AccountTypeAPIKey, now)
	exhausted.ID = 904
	exhausted.TempUnschedulableReason = string(OpenAIWalletExhaustedReason)
	exhausted.TempUnschedulableUntil = probeTimePtr(now.Add(time.Hour))
	paused, _ := opsCapacityEligibilityFixture(AccountTypeAPIKey, now)
	paused.ID, paused.Schedulable = 905, false
	paused.Extra[UpstreamBillingProbeExtraKey] = opsCapacityFixtureBalance(now, 0)
	inventory := &capacityInventory{pool: []*Account{oauth, key, unknown, exhausted, paused}}
	second := *group
	second.ID++
	second.RequireOAuthOnly = true
	for _, account := range inventory.pool {
		account.GroupIDs = append(account.GroupIDs, second.ID)
		account.Name = "private-account"
		account.AccountGroups = append(account.AccountGroups, AccountGroup{GroupID: second.ID})
	}
	groups := capacityGroups{groups: []Group{*group, second}}
	public := OpsCapacityDemand{GroupID: group.ID, RequestedModel: "private-alias", MappedModel: opsCapacityFixtureModel}
	missing := OpsCapacityDemand{GroupID: group.ID, RequestedModel: "gpt-6.2-sol", MappedModel: "gpt-6.2-sol"}
	oauthOnly := public
	oauthOnly.GroupID, oauthOnly.RequireOAuthOnly = second.ID, true
	repo := &capacityEvaluatorRepo{samples: map[int64][]OpsCapacitySample{}, demands: []OpsCapacityDemand{public, missing, oauthOnly}, rules: []*OpsAlertRule{
		{ID: 9, Enabled: true, MetricType: opsOAuthCapacity, Operator: "<", Threshold: 3},
		{ID: 10, Enabled: true, MetricType: opsAPICapacity, Operator: "<", Threshold: 2},
		{ID: 11, Enabled: true, MetricType: opsAPIExhausted, Operator: ">=", Threshold: 1},
	}}
	service := &OpsService{opsRepo: repo, accountRepo: inventory, gatewayService: &GatewayService{groupRepo: groups}, openAIGatewayService: &OpenAIGatewayService{}}
	evaluator := NewOpsAlertEvaluatorService(service, repo, nil, nil, nil, nil)
	evaluator.evaluateOnce(time.Minute)
	require.Equal(test, 1, inventory.projection)
	require.Equal(test, 1, repo.reads)
	require.Len(test, repo.samples[9], 3)
	require.Equal(test, 1, repo.samples[9][0].Value)
	require.Equal(test, 0, repo.samples[9][1].Value)
	require.Equal(test, 1, repo.samples[9][2].Value)
	require.Len(test, repo.samples[10], 2)
	require.Equal(test, OpsCapacitySample{Platform: PlatformOpenAI, Model: opsCapacityFixtureModel, GroupID: group.ID, Cause: "capacity", Value: 1, Unknown: 1, Unavailable: 2}, repo.samples[10][0])
	require.True(test, readOpsCapacity(repo.rules[1], repo.samples[10][0]).unknown)
	require.Equal(test, 0, repo.samples[10][1].Value)
	require.Equal(test, 4, repo.samples[10][1].Unavailable)
	require.Equal(test, []OpsCapacitySample{{Platform: PlatformOpenAI, Model: "wallet", GroupID: group.ID, Cause: "balance", Value: 1, Unknown: 1}}, repo.samples[11])
	require.Contains(test, *repo.heartbeat.LastResult, "evaluated=3 created=4 resolved=0 emails_sent=0")
	limited := public
	limited.AllowedAccountIDs = []int64{unknown.ID, exhausted.ID}
	repo.demands = append(repo.demands, limited)
	repo.muted = second.ID
	evaluator.evaluateOnce(time.Minute)
	require.Len(test, repo.samples[9], 2)
	require.Equal(test, 0, repo.samples[9][0].Value)
	require.Equal(test, 0, repo.samples[10][0].Value)
	require.Equal(test, 1, repo.samples[10][0].Unknown)
	require.Equal(test, 1, repo.samples[10][0].Unavailable)
	require.True(test, readOpsCapacity(repo.rules[1], repo.samples[10][0]).breached)
	report, err := service.GetOpsCapacityReport(context.Background(), 10, &group.ID)
	require.NoError(test, err)
	require.Equal(test, repo.samples[10], report.Samples)
	payload, err := json.Marshal(report)
	require.NoError(test, err)
	for _, secret := range []string{"private-", "fixture", "credentials", "api_key", "account_id", "access_token", "reason"} {
		require.NotContains(test, string(payload), secret)
	}
	for _, broken := range []bool{true, false} {
		inventory.broken, repo.failed = broken, !broken
		clear(repo.samples)
		evaluator.evaluateOnce(time.Minute)
		require.Empty(test, repo.samples)
		require.Equal(test, errOpsCapacityUnavailable.Error(), *repo.heartbeat.LastError)
		report, err = service.GetOpsCapacityReport(context.Background(), 10, nil)
		require.Nil(test, report)
		require.ErrorIs(test, err, errOpsCapacityUnavailable)
	}
}

func TestOpsCapacityEffectiveChannelAndAuthorization(test *testing.T) {
	now := time.Now().UTC()
	key, group := opsCapacityEligibilityFixture(AccountTypeAPIKey, now)
	channel := Channel{ID: 4, Status: StatusActive, GroupIDs: []int64{group.ID}, ModelMapping: map[string]map[string]string{PlatformOpenAI: {"gpt-requested": opsCapacityFixtureModel}}}
	gateway := &OpenAIGatewayService{}
	read := func(demand OpsCapacityDemand) []OpsCapacitySample {
		gateway.channelService = newTestChannelService(makeStandardRepo(channel, map[int64]string{group.ID: PlatformOpenAI}))
		observed, err := gateway.measureOpsCapacity(context.Background(), []Group{*group}, []*Account{key, key}, []OpsCapacityDemand{demand}, now)
		require.NoError(test, err)
		return observed[opsAPICapacity]
	}
	demand := OpsCapacityDemand{GroupID: group.ID, RequestedModel: "private-alias", MappedModel: "gpt-requested"}
	require.Equal(test, []OpsCapacitySample{{GroupID: group.ID, Platform: PlatformOpenAI, Model: opsCapacityFixtureModel, Cause: "capacity", Value: 1}}, read(demand))
	group.ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{"gpt-requested"}}
	require.Empty(test, read(demand))
	group.ModelAllowlist.Enabled = false
	channel.RestrictModels = true
	channel.BillingModelSource = BillingModelSourceRequested
	channel.ModelPricing = []ChannelModelPricing{{Platform: PlatformOpenAI, Models: []string{"gpt-requested"}}}
	require.Empty(test, read(demand))
	channel.RestrictModels = false
	group.ProfitControlEnabled = true
	key.RateMultiplier = float64Ptr(2)
	require.Equal(test, 1, read(demand)[0].Unknown)
	demand.DownstreamRate = float64Ptr(1)
	require.Equal(test, 1, read(demand)[0].Unavailable)
	demand.DownstreamRate = float64Ptr(3)
	require.Equal(test, 1, read(demand)[0].Value)
	demand.MappedModel = "gpt-secret-injected-model"
	require.Empty(test, read(demand))
}
