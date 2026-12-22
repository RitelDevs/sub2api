package service

import (
	"context"
	"maps"
	"slices"
	"strconv"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
)

const (
	image26PoolID      int64 = 25
	image2Bare               = "gpt-image-2"
	image26NativeGrant       = "gpt-image-2.5"
	image25Flare             = "gpt-image-2.5-flare"
	image26Bare              = "gpt-image-2.6"
	image26Flare             = "gpt-image-2.6-flare"
)

type image26PoolKey struct{}
type image26ProbeKey struct{}
type image26ProbeModelKey struct{}

type image26PoolScope struct {
	model          string
	requirePrivacy bool
	exclusions     map[string][]string
}

func IsImage26IsolationTarget(model string) bool {
	switch model {
	case image2Bare, image26NativeGrant, image25Flare, image26Bare, image26Flare:
		return true
	}
	return false
}

func (request *OpenAIImagesRequest) UsesIsolatedImagePool() bool {
	return request != nil && request.isolateImage26
}

func imagePoolAlternateGrant(model string) string {
	switch model {
	case image2Bare, image25Flare:
		return image26NativeGrant
	case image26Bare:
		return image26Flare
	}
	return ""
}

func IsDirectImagesPath(path string) bool {
	switch strings.TrimSuffix(path, "/async") {
	case "/images/generations", "/images/edits", openAIImagesGenerationsEndpoint, openAIImagesEditsEndpoint:
		return true
	}
	return false
}

func WithImage26Probe(ctx context.Context, path, model string) context.Context {
	if IsImage26IsolationTarget(model) && IsDirectImagesPath(path) {
		return context.WithValue(ctx, image26ProbeModelKey{}, model)
	}
	return ctx
}

func image26Scope(ctx context.Context) (image26PoolScope, bool) {
	if ctx == nil {
		return image26PoolScope{}, false
	}
	scope, ok := ctx.Value(image26PoolKey{}).(image26PoolScope)
	return scope, ok
}

func (scope image26PoolScope) modelView(ctx context.Context, account *Account, model string) *Account {
	if scope.model != model || !IsImage26IsolationTarget(model) || !OpenAIImagesEndpointFromContext(ctx) ||
		!account.hasDedicatedQualityGroupIsolation() || account.GroupIDs[0] != image26PoolID {
		return nil
	}
	view := *account
	groupID := image26PoolID
	excluded := scope.exclusions[strconv.FormatInt(view.ID, 10)]
	if slices.Contains(excluded, model) || slices.Contains(excluded, image26NativeGrant) ||
		view.IsSIWCEnabled() || view.IsExcelOAuth() || view.HasManagedOpenAIConnections() || view.IsOpenAIPassthroughEnabled() ||
		view.excelBPSRequiredForModel(model) || view.IsExcelBPSImagesEnabledForModel(model) ||
		(scope.requirePrivacy && !view.IsPrivacySet()) || !view.SupportsOpenAIImageCapability(OpenAIImagesCapabilityNative) ||
		!view.IsModelAllowedInGroup(&groupID, model) || !view.oauthInitialSelectionAllows(model) ||
		view.qualityModelBlocked(ctx, model) || view.GetMappedModel(model) != model {
		return nil
	}
	if vetoed, _ := openAIImageSizeVetoReason(ctx, &view); vetoed {
		return nil
	}
	raw := asAnyModelMapping(view.Credentials["model_mapping"])
	if raw[image26NativeGrant] != image26NativeGrant || !view.IsModelSupportedInGroup(&groupID, image26NativeGrant) ||
		view.excelBPSRequiredForModel(image26NativeGrant) || view.modelCapabilityRejectedForRequest(ctx, image26NativeGrant) ||
		!view.IsSchedulableForModelWithContext(ctx, image26NativeGrant) {
		return nil
	}
	if target, exists := raw[model]; exists {
		if target != model {
			return nil
		}
	} else {
		if view.hasOAuthInitialModelSelection() {
			return nil
		}
		mapping := maps.Clone(raw)
		mapping[model] = model
		view.Credentials = maps.Clone(view.Credentials)
		view.Credentials["model_mapping"] = mapping
	}
	return &view
}

func image26ExecutionGroup(ctx context.Context, request *gin.Context) (int64, bool) {
	if _, isolated := image26Scope(ctx); isolated {
		return image26PoolID, true
	}
	return openAITurnAdmissionGroupFromContext(request)
}

type image26DefaultsReader interface {
	OpenAIRefreshAccountDefaults(context.Context) (*OpenAIAccountDefaultsConfig, string, error)
}

func image26GroupAllows(ctx context.Context, channels *ChannelService, group *Group, model string) bool {
	if group == nil || group.ID <= 0 || !group.IsActive() || !GroupAllowsImageGeneration(group) ||
		(group.ModelAllowlistEnabled() && !group.ModelAllowlist.Allows(model)) {
		return false
	}
	_, err := channels.GetChannelForGroupStrict(ctx, group.ID)
	return err == nil && !channels.IsModelRestricted(ctx, group.ID, model) && channels.ResolveChannelMapping(ctx, group.ID, model).MappedModel == model
}

