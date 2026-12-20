package service

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai"
)

const (
	opsOAuthCapacity = "oauth_available_accounts"
	opsAPICapacity   = "apikey_available_accounts"
	opsAPIExhausted  = "apikey_balance_exhausted_count"
)

type opsCapacitySnapshot map[string][]OpsCapacitySample

type OpsCapacityReport struct {
	SchemaVersion int                 `json:"schema_version"`
	RuleID        int64               `json:"rule_id"`
	Metric        string              `json:"metric"`
	Operator      string              `json:"operator"`
	Threshold     float64             `json:"threshold"`
	WindowStart   time.Time           `json:"window_start"`
	WindowEnd     time.Time           `json:"window_end"`
	ObservedAt    time.Time           `json:"observed_at"`
	Samples       []OpsCapacitySample `json:"samples"`
}

var errOpsCapacityUnavailable = errors.New("service capacity observation unavailable")

func isOpsCapacityRule(rule *OpsAlertRule) bool {
	if rule == nil || !rule.Enabled || opsCapacityCause(rule.MetricType) == "" {
		return false
	}
	platform, _, _ := parseOpsAlertRuleScope(rule.Filters)
	return platform == "" || platform == PlatformOpenAI
}

func (service *OpsService) GetOpsCapacityReport(ctx context.Context, ruleID int64, groupID *int64) (*OpsCapacityReport, error) {
	rules, err := service.ListAlertRules(ctx)
	if err != nil {
		return nil, errOpsCapacityUnavailable
	}
	for _, rule := range rules {
		if !isOpsCapacityRule(rule) || rule.ID != ruleID {
			continue
		}
		now := time.Now().UTC()
		end := now.Truncate(time.Minute)
		start := end.Add(-time.Duration(max(1, rule.WindowMinutes)) * time.Minute)
		snapshot, err := service.collectOpsCapacity(ctx, start, end, now)
		if err != nil {
			return nil, errOpsCapacityUnavailable
		}
		return &OpsCapacityReport{SchemaVersion: 1, RuleID: rule.ID, Metric: rule.MetricType, Operator: rule.Operator,
			Threshold: rule.Threshold, WindowStart: start, WindowEnd: end, ObservedAt: now, Samples: snapshot.forRule(rule, groupID)}, nil
	}
	return nil, errOpsCapacityUnavailable
}

func (snapshot opsCapacitySnapshot) forRule(rule *OpsAlertRule, selected *int64) []OpsCapacitySample {
	_, scoped, _ := parseOpsAlertRuleScope(rule.Filters)
	type dimension struct {
		group int64
		model string
	}
	positions := make(map[dimension]int)
	result := make([]OpsCapacitySample, 0)
	for _, sample := range snapshot[rule.MetricType] {
		if (scoped != nil && sample.GroupID != *scoped) || (selected != nil && sample.GroupID != *selected) {
			continue
		}
		key := dimension{sample.GroupID, sample.Model}
		if index, ok := positions[key]; ok {
			if readOpsCapacity(rule, sample).worseThan(readOpsCapacity(rule, result[index])) {
				result[index] = sample
			}
			continue
		}
		positions[key] = len(result)
		result = append(result, sample)
	}
	return result
}

func (service *OpsService) collectOpsCapacity(ctx context.Context, start, end, now time.Time) (opsCapacitySnapshot, error) {
	if service == nil || service.accountRepo == nil || service.openAIGatewayService == nil || service.gatewayService == nil || service.gatewayService.groupRepo == nil {
		return nil, errOpsCapacityUnavailable
	}
	reader, ok := service.opsRepo.(opsCapacityDemandReader)
	if !ok {
		return nil, errOpsCapacityUnavailable
	}
	groupRepo := service.gatewayService.groupRepo
	groups, err := groupRepo.ListActiveByPlatform(ctx, PlatformOpenAI)
	if err != nil {
		return nil, err
	}
	if len(groups) == 0 {
		return opsCapacitySnapshot{}, nil
	}
	inventory, err := service.listAllAccountsForOps(ctx, PlatformOpenAI, nil)
	if err != nil {
		return nil, err
	}
	accountIDs := make([]int64, 0, len(inventory))
	for index := range inventory {
		account := &inventory[index]
		if account.Type == "" {
			return nil, errOpsCapacityUnavailable
		}
		if account.IsOpenAIApiKey() || account.IsOpenAIOAuth() {
			accountIDs = append(accountIDs, account.ID)
		}
	}
	accounts, err := service.accountRepo.GetByIDs(ctx, accountIDs)
	if err != nil || len(accounts) != len(accountIDs) {
		return nil, errOpsCapacityUnavailable
	}
	demands, err := reader.ListOpsCapacityDemand(ctx, start, end)
	if err != nil {
		return nil, err
	}
	return service.openAIGatewayService.measureOpsCapacity(ctx, groups, accounts, demands, now)
}

