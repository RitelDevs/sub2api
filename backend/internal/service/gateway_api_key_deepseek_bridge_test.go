//go:build unit

package service

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type networkProbeGroups struct {
	multiGroupRepoStub
	lookups []int64
}

func (groups *networkProbeGroups) GetByIDLite(ctx context.Context, id int64) (*Group, error) {
	groups.lookups = append(groups.lookups, id)
	return groups.multiGroupRepoStub.GetByIDLite(ctx, id)
}

func TestNetworkToolOperationExactPaths(t *testing.T) {
	for _, operation := range []string{"search", "fetch", "find_in_page", "image_search", "weather", "finance"} {
		require.Equal(t, operation, NetworkToolOperation("/v1/tools/"+operation))
	}
	for _, path := range []string{"/v1/tools/search/", "/v1/tools/fetch-extra", "/tools/finance", "/v1/tools/WEATHER", "/v1/tools/ocr", "/v1/files", "/v1/alpha/search", ""} {
		require.Empty(t, NetworkToolOperation(path))
	}
}

func TestNetworkToolSearchProbeDoesNotAuthorizeFetch(t *testing.T) {
	account := issue1081RoutingAccount(170, 17, 1)
	account.Platform = PlatformDeepseek
	account.Credentials["base_url"] = "https://search-only.example.org"
	account.Extra = map[string]any{deepseekToolsSupportedExtraKey: true}
	check := func(operation string) bool {
		return account.supportsOpenAIEndpointCapabilityForRequest(WithNativeNetworkOperation(t.Context(), operation), OpenAIEndpointCapabilityDeepseekTools)
	}
	require.True(t, check("search"))
	require.False(t, check("fetch"))
	account.Extra[deepseekToolsModeExtraKey] = deepseekToolsModeForceSupported
	require.True(t, check("fetch"))
	account.Credentials["base_url"] = "https://api.deepseek.com"
	delete(account.Extra, deepseekToolsModeExtraKey)
	require.True(t, check("fetch"))
	account.Extra[deepseekToolsModeExtraKey] = deepseekToolsModeForceUnsupported
	require.False(t, check("fetch"))
}

func TestNetworkToolGroupProbeOrderingAndScope(t *testing.T) {
	cfg := &config.Config{RunMode: config.RunModeStandard}
	cfg.Gateway.NetworkTools = config.GatewayNetworkToolsConfig{Enabled: true, APIKeyIDs: "*", ChatEnabled: true, PrimaryGroupID: 25, FallbackGroupID: 12, SearchModel: issue1081RoutingModel}
	caller := &Group{ID: 17, Platform: PlatformGemini, Status: StatusActive, Hydrated: true}
	groups := &networkProbeGroups{multiGroupRepoStub: multiGroupRepoStub{groups: map[int64]*Group{
		25: {ID: 25, Platform: PlatformOpenAI, Status: StatusActive, Hydrated: true},
		12: {ID: 12, Platform: PlatformOpenAI, Status: StatusActive, Hydrated: true},
	}}}
	mainAccount := issue1081RoutingAccount(250, 25, 1)
	backup := issue1081RoutingAccount(120, 12, 1)
	native := issue1081RoutingAccount(170, 17, 1)
	native.Platform = PlatformDeepseek
	native.Extra = map[string]any{deepseekToolsModeExtraKey: deepseekToolsModeForceSupported}
	gateway := &GatewayService{cfg: cfg, groupRepo: groups}
	check := func(ctx context.Context, accounts []Account, want bool, lookups ...int64) {
		t.Helper()
		groups.lookups = nil
		gateway.accountRepo = newGroupAwareMockRepo(accounts)
		got, err := gateway.ProbeAPIKeyGroup(ctx, caller, "", DeepseekToolsGroupKind)
		require.NoError(t, err)
		require.Equal(t, want, got.Available)
		require.Equal(t, lookups, groups.lookups)
	}
	search := WithNetworkToolProbe(t.Context(), 11, "search", false)
	all := []Account{native, mainAccount, backup}
	check(t.Context(), all, false)
	check(WithNetworkToolProbe(t.Context(), 11, "ocr", false), all, false)
	check(search, all, true, 25)
	cfg.Gateway.NetworkTools.APIKeyIDs = "11"
	check(WithNetworkToolProbe(t.Context(), 1, "search", false), all, false)
	check(WithNetworkToolProbe(t.Context(), 1, "weather", false), all, false)
	check(search, all, true, 25)
	check(search, []Account{backup}, true, 25, 12)
	check(search, nil, false, 25, 12)
	check(WithAPIKeyGroupConstraint(search, &APIKey{primaryOnlyGroupID: caller.ID}), all, false)
	check(WithAPIKeyGroupConstraint(search, &APIKey{AllowedAccountIDs: []int64{170}}), all, false, 25, 12)
	groups.groups[25].Status = StatusDisabled
	check(search, all, false, 25)
	groups.groups[25].Status = StatusActive
	groups.groups[25].ModelAllowlist = GroupModelAllowlist{Enabled: true, Models: []string{"other-model"}}
	check(search, all, false, 25)
	groups.groups[25].ModelAllowlist = GroupModelAllowlist{}
	for _, platform := range []string{PlatformDeepseek, PlatformComposite} {
		caller.Platform = platform
		check(t.Context(), all, true)
		check(t.Context(), []Account{backup}, false)
		check(search, all, true)
		check(WithNetworkToolProbe(t.Context(), 11, "fetch", true), all, true)
		check(WithNetworkToolProbe(t.Context(), 11, "weather", false), all, true, 25)
		check(search, []Account{backup}, true, 25, 12)
	}
	mainAccount.Type = AccountTypeOAuth
	mainAccount.Credentials[openAIAuthModeCredentialKey] = OpenAIAuthModePersonalAccessToken
	mainAccount.Credentials["access_token"] = "at-fixture"
	patOnly := []Account{mainAccount}
	check(search, patOnly, true, 25)
	check(WithNetworkToolProbe(t.Context(), 11, "search", true), patOnly, false, 25, 12)
	for _, operation := range []string{"fetch", "find_in_page", "image_search", "weather", "finance"} {
		check(WithNetworkToolProbe(t.Context(), 11, operation, false), patOnly, false, 25, 12)
	}
	delete(groups.groups, 25)
	groups.lookups = nil
	_, err := gateway.ProbeAPIKeyGroup(search, caller, "", DeepseekToolsGroupKind)
	require.ErrorIs(t, err, ErrGroupNotFound)
	require.Equal(t, []int64{25}, groups.lookups)
}

