//go:build unit

package service

import (
	"context"
	"maps"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type openAIEntitlementTestRepo struct {
	refreshAPIAccountRepo
	config *OpenAIAccountDefaultsConfig
	writes int
}

func (r *openAIEntitlementTestRepo) OpenAIRefreshAccountDefaults(context.Context) (*OpenAIAccountDefaultsConfig, string, error) {
	return r.config, "site-policy", nil
}
func (r *openAIEntitlementTestRepo) CommitOpenAIOAuthRefresh(_ context.Context, expected *Account, credentials map[string]any, quarantine string, rev *string) (bool, error) {
	r.writes++
	if r.account != expected {
		return false, nil
	}
	next := *expected
	next.Credentials = credentials
	if quarantine != "" {
		next.Status = StatusError
		next.ErrorMessage = quarantine
	} else if hasOpenAIRejectedAccessToken(expected) && credentials["access_token"] != expected.Credentials["access_token"] {
		next.Extra = maps.Clone(expected.Extra)
		delete(next.Extra, OpenAIRejectedTokenMarkerKey)
		next.TempUnschedulableUntil = nil
	}
	r.account = &next
	return true, nil
}
func entitlementTestRotation() (*Account, *OpenAITokenInfo, map[string]any) {
	oldCreds := issue730Credentials(map[string]any{"chatgpt_account_id": "work", "chatgpt_user_id": "owner", "chatgpt_plan_type": "pro"}, nil, "")
	oldCreds["plan_type"] = "pro"
	oldCreds["chatgpt_account_id"] = "work"
	oldCreds["chatgpt_user_id"] = "owner"
	oldCreds["model_mapping"] = map[string]any{"gpt-6-sol": "gpt-6-sol", "gpt-6-astra": "gpt-6-astra", "gpt-6-luna": "gpt-6-luna"}
	until := time.Now().Add(10 * time.Minute)
	account := &Account{ID: 164, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true, GroupIDs: []int64{12, 30}, Credentials: oldCreds, TempUnschedulableUntil: &until, Extra: map[string]any{OpenAIRejectedTokenMarkerKey: openAIRejectedTokenPrefix + openAIRejectedTokenFingerprint(oldCreds["access_token"].(string))}}
	auth := map[string]any{"chatgpt_account_id": "work", "chatgpt_user_id": "owner", "chatgpt_plan_type": "free"}
	fresh := issue730Credentials(auth, auth, "")
	fresh["plan_type"] = "free"
	info := &OpenAITokenInfo{AccessToken: fresh["access_token"].(string), IDToken: fresh["id_token"].(string), PlanType: "free"}
	return account, info, MergeCredentials(oldCreds, fresh)
}
func TestOpenAIRefreshEntitlementPaidToFreeBeforeCooldownRelease(t *testing.T) {
	account, info, credentials := entitlementTestRotation()
	repo := &openAIEntitlementTestRepo{refreshAPIAccountRepo: refreshAPIAccountRepo{account: account}, config: &OpenAIAccountDefaultsConfig{Enabled: true, Templates: map[string]OAuthAccountTemplate{"free": {ModelMappings: []OAuthModelMappingRule{{From: "gpt-6-luna", To: "gpt-6-luna"}, {From: "gpt-reserve", To: "gpt-reserve"}}}}, ModelExclusions: map[string][]string{"164": {"gpt-reserve"}}}}
	current, applied, err := persistOpenAIRefreshCredentials(t.Context(), repo, account, credentials, info)
	require.NoError(t, err)
	require.True(t, applied)
	require.Equal(t, 1, repo.writes)
	require.False(t, hasOpenAIRejectedAccessToken(current))
	require.Nil(t, current.TempUnschedulableUntil)
	require.Equal(t, account.GroupIDs, current.GroupIDs)
	require.True(t, current.IsModelSupported("gpt-6-luna"))
	require.False(t, current.IsModelSupported("gpt-6-astra"))
	require.False(t, current.IsModelSupported("gpt-6-sol"))
	require.False(t, current.IsModelSupported("gpt-reserve"))
	require.Equal(t, "whitelist", current.GetCredential(OpenAIModelMappingModeKey))
	require.Equal(t, "free", current.GetCredential("plan_type"))
}
func TestOpenAIRefreshEntitlementUnverifiableStaysIsolated(t *testing.T) {
	for _, tc := range []struct {
		name, reason string
		mutate       func(*Account, *OpenAITokenInfo, *openAIEntitlementTestRepo)
	}{
		{"owner changed", openAIRefreshIdentityHold, func(a *Account, _ *OpenAITokenInfo, _ *openAIEntitlementTestRepo) {
			a.Credentials["chatgpt_user_id"] = "other"
		}},
		{"workspace missing", openAIRefreshIdentityHold, func(a *Account, _ *OpenAITokenInfo, _ *openAIEntitlementTestRepo) {
			delete(a.Credentials, "chatgpt_account_id")
		}},
		{"conflicting plan", openAIRefreshPlanHold, func(_ *Account, i *OpenAITokenInfo, _ *openAIEntitlementTestRepo) {
			i.planAccountInfo = &ChatGPTAccountInfo{AccountID: "work", PlanType: "pro"}
		}},
		{"all models excluded", openAIRefreshModelsHold, func(_ *Account, _ *OpenAITokenInfo, r *openAIEntitlementTestRepo) {
			r.config.ModelExclusions = map[string][]string{"164": {"gpt-6-luna"}}
		}},
		{"passthrough ignores filter", openAIRefreshModelsHold, func(a *Account, _ *OpenAITokenInfo, _ *openAIEntitlementTestRepo) {
			a.Extra["openai_passthrough"] = true
		}},
		{"missing template", openAIRefreshModelsHold, func(_ *Account, _ *OpenAITokenInfo, r *openAIEntitlementTestRepo) { r.config = nil }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a, info, creds := entitlementTestRotation()
			repo := &openAIEntitlementTestRepo{refreshAPIAccountRepo: refreshAPIAccountRepo{account: a}, config: &OpenAIAccountDefaultsConfig{Enabled: true, Templates: map[string]OAuthAccountTemplate{"free": {ModelMappings: []OAuthModelMappingRule{{From: "gpt-6-luna", To: "gpt-6-luna"}}}}}}
			tc.mutate(a, info, repo)
			saved, applied, err := persistOpenAIRefreshCredentials(t.Context(), repo, a, creds, info)
			require.ErrorIs(t, err, errOpenAIRefreshReview)
			require.Equal(t, tc.reason, saved.ErrorMessage)
			require.True(t, applied)
			require.NotNil(t, saved.TempUnschedulableUntil)
			require.Equal(t, StatusError, saved.Status)
			if tc.reason == openAIRefreshIdentityHold {
				require.Equal(t, a.GetOpenAIAccessToken(), saved.GetOpenAIAccessToken())
			}
		})
	}
}

