import {
  normalizeAccountSchedulingThresholdsMap, normalizePlatformQuotasMap, normalizeDefaultSubscriptionSettings,
  defaultWeChatConnectScopesForMode, deriveWeChatConnectStoredMode, resolveWeChatConnectModeCapabilities,
  type SystemSettings,
} from '@/api/admin/settings'
import { DEFAULT_SMART_OPS_HIDDEN_MENU_ITEMS } from '@/constants/smartOpsMenu'
import { defaultEmailCodeProtection } from '@/utils/emailCodeProtection'
import { ticketConfigForEdit } from './features/supportTicketConfig'
import { paymentSources } from './payment/paymentPayload'
import { normalizeRechargeBonusTiers, normalizeRechargeBonusMode } from '@/utils/rechargeBonus'
import { normalizeRegistrationEmailSuffixDomains } from '@/utils/registrationEmailPolicy'
import { normalizeForwardedClientIpHeaders } from './security/useSecurityFilters'
import { DEFAULT_LOGIN_AGREEMENT_UPDATED_AT, loginAgreementDocumentsForEdit, normalizeLoginAgreementMode } from './general/agreement'
import { defaultClaudeOAuthSystemPromptBlocks } from './gateway/promptBlocks'
import { fallbackEffort } from './gateway/reasoningEffortFallback'
import type { Translate } from './validation'
import type { SettingsForm } from './settingsForm'

export const secretFields = new Set([
  'qq_connect_app_key', 'smtp_password', 'resend_api_key', 'turnstile_secret_key', 'tencent_captcha_app_secret_key',
  'tencent_captcha_cloud_secret_id', 'tencent_captcha_cloud_secret_key',
  'aliyun_captcha_access_key_secret', 'linuxdo_connect_client_secret',
  'dingtalk_connect_client_secret', 'github_oauth_client_secret', 'google_oauth_client_secret',
  'wechat_connect_app_secret', 'wechat_connect_open_app_secret', 'wechat_connect_mp_app_secret',
  'wechat_connect_mobile_app_secret', 'oidc_connect_client_secret', 'prism_browser_api_key',
]);

