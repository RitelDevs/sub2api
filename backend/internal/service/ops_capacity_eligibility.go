package service

import (
	"context"
	"math"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
)

type opsCapacitySchedulingThresholdsKey struct{}
type opsCapacityTicketConfigKey struct{}

func withOpsCapacitySchedulingThresholds(ctx context.Context, thresholds map[string]int) context.Context {
	return context.WithValue(ctx, opsCapacitySchedulingThresholdsKey{}, thresholds)
}

func withOpsCapacityTicketConfig(ctx context.Context, cfg config.OpenAICodexTicketConfig) context.Context {
	return context.WithValue(ctx, opsCapacityTicketConfigKey{}, cfg)
}

func opsCapacityWalletState(account *Account, now time.Time) string {
	if account == nil || !account.IsOpenAIApiKey() || now.IsZero() {
		return "unknown"
	}
	if account.Status == StatusError && account.ErrorMessage == UpstreamBalanceExhaustedError {
		return "exhausted"
	}
	walletHold := account.TempUnschedulableReason == string(OpenAIWalletExhaustedReason)
	until := account.TempUnschedulableUntil
	if walletHold && until != nil && now.Before(*until) {
		return "exhausted"
	}
	if upstreamBillingProbeTargetIsOfficialAPI(account.GetCredential("base_url")) {
		return "unknown"
	}
	snapshot := opsBalanceProbeSnapshot(account.Extra)
	if snapshot != nil && snapshot.Balance != nil && snapshot.Balance.MonitorAttemptAt != nil {
		snapshot = opsMonitorBalanceObservation(snapshot.Balance, now)
	}
	if UpstreamBalanceConfirmsExhaustion(snapshot, now) {
		return "exhausted"
	}
	if UpstreamBalanceAllowsRecovery(snapshot, now) && (!walletHold || (until != nil && snapshot.LastAttemptAt.After(*until))) {
		return "positive"
	}
	return "unknown"
}

