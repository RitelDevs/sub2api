package service

import (
	"context"
	"math"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
)

func NetworkToolOperation(path string) string {
	switch path {
	case "/v1/tools/search", "/v1/tools/fetch", "/v1/tools/find_in_page", "/v1/tools/image_search", "/v1/tools/weather", "/v1/tools/finance":
		return strings.TrimPrefix(path, "/v1/tools/")
	}
	return ""
}

func HasNativeNetworkTool(platform, operation string) bool {
	return (platform == PlatformDeepseek || platform == PlatformComposite) && (operation == "search" || operation == "fetch")
}

type networkToolProbeKey struct{}

type nativeNetworkFetchKey struct{}

func WithNativeNetworkOperation(ctx context.Context, operation string) context.Context {
	if operation == "fetch" {
		return context.WithValue(ctx, nativeNetworkFetchKey{}, true)
	}
	return ctx
}

type networkToolProbe struct {
	keyID          int64
	operation      string
	requireContent bool
}

func WithNetworkToolProbe(ctx context.Context, keyID int64, operation string, requireContent bool) context.Context {
	return context.WithValue(ctx, networkToolProbeKey{}, networkToolProbe{keyID, operation, requireContent || operation != "search"})
}

type codexVideoGroupProbe struct{}

// WithCodexVideoGroupProbe narrows a Files or Responses probe without
// changing the original request's billing kind.
func WithCodexVideoGroupProbe(ctx context.Context) context.Context {
	return context.WithValue(ctx, codexVideoGroupProbe{}, true)
}

// GatewayGroupRouter shares the OpenAI scheduler's bridge policy and tool
// cache. Embedding preserves the ordinary group binding cache.
type GatewayGroupRouter struct {
	*GatewayService
	OpenAI *OpenAIGatewayService
}

func (r GatewayGroupRouter) ProbeAPIKeyGroup(ctx context.Context, group *Group, model, kind string) (APIKeyGroupAvailability, error) {
	if video, _ := ctx.Value(codexVideoGroupProbe{}).(bool); video {
		if r.OpenAI == nil || group == nil || (group.Platform != PlatformOpenAI && group.Platform != PlatformComposite) {
			return APIKeyGroupAvailability{}, nil
		}
		ctx = r.OpenAI.withOpenAIVideoSchedulingChannelContext(ctx, &group.ID)
		ctx = WithRequestStreamMode(ctx, RequestStreamModeNonStream)
	}
	return r.GatewayService.ProbeAPIKeyGroup(ctx, group, model, kind)
}

