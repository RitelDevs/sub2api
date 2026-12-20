package service

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"sync"
	"time"
)

type opsImpactWriter interface {
	AdvanceOpsServiceImpact(context.Context, *OpsAlertRule, *OpsAlertRule, []OpsServiceImpactSample, time.Time, time.Time, string, time.Time) ([]*OpsAlertEvent, error)
}

type opsImpactGuard interface {
	PendingOpsServiceImpact(context.Context, string, time.Time) (bool, error)
	RetireInactiveOpsImpact(context.Context) error
}

type opsImpactRules struct {
	primary, backup *OpsAlertRule
}

func opsImpactPair(rules []*OpsAlertRule) (opsImpactRules, bool) {
	var pair opsImpactRules
	for _, rule := range rules {
		if !isOpsCapacityRule(rule) || (rule.MetricType != opsOAuthCapacity && rule.MetricType != opsAPICapacity) {
			continue
		}
		_, _, region := parseOpsAlertRuleScope(rule.Filters)
		if rule.ID <= 0 || rule.UpdatedAt.IsZero() || region != nil {
			return pair, false
		}
		target := &pair.primary
		if rule.MetricType == opsAPICapacity {
			target = &pair.backup
		}
		if *target != nil {
			return pair, false
		}
		*target = rule
	}
	return pair, pair.primary != nil && pair.backup != nil && pair.primary.ID != pair.backup.ID
}

func (pair opsImpactRules) allowed(ctx context.Context, repo OpsRepository, cfg *OpsAlertRuntimeSettings, groupID int64, now time.Time) (bool, error) {
	if cfg == nil || groupID <= 0 {
		return false, nil
	}
	for _, rule := range []*OpsAlertRule{pair.primary, pair.backup} {
		_, scoped, _ := parseOpsAlertRuleScope(rule.Filters)
		if scoped != nil && *scoped != groupID || isOpsAlertSilenced(now, rule, &OpsAlertEvent{Severity: rule.Severity}, cfg.Silencing) {
			return false, nil
		}
		for _, scope := range []*int64{nil, &groupID} {
			muted, err := repo.IsAlertSilenced(ctx, rule.ID, PlatformOpenAI, scope, nil, now)
			if err != nil || muted {
				return false, err
			}
		}
	}
	return true, nil
}

func (evaluator *OpsAlertEvaluatorService) evaluateServiceImpact(ctx context.Context, rules []*OpsAlertRule, windows map[time.Time]opsCapacityWindow, cfg *OpsAlertRuntimeSettings, now time.Time, interval time.Duration) ([]*OpsAlertEvent, error) {
	if guard, supported := evaluator.opsRepo.(opsImpactGuard); supported {
		if err := guard.RetireInactiveOpsImpact(ctx); err != nil {
			return nil, err
		}
	}
	writer, supported := evaluator.opsRepo.(opsImpactWriter)
	pair, paired := opsImpactPair(rules)
	if !supported || !paired || interval <= 0 {
		return nil, nil
	}
	var snapshot opsCapacitySnapshot
	var chosenStart time.Time
	var observationErr error
	allowed := make(map[int64]bool)
	for _, rule := range []*OpsAlertRule{pair.primary, pair.backup} {
		start := now.Truncate(time.Minute).Add(-time.Duration(max(1, rule.WindowMinutes)) * time.Minute)
		window, present := windows[start]
		if !present || window.err != nil {
			snapshot, observationErr = nil, window.err
			break
		}
		if start.After(chosenStart) {
			snapshot, chosenStart = window.snapshot, start
		}
	}
	samples := snapshot.impactSamples()
	eligible := samples[:0]
	for _, sample := range samples {
		if _, checked := allowed[sample.GroupID]; !checked {
			allowed[sample.GroupID], observationErr = pair.allowed(ctx, evaluator.opsRepo, cfg, sample.GroupID, now)
			if observationErr != nil {
				eligible = nil
				break
			}
		}
		if allowed[sample.GroupID] {
			eligible = append(eligible, sample)
		}
	}
	events, err := writer.AdvanceOpsServiceImpact(ctx, pair.primary, pair.backup, eligible, now, now.Add(interval), "", time.Time{})
	return events, errors.Join(err, observationErr)
}