func (gateway *OpenAIGatewayService) measureOpsCapacity(ctx context.Context, groups []Group, accounts []*Account, demands []OpsCapacityDemand, now time.Time) (opsCapacitySnapshot, error) {
	byGroup := make(map[int64][]Account)
	active := make(map[int64]*Group)
	for index := range groups {
		group := &groups[index]
		if group.ID > 0 && group.Platform == PlatformOpenAI && group.IsActive() && !group.ClaudeCodeOnly {
			active[group.ID] = group
		}
	}
	pool := make([]Account, 0, len(accounts))
	seen := make(map[int64]bool)
	impactInventoryKnown := true
	for _, account := range accounts {
		if account == nil || account.ID <= 0 || seen[account.ID] {
			impactInventoryKnown = false
		}
		if account == nil || seen[account.ID] || (!account.IsOpenAIApiKey() && !account.IsOpenAIOAuth()) || account.IsShadow() || account.IsSyntheticUITest() {
			continue
		}
		seen[account.ID] = true
		pool = append(pool, *account)
		for id := range active {
			if account.matchesSchedulingGroup(&id) {
				byGroup[id] = append(byGroup[id], *account)
			}
		}
	}
	ctx = gateway.withOpenAIQuotaAutoPauseContext(ctx)
	if gateway.settingService != nil {
		ctx = withOpsCapacitySchedulingThresholds(ctx, gateway.settingService.GetAccountSchedulingThresholds(ctx))
	}
	if prefetched, err := gateway.withOpenAIRPMPrefetch(ctx, pool); err == nil {
		ctx = prefetched
	}
	tickets := gateway.openAICodexTicketConfig()
	tickets.Enabled = gateway.openAICodexTicketEnabledContext(ctx)
	ctx = withOpsCapacityTicketConfig(ctx, tickets)
	gateway.getOpenAIProxyStreamCircuit()
	snapshot := opsCapacitySnapshot{}
	for _, group := range groups {
		if active[group.ID] == nil || group.RequireOAuthOnly {
			continue
		}
		wallet := OpsCapacitySample{Platform: PlatformOpenAI, GroupID: group.ID, Model: "wallet", Cause: "balance"}
		observed := false
		for index := range byGroup[group.ID] {
			account := &byGroup[group.ID][index]
			if !account.IsOpenAIApiKey() || !account.Schedulable || (!account.IsActive() && !IsUpstreamBalanceRecoveryPending(account)) ||
				(group.RequirePrivacySet && !account.IsPrivacySet()) || (account.AutoPauseOnExpired && account.ExpiresAt != nil && !now.Before(*account.ExpiresAt)) {
				continue
			}
			observed = true
			switch opsCapacityWalletState(account, now) {
			case "exhausted":
				wallet.Value++
			case "unknown":
				wallet.Unknown++
			}
		}
		if observed {
			snapshot[opsAPIExhausted] = append(snapshot[opsAPIExhausted], wallet)
		}
	}
	for _, demand := range demands {
		group := active[demand.GroupID]
		if group == nil || group.RequireOAuthOnly != demand.RequireOAuthOnly || group.RequirePrivacySet != demand.RequirePrivacySet ||
			!group.ModelAllowlist.Allows(demand.RequestedModel) || !group.ModelAllowlist.Allows(demand.MappedModel) {
			continue
		}
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		if gateway.channelService != nil {
			if _, err := gateway.channelService.GetChannelForGroupStrict(ctx, group.ID); err != nil {
				return nil, errOpsCapacityUnavailable
			}
		}
		route := WithAPIKeyGroupConstraint(ctx, &APIKey{AllowedAccountIDs: demand.AllowedAccountIDs})
		mapping, denied := gateway.ResolveChannelMappingAndRestrict(route, &group.ID, demand.MappedModel)
		model := strings.TrimSpace(mapping.MappedModel)
		candidates := byGroup[group.ID]
		if denied || gateway.checkChannelPricingRestriction(route, &group.ID, model) || !OpsCapacityCatalogModel(model) ||
			excelBPSGroupRequiresProtocol(candidates, &group.ID, model) {
			continue
		}
		if group.ProfitControlEnabled && demand.DownstreamRate != nil {
			downstream := *demand.DownstreamRate * group.PeakMultiplierAt(now)
			gate := &openAIProfitControlGate{groupID: group.ID, platform: group.Platform, pricingAt: now,
				threshold: clampProfitControlThreshold(downstream * (1 - (group.ProfitMinMargin + group.ProfitSafetyBuffer)))}
			route = context.WithValue(route, openAIProfitControlGateCtxKey{}, gate)
		}
		upstreamRestricted := gateway.needsUpstreamChannelRestrictionCheck(route, &group.ID)
		oauth := OpsCapacitySample{Platform: PlatformOpenAI, Model: model, GroupID: group.ID, Cause: "capacity"}
		backup := oauth
		impactScope := opsServiceImpactScope(demand, model, group, now)
		impactKnown := impactInventoryKnown
		for index := range candidates {
			account := &candidates[index]
			if !accountAllowedByAPIKeyGroup(route, account) || (group.RequireOAuthOnly && account.IsOpenAIApiKey()) {
				continue
			}
			sample := &oauth
			if account.IsOpenAIApiKey() {
				sample = &backup
			}
			if upstreamRestricted && gateway.isUpstreamModelRestrictedByChannel(route, group.ID, account, model, false) {
				sample.Unavailable++
				continue
			}
			eligibility := gateway.opsCapacityEligibility(route, account, group, demand.RequestedModel, model, now)
			if impactScope != "" && impactKnown && !opsServiceImpactCandidateKnown(route, account, group, model, eligibility, now) {
				impactKnown = false
			}
			switch eligibility {
			case "available":
				sample.Value++
			case "unavailable":
				sample.Unavailable++
			default:
				sample.Unknown++
			}
		}
		snapshot[opsOAuthCapacity] = append(snapshot[opsOAuthCapacity], oauth)
		if !group.RequireOAuthOnly {
			snapshot[opsAPICapacity] = append(snapshot[opsAPICapacity], backup)
			snapshot.addServiceImpact(impactScope, oauth, backup, impactKnown)
		}
	}
	return snapshot, ctx.Err()
}

