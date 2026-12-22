//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func image26Fixture() Account {
	account := issue1081RoutingAccount(251, image26PoolID, 1)
	account.Type = AccountTypeOAuth
	account.Extra = map[string]any{
		QualityGroupIsolationKey: map[string]any{"version": float64(1), "isolation_group_id": float64(25)},
		GatewayBorrowModelsKey:   []string{"gpt-6-astra"},
		"quality_candy":          map[string]any{"version": 1, "state": "degraded"},
	}
	account.Credentials = map[string]any{OpenAIModelMappingModeKey: "whitelist", "model_mapping": map[string]any{image26NativeGrant: image26NativeGrant, "gpt-6-astra": "gpt-6-astra"}}
	return account
}

func TestImage26IsolationScopedScheduler(t *testing.T) {
	poolID := image26PoolID
	service := &OpenAIGatewayService{cfg: &config.Config{RunMode: config.RunModeStandard}}
	scheduler := newDefaultOpenAIAccountScheduler(service, nil).(*defaultOpenAIAccountScheduler)
	for _, model := range []string{image2Bare, image25Flare, image26Bare, image26Flare} {
		t.Run(model, func(t *testing.T) {
			account := image26Fixture()
			account.PrepareSharedSnapshot()
			original := openAITurnRouteFingerprint(&account)
			require.False(t, account.IsModelSupported(model))
			base := WithOpenAIImagesEndpoint(WithOpenAIImageGenerationIntent(t.Context()))
			req := OpenAIAccountScheduleRequest{GroupID: &poolID, Platform: PlatformOpenAI, RequestedModel: model, RequiredImageCapability: OpenAIImagesCapabilityNative, RequiredTransport: OpenAIUpstreamTransportHTTPSSE}
			ok, _ := scheduler.isAccountRequestCompatibleReason(base, &account, req)
			require.False(t, ok)
			scope := image26PoolScope{model: model}
			ctx := context.WithValue(base, image26PoolKey{}, scope)
			ok, reason := scheduler.isAccountRequestCompatibleReason(ctx, &account, req)
			require.True(t, ok, reason)
			require.Empty(t, openAICompatibleAccountEligibilityFailureReasonBeforeProfit(ctx, &account, &poolID, PlatformOpenAI, model, false, ""))
			view := scope.modelView(ctx, &account, model)
			require.NotNil(t, view)
			require.True(t, view.IsModelSupported(model))
			require.Equal(t, model, view.GetMappedModel(model))
			require.Len(t, view.GetModelMapping(), 3)
			require.Equal(t, original, openAITurnRouteFingerprint(&account))
			require.NotContains(t, account.GetModelMapping(), model)
			require.False(t, openAISchedulingModelSupported(base, &account, model))
			require.NotEmpty(t, openAIImageRequestRejection(WithOpenAIImageGenerationRequest(t.Context(), "gpt-6-astra", []byte(`{"tools":[{"type":"image_generation","model":"`+model+`"}]}`)), &account, "gpt-6-astra"))
			for _, other := range []string{"gpt-image-2.6-sunburst", "gpt-image-2.6-flare-2026-01-01", "GPT-IMAGE-2.6", "gpt-6-astra", "", "gpt-image-2.5"} {
				require.Nil(t, scope.modelView(ctx, &account, other))
			}
		})
	}
}