// ProbeAPIKeyGroup checks scheduler eligibility without reserving slots,
// registering sessions, setting account errors, or binding sticky accounts.
func (s *GatewayService) ProbeAPIKeyGroup(ctx context.Context, group *Group, model, kind string) (APIKeyGroupAvailability, error) {
	if primary, restricted := primaryOnlyGroupFromContext(ctx); restricted && (group == nil || group.ID != primary) {
		return APIKeyGroupAvailability{}, nil
	}
	ctx = s.withGroupContext(ctx, group)
	platform, forced := PlatformDeepseek, true
	if group == nil {
		return APIKeyGroupAvailability{}, nil
	}
	publicModel := model
	capability := OpenAIEndpointCapabilityDeepseekTools
	var fileOwner int64
	video, _ := ctx.Value(codexVideoGroupProbe{}).(bool)
	if video && kind == DeepseekToolsGroupKind {
		// Staged uploads have neither a model nor an upstream Files owner.
		platform = PlatformOpenAI
	} else if kind == DeepseekToolsGroupKind {
		if probe, ok := ctx.Value(networkToolProbeKey{}).(networkToolProbe); ok {
			return s.probeNetworkTool(ctx, group, probe)
		}
		probe, _ := ctx.Value(openAIFileProbe{}).(bool)
		if probe && group.Platform == PlatformOpenAI {
			platform = PlatformOpenAI
			capability = OpenAIEndpointCapabilityFiles
			ctx = WithOpenAIFileScope(ctx)
		} else if group.Platform != PlatformDeepseek && group.Platform != PlatformComposite {
			return APIKeyGroupAvailability{}, nil
		}
		if fileID, ok := ctx.Value(deepseekGroupFileKey{}).(string); ok {
			userID, _ := ctx.Value(ctxkey.UserID).(int64)
			binding, err := lookupDeepseekFileBinding(ctx, s.cache, userID, []string{fileID})
			if err != nil {
				return APIKeyGroupAvailability{}, err
			}
			fileOwner = binding.accountID
		}
	} else {
		var err error
		ctx, platform, forced, err = s.resolvePlatform(ctx, &group.ID, group, model)
		if err != nil {
			return APIKeyGroupAvailability{}, nil
		}
		if group.Platform == PlatformComposite {
			decision, ok, err := s.resolveCompositeRouteDecision(ctx, group, model, CompositeRouteEndpointAny)
			if err != nil {
				return APIKeyGroupAvailability{}, err
			}
			if !ok {
				return APIKeyGroupAvailability{}, nil
			}
			// Pools retain the public model; each candidate applies its own mapping.
			if !isCompositePoolDecision(decision) {
				model = decision.UpstreamModel
			}
			ctx = WithCompositeRouteDecision(ctx, decision)
		}
	}
	if key, ok := ctx.Value(image26ProbeKey{}).(*APIKey); ok && kind == "image" {
		if model != publicModel || platform != PlatformOpenAI || key.Group != group {
			return APIKeyGroupAvailability{}, nil
		}
		poolCtx, pool, err := image26PoolContext(ctx, s.cfg, s.channelService, s.accountRepo, key, model)
		if err != nil {
			return APIKeyGroupAvailability{}, nil
		}
		return s.probeGroupCapacity(poolCtx, pool, PlatformOpenAI, true, model, kind, "", false, 0)
	}
	if kind == "token" {
		ctx, _ = WithGatewayTokenRequestPricing(ctx)
		ctx = s.withGatewayProfitControlGate(ctx, &group.ID)
	}
	if s.checkChannelPricingRestriction(ctx, &group.ID, model) {
		return APIKeyGroupAvailability{}, nil
	}
	if video {
		capability = OpenAIEndpointCapabilityCodexVideoRead
	}
	return s.probeGroupCapacity(ctx, group, platform, forced, model, kind, capability, false, fileOwner)
}

func networkToolPoolAllowed(pool *Group, poolID int64, model string) bool {
	return poolID > 0 && pool != nil && pool.ID == poolID && pool.Platform == PlatformOpenAI && pool.IsActive() &&
		(!pool.ModelAllowlistEnabled() || pool.ModelAllowlist.Allows(model))
}

func (s *GatewayService) probeNetworkTool(ctx context.Context, caller *Group, probe networkToolProbe) (APIKeyGroupAvailability, error) {
	if s.cfg == nil || caller.ID <= 0 || !caller.IsActive() || NetworkToolOperation("/v1/tools/"+probe.operation) == "" {
		return APIKeyGroupAvailability{}, nil
	}
	legacyOperation := probe.operation == "search" || probe.operation == "fetch"
	shared := s.cfg.Gateway.NetworkTools.EnabledForKey(probe.keyID)
	if !shared && !legacyOperation {
		return APIKeyGroupAvailability{}, nil
	}
	if shared && HasNativeNetworkTool(caller.Platform, probe.operation) {
		native, err := s.probeGroupCapacity(WithNativeNetworkOperation(ctx, probe.operation), caller, PlatformDeepseek, true, "", DeepseekToolsGroupKind, OpenAIEndpointCapabilityDeepseekTools, false, 0)
		if err != nil || native.Available {
			return native, err
		}
	}
	if s.cfg.RunMode == config.RunModeSimple || s.groupRepo == nil {
		return APIKeyGroupAvailability{}, nil
	}
	pools, model := s.cfg.Gateway.NetworkToolPools(caller.Platform, probe.keyID)
	for _, poolID := range pools {
		if primary, restricted := primaryOnlyGroupFromContext(ctx); restricted && poolID != primary {
			return APIKeyGroupAvailability{}, nil
		}
		pool, err := s.groupRepo.GetByIDLite(ctx, poolID)
		if err != nil {
			return APIKeyGroupAvailability{}, err
		}
		if !networkToolPoolAllowed(pool, poolID, model) || s.checkChannelPricingRestriction(ctx, &poolID, model) {
			return APIKeyGroupAvailability{}, nil
		}
		poolCtx := ctx
		if mapping := s.ResolveChannelMapping(ctx, pool.ID, model); mapping.Mapped {
			poolCtx = WithOpenAIAlphaSearchForwardModel(ctx, mapping.MappedModel)
		}
		available, err := s.probeGroupCapacity(poolCtx, pool, PlatformOpenAI, true, model, DeepseekToolsGroupKind, OpenAIEndpointCapabilityAlphaSearch, probe.requireContent, 0)
		if err != nil || available.Available {
			return available, err
		}
	}
	return APIKeyGroupAvailability{}, nil
}

