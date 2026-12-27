import { schedulerOverrides } from './schedulerWeights'
import { fallbackEffort } from './reasoningEffortFallback'
import type { UpdateSettingsRequest } from '@/api/admin/settings'
import type { SettingsForm } from '../settingsForm'
import { InvalidSettings, type Translate } from '../validation'
import { sanitizeAccountSchedulingThresholdsMap } from '@/api/admin/settings'

function parseBalanceMergeUserIDs(text: string): number[] | null {
  if (!text.trim()) return [];
  const parts = text.split(/[\s,，]+/).filter(Boolean);
  if (!parts.length) return null;
  const ids = new Set<number>();
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const id = Number(part);
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    ids.add(id);
  }
  return [...ids];
}
export function gatewayPayload(form: SettingsForm, t: Translate, saved: SettingsForm, userIds: string): UpdateSettingsRequest {
  const balanceMergeUserIDs = parseBalanceMergeUserIDs(userIds);
  if (balanceMergeUserIDs === null) {
    throw new InvalidSettings(t("admin.settings.balanceMergeSettlement.invalidUserIds"))
  }
  const oauthSchedulingRate = form.openai_oauth_scheduling_rate_multiplier;
  if (
    oauthSchedulingRate !== "" &&
    oauthSchedulingRate !== null &&
    (!Number.isFinite(oauthSchedulingRate) || oauthSchedulingRate < 0)
  ) {
    throw new InvalidSettings(t("admin.settings.openaiExperimentalScheduler.oauthRateInvalid"))
  }
  const changedMerge = saved.balance_merge_settlement_enabled !== form.balance_merge_settlement_enabled ||
    JSON.stringify(saved.balance_merge_settlement_user_ids) !== JSON.stringify(balanceMergeUserIDs)
  const policy = form.openai_fast_policy_settings
  return {
    reasoning_effort_fallback_default: fallbackEffort(form.reasoning_effort_fallback_default),
    grok_default_text_model: form.grok_default_text_model.trim() || "grok-4.5",
    openai_ttft_mode: form.openai_ttft_mode === "visible" ? "visible" : "semantic",
    claude_oauth_system_prompt: form.claude_oauth_system_prompt?.trim() ? form.claude_oauth_system_prompt : "",
    antigravity_user_agent_version: form.antigravity_user_agent_version?.trim() || "",
    openai_codex_user_agent: form.openai_codex_user_agent?.trim() || "",
    openai_codex_client_version: form.openai_codex_client_version?.trim() || "",
    claude_code_client_version: form.claude_code_client_version?.trim() || "",
    min_codex_version: form.min_codex_version?.trim() || "",
    max_codex_version: form.max_codex_version?.trim() || "",
    openai_oauth_scheduling_rate_multiplier: oauthSchedulingRate === "" ? null : oauthSchedulingRate,
    ...schedulerOverrides(form),
    prism_browser_api_key: form.prism_browser_api_key || undefined,
    balance_merge_settlement_enabled: changedMerge ? form.balance_merge_settlement_enabled : undefined,
    balance_merge_settlement_user_ids: changedMerge ? balanceMergeUserIDs : undefined,
    codex_cli_only_blacklist: form.codex_cli_only_blacklist,
    codex_cli_only_whitelist: form.codex_cli_only_whitelist,
    codex_cli_only_engine_fingerprint_signals: form.codex_cli_only_engine_fingerprint_signals,
    claude_oauth_system_prompt_blocks: form.claude_oauth_system_prompt_blocks,
    account_scheduling_thresholds: sanitizeAccountSchedulingThresholdsMap(form.account_scheduling_thresholds),
    openai_fast_policy_settings: policy ? {
      rules: policy.rules.map((rule) => {
        const whitelist = (rule.model_whitelist || [])
          .map((p) => p.trim())
          .filter((p) => p !== "");
        const hasWhitelist = whitelist.length > 0;
        return {
          service_tier: rule.service_tier,
          action: rule.action,
          scope: rule.scope,
          user_ids:
            rule.user_ids && rule.user_ids.length > 0
              ? [...rule.user_ids]
              : undefined,
          error_message:
            rule.action === "block" ? rule.error_message : undefined,
          model_whitelist: hasWhitelist ? whitelist : undefined,
          fallback_action: hasWhitelist
            ? rule.fallback_action || "pass"
            : undefined,
          fallback_error_message:
            hasWhitelist && rule.fallback_action === "block"
              ? rule.fallback_error_message
              : undefined,
        };
      }),
    } : undefined,
  }
}