func TestImagesPoolOriginalName(t *testing.T) {
	for _, test := range []struct {
		body              string
		isolated, invalid bool
	}{
		{`{"prompt":"test"}`, true, false},
		{`{"model":"gpt-image-2"}`, true, false},
		{`{"model":"gpt-image-2.5"}`, true, false},
		{`{"model":"gpt-image-2.5-flare"}`, true, false},
		{`{"model":"gpt-image-2.5-flare-2026-09-08"}`, false, false},
		{`{"model":"gpt-image-2.5-sunburst"}`, false, false},
		{`{"model":"gpt-image-2.6-sunburst"}`, false, false},
		{`{"model":"gpt-image-2.7"}`, false, false},
		{`{"model":"GPT-IMAGE-2"}`, false, false},
		{`{"model":" gpt-image-2 "}`, false, false},
		{`{"model":""}`, false, false},
		{`{"model":"  "}`, false, false},
		{`{"model":null}`, false, false},
		{`{"model":123}`, false, true},
		{`{"model":{}}`, false, true},
	} {
		t.Run(test.body, func(t *testing.T) {
			body := []byte(test.body)
			request, _ := newOpenAIImagesTestContext(t, body)
			gateway := newOpenAIImagesTestService(nil)
			before, oldErr := gateway.ParseOpenAIImagesRequest(request, body)
			gateway.cfg.Gateway.Image26IsolationEnabled = true
			after, err := gateway.ParseOpenAIImagesRequest(request, body)
			require.Equal(t, test.invalid, err != nil)
			require.Equal(t, oldErr != nil, err != nil)
			if err == nil {
				require.Equal(t, before.Model, after.Model)
				require.Equal(t, before.ExplicitModel, after.ExplicitModel)
				require.False(t, before.UsesIsolatedImagePool())
				require.Equal(t, test.isolated, after.UsesIsolatedImagePool())
			}
		})
	}
}

func TestImage26IsolationFailClosed(t *testing.T) {
	for _, scenario := range []string{"missing_seed", "wrong_seed", "conflict", "wildcard", "initial_selection", "acl", "quality", "disabled", "recovered", "multi", "no_marker", "BPS", "SIWC", "managed", "privacy", "excluded", "size", "cooldown", "api_key", "passthrough"} {
		t.Run(scenario, func(t *testing.T) {
			account := image26Fixture()
			raw := account.Credentials["model_mapping"].(map[string]any)
			scope := image26PoolScope{model: image26Bare}
			ctx := WithOpenAIImageSizeRouting(WithOpenAIImagesEndpoint(WithOpenAIImageGenerationIntent(t.Context())), "1024x1024")
			switch scenario {
			case "missing_seed":
				delete(raw, image26NativeGrant)
			case "wrong_seed":
				raw[image26NativeGrant] = "gpt-image-2"
			case "conflict":
				raw[image26Bare] = image26Flare
			case "wildcard":
				raw["gpt-image-2.6*"] = "gpt-image-2"
			case "initial_selection":
				account.Credentials[OAuthInitialModelSelectionKey] = []string{image26NativeGrant}
			case "acl":
				account.AccountGroups[0].AllowedModels = []string{image26NativeGrant}
			case "quality":
				account.Extra[QualityModelIsolationKey] = map[string]any{image26Bare: map[string]any{"reason": "quality_rule:7"}}
			case "disabled":
				account.Schedulable = false
			case "recovered":
				account.GroupIDs = []int64{12}
			case "multi":
				account.GroupIDs = []int64{25, 12}
			case "no_marker":
				delete(account.Extra, QualityGroupIsolationKey)
			case "BPS":
				account.Extra[ExcelBPSRequiredGroupIDsKey] = []int64{25}
				account.Extra[ExcelBPSRequiredModelsKey] = []string{image26Bare}
			case "SIWC":
				account.Extra[OpenAISIWCEnabledKey] = true
			case "managed":
				account.Extra["openai_connections_managed"] = true
			case "privacy":
				scope.requirePrivacy = true
			case "excluded":
				scope.exclusions = map[string][]string{"251": {image26Bare}}
			case "size":
				account.Extra[AccountExtraOpenAIImageSizeTiers] = []string{"4K"}
			case "cooldown":
				setAccountModelRateLimitSnapshot(&account, openAIImageGenerationRateLimitKey, time.Now().Add(time.Hour), "test", time.Now())
			case "api_key":
				account.Type = AccountTypeAPIKey
			case "passthrough":
				account.Extra["openai_passthrough"] = true
			}
			ctx = context.WithValue(ctx, image26PoolKey{}, scope)
			require.NotEmpty(t, openAIImageRequestRejection(ctx, &account, image26Bare))
		})
	}
}

type image26ProbeRepo struct{ *groupAwareMockAccountRepo }