func image26CallerAuthorized(ctx context.Context, accounts AccountRepository, channels *ChannelService, key *APIKey, model string) (requirePrivacy bool, authorized bool) {
	if key == nil || key.GroupID == nil || key.Group == nil || *key.GroupID != key.Group.ID || (*key.GroupID == image26PoolID && model != image26NativeGrant) || accounts == nil {
		return false, false
	}
	caller, err := channels.groupRepo.GetByIDLite(ctx, *key.GroupID)
	if err != nil || caller == nil || caller.ID != *key.GroupID || caller.Platform != key.Group.Platform ||
		(caller.Platform != PlatformOpenAI && caller.Platform != PlatformComposite) || UserGroupDeniesModel(key.DeniedModelsInGroup(), model) ||
		!image26GroupAllows(ctx, channels, key.Group, model) || !image26GroupAllows(ctx, channels, caller, model) {
		return false, false
	}
	requirePrivacy = caller.RequirePrivacySet || key.Group.RequirePrivacySet
	configuredGrant := model == image26Bare || model == image26Flare
	var candidates []Account
	if configuredGrant {
		candidates, err = accounts.ListByGroup(ctx, caller.ID)
	} else {
		candidates, err = accounts.ListModelAvailabilityCandidates(ctx, &caller.ID, []string{PlatformOpenAI}, false)
	}
	if err != nil || excelBPSGroupRequiresProtocol(candidates, &caller.ID, model) {
		return false, false
	}
	alternate := imagePoolAlternateGrant(model)
	allowAlternate := alternate != "" && !UserGroupDeniesModel(key.DeniedModelsInGroup(), alternate) &&
		image26GroupAllows(ctx, channels, key.Group, alternate) && image26GroupAllows(ctx, channels, caller, alternate) &&
		!excelBPSGroupRequiresProtocol(candidates, &caller.ID, alternate)
	for index := range candidates {
		candidate := &candidates[index]
		if !candidate.IsOpenAI() || !candidate.IsActive() || (!configuredGrant && !candidate.Schedulable) || candidate.PerformancePaused ||
			!candidate.matchesSchedulingGroup(&caller.ID) || !accountAllowedByAPIKeyGroup(ctx, candidate) ||
			(requirePrivacy && !candidate.IsPrivacySet()) || candidate.IsSIWCEnabled() || candidate.IsExcelOAuth() ||
			candidate.IsOpenAIPersonalAccessToken() || candidate.IsOpenAIAgentIdentity() || !candidate.SupportsOpenAIImageCapability(OpenAIImagesCapabilityNative) ||
			!candidate.IsModelAllowedInGroup(&caller.ID, model) || candidate.GetMappedModel(model) != model {
			continue
		}
		if candidate.GetModelMapping()[model] == model && candidate.IsModelSupported(model) {
			return requirePrivacy, true
		}
		if allowAlternate && candidate.GetModelMapping()[alternate] == alternate && candidate.IsModelSupportedInGroup(&caller.ID, alternate) {
			return requirePrivacy, true
		}
	}
	return false, false
}

func image26PoolContext(ctx context.Context, cfg *config.Config, channels *ChannelService, accounts AccountRepository, key *APIKey, model string) (context.Context, *Group, error) {
	if cfg == nil || !cfg.Gateway.Image26IsolationEnabled || cfg.RunMode == config.RunModeSimple || !IsImage26IsolationTarget(model) ||
		channels == nil || channels.groupRepo == nil || key == nil {
		return nil, nil, ErrImageModelAuthorizationUnavailable
	}
	ctx = WithAPIKeyGroupConstraint(ctx, key)
	if primary, restricted := primaryOnlyGroupFromContext(ctx); restricted && primary != image26PoolID {
		return nil, nil, ErrAPIKeyPrimaryGroupRequired
	}
	requirePrivacy, authorized := image26CallerAuthorized(ctx, accounts, channels, key, model)
	if !authorized {
		return nil, nil, ErrImageModelAuthorizationUnavailable
	}
	if source := SubscriptionOverflowSourceAPIKey(key); source != key {
		sourcePrivacy, allowed := image26CallerAuthorized(ctx, accounts, channels, source, model)
		if !allowed {
			return nil, nil, ErrImageModelAuthorizationUnavailable
		}
		requirePrivacy = requirePrivacy || sourcePrivacy
	}
	pool, err := channels.groupRepo.GetByIDLite(ctx, image26PoolID)
	if err != nil || pool == nil || pool.ID != image26PoolID || pool.Platform != PlatformOpenAI || !image26GroupAllows(ctx, channels, pool, model) {
		return nil, nil, ErrImageModelAuthorizationUnavailable
	}
	reader, ok := accounts.(image26DefaultsReader)
	if !ok {
		return nil, nil, ErrImageModelAuthorizationUnavailable
	}
	defaults, _, err := reader.OpenAIRefreshAccountDefaults(ctx)
	if err != nil {
		return nil, nil, ErrImageModelAuthorizationUnavailable
	}
	scope := image26PoolScope{model: model, requirePrivacy: requirePrivacy || pool.RequirePrivacySet}
	if defaults != nil {
		scope.exclusions = defaults.ModelExclusions
	}
	ctx = WithOpenAIImagesEndpoint(WithOpenAIImageGenerationIntent(ctx))
	return context.WithValue(ctx, image26PoolKey{}, scope), pool, nil
}

func (s *OpenAIGatewayService) ImagesSchedulingContext(ctx context.Context, key *APIKey, parsed *OpenAIImagesRequest, routingModel string) (context.Context, *int64, error) {
	if !parsed.isolateImage26 {
		return ctx, key.GroupID, nil
	}
	if parsed.clientModel != routingModel {
		return nil, nil, ErrImageModelAuthorizationUnavailable
	}
	ctx, pool, err := image26PoolContext(WithOpenAIImageSizeRouting(ctx, parsed.Size), s.cfg, s.channelService, s.accountRepo, key, routingModel)
	if err != nil {
		return nil, nil, err
	}
	return ctx, &pool.ID, nil
}