func OpsCapacityCatalogModel(model string) bool {
	return strings.HasPrefix(model, "gpt-") && !IsGPTImageGenerationModel(model) && slices.ContainsFunc(openai.DefaultModels, func(item openai.Model) bool {
		return item.ID == model && (len(item.OutputModalities) == 0 || slices.Contains(item.OutputModalities, "text"))
	})
}

type opsCapacityWindow struct {
	snapshot opsCapacitySnapshot
	err      error
}

func (evaluator *OpsAlertEvaluatorService) evaluateCapacity(ctx context.Context, windows map[time.Time]opsCapacityWindow, rule *OpsAlertRule, filter OpsDashboardFilter, now time.Time, interval time.Duration) ([]*OpsAlertEvent, error) {
	writer, ok := evaluator.opsRepo.(opsCapacityEventWriter)
	if !ok || evaluator.opsService == nil {
		return nil, errOpsCapacityUnavailable
	}
	window, cached := windows[filter.StartTime]
	if !cached {
		window.snapshot, window.err = evaluator.opsService.collectOpsCapacity(ctx, filter.StartTime, filter.EndTime, now)
		windows[filter.StartTime] = window
	}
	if window.err != nil {
		return nil, errOpsCapacityUnavailable
	}
	samples := window.snapshot.forRule(rule, filter.GroupID)
	_, _, region := parseOpsAlertRuleScope(rule.Filters)
	silenced, err := evaluator.opsRepo.IsAlertSilenced(ctx, rule.ID, PlatformOpenAI, nil, region, now)
	if err != nil || silenced {
		return nil, err
	}
	muted := make(map[int64]bool)
	eligible := samples[:0]
	for _, sample := range samples {
		if _, checked := muted[sample.GroupID]; !checked {
			muted[sample.GroupID], err = evaluator.opsRepo.IsAlertSilenced(ctx, rule.ID, PlatformOpenAI, &sample.GroupID, region, now)
			if err != nil {
				return nil, err
			}
		}
		if !muted[sample.GroupID] {
			eligible = append(eligible, sample)
		}
	}
	return writer.AdvanceOpsCapacityEvents(ctx, rule, eligible, now, interval)
}