func opsServiceImpactFailureScope(ctx context.Context, key *APIKey, requested, mapped, effective string, cause error, now time.Time) string {
	if ctx == nil || ctx.Err() != nil || key == nil || key.ID <= 0 || key.Group == nil || key.GroupID == nil || *key.GroupID != key.Group.ID ||
		key.TeamID != nil || key.User == nil || key.UserID <= 0 || key.User.ID != key.UserID || key.User.Role != RoleUser ||
		!key.IsActive() || !key.User.IsActive() || key.User.DeletedAt != nil || key.IsExpired() || key.IsQuotaExhausted() ||
		MapAPIKeyModel(key, requested) != mapped || openAICompositePoolActive(ctx) || isControlledExperiment(ctx) ||
		ctx.Value(qualityProbeContextKey{}) != nil || ctx.Value(aiOpsRecoveryProbeKey{}) != nil || ctx.Value(openAIFileProbe{}) != nil ||
		IsOpenAICodexStateProbeRequest(ctx) || openAIAgentRecoveryBound(ctx) || openAISameAccountRetryFromContext(ctx).accountID > 0 ||
		errors.Is(cause, ErrOpenAIRPMUnavailable) || errors.Is(cause, ErrOpenAIMediaUnavailable) || errors.Is(cause, ErrPriorityLatencyUnavailable) {
		return ""
	}
	var unavailable openAINoAvailableSelectionError
	if !errors.As(cause, &unavailable) && !errors.Is(cause, ErrOpenAIRPMExhausted) {
		return ""
	}
	if media, _ := ctx.Value(mediaRouteKey{}).(*mediaRoute); media != nil && media.required != 0 {
		return ""
	}
	if _, guardian := openAIGuardianParentAffinityFromContext(ctx); guardian {
		return ""
	}
	gate, _ := ctx.Value(openAIProfitControlGateCtxKey{}).(*openAIProfitControlGate)
	if (gate != nil) != key.Group.ProfitControlEnabled || (gate != nil && (key.User.SubsiteID != nil || AgentBillingTermsFromContext(ctx) != nil)) {
		return ""
	}
	demand := OpsCapacityDemand{GroupID: key.Group.ID, RequestedModel: requested, MappedModel: mapped,
		AllowedAccountIDs: key.AllowedAccountIDs, RequirePrivacySet: key.Group.RequirePrivacySet, RequireOAuthOnly: key.Group.RequireOAuthOnly}
	return opsServiceImpactQualifiedScope(demand, effective, key.Group, now, gate)
}

type opsImpactFailure struct {
	groupID int64
	at      time.Time
}

type opsImpactQueue struct {
	mu      sync.Mutex
	waiting map[string]opsImpactFailure
	order   []string
	running bool
}

func (queue *opsImpactQueue) add(scope string, failure opsImpactFailure) bool {
	queue.mu.Lock()
	defer queue.mu.Unlock()
	if queue.waiting == nil {
		queue.waiting = make(map[string]opsImpactFailure)
	}
	if _, exists := queue.waiting[scope]; exists {
		return false
	}
	if len(queue.order) >= 1024 {
		slog.Warn("ops.service_impact.queue_full")
		return false
	}
	queue.waiting[scope] = failure
	queue.order = append(queue.order, scope)
	if queue.running {
		return false
	}
	queue.running = true
	return true
}

func (queue *opsImpactQueue) next() (string, opsImpactFailure) {
	queue.mu.Lock()
	defer queue.mu.Unlock()
	if len(queue.order) == 0 {
		queue.running = false
		return "", opsImpactFailure{}
	}
	scope := queue.order[0]
	queue.order[0] = ""
	queue.order = queue.order[1:]
	failure := queue.waiting[scope]
	delete(queue.waiting, scope)
	return scope, failure
}

func (service *OpsService) ObserveOpenAIServiceImpact(ctx context.Context, key *APIKey, requested, mapped, effective string, cause error) {
	if service == nil || !service.IsMonitoringEnabled(ctx) {
		return
	}
	writer, supported := service.opsRepo.(opsImpactWriter)
	if !supported {
		return
	}
	now := time.Now().UTC()
	scope := opsServiceImpactFailureScope(ctx, key, requested, mapped, effective, cause, now)
	if scope == "" {
		return
	}
	if service.openAIGatewayService != nil && service.openAIGatewayService.strictOpenAISessionAffinity(key.GroupID, PlatformOpenAI, "") {
		return
	}
	if service.impactPending.add(scope, opsImpactFailure{groupID: key.Group.ID, at: now}) {
		go service.drainImpactFailures(writer)
	}
}

func (service *OpsService) drainImpactFailures(writer opsImpactWriter) {
	for {
		scope, failure := service.impactPending.next()
		if scope == "" {
			return
		}
		service.recordServiceImpactFailure(writer, scope, failure.groupID, failure.at)
	}
}

func (service *OpsService) recordServiceImpactFailure(writer opsImpactWriter, scope string, groupID int64, now time.Time) {
	bounded, cancel := context.WithTimeout(context.Background(), opsRuntimeSettingsRefreshTimeout)
	defer cancel()
	if guard, supported := writer.(opsImpactGuard); supported {
		pending, err := guard.PendingOpsServiceImpact(bounded, scope, now)
		if err != nil || !pending {
			return
		}
	}
	rules, err := service.opsRepo.ListAlertRules(bounded)
	if err != nil {
		return
	}
	pair, paired := opsImpactPair(rules)
	if !paired {
		return
	}
	cfg := defaultOpsAlertRuntimeSettings()
	if service.settingRepo != nil {
		raw, readErr := service.settingRepo.GetValue(bounded, SettingKeyOpsAlertRuntimeSettings)
		if readErr != nil || json.Unmarshal([]byte(raw), cfg) != nil {
			return
		}
		normalizeOpsAlertSilencingSettings(&cfg.Silencing)
	}
	if allowed, checkErr := pair.allowed(bounded, service.opsRepo, cfg, groupID, now); !allowed || checkErr != nil {
		return
	}
	if _, err := writer.AdvanceOpsServiceImpact(bounded, pair.primary, pair.backup, nil, time.Time{}, time.Time{}, scope, now); err != nil {
		slog.Warn("ops.service_impact.write_failed")
	}
}
