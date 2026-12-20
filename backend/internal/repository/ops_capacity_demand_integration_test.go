//go:build integration

package repository

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestListOpsCapacityDemandHonorsRoutingPermissions(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	exec := func(query string, args ...any) {
		t.Helper()
		_, err := tx.ExecContext(ctx, query, args...)
		require.NoError(t, err)
	}
	start := time.Now().UTC().Truncate(time.Second).Add(-25 * time.Minute)
	end := start.Add(time.Minute)
	load := func() []service.OpsCapacityDemand {
		t.Helper()
		rows, err := listOpsCapacityDemand(ctx, tx, start, end)
		require.NoError(t, err)
		return rows
	}
	primary := mustCreateGroup(t, client, &service.Group{Name: "capacity-primary", Platform: service.PlatformOpenAI, RateMultiplier: 1.25, ProfitControlEnabled: true})
	extra := mustCreateGroup(t, client, &service.Group{
		Name: "capacity-extra", Platform: service.PlatformOpenAI, IsExclusive: true, RateMultiplier: 0.75,
		ModelAllowlist: service.GroupModelAllowlist{Enabled: true, Models: []string{"gpt-missing"}},
	})
	require.NoError(t, client.Group.UpdateOneID(extra.ID).SetRequireOauthOnly(true).SetRequirePrivacySet(true).Exec(ctx))
	other := mustCreateGroup(t, client, &service.Group{Name: "capacity-outside", Platform: service.PlatformOpenAI})
	user := mustCreateUser(t, client, &service.User{Balance: 10, AllowedGroups: []int64{extra.ID}})
	second := mustCreateUser(t, client, &service.User{Balance: 10})
	account := mustCreateAccount(t, client, &service.Account{Name: "capacity-fixture", Platform: service.PlatformOpenAI})
	key := mustCreateApiKey(t, client, &service.APIKey{UserID: user.ID, GroupID: &primary.ID})
	limited := mustCreateApiKey(t, client, &service.APIKey{UserID: second.ID, GroupID: &primary.ID})
	mapping := map[string]string{"alias": "gpt-6.3-astra", "gpt-rewrite": "gpt-denied-target", "gpt-denied-alias": "gpt-6.3-astra"}
	require.NoError(t, client.APIKey.UpdateOneID(key.ID).SetAllowedAccountIds([]int64{52, 51, 52}).SetModelMapping(mapping).Exec(ctx))
	require.NoError(t, client.APIKey.UpdateOneID(limited.ID).SetAllowedAccountIds([]int64{53}).SetModelMapping(mapping).Exec(ctx))
	exec(`INSERT INTO settings (key, value) VALUES ($1, 'true') ON CONFLICT (key) DO UPDATE SET value = 'true'`, service.SettingKeyAPIKeyMultiGroupEnabled)
	exec(`INSERT INTO api_key_groups (api_key_id, group_id) VALUES ($1,$3),($2,$3)`, key.ID, limited.ID, extra.ID)
	exec(`INSERT INTO user_group_rate_multipliers (user_id,group_id,rate_multiplier,denied_models) VALUES ($1,$2,1,'["GPT-denied-*"]')`, user.ID, primary.ID)
	exec(`INSERT INTO usage_logs (user_id,api_key_id,account_id,group_id,platform,request_id,requested_model,model,request_type,inbound_endpoint,image_count,created_at) VALUES
		($1,$2,$3,$4,'openai','capacity-positive','alias','gpt-old-target',2,'/v1/responses',0,$5),
		($1,$2,$3,$4,'openai','capacity-image',NULL,'gpt-tool-image',2,'/v1/responses',1,$5),
		($1,$2,$3,$4,'openai','capacity-ws',NULL,'gpt-ws',3,'/v1/responses',0,$5),
		($1,$2,$3,$4,'openai','capacity-chat',NULL,'gpt-chat',2,'/v1/chat/completions',0,$5),
		($1,$2,$3,$4,'openai','capacity-end',NULL,'gpt-outside',1,'/v1/responses',0,$6)`, user.ID, key.ID, account.ID, primary.ID, start, end)
	failed := func(ownerID, keyID, groupID int64, model string) {
		t.Helper()
		exec(`INSERT INTO ops_error_logs (user_id,api_key_id,group_id,platform,requested_model,model,request_type,inbound_endpoint,error_phase,error_type,status_code,created_at)
			VALUES ($1,$2,$3,'openai',' ',$4,1,'/v1/responses','routing','account_unavailable',503,$5)`, ownerID, keyID, groupID, model, start)
	}
	failed(second.ID, limited.ID, primary.ID, "alias")
	failed(user.ID, key.ID, extra.ID, "gpt-missing")
	failed(user.ID, key.ID, extra.ID, "gpt-missing")
	failed(second.ID, limited.ID, extra.ID, "gpt-missing")
	failed(user.ID, key.ID, extra.ID, "gpt-not-allowed")
	failed(user.ID, key.ID, other.ID, "gpt-unbound")
	failed(second.ID, key.ID, primary.ID, "gpt-wrong-owner")
	for _, invalid := range []string{"gpt-rewrite", "gpt-denied-alias", "gpt-image-1", "claude"} {
		failed(user.ID, key.ID, primary.ID, invalid)
	}
	customRate := 1.0
	firstScope := service.OpsCapacityDemand{GroupID: primary.ID, RequestedModel: "alias", MappedModel: "gpt-6.3-astra", AllowedAccountIDs: []int64{51, 52}, DownstreamRate: &customRate}
	secondScope := service.OpsCapacityDemand{GroupID: primary.ID, RequestedModel: "alias", MappedModel: "gpt-6.3-astra", AllowedAccountIDs: []int64{53}, DownstreamRate: &primary.RateMultiplier}
	missing := service.OpsCapacityDemand{GroupID: extra.ID, RequestedModel: "gpt-missing", MappedModel: "gpt-missing", AllowedAccountIDs: []int64{51, 52}, RequireOAuthOnly: true, RequirePrivacySet: true, DownstreamRate: &extra.RateMultiplier}
	require.ElementsMatch(t, []service.OpsCapacityDemand{firstScope, secondScope, missing}, load())
	require.NoError(t, client.Group.UpdateOneID(primary.ID).SetStreamOnly(true).Exec(ctx))
	require.ElementsMatch(t, []service.OpsCapacityDemand{firstScope, missing}, load())
	require.NoError(t, client.Group.UpdateOneID(primary.ID).SetClaudeCodeOnly(true).Exec(ctx))
	require.Equal(t, []service.OpsCapacityDemand{missing}, load())
	require.NoError(t, client.Group.UpdateOneID(primary.ID).SetStreamOnly(false).SetClaudeCodeOnly(false).Exec(ctx))
	exec(`UPDATE settings SET value = 'false' WHERE key = $1`, service.SettingKeyAPIKeyMultiGroupEnabled)
	secondScope.AllowedAccountIDs = firstScope.AllowedAccountIDs
	require.NoError(t, client.APIKey.UpdateOneID(limited.ID).SetAllowedAccountIds(secondScope.AllowedAccountIDs).Exec(ctx))
	require.ElementsMatch(t, []service.OpsCapacityDemand{firstScope, secondScope}, load())
	exec(`INSERT INTO settings (key,value) VALUES ($1,'true') ON CONFLICT (key) DO UPDATE SET value = 'true'`, service.SettingKeyAgentResellerEnabled)
	exec(`INSERT INTO user_affiliates (user_id,aff_code,inviter_id,is_agent) VALUES ($1,'capacity-agent',NULL,true),($2,'capacity-invitee',$1,false)`, user.ID, second.ID)
	exec(`INSERT INTO agent_group_rates (agent_user_id,group_id,purchase_multiplier,sell_multiplier) VALUES ($1,$2,0.7,0.9)`, user.ID, primary.ID)
	secondScope.DownstreamRate = nil
	require.ElementsMatch(t, []service.OpsCapacityDemand{firstScope, secondScope}, load())
	require.NoError(t, client.APIKey.UpdateOneID(limited.ID).SetExpiresAt(start).Exec(ctx))
	require.Equal(t, []service.OpsCapacityDemand{firstScope}, load())
	require.NoError(t, client.User.UpdateOneID(user.ID).SetRestrictPublicGroups(true).Exec(ctx))
	require.Empty(t, load())

	limit := 5.0
	subGroup := mustCreateGroup(t, client, &service.Group{
		Name: "capacity-sub", Platform: service.PlatformOpenAI, SubscriptionType: service.SubscriptionTypeSubscription, DailyLimitUSD: &limit,
	})
	require.NoError(t, client.Group.UpdateOneID(subGroup.ID).SetSubscriptionFallbackGroupID(other.ID).Exec(ctx))
	sub := mustCreateSubscription(t, client, &service.UserSubscription{UserID: second.ID, GroupID: subGroup.ID, DailyUsageUSD: limit})
	subKey := mustCreateApiKey(t, client, &service.APIKey{UserID: second.ID, GroupID: &subGroup.ID})
	failed(second.ID, subKey.ID, other.ID, "gpt-overflow")
	failed(second.ID, subKey.ID, subGroup.ID, "gpt-primary")
	failed(second.ID, subKey.ID, other.ID, "gpt-denied-source")
	failed(second.ID, subKey.ID, other.ID, "gpt-denied-target")
	exec(`INSERT INTO user_group_rate_multipliers (user_id,group_id,rate_multiplier,denied_models) VALUES
		($1,$2,1,'["gpt-denied-source"]'),($1,$3,1,'["gpt-denied-target"]')`, second.ID, subGroup.ID, other.ID)
	overflow := service.OpsCapacityDemand{GroupID: other.ID, RequestedModel: "gpt-overflow", MappedModel: "gpt-overflow", AllowedAccountIDs: []int64{}, DownstreamRate: &customRate}
	require.Equal(t, []service.OpsCapacityDemand{overflow}, load())
	exec(`INSERT INTO api_key_groups (api_key_id,group_id) VALUES ($1,$2)`, subKey.ID, primary.ID)
	require.Empty(t, load(), "primary-only mode forbids scheduling into the overflow group")
	require.NoError(t, client.UserSubscription.UpdateOneID(sub.ID).SetDailyUsageUsd(0).Exec(ctx))
	require.Equal(t, []service.OpsCapacityDemand{{GroupID: subGroup.ID, RequestedModel: "gpt-primary", MappedModel: "gpt-primary", AllowedAccountIDs: []int64{}, DownstreamRate: &customRate}}, load())
	require.NoError(t, client.UserSubscription.UpdateOneID(sub.ID).SetExpiresAt(start).Exec(ctx))
	require.Empty(t, load())

	quiet := mustCreateGroup(t, client, &service.Group{
		Name: "capacity-quiet", Platform: service.PlatformOpenAI, RateMultiplier: 1.5,
		ModelAllowlist: service.GroupModelAllowlist{Enabled: true, Models: []string{"gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.1-terra", "gpt-*", "gpt-unlisted", "gpt-image-2"}},
	})
	require.Empty(t, load())
	quietKey := mustCreateApiKey(t, client, &service.APIKey{UserID: second.ID, GroupID: &quiet.ID})
	require.NoError(t, client.APIKey.UpdateOneID(quietKey.ID).SetModelMapping(map[string]string{"gpt-6.2-sol": "gpt-unknown"}).Exec(ctx))
	exec(`INSERT INTO user_group_rate_multipliers (user_id,group_id,denied_models) VALUES ($1,$2,'["gpt-6.1-terra"]')`, second.ID, quiet.ID)
	require.Equal(t, []service.OpsCapacityDemand{{GroupID: quiet.ID, RequestedModel: "gpt-6.3-astra", MappedModel: "gpt-6.3-astra", AllowedAccountIDs: []int64{}, DownstreamRate: &quiet.RateMultiplier}}, load())
	require.NoError(t, client.APIKey.UpdateOneID(quietKey.ID).SetQuota(10).SetQuotaUsed(10).Exec(ctx))
	require.Empty(t, load())
	exec(`WITH team AS (INSERT INTO teams (name,owner_user_id,balance) VALUES ('capacity-team',$1,10) RETURNING id)
		INSERT INTO api_keys (team_id,user_id,group_id,key,name) SELECT id,$1,$2,'tkh_capacity_team','capacity-team' FROM team`, second.ID, quiet.ID)
	appKey := mustCreateApiKey(t, client, &service.APIKey{UserID: second.ID, GroupID: &quiet.ID, Key: "app:capacity-test"})
	exec(`WITH app AS (INSERT INTO oauth_apps (client_id,config,secret_hash) VALUES ('capacity-app','{}','synthetic') RETURNING id),
		consent AS (INSERT INTO oauth_app_grants (app_id,user_id) SELECT id,$1 FROM app RETURNING id)
		INSERT INTO oauth_app_bindings (grant_id,api_key_id,group_id) SELECT id,$2,$3 FROM consent`, second.ID, appKey.ID, quiet.ID)
	require.Empty(t, load(), "a team or app binding alone is not proof of ordinary site key demand")
	failed(second.ID, appKey.ID, quiet.ID, "gpt-app-only")
	exec(`INSERT INTO ops_error_logs (user_id,api_key_id,group_id,platform,model,request_type,inbound_endpoint,error_phase,error_type,status_code,created_at)
		SELECT user_id,id,group_id,'openai','gpt-team-only',1,'/v1/responses','routing','account_unavailable',503,$2
		FROM api_keys WHERE group_id = $1 AND team_id IS NOT NULL`, quiet.ID, start)
	require.Empty(t, load(), "team and app traffic cannot be authorized using the personal key policy")
	_, err := listOpsCapacityDemand(ctx, tx, end, start)
	require.Error(t, err)
}
