package repository

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

const opsCapacityDemandSQL = `
WITH demand AS (
    SELECT group_id, api_key_id, user_id, request_type, COALESCE(NULLIF(BTRIM(requested_model), ''), BTRIM(model)) AS model
    FROM usage_logs
    WHERE created_at >= $1 AND created_at < $2 AND platform = 'openai'
      AND inbound_endpoint = '/v1/responses' AND request_type IN (1, 2) AND COALESCE(image_count, 0) = 0
    UNION
    SELECT group_id, api_key_id, user_id, request_type, COALESCE(NULLIF(BTRIM(requested_model), ''), BTRIM(model)) AS model
    FROM ops_error_logs
    WHERE created_at >= $1 AND created_at < $2 AND platform = 'openai'
      AND inbound_endpoint = '/v1/responses' AND request_type IN (1, 2)
      AND error_phase IN ('routing', 'upstream') AND NOT COALESCE(is_count_tokens, FALSE)
      AND (status_code >= 500 OR status_code = 429 OR upstream_status_code >= 500 OR upstream_status_code IN (403, 429))
), policy AS (
    SELECT NOT EXISTS (SELECT FROM settings WHERE key = $3 AND LOWER(BTRIM(value)) IN ('false','0','off','disabled')) AS multi
)
SELECT target.id, COALESCE(demand.model, ''), key.model_mapping,
       key.allowed_account_ids, target.require_oauth_only, target.require_privacy_set,
       CASE WHEN target.profit_control_enabled AND (owner.subsite_id IS NOT NULL OR EXISTS (
           SELECT FROM user_affiliates invitee JOIN user_affiliates agent ON agent.user_id = invitee.inviter_id AND agent.is_agent
           JOIN agent_group_rates rates ON rates.agent_user_id = agent.user_id AND rates.group_id = target.id AND rates.enabled
           WHERE invitee.user_id = owner.id AND target.subscription_type = 'standard'
             AND EXISTS (SELECT FROM settings WHERE key = 'agent_reseller_enabled' AND value = 'true')
       )) THEN NULL ELSE COALESCE(target_policy.rate_multiplier, target.rate_multiplier) END,
       target.model_allowlist, source.model_allowlist,
       COALESCE(target_policy.denied_models, '[]'::jsonb) || COALESCE(source_policy.denied_models, '[]'::jsonb),
       source.id <> target.id, sub.starts_at, sub.expires_at,
       sub.daily_window_start, sub.weekly_window_start, sub.monthly_window_start,
       COALESCE(source.daily_limit_usd > 0 AND sub.daily_usage_usd >= source.daily_limit_usd, FALSE),
       COALESCE(source.weekly_limit_usd > 0 AND sub.weekly_usage_usd >= source.weekly_limit_usd, FALSE),
       COALESCE(source.monthly_limit_usd > 0 AND sub.monthly_usage_usd >= source.monthly_limit_usd, FALSE)
FROM api_keys key CROSS JOIN policy
JOIN users owner ON owner.id = key.user_id AND owner.deleted_at IS NULL AND owner.status = 'active'
JOIN LATERAL (
    SELECT key.group_id AS group_id
    UNION ALL SELECT group_id FROM api_key_groups WHERE policy.multi AND api_key_id = key.id
) binding ON TRUE
JOIN groups source ON source.id = binding.group_id AND source.platform = 'openai'
    AND source.deleted_at IS NULL AND source.status = 'active' AND NOT source.claude_code_only
JOIN groups target ON source.platform = target.platform AND target.deleted_at IS NULL AND target.status = 'active'
    AND NOT target.claude_code_only
    AND (source.id = target.id OR (source.subscription_type = 'subscription' AND
         source.subscription_fallback_group_id = target.id AND target.subscription_type = 'standard'))
LEFT JOIN demand ON demand.api_key_id = key.id AND demand.group_id = target.id
    AND (demand.user_id IS NULL OR demand.user_id = owner.id)
    AND (demand.request_type = 2 OR NOT (source.stream_only OR target.stream_only))
LEFT JOIN user_subscriptions sub ON source.subscription_type = 'subscription' AND sub.user_id = owner.id
    AND sub.group_id = source.id AND sub.deleted_at IS NULL AND sub.status = 'active' AND sub.expires_at > NOW()
LEFT JOIN user_group_rate_multipliers target_policy ON target_policy.user_id = owner.id AND target_policy.group_id = target.id
LEFT JOIN user_group_rate_multipliers source_policy ON source.id <> target.id AND source_policy.user_id = owner.id AND source_policy.group_id = source.id
WHERE key.deleted_at IS NULL AND key.status = 'active' AND (key.expires_at IS NULL OR key.expires_at > NOW())
  AND key.team_id IS NULL AND NOT EXISTS (SELECT FROM oauth_app_bindings WHERE api_key_id = key.id)
  AND (key.quota <= 0 OR key.quota_used < key.quota)
  AND (policy.multi OR source.id = target.id OR NOT EXISTS (
       SELECT FROM api_key_groups WHERE api_key_id = key.id AND group_id <> source.id))
  AND (demand.model <> '' OR target.model_allowlist @> '{"enabled":true}'::jsonb)
  AND (source.subscription_type = 'standard' OR sub.id IS NOT NULL)
  AND (target.subscription_type = 'subscription' OR (owner.balance > 0 AND (
       (NOT target.is_exclusive AND NOT owner.restrict_public_groups) OR EXISTS (
           SELECT FROM user_allowed_groups WHERE user_id = owner.id AND group_id = target.id))))
ORDER BY target.id, demand.model, key.id`