func (s *OpenAIGatewayService) opsCapacityEligibility(ctx context.Context, account *Account, group *Group, requestedModel, effectiveModel string, now time.Time) string {
	requestedModel, effectiveModel = strings.TrimSpace(requestedModel), strings.TrimSpace(effectiveModel)
	if ctx == nil || ctx.Err() != nil || now.IsZero() || account == nil || account.ID <= 0 || group == nil || group.ID <= 0 || requestedModel == "" || effectiveModel == "" {
		return "unknown"
	}
	if (!account.IsOpenAIOAuth() && !account.IsOpenAIApiKey()) || account.IsShadow() || account.IsSyntheticUITest() ||
		!account.matchesSchedulingGroup(&group.ID) || !accountAllowedByAPIKeyGroup(ctx, account) ||
		(group.RequirePrivacySet && !account.IsPrivacySet()) || (group.RequireOAuthOnly && !account.IsOpenAIOAuth()) ||
		!account.IsActive() || !account.Schedulable || account.PerformancePaused || account.Concurrency <= 0 ||
		hasOpenAIRejectedAccessToken(account) || HasUpstreamCostGuardHold(account.Extra) ||
		(account.AutoPauseOnExpired && account.ExpiresAt != nil && !now.Before(*account.ExpiresAt)) {
		return "unavailable"
	}
	for _, until := range []*time.Time{account.TempUnschedulableUntil, account.OverloadUntil, account.RateLimitResetAt} {
		if until != nil && now.Before(*until) {
			return "unavailable"
		}
	}
	if account.RequireInitialProxy() && (account.ProxyID == nil || account.Proxy == nil || account.Proxy.ID != *account.ProxyID || !IsInitialStaticProxy(account.Proxy, now)) {
		return "unavailable"
	}
	if account.IsOpenAIApiKey() && opsCapacityAccountQuotaExceeded(account, now) {
		return "unavailable"
	}
	view := account.CopySchedulerSnapshot()
	account = &view
	if account.IsOpenAIAgentIdentity() || account.IsExcelOAuth() || account.IsExcelBPSEnabledForModel(effectiveModel) ||
		account.IsPrismBrowserEnabledForModel(effectiveModel) || account.IsCopilotSDKEnabled() ||
		!account.IsModelAllowedInGroup(&group.ID, effectiveModel) || !openAISchedulingModelSupported(ctx, account, effectiveModel) ||
		resolveOpenAIAccountUpstreamModelForRequest(account, effectiveModel, false) != effectiveModel ||
		shouldForwardOpenAIResponsesViaRawChatCompletions(account) || !account.SupportsOpenAIEndpointCapability(OpenAIEndpointCapabilityResponses) ||
		gatewayBorrowEligibilityReason(ctx, account, effectiveModel, false) != "" ||
		account.IsQualityModelIsolated(effectiveModel) || account.hasQualityModelCooldown(effectiveModel) ||
		account.Extra[QualityGroupIsolationKey] != nil {
		return "unavailable"
	}
	quality, _ := account.Extra["quality_candy"].(map[string]any)
	if account.IsOpenAIOAuth() && quality["state"] == "degraded" {
		return "unavailable"
	}
	for _, model := range account.modelRateLimitKeysForRequest(ctx, effectiveModel) {
		if until := account.modelRateLimitResetAt(model); until != nil && now.Before(*until) {
			return "unavailable"
		}
	}
	if s.opsCapacityRuntimeBlocked(account, effectiveModel, now) || opsCapacityQuotaPaused(ctx, account, now) {
		return "unavailable"
	}
	if account.IsOpenAIApiKey() {
		wallet := opsCapacityWalletState(account, now)
		if wallet == "exhausted" {
			return "unavailable"
		}
		if group.ProfitControlEnabled {
			rate := account.RateMultiplier
			if rate == nil || math.IsNaN(*rate) || math.IsInf(*rate, 0) || *rate < 0 {
				return "unavailable"
			}
			gate, _ := ctx.Value(openAIProfitControlGateCtxKey{}).(*openAIProfitControlGate)
			if gate == nil || gate.groupID != group.ID {
				return "unknown"
			}
			if profitControlOverThreshold(*rate, gate.threshold) {
				return "unavailable"
			}
		}
		if wallet != "positive" || strings.TrimSpace(account.GetOpenAIApiKey()) == "" {
			return "unknown"
		}
	} else {
		if account.GetBaseRPM() > 0 {
			rpm, ok := accountRPMStateFromContext(ctx, account)
			if !ok || rpm.Current < 0 {
				return "unknown"
			}
			if account.CheckRPMSchedulability(rpm.Current) == WindowCostNotSchedulable {
				return "unavailable"
			}
		}
		if strings.TrimSpace(account.GetOpenAIAccessToken()) == "" || !openAICodexSnapshotIdentityTrusted(account) || account.HasManagedOpenAIConnections() {
			return "unknown"
		}
		if expires := account.GetOpenAITokenExpiresAt(); expires != nil && !now.Before(*expires) {
			return "unknown"
		}
		if result := s.opsCapacityTicketGate(ctx, account, effectiveModel); result != "" {
			return result
		}
	}
	if s == nil {
		return "unknown"
	}
	return "available"
}

func opsCapacityAccountQuotaExceeded(account *Account, now time.Time) bool {
	if limit := account.GetQuotaLimit(); limit > 0 && account.GetQuotaUsed() >= limit {
		return true
	}
	daily := account.GetQuotaDailyLimit() > 0 && account.GetQuotaDailyUsed() >= account.GetQuotaDailyLimit()
	weekly := account.GetQuotaWeeklyLimit() > 0 && account.GetQuotaWeeklyUsed() >= account.GetQuotaWeeklyLimit()
	if !daily && !weekly {
		return false
	}
	zone, err := time.LoadLocation(account.GetQuotaResetTimezone())
	if err != nil {
		zone = time.UTC
	}
	dailyStart := account.getExtraTime("quota_daily_start")
	weeklyStart := account.getExtraTime("quota_weekly_start")
	if account.GetQuotaDailyResetMode() == "fixed" {
		daily = daily && !dailyStart.Before(lastFixedDailyReset(account.GetQuotaDailyResetHour(), zone, now))
	} else {
		daily = daily && now.Sub(dailyStart) < 24*time.Hour
	}
	if account.GetQuotaWeeklyResetMode() == "fixed" {
		weekly = weekly && !weeklyStart.Before(lastFixedWeeklyReset(account.GetQuotaWeeklyResetDay(), account.GetQuotaWeeklyResetHour(), zone, now))
	} else {
		weekly = weekly && now.Sub(weeklyStart) < 7*24*time.Hour
	}
	return daily || weekly
}

