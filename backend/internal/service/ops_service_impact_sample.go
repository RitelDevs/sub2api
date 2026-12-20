package service

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
)

const opsServiceImpactMetric = "service_unavailable"

type OpsServiceImpactSample struct {
	Scope   string
	GroupID int64
	Model   string
	State   string
}

func opsServiceImpactScope(demand OpsCapacityDemand, model string, group *Group, now time.Time) string {
	return opsServiceImpactQualifiedScope(demand, model, group, now, nil)
}

func opsServiceImpactQualifiedScope(demand OpsCapacityDemand, model string, group *Group, now time.Time, gate *openAIProfitControlGate) string {
	requested, mapped := strings.TrimSpace(demand.RequestedModel), strings.TrimSpace(demand.MappedModel)
	if now.IsZero() || group == nil || group.ID <= 0 || group.ID != demand.GroupID || !group.IsActive() || group.Platform != PlatformOpenAI ||
		group.ClaudeCodeOnly || group.RequireOAuthOnly || demand.RequireOAuthOnly || group.RequirePrivacySet != demand.RequirePrivacySet ||
		requested == "" || !strings.HasPrefix(strings.ToLower(mapped), "gpt-") || strings.ContainsAny(requested+mapped, "*\x00\r\n") ||
		IsGPTImageGenerationModel(requested) || IsGPTImageGenerationModel(mapped) || !OpsCapacityCatalogModel(model) ||
		!group.ModelAllowlist.Allows(requested) || !group.ModelAllowlist.Allows(mapped) {
		return ""
	}
	allowed := append([]int64{}, demand.AllowedAccountIDs...)
	slices.Sort(allowed)
	allowed = slices.Compact(allowed)
	if len(allowed) > 0 && allowed[0] <= 0 {
		return ""
	}
	var threshold *float64
	if group.ProfitControlEnabled {
		if (gate == nil && (demand.DownstreamRate == nil || *demand.DownstreamRate < 0)) ||
			ValidateProfitControlConfig(group.Platform, true, group.ProfitMinMargin, group.ProfitSafetyBuffer) != nil ||
			ValidatePeakRateConfig(group.SubscriptionType, group.PeakRateEnabled, group.PeakStart, group.PeakEnd, group.PeakRateMultiplier) != nil {
			return ""
		}
		var limit float64
		if gate != nil {
			if gate.groupID != group.ID || gate.platform != PlatformOpenAI || gate.pricingAt.IsZero() {
				return ""
			}
			limit = gate.threshold
		} else {
			limit = *demand.DownstreamRate * group.PeakMultiplierAt(now) * (1 - (group.ProfitMinMargin + group.ProfitSafetyBuffer))
		}
		if math.IsInf(limit, 0) || math.IsNaN(limit) || limit < 0 {
			return ""
		}
		threshold = &limit
	}
	canonical, err := json.Marshal([]any{"openai-responses-v1", group.ID, requested, mapped, model, allowed,
		group.RequirePrivacySet, group.StreamOnly, group.CodexCLIOnly, group.BlockSubagents, threshold})
	if err != nil {
		return ""
	}
	digest := sha256.Sum256(canonical)
	return hex.EncodeToString(digest[:16])
}

func opsServiceImpactCandidateKnown(ctx context.Context, account *Account, group *Group, model, eligibility string, now time.Time) bool {
	if account == nil || account.Status == "" || (eligibility != "available" && eligibility != "unavailable") {
		return false
	}
	if status, _ := ResolveCodexAccountAvailability(account, now); status != CodexAccountAvailabilityAvailable {
		return true
	}
	if eligibility == "unavailable" {
		view := account.CopySchedulerSnapshot()
		account = &view
		if !account.IsModelAllowedInGroup(&group.ID, model) || !openAISchedulingModelSupported(ctx, account, model) {
			return true
		}
	}
	if account.IsOpenAIAgentIdentity() || account.IsExcelOAuth() || account.IsExcelBPSEnabledForModel(model) ||
		account.IsPrismBrowserEnabledForModel(model) || account.IsCopilotSDKEnabled() || account.IsSIWCEnabled() ||
		account.IsOpenAIPersonalAccessToken() || account.HasManagedOpenAIConnections() || shouldForwardOpenAIResponsesViaRawChatCompletions(account) {
		return false
	}
	if group.ProfitControlEnabled && account.IsOpenAIApiKey() {
		rate := account.RateMultiplier
		if rate == nil || math.IsNaN(*rate) || math.IsInf(*rate, 0) || *rate < 0 {
			return false
		}
	}
	if eligibility == "unavailable" && (!account.IsOpenAIOAuth() || !opsCapacityQuotaPaused(ctx, account, now)) {
		return true
	}
	if account.IsOpenAIApiKey() {
		supported, _ := account.Extra["openai_responses_supported"].(bool)
		return supported
	}
	weekly := opsCodexCapacityWindow(account, now)
	if weekly.Status != "ok" || weekly.UsedPercent == nil || weekly.ResetsAt == nil {
		return false
	}
	observed := codexUpdatesTime(account.Extra)
	used, known := resolveAccountExtraNumber(account.Extra, "codex_5h_used_percent")
	minutes, _ := resolveAccountExtraNumber(account.Extra, "codex_5h_window_minutes")
	reset := opsTime(account.Extra["codex_5h_reset_at"])
	if observed.IsZero() || observed.After(now) || now.Sub(observed) > opsOAuthCapacityFreshness ||
		!known || !validOpenAI429Percent(used) || minutes != 5*60 || reset == nil || !reset.After(now) {
		return false
	}
	if raw, exists := account.Extra[CodexUsageFieldVersionsKey]; exists {
		versions, _ := raw.(map[string]any)
		stamp := strconv.FormatInt(observed.UnixNano(), 10)
		for _, name := range []string{"codex_5h_used_percent", "codex_5h_window_minutes", "codex_5h_reset_at"} {
			if versions[name] != stamp {
				return false
			}
		}
	}
	return eligibility != "available" || (used < 100 && *weekly.UsedPercent < 100)
}

func (snapshot opsCapacitySnapshot) addServiceImpact(scope string, oauth, backup OpsCapacitySample, known bool) {
	if scope == "" || oauth.GroupID != backup.GroupID || oauth.Model != backup.Model {
		return
	}
	state := "unknown"
	if known && oauth.Unknown == 0 && backup.Unknown == 0 && oauth.Value >= 0 && backup.Value >= 0 {
		state = "exhausted"
		if oauth.Value > 0 || backup.Value > 0 {
			state = "available"
		}
	}
	impact := &OpsServiceImpactSample{Scope: scope, GroupID: oauth.GroupID, Model: oauth.Model, State: state}
	snapshot[opsServiceImpactMetric] = append(snapshot[opsServiceImpactMetric], OpsCapacitySample{Impact: impact})
}

func (snapshot opsCapacitySnapshot) impactSamples() []OpsServiceImpactSample {
	samples := make([]OpsServiceImpactSample, 0, len(snapshot[opsServiceImpactMetric]))
	positions := make(map[string]int)
	for _, raw := range snapshot[opsServiceImpactMetric] {
		impact := raw.Impact
		if impact == nil || impact.Scope == "" {
			continue
		}
		if position, found := positions[impact.Scope]; found {
			if samples[position] != *impact {
				samples[position].State = "unknown"
			}
			continue
		}
		positions[impact.Scope] = len(samples)
		samples = append(samples, *impact)
	}
	return samples
}