func (repo *opsRepository) ListOpsCapacityDemand(ctx context.Context, start, end time.Time) ([]service.OpsCapacityDemand, error) {
	if repo == nil || repo.db == nil {
		return nil, errors.New("nil ops repository")
	}
	return listOpsCapacityDemand(ctx, repo.db, start, end)
}

func listOpsCapacityDemand(ctx context.Context, db sqlExecutor, start, end time.Time) ([]service.OpsCapacityDemand, error) {
	if !end.After(start) {
		return nil, errors.New("invalid capacity demand window")
	}
	rows, err := db.QueryContext(ctx, opsCapacityDemandSQL, start, end, service.SettingKeyAPIKeyMultiGroupEnabled)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	now := time.Now()
	var result []service.OpsCapacityDemand
	type scope struct {
		groupID                    int64
		requested, mapped, allowed string
		rate                       float64
		known                      bool
	}
	seen := make(map[scope]bool)
	for rows.Next() {
		var demand service.OpsCapacityDemand
		var mapping, allowed, targetRules, sourceRules, denied []byte
		var overflow, daily, weekly, monthly bool
		var started, expires *time.Time
		var sub service.UserSubscription
		if err := rows.Scan(&demand.GroupID, &demand.RequestedModel, &mapping, &allowed,
			&demand.RequireOAuthOnly, &demand.RequirePrivacySet, &demand.DownstreamRate, &targetRules, &sourceRules, &denied,
			&overflow, &started, &expires, &sub.DailyWindowStart, &sub.WeeklyWindowStart, &sub.MonthlyWindowStart,
			&daily, &weekly, &monthly); err != nil {
			return nil, err
		}
		if started != nil && expires != nil {
			sub.StartsAt, sub.ExpiresAt = *started, *expires
			exhausted := func(hit bool, reset *time.Time) bool {
				return hit && (reset == nil || now.Before(*reset))
			}
			limited := exhausted(daily, sub.DailyResetTime()) || exhausted(weekly, sub.WeeklyResetTime()) || exhausted(monthly, sub.MonthlyResetTime())
			if limited != overflow {
				continue
			}
		}
		var source, target service.GroupModelAllowlist
		var key service.APIKey
		var blocked []string
		if json.Unmarshal(allowed, &demand.AllowedAccountIDs) != nil || json.Unmarshal(denied, &blocked) != nil ||
			json.Unmarshal(sourceRules, &source) != nil || json.Unmarshal(targetRules, &target) != nil || json.Unmarshal(mapping, &key.ModelMapping) != nil {
			return nil, errors.New("invalid capacity demand policy")
		}
		slices.Sort(demand.AllowedAccountIDs)
		demand.AllowedAccountIDs = slices.Compact(demand.AllowedAccountIDs)
		canonical, err := json.Marshal(demand.AllowedAccountIDs)
		if err != nil {
			return nil, err
		}
		identity := scope{groupID: demand.GroupID, allowed: string(canonical)}
		if rate := demand.DownstreamRate; rate != nil && *rate >= 0 && !math.IsInf(*rate, 0) {
			identity.rate, identity.known = *rate, true
		} else {
			demand.DownstreamRate = nil
		}
		include := func(requested string, configured bool) {
			mapped := service.MapAPIKeyModel(&key, requested)
			if requested == "" || !strings.HasPrefix(strings.ToLower(mapped), "gpt-") ||
				service.IsGPTImageGenerationModel(requested) || service.IsGPTImageGenerationModel(mapped) ||
				(configured && (!service.OpsCapacityCatalogModel(requested) || !service.OpsCapacityCatalogModel(mapped))) {
				return
			}
			models := []string{requested, mapped}
			if !source.Allows(requested) || !source.Allows(mapped) || !target.Allows(requested) || !target.Allows(mapped) || service.FirstUserGroupDeniedModel(blocked, models) != "" {
				return
			}
			identity.requested, identity.mapped = requested, mapped
			if !seen[identity] {
				seen[identity] = true
				demand.RequestedModel, demand.MappedModel = requested, mapped
				result = append(result, demand)
			}
		}
		include(demand.RequestedModel, false)
		if target.Enabled {
			for _, model := range target.Models {
				include(strings.ToLower(strings.TrimSpace(model)), true)
			}
		}
	}
	return result, rows.Err()
}