func (repo image26ProbeRepo) ListByGroup(ctx context.Context, groupID int64) ([]Account, error) {
	return repo.ListModelAvailabilityCandidates(ctx, &groupID, []string{PlatformOpenAI}, false)
}

func (repo image26ProbeRepo) ListModelAvailabilityCandidates(_ context.Context, groupID *int64, _ []string, _ bool) ([]Account, error) {
	var candidates []Account
	for _, account := range repo.allAccounts {
		if account.matchesSchedulingGroup(groupID) {
			candidates = append(candidates, account)
		}
	}
	return candidates, nil
}

func (image26ProbeRepo) OpenAIRefreshAccountDefaults(context.Context) (*OpenAIAccountDefaultsConfig, string, error) {
	return nil, "", nil
}

func TestImage26IsolationMultiGroup(t *testing.T) {
	caller := &Group{ID: 12, Platform: PlatformOpenAI, Status: StatusActive, AllowImageGeneration: true, RateMultiplier: 0.6, Hydrated: true}
	pool := &Group{ID: 25, Platform: PlatformOpenAI, Status: StatusActive, AllowImageGeneration: true, RateMultiplier: 0.05, Hydrated: true}
	groups := multiGroupRepoStub{groups: map[int64]*Group{12: caller, 25: pool}}
	supplier := issue1081RoutingAccount(123, 12, 1)
	supplier.Credentials["model_mapping"] = map[string]any{image26Flare: image26Flare, image25Flare: image25Flare}
	supplier.Schedulable = false
	native := issue1081RoutingAccount(124, 12, 1)
	native.Type = AccountTypeOAuth
	native.Credentials["model_mapping"] = map[string]any{image26NativeGrant: image26NativeGrant}
	until := time.Now().Add(time.Hour)
	native.RateLimitResetAt = &until
	repo := image26ProbeRepo{newGroupAwareMockRepo([]Account{supplier, native, image26Fixture()})}
	cfg := &config.Config{RunMode: config.RunModeStandard}
	cfg.Gateway.Image26IsolationEnabled = true
	gateway := &GatewayService{cfg: cfg, groupRepo: groups, channelService: NewChannelService(networkToolChannels{}, groups, nil, nil, nil), accountRepo: repo}
	keys := &APIKeyService{groupRepo: groups, groupRouter: gateway, userGroupRateRepo: multiGroupRateStub{}}
	key := &APIKey{ID: 17, UserID: 7, GroupID: &caller.ID, Group: caller, GroupIDs: []int64{25, 12}, User: &User{ID: 7, Balance: 10}}
	for _, model := range []string{image2Bare, image25Flare, image26Bare, image26Flare} {
		ctx := WithImage26Probe(t.Context(), "/v1/images/generations/async", model)
		selected, err := keys.SelectRequestGroup(ctx, key, []string{model}, "image", nil, nil, true)
		require.NoError(t, err)
		require.Equal(t, caller.ID, *selected.GroupID)
		require.Equal(t, 0.6, selected.Group.RateMultiplier)
	}
	keys.userGroupRateRepo = multiGroupRateStub{denied: map[int64][]string{12: {image26Flare}}}
	ctx := WithImage26Probe(t.Context(), "/images/edits", image26Bare)
	_, err := keys.SelectRequestGroup(ctx, key, []string{image26Bare}, "image", nil, nil, true)
	require.Error(t, err)
	keys.userGroupRateRepo = multiGroupRateStub{}
	key.GroupIDs = []int64{12, 14}
	selected, err := keys.SelectRequestGroup(WithImage26Probe(t.Context(), "/images/edits", image26NativeGrant), key, []string{image26NativeGrant}, "image", nil, nil, true)
	require.NoError(t, err)
	require.Equal(t, caller.ID, *selected.GroupID)
	for _, path := range []string{"/v1/images/batches", "/v1/responses", "/v1/tools/search", "/images/generations/other"} {
		require.Same(t, t.Context(), WithImage26Probe(t.Context(), path, image26Bare))
	}
}