func (s *GatewayService) probeGroupCapacity(ctx context.Context, schedulingGroup *Group, platform string, forced bool, model, kind string, capability OpenAIEndpointCapability, requireContent bool, fileOwner int64) (APIKeyGroupAvailability, error) {
	accounts, _, err := s.listSchedulableAccounts(ctx, &schedulingGroup.ID, platform, forced)
	if err != nil {
		return APIKeyGroupAvailability{}, err
	}
	ctx = s.withWindowCostPrefetch(ctx, accounts)
	ctx = s.withRPMPrefetch(ctx, accounts)
	eligible := make([]AccountWithConcurrency, 0, len(accounts))
	scope, isolated := image26Scope(ctx)
	for i := range accounts {
		account := &accounts[i]
		if isolated {
			account = scope.modelView(ctx, account, model)
			if account == nil || !isOpenAICompatibleAccountEligibleForRequestBeforeProfit(ctx, account, &schedulingGroup.ID, platform, model, false, "") {
				continue
			}
		}
		if capability == OpenAIEndpointCapabilityAlphaSearch && requireContent && account.IsOpenAIPersonalAccessToken() {
			continue
		}
		if capability == OpenAIEndpointCapabilityCodexVideoRead {
			if !account.matchesSchedulingGroup(&schedulingGroup.ID) || !isOpenAICompatibleAccountEligibleForRequestBeforeProfit(
				ctx, account, &schedulingGroup.ID, PlatformOpenAI, model, false, capability,
			) {
				continue
			}
		} else if kind == DeepseekToolsGroupKind && (!accountSupportsOpenAICapabilitiesForRequestContext(ctx, account, model, capability, "") ||
			!account.matchesSchedulingGroup(&schedulingGroup.ID) || (fileOwner != 0 && fileOwner != account.ID)) {
			continue
		}
		if !s.isAccountSchedulableForSelection(account) || !s.isGatewayAccountProfitEligible(ctx, account) ||
			(schedulingGroup.RequirePrivacySet && !account.IsPrivacySet()) ||
			(model != "" && !s.gatewaySchedulingModelSupported(ctx, account, model, &schedulingGroup.ID)) ||
			!s.isAccountSchedulableForModelSelection(ctx, account, model) ||
			!s.isAccountSchedulableForQuota(account) ||
			!s.isAccountSchedulableForWindowCost(ctx, account, false) ||
			!s.isAccountSchedulableForRPM(ctx, account, false) ||
			s.isUpstreamModelRestrictedByChannel(ctx, schedulingGroup.ID, account, model) {
			continue
		}
		eligible = append(eligible, AccountWithConcurrency{ID: account.ID, MaxConcurrency: account.Concurrency})
	}
	if len(eligible) == 0 {
		return APIKeyGroupAvailability{}, nil
	}
	if s.concurrencyService == nil {
		return APIKeyGroupAvailability{Available: true}, nil
	}
	loads, err := s.concurrencyService.GetAccountsLoadBatch(ctx, eligible)
	if err != nil {
		return APIKeyGroupAvailability{}, err
	}
	minLoad := math.Inf(1)
	for _, account := range eligible {
		if account.MaxConcurrency <= 0 {
			return APIKeyGroupAvailability{Available: true}, nil
		}
		load, ok := loads[account.ID]
		if !ok || load == nil {
			continue
		}
		ratio := float64(load.CurrentConcurrency) / float64(account.MaxConcurrency)
		if ratio < minLoad {
			minLoad = ratio
		}
	}
	if math.IsInf(minLoad, 1) {
		return APIKeyGroupAvailability{}, nil
	}
	return APIKeyGroupAvailability{Available: true, Busy: minLoad >= 1, Load: minLoad}, nil
}