func TestDeepseekSearchBridgeMultiGroupUsesSeparateSearchPool(t *testing.T) {
	caller := &Group{ID: 17, Platform: PlatformDeepseek, Status: StatusActive, RateMultiplier: 0.5, Hydrated: true}
	other := &Group{ID: 21, Platform: PlatformComposite, Status: StatusActive, RateMultiplier: 1, Hydrated: true}
	pool := &Group{ID: 12, Platform: PlatformOpenAI, Status: StatusActive, RateMultiplier: 3, Hydrated: true}
	groups := multiGroupRepoStub{groups: map[int64]*Group{17: caller, 21: other, 12: pool}}
	alpha := issue1081RoutingAccount(99, pool.ID, 1)
	cfg := &config.Config{}
	cfg.Gateway.DeepSeekTools.Enabled = true
	cfg.Gateway.DeepSeekTools.SearchGroupID = pool.ID
	cfg.Gateway.DeepSeekTools.SearchModel = issue1081RoutingModel
	gateway := &GatewayService{cfg: cfg, groupRepo: groups, accountRepo: newGroupAwareMockRepo([]Account{alpha})}
	keys := &APIKeyService{groupRepo: groups, groupRouter: gateway}
	key := &APIKey{ID: 11, UserID: 7, User: &User{ID: 7, Balance: 10}, GroupID: &caller.ID, Group: caller, GroupIDs: []int64{caller.ID, other.ID}}
	search := WithNetworkToolProbe(t.Context(), 11, "search", false)
	got, err := keys.SelectRequestGroup(search, key, nil, DeepseekToolsGroupKind, nil, nil, true)
	require.NoError(t, err)
	require.Equal(t, caller.ID, *got.GroupID, "bill the original DeepSeek group; the OpenAI pool is not a key binding")
	// Native file, OCR, ASR and TTS requests cannot borrow the search pool.
	_, err = keys.SelectRequestGroup(t.Context(), key, nil, DeepseekToolsGroupKind, nil, nil, true)
	require.Error(t, err)
	alpha.Type = AccountTypeOAuth
	alpha.Credentials[openAIAuthModeCredentialKey] = OpenAIAuthModePersonalAccessToken
	alpha.Credentials["access_token"] = "at-fixture"
	gateway.accountRepo = newGroupAwareMockRepo([]Account{alpha})
	_, err = keys.SelectRequestGroup(search, key, nil, DeepseekToolsGroupKind, nil, nil, true)
	require.NoError(t, err, "snippet-only searches can use PAT")
	_, err = keys.SelectRequestGroup(WithNetworkToolProbe(t.Context(), 11, "search", true), key, nil, DeepseekToolsGroupKind, nil, nil, true)
	require.Error(t, err, "fetch and full-content searches require a non-PAT pool member")
	cfg.Gateway.DeepSeekTools.Enabled = false
	_, err = keys.SelectRequestGroup(search, key, nil, DeepseekToolsGroupKind, nil, nil, true)
	require.Error(t, err)
}