func opsCapacityQuotaPaused(ctx context.Context, account *Account, now time.Time) bool {
	thresholds, _ := ctx.Value(opsCapacitySchedulingThresholdsKey{}).(map[string]int)
	if EvaluateAccountSchedulingThreshold(account, thresholds, now).ShouldPause {
		return true
	}
	reset := ResolveOpenAIAutoResetCreditConfig(account)
	pause5h, pause7d := resolveOpenAIQuotaAutoPauseThresholds(ctx, account)
	blocked := func(window string, threshold, resetThreshold float64, resetDisabled bool) bool {
		used, known := resolveOpenAIQuotaUtilization(account.Extra, window, now)
		if !known {
			return false
		}
		canReset := reset.Enabled && !resetDisabled && resetThreshold > 0
		if used >= 1 || (canReset && used >= resetThreshold) {
			return true
		}
		if threshold <= 0 || used < threshold || resolveAccountExtraBool(account.Extra, "auto_pause_"+window+"_disabled") {
			return false
		}
		state := openAIAutoResetStateFromExtra(account.Extra)
		return !canReset || state == nil || state.Status != OpenAIAutoResetStatusAvailable || state.AvailableCount <= 0 || openAIAutoResetStateStale(state, now)
	}
	return blocked("5h", pause5h, reset.Threshold5h, reset.Disabled5h) || blocked("7d", pause7d, reset.Threshold7d, reset.Disabled7d)
}

func (s *OpenAIGatewayService) opsCapacityRuntimeBlocked(account *Account, model string, now time.Time) bool {
	if s == nil {
		return false
	}
	if key, valid := openAIAccountModelTransientKey(account.ID, model); valid && s.openaiModelTransient != nil {
		state := s.openaiModelTransient
		state.mu.Lock()
		entry := state.entries[key]
		state.mu.Unlock()
		if now.Before(entry.blockUntil) {
			return true
		}
	}
	if key, valid := openAIProxyStreamCircuitKeyForAccount(account); valid && s.openaiProxyStreamCircuit != nil {
		circuit := s.openaiProxyStreamCircuit
		circuit.mu.Lock()
		entry := circuit.entries[key]
		circuit.mu.Unlock()
		return !circuit.settings.disabled && now.Before(entry.blockedUntil)
	}
	return false
}

func (s *OpenAIGatewayService) opsCapacityTicketGate(ctx context.Context, account *Account, model string) string {
	if s == nil || !isOpenAICodexTicketAccount(account, model) || openAICodexSkipHarvest(account) {
		return ""
	}
	cfg, known := ctx.Value(opsCapacityTicketConfigKey{}).(config.OpenAICodexTicketConfig)
	if !known {
		if s.settingService != nil {
			return "unknown"
		}
		cfg = s.openAICodexTicketConfig()
	}
	if !cfg.Enabled || !cfg.FailClosed {
		return ""
	}
	for _, gated := range cfg.Models {
		if normalizeOpenAICodexTicketModel(gated) == model {
			if _, stored := s.openaiCodexTickets.Load(openAICodexTicketKey(account.ID, model)); stored || account.Extra[openAICodexTicketExtraKey(model)] != nil {
				return "unknown"
			}
			return "unavailable"
		}
	}
	return ""
}