// Hydrate a fresh form once. A later PUT response must only touch its own submitted fields.
export function hydrateSettings(form: SettingsForm, settings: SystemSettings, t: Translate) {
  const loaded = new Set<string>()
  for (const [key, value] of Object.entries(settings)) {
    if (!key.startsWith('openai_codex_ticket_') && value != null && !secretFields.has(key)) {
      (form as unknown as Record<string, unknown>)[key] = value
      loaded.add(key)
    }
  }
  form.email_code_protection = { ...defaultEmailCodeProtection, ...settings.email_code_protection }
  form.support_ticket_config = ticketConfigForEdit(settings.support_ticket_config)
  Object.assign(form, paymentSources(settings))
  form.payment_load_balance_strategy = settings.payment_load_balance_strategy || 'round-robin'
  form.claude_oauth_system_prompt_blocks = settings.claude_oauth_system_prompt_blocks?.trim() || defaultClaudeOAuthSystemPromptBlocks
  form.login_agreement_mode = normalizeLoginAgreementMode(settings.login_agreement_mode)
  form.login_agreement_updated_at = settings.login_agreement_updated_at || DEFAULT_LOGIN_AGREEMENT_UPDATED_AT
  form.login_agreement_documents = loginAgreementDocumentsForEdit(settings.login_agreement_documents, t)
  form.model_plaza_mode = settings.model_plaza_mode === 'v2' ? 'v2' : 'v1'
  form.model_plaza_performance_enabled = settings.model_plaza_performance_enabled === true
  form.paofu_ops_enabled = typeof settings.paofu_ops_enabled === 'boolean' ? settings.paofu_ops_enabled : undefined
  form.sidebar_hidden_menu_items = [...(settings.sidebar_hidden_menu_items ?? [])]
  form.smart_ops_hidden_menu_items = [...(settings.smart_ops_hidden_menu_items ?? DEFAULT_SMART_OPS_HIDDEN_MENU_ITEMS)];
  form.reasoning_effort_fallback_enabled = settings.reasoning_effort_fallback_enabled !== false
  form.reasoning_effort_fallback_default = fallbackEffort(settings.reasoning_effort_fallback_default)
  // For this optional override, null explicitly selects per-account rates.
  if (settings.openai_oauth_scheduling_rate_multiplier === null) {
    form.openai_oauth_scheduling_rate_multiplier = null;
    loaded.add('openai_oauth_scheduling_rate_multiplier')
  }
  form.channel_monitor_mode =
    settings.channel_monitor_mode === "v2" || settings.channel_monitor_mode === "v3"
      ? settings.channel_monitor_mode
      : "v1";
  form.channel_monitor_hide_throughput = Boolean(
    settings.channel_monitor_hide_throughput
  );
  form.channel_monitor_show_quota = Boolean(
    settings.channel_monitor_show_quota
  );
  form.channel_monitor_hide_user_ranking = Boolean(
    settings.channel_monitor_hide_user_ranking
  );
  form.api_key_group_quality_routing_enabled = settings.api_key_group_quality_routing_enabled === true;
  form.api_key_group_failover_enabled = settings.api_key_group_failover_enabled === true
  form.api_key_multi_group_enabled = settings.api_key_multi_group_enabled !== false;
  form.excel_bps_enabled = settings.excel_bps_enabled !== false;
  form.prism_browser_enabled = Boolean(settings.prism_browser_enabled);
  form.prism_browser_base_url = settings.prism_browser_base_url || "http://127.0.0.1:8319/v1";
  form.prism_browser_api_key_configured = Boolean(settings.prism_browser_api_key_configured);
  form.payment_recharge_bonus_tiers = normalizeRechargeBonusTiers(
    settings.payment_recharge_bonus_tiers,
  );
  form.payment_recharge_bonus_mode = normalizeRechargeBonusMode(
    settings.payment_recharge_bonus_mode,
  );
  form.payment_recharge_bonus_notice = settings.payment_recharge_bonus_notice || "";
  form.default_platform_quotas = normalizePlatformQuotasMap(settings.default_platform_quotas);
  form.account_scheduling_thresholds = normalizeAccountSchedulingThresholdsMap(
    settings.account_scheduling_thresholds,
  );
  form.backend_mode_enabled = settings.backend_mode_enabled;
  form.default_subscriptions = normalizeDefaultSubscriptionSettings(
    settings.default_subscriptions,
  );
  form.registration_email_suffix_whitelist =
    normalizeRegistrationEmailSuffixDomains(
      settings.registration_email_suffix_whitelist,
    );
  form.forwarded_client_ip_headers = normalizeForwardedClientIpHeaders(
    settings.forwarded_client_ip_headers,
  );
  const wechatCapabilities = resolveWeChatConnectModeCapabilities(
    settings.wechat_connect_open_enabled,
    settings.wechat_connect_mp_enabled,
    settings.wechat_connect_mobile_enabled,
    settings.wechat_connect_mode,
  );
  form.wechat_connect_open_enabled = wechatCapabilities.openEnabled;
  form.wechat_connect_mp_enabled = wechatCapabilities.mpEnabled;
  form.wechat_connect_mobile_enabled = wechatCapabilities.mobileEnabled;
  form.wechat_connect_mode = deriveWeChatConnectStoredMode(
    wechatCapabilities.openEnabled,
    wechatCapabilities.mpEnabled,
    wechatCapabilities.mobileEnabled,
    settings.wechat_connect_mode,
  );
  const legacyWeChatAppID = String(settings.wechat_connect_app_id || "").trim();
  const legacyWeChatSecretConfigured = Boolean(
    settings.wechat_connect_app_secret_configured,
  );
  if (!form.wechat_connect_open_app_id && wechatCapabilities.openEnabled) {
    form.wechat_connect_open_app_id = legacyWeChatAppID;
  }
  if (!form.wechat_connect_mp_app_id && wechatCapabilities.mpEnabled) {
    form.wechat_connect_mp_app_id = legacyWeChatAppID;
  }
  if (!form.wechat_connect_mobile_app_id && wechatCapabilities.mobileEnabled) {
    form.wechat_connect_mobile_app_id = legacyWeChatAppID;
  }
  if (
    !form.wechat_connect_open_app_secret_configured &&
    wechatCapabilities.openEnabled
  ) {
    form.wechat_connect_open_app_secret_configured =
      legacyWeChatSecretConfigured;
  }
  if (
    !form.wechat_connect_mp_app_secret_configured &&
    wechatCapabilities.mpEnabled
  ) {
    form.wechat_connect_mp_app_secret_configured = legacyWeChatSecretConfigured;
  }
  if (
    !form.wechat_connect_mobile_app_secret_configured &&
    wechatCapabilities.mobileEnabled
  ) {
    form.wechat_connect_mobile_app_secret_configured =
      legacyWeChatSecretConfigured;
  }
  form.wechat_connect_scopes = defaultWeChatConnectScopesForMode(
    form.wechat_connect_mode,
  );
  return loaded
}