func TestOpenAIRefreshEntitlementFreeConflictWithoutCooldown(t *testing.T) {
	for _, plans := range [][2]string{{"free", "pro"}, {"pro", "free"}} {
		t.Run(plans[0]+"_id_"+plans[1]+"_access", func(t *testing.T) {
			account, _, replacement := entitlementTestRotation()
			delete(account.Extra, OpenAIRejectedTokenMarkerKey)
			replacement["plan_type"] = plans[0]
			auth := func(plan string) map[string]any {
				return map[string]any{"chatgpt_plan_type": plan, "chatgpt_account_id": "work", "chatgpt_user_id": "owner"}
			}
			creds := issue730Credentials(auth(plans[0]), auth(plans[1]), "")
			fresh := &OpenAITokenInfo{IDToken: creds["id_token"].(string), AccessToken: creds["access_token"].(string), PlanType: plans[0]}
			decision := prepareOpenAIRefresh(t.Context(), nil, account, replacement, fresh)
			require.Equal(t, openAIRefreshPlanHold, decision.quarantine)
		})
	}
}

func TestOpenAIRefreshEntitlementPreservesManualExclusions(t *testing.T) {
	account, info, replacement := entitlementTestRotation()
	repo := &openAIEntitlementTestRepo{config: &OpenAIAccountDefaultsConfig{Enabled: true, Templates: map[string]OAuthAccountTemplate{"free": {ModelMappings: []OAuthModelMappingRule{{From: "gpt-6-luna", To: "gpt-6-luna"}, {From: "gpt-reserve", To: "gpt-reserve"}}}}}}
	decision := prepareOpenAIRefresh(t.Context(), repo, account, replacement, info)
	require.Empty(t, decision.quarantine)
	require.Equal(t, map[string]any{"gpt-6-luna": "gpt-6-luna"}, decision.credentials["model_mapping"])
}

func TestOpenAIRefreshEntitlementManualReauthorizationPinsAuthError(t *testing.T) {
	a, info, creds := entitlementTestRotation()
	a.Status = StatusError
	a.ErrorMessage = "Token revoked (401): expired"
	request := OpenAIReauthorizationRefresh(a, creds, map[string]any{"openai_passthrough": true})
	require.NotNil(t, request)
	ctx := context.WithValue(t.Context(), openAIReauthRefreshKey{}, request)
	require.True(t, OpenAIRefreshCanRestoreAuthError(ctx, a))
	changed := *a
	changed.ErrorMessage = "quality isolation"
	require.False(t, OpenAIRefreshCanRestoreAuthError(ctx, &changed))
	require.False(t, OpenAIRefreshCanRestoreAuthError(t.Context(), a))
	repo := &openAIEntitlementTestRepo{config: &OpenAIAccountDefaultsConfig{Enabled: true, Templates: map[string]OAuthAccountTemplate{"free": {ModelMappings: []OAuthModelMappingRule{{From: "gpt-6-luna", To: "gpt-6-luna"}}}}}}
	require.Equal(t, openAIRefreshModelsHold, prepareOpenAIRefresh(ctx, repo, a, creds, info).quarantine)
}

func TestOpenAIRefreshManualReauthorizationOwnsUnknownRotation(t *testing.T) {
	a, _, creds := entitlementTestRotation()
	a.Status = StatusError
	a.ErrorMessage = "OpenAI OAuth rotation outcome unknown; verify stored credentials before retrying"
	intent := OpenAIReauthorizationRefresh(a, creds, nil)
	require.NotNil(t, intent)
	ctx := context.WithValue(t.Context(), openAIReauthRefreshKey{}, intent)
	require.True(t, OpenAIRefreshCanRestoreAuthError(ctx, a))
	require.False(t, OpenAIRefreshCanRestoreAuthError(t.Context(), a), "a background refresh cannot restore a held account")
	later := *a
	later.ErrorMessage = "manual isolation"
	require.False(t, OpenAIRefreshCanRestoreAuthError(ctx, &later), "a subsequent operator decision must survive reauthorization")
}
