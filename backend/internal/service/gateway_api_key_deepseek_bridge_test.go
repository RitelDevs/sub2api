//go:build unit

package service

import (
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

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
	got, err := keys.SelectRequestGroup(WithDeepseekSearchBridge(t.Context(), false), key, nil, DeepseekToolsGroupKind, nil, nil, true)
	require.NoError(t, err)
	require.Equal(t, caller.ID, *got.GroupID, "bill the original DeepSeek group; the OpenAI pool is not a key binding")
	// Native file, OCR, ASR and TTS requests cannot borrow the search pool.
	_, err = keys.SelectRequestGroup(t.Context(), key, nil, DeepseekToolsGroupKind, nil, nil, true)
	require.Error(t, err)
	alpha.Type = AccountTypeOAuth
	alpha.Credentials[openAIAuthModeCredentialKey] = OpenAIAuthModePersonalAccessToken
	alpha.Credentials["access_token"] = "at-fixture"
	gateway.accountRepo = newGroupAwareMockRepo([]Account{alpha})
	_, err = keys.SelectRequestGroup(WithDeepseekSearchBridge(t.Context(), false), key, nil, DeepseekToolsGroupKind, nil, nil, true)
	require.NoError(t, err, "snippet-only searches can use PAT")
	_, err = keys.SelectRequestGroup(WithDeepseekSearchBridge(t.Context(), true), key, nil, DeepseekToolsGroupKind, nil, nil, true)
	require.Error(t, err, "fetch and full-content searches require a non-PAT pool member")
	cfg.Gateway.DeepSeekTools.Enabled = false
	_, err = keys.SelectRequestGroup(WithDeepseekSearchBridge(t.Context(), false), key, nil, DeepseekToolsGroupKind, nil, nil, true)
	require.Error(t, err)
}
