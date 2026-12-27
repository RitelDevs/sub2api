import { schedulerOverrides, type SchedulerOverrides } from './gateway/schedulerWeights'
import { fallbackEffort, type FallbackEffort } from './gateway/reasoningEffortFallback'
import { reactive } from 'vue'
import { defaultEmailCodeProtection } from '@/utils/emailCodeProtection'
import { ticketConfigForEdit } from './features/supportTicketConfig'
import { useI18n } from 'vue-i18n'
import {
  normalizeAccountSchedulingThresholdsMap, normalizePlatformQuotasMap, type SystemSettings,
  type DefaultPlatformQuotasMap, type EmailCodeProtection, type PaymentVisibleMethodSource,
} from '@/api/admin/settings'
import { DEFAULT_BALANCE_RETAIL_SETTINGS, type BalanceRetailSettingsValue } from '@/components/payment/balanceRetailSettings'
import type { ModelPlazaMode, CcsImportConfig, NotifyEmailEntry } from '@/types'
import { createDefaultCcSwitchImportConfig } from '@/utils/ccswitchImport'
import { defaultPlazaCurrencySettings } from '@/utils/plazaCurrency'
import type { RechargeBonusMode, RechargeBonusTierDraft } from '@/utils/rechargeBonus'
import { DEFAULT_SMART_OPS_HIDDEN_MENU_ITEMS } from '@/constants/smartOpsMenu'
import { defaultLoginAgreementDocuments } from './general/agreement'
import { defaultClaudeOAuthSystemPromptBlocks } from './gateway/promptBlocks'

export type SettingsForm = Omit<
  SystemSettings,
  | `openai_codex_ticket_${string}`
  | "wechat_connect_open_enabled"
  | "wechat_connect_mp_enabled"
  | "wechat_connect_mobile_enabled"
  | "openai_oauth_scheduling_rate_multiplier"
> & BalanceRetailSettingsValue & SchedulerOverrides & {
  /** Old settings responses may omit CCS profiles; the editor always binds defaults. */
  ccs_import_config: CcsImportConfig;
  quick_key_default_groups: Record<string, number>;
  email_code_protection: EmailCodeProtection;
  email_code_protection_revision: string;
  payment_visible_method_alipay_source: PaymentVisibleMethodSource;
  payment_visible_method_wxpay_source: PaymentVisibleMethodSource;
  /** Form always binds a concrete boolean (SystemSettings marks this optional). */
  api_key_multi_group_enabled: boolean;
  catfk_enabled: boolean;
  api_key_group_quality_routing_enabled: boolean;
  api_key_group_failover_enabled: boolean;
  sidebar_hidden_menu_items: string[];
  reasoning_effort_fallback_enabled: boolean;
  reasoning_effort_fallback_default: FallbackEffort;
  channel_monitor_hide_throughput: boolean;
  channel_monitor_show_quota: boolean;
  channel_monitor_hide_user_ranking: boolean;
  model_plaza_mode: ModelPlazaMode;
  model_plaza_performance_enabled: boolean;
  smtp_password: string;
  resend_api_key: string;
  turnstile_secret_key: string;
  tencent_captcha_app_secret_key: string;
  tencent_captcha_cloud_secret_id: string;
  tencent_captcha_cloud_secret_key: string;
  aliyun_captcha_access_key_secret: string;
  linuxdo_connect_client_secret: string;
  dingtalk_connect_client_secret: string;
  qq_connect_app_key: string;
  wechat_connect_app_secret: string;
  wechat_connect_open_app_secret: string;
  wechat_connect_mp_app_secret: string;
  wechat_connect_mobile_app_secret: string;
  wechat_connect_open_enabled: boolean;
  wechat_connect_mp_enabled: boolean;
  wechat_connect_mobile_enabled: boolean;
  oidc_connect_client_secret: string;
  github_oauth_client_secret: string;
  google_oauth_client_secret: string;
  force_email_on_third_party_signup: boolean;
  openai_low_upstream_rate_priority_enabled: boolean;
  openai_oauth_scheduling_rate_multiplier: number | "" | null;
  openai_advanced_scheduler_enabled: boolean;
  openai_advanced_scheduler_sticky_weighted_enabled: boolean;
  openai_advanced_scheduler_subscription_priority_enabled: boolean;
  // 充值赠送阶梯编辑态：允许留空的行，提交时清洗为 RechargeBonusTier[]
  payment_recharge_bonus_tiers: RechargeBonusTierDraft[];
  payment_recharge_bonus_mode: RechargeBonusMode;
  payment_recharge_bonus_notice: string;
  // 系统全局平台限额 map；form 内始终归一化为全部平台对象（模板非空绑定依赖此不变量）
  default_platform_quotas: DefaultPlatformQuotasMap;
  account_scheduling_thresholds: ReturnType<typeof normalizeAccountSchedulingThresholdsMap>;
  prism_browser_api_key: string;
};

export const tablePageSizeDefault = 20

export function useSettingsForm() {
  const { t } = useI18n()
  return reactive<SettingsForm>({
    excel_bps_enabled: true,
    prism_browser_enabled: false,
    prism_browser_base_url: "http://127.0.0.1:8319/v1",
    prism_browser_api_key_configured: false,
    prism_browser_api_key: "",
    registration_enabled: true,
    email_code_protection: { ...defaultEmailCodeProtection },
    email_code_protection_revision: '0',
    login_rate_limit_enabled: true,
    registration_ip_limit_enabled: true,
    email_verify_enabled: false,
    registration_email_suffix_whitelist: [],
    registration_email_alias_block_enabled: true,
    registration_email_domain_quota_enabled: false,
    promo_code_enabled: true,
    invitation_code_enabled: false,
    password_reset_enabled: false,
    totp_enabled: false,
    totp_encryption_key_configured: false,
    passkey_enabled: false,
    passkey_configured: false,
    passkey_rp_id: "",
    passkey_rp_origins: [],
    session_binding_enabled: false,
    step_up_enabled: false,
    audit_log_retention_days: 180,
    login_agreement_enabled: false,
    login_agreement_mode: "modal",
    login_agreement_updated_at: "2026-03-31",
    login_agreement_documents: defaultLoginAgreementDocuments(t),
    default_balance: 0,
    default_platform_quotas: normalizePlatformQuotasMap() as DefaultPlatformQuotasMap,
    account_scheduling_thresholds: normalizeAccountSchedulingThresholdsMap(),
    affiliate_rebate_rate: 20,
    affiliate_rebate_freeze_hours: 0,
    affiliate_rebate_duration_days: 0,
    affiliate_rebate_per_invitee_cap: 0,
    affiliate_signup_bonus: 0,
    affiliate_first_recharge_bonus: 0,
    affiliate_first_recharge_min_amount: 0,
    affiliate_admin_recharge_enabled: false,
    default_concurrency: 1,
    default_subscriptions: [],
    force_email_on_third_party_signup: false,
    default_user_rpm_limit: 0,
    site_name: "Sub2API",
    site_logo: "",
    site_subtitle: "Subscription to API Conversion Platform",
    api_base_url: "",
    contact_info: "",
    doc_url: "",
    home_content: "",
    compact_home_enabled: false,
    backend_mode_enabled: false,
    hide_ccs_import_button: false,
    ccs_import_config: createDefaultCcSwitchImportConfig(),
    quick_key_default_groups: {},
    catfk_enabled: false,
    catfk_shop_url: "",
    payment_enabled: false,
    risk_control_enabled: false,
    cyber_policy_user_allowlist: "",
    cyber_session_block_enabled: false,
    cyber_session_block_ttl_seconds: 3600,
    cyber_session_identity_strict_enabled: false,
    payment_min_amount: 1,
    payment_max_amount: 10000,
    payment_daily_limit: 50000,
    payment_max_pending_orders: 3,
    payment_order_timeout_minutes: 30,
    payment_balance_disabled: false,
    payment_balance_recharge_multiplier: 1,
    payment_subscription_usd_to_cny_rate: 0,
    payment_recharge_fee_rate: 0,
    payment_recharge_fee_waiver_min: 0,
    payment_usdt_recharge_fee_waiver_min: 0,
    payment_visible_method_alipay_source: '',
    payment_visible_method_wxpay_source: '',
    ...DEFAULT_BALANCE_RETAIL_SETTINGS,
    payment_recharge_bonus_tiers: [],
    payment_recharge_bonus_mode: "bonus",
    payment_recharge_bonus_notice: "",
    payment_enabled_types: [],
    payment_help_image_url: "",
    payment_help_text: "",
    payment_product_name_prefix: "",
    payment_product_name_suffix: "",
    payment_load_balance_strategy: "round-robin",
    payment_cancel_rate_limit_enabled: false,
    payment_cancel_rate_limit_max: 10,
    payment_cancel_rate_limit_window: 1,
    payment_cancel_rate_limit_unit: "day",
    payment_cancel_rate_limit_window_mode: "rolling",
    payment_alipay_force_qrcode: false,
    payment_alipay_mobile_precreate_deep_link: false,
    table_default_page_size: tablePageSizeDefault,
    table_page_size_options: [10, 20, 50, 100],
    custom_menu_items: [],
    custom_endpoints: [] as Array<{
      name: string;
      endpoint: string;
      description: string;
    }>,
    frontend_url: "",
    smtp_host: "",
    email_provider: "smtp",
    resend_api_key: "",
    resend_api_key_configured: false,
    smtp_port: 587,
    smtp_username: "",
    smtp_password: "",
    smtp_password_configured: false,
    smtp_from_email: "",
    smtp_from_name: "",
    smtp_use_tls: true,
    // Cloudflare Turnstile
    turnstile_enabled: false,
    turnstile_site_key: "",
    turnstile_secret_key: "",
    turnstile_secret_key_configured: false,
    turnstile_login_exempt_threshold: 100,
    tencent_captcha_enabled: false,
    tencent_captcha_app_id: "",
    tencent_captcha_app_secret_key: "",
    tencent_captcha_app_secret_key_configured: false,
    tencent_captcha_cloud_secret_id: "",
    tencent_captcha_cloud_secret_id_configured: false,
    tencent_captcha_cloud_secret_key: "",
    tencent_captcha_cloud_secret_key_configured: false,
    tencent_captcha_region: "cn",
    aliyun_captcha_enabled: false,
    aliyun_captcha_access_key_id: "",
    aliyun_captcha_access_key_secret: "",
    aliyun_captcha_access_key_secret_configured: false,
    aliyun_captcha_scene_id: "",
    aliyun_captcha_prefix: "",
    aliyun_captcha_region: "cn",
    api_key_acl_trust_forwarded_ip: true,
    forwarded_client_ip_headers: [],
    // LinuxDo Connect OAuth 登录
    linuxdo_connect_enabled: false,
    linuxdo_connect_client_id: "",
    linuxdo_connect_client_secret: "",
    linuxdo_connect_client_secret_configured: false,
    linuxdo_connect_redirect_url: "",
    // QQ Connect OAuth 登录
    qq_connect_enabled: false,
    qq_connect_app_id: "",
    qq_connect_app_key: "",
    qq_connect_app_key_configured: false,
    qq_connect_redirect_url: "",
    // DingTalk Connect OAuth 登录
    dingtalk_connect_enabled: false,
    dingtalk_connect_client_id: "",
    dingtalk_connect_client_secret: "",
    dingtalk_connect_client_secret_configured: false,
    dingtalk_connect_redirect_url: "",
    dingtalk_connect_corp_restriction_policy: "none",
    dingtalk_connect_internal_corp_id: "",
    dingtalk_connect_bypass_registration: false,
    dingtalk_connect_sync_corp_email: false,
    dingtalk_connect_sync_display_name: false,
    dingtalk_connect_sync_dept: false,
    dingtalk_connect_sync_corp_email_attr_key: "dingtalk_email",
    dingtalk_connect_sync_display_name_attr_key: "dingtalk_name",
    dingtalk_connect_sync_dept_attr_key: "dingtalk_department",
    dingtalk_connect_sync_corp_email_attr_name: t('consoleInline.dingTalkCorporateEmail_074033'),
    dingtalk_connect_sync_display_name_attr_name: t('consoleInline.dingTalkName_e986a1'),
    dingtalk_connect_sync_dept_attr_name: t('consoleInline.dingTalkDepartment_51d84c'),
    wechat_connect_enabled: false,
    wechat_connect_app_id: "",
    wechat_connect_app_secret: "",
    wechat_connect_app_secret_configured: false,
    wechat_connect_open_app_id: "",
    wechat_connect_open_app_secret: "",
    wechat_connect_open_app_secret_configured: false,
    wechat_connect_mp_app_id: "",
    wechat_connect_mp_app_secret: "",
    wechat_connect_mp_app_secret_configured: false,
    wechat_connect_mobile_app_id: "",
    wechat_connect_mobile_app_secret: "",
    wechat_connect_mobile_app_secret_configured: false,
    wechat_connect_open_enabled: false,
    wechat_connect_mp_enabled: false,
    wechat_connect_mobile_enabled: false,
    wechat_connect_mode: "open",
    wechat_connect_scopes: "snsapi_login",
    wechat_connect_redirect_url: "",
    wechat_connect_frontend_redirect_url: "/auth/wechat/callback",
    // Generic OIDC OAuth 登录
    oidc_connect_enabled: false,
    oidc_connect_provider_name: "OIDC",
    oidc_connect_client_id: "",
    oidc_connect_client_secret: "",
    oidc_connect_client_secret_configured: false,
    oidc_connect_issuer_url: "",
    oidc_connect_discovery_url: "",
    oidc_connect_authorize_url: "",
    oidc_connect_token_url: "",
    oidc_connect_userinfo_url: "",
    oidc_connect_jwks_url: "",
    oidc_connect_scopes: "openid email profile",
    oidc_connect_redirect_url: "",
    oidc_connect_frontend_redirect_url: "/auth/oidc/callback",
    oidc_connect_token_auth_method: "client_secret_post",
    oidc_connect_use_pkce: false,
    oidc_connect_validate_id_token: false,
    oidc_connect_allowed_signing_algs: "RS256,ES256,PS256",
    oidc_connect_clock_skew_seconds: 120,
    oidc_connect_require_email_verified: false,
    oidc_connect_userinfo_email_path: "",
    oidc_connect_userinfo_id_path: "",
    oidc_connect_userinfo_username_path: "",
    // GitHub / Google 邮箱快捷登录
    github_oauth_enabled: false,
    github_oauth_client_id: "",
    github_oauth_client_secret: "",
    github_oauth_client_secret_configured: false,
    github_oauth_redirect_url: "",
    github_oauth_frontend_redirect_url: "/auth/oauth/callback",
    google_oauth_enabled: false,
    google_oauth_client_id: "",
    google_oauth_client_secret: "",
    google_oauth_client_secret_configured: false,
    google_oauth_redirect_url: "",
    google_oauth_frontend_redirect_url: "/auth/oauth/callback",
    // Model fallback
    enable_model_fallback: false,
    fallback_model_anthropic: "claude-3-5-sonnet-20241022",
    fallback_model_openai: "gpt-4o",
    fallback_model_gemini: "gemini-2.5-pro",
    fallback_model_antigravity: "gemini-2.5-pro",
    grok_default_text_model: "grok-4.5",
    grok_cross_client_model_map_enabled: false,
    grok_default_base_url_mode: "cli",
    grok_video_source_url_enabled: false,
    openai_409_omit_encrypted_history_enabled: false,
    openai_same_user_continuation_enabled: false,
    openai_400_omit_encrypted_history_enabled: false,
    reasoning_effort_fallback_enabled: true,
    reasoning_effort_fallback_default: fallbackEffort(),
    // Identity patch (Claude -> Gemini)
    enable_identity_patch: true,
    identity_patch_prompt: "",
    // Ops monitoring (vNext)
    ops_monitoring_enabled: true,
    ops_realtime_monitoring_enabled: true,
    ops_query_mode_default: "auto",
    ops_metrics_interval_seconds: 60,
    // Claude Code version check
    balance_merge_settlement_enabled: false,
    balance_merge_settlement_user_ids: [] as number[],
    min_claude_code_version: "",
    max_claude_code_version: "",
    // 分组隔离
    allow_ungrouped_key_scheduling: false,
    openai_low_upstream_rate_priority_enabled: false,
    openai_oauth_scheduling_rate_multiplier: 1,
    openai_advanced_scheduler_enabled: false,
    openai_advanced_scheduler_sticky_weighted_enabled: false,
    openai_advanced_scheduler_subscription_priority_enabled: false,
    ...schedulerOverrides(),
    // Gateway forwarding behavior
    openai_ttft_mode: "semantic",
    enable_fingerprint_unification: true,
    enable_metadata_passthrough: false,
    enable_cch_signing: false,
    enable_claude_oauth_system_prompt_injection: true,
    claude_oauth_system_prompt: "",
    claude_oauth_system_prompt_blocks: defaultClaudeOAuthSystemPromptBlocks,
    enable_anthropic_cache_ttl_1h_injection: false,
    rewrite_message_cache_control: false,
    enable_client_dateline_normalization: true,
    antigravity_user_agent_version: "",
    openai_codex_user_agent: "",
    openai_codex_client_version: "",
    // 只读展示：自动同步任务写入的官方最新稳定版，不参与提交（提交载荷按字段显式构造）
    openai_codex_client_version_synced: "",
    openai_codex_version_auto_sync_enabled: true,
    openai_request_timezone_enabled: false,
    openai_request_timezone_auto: false,
    claude_code_client_version: "",
    // 只读展示：自动同步任务写入的官方最新稳定版，不参与提交（提交载荷按字段显式构造）
    claude_code_client_version_synced: "",
    claude_code_version_auto_sync_enabled: true,
    // codex_cli_only 加固
    min_codex_version: "",
    max_codex_version: "",
    codex_cli_only_blacklist: "",
    codex_cli_only_whitelist: "",
    codex_cli_only_allow_app_server_clients: false,
    codex_cli_only_engine_fingerprint_signals: "",
    // 余额、订阅到期与账号限额通知
    balance_low_notify_enabled: false,
    balance_low_notify_threshold: 0,
    balance_low_notify_recharge_url: "",
    subscription_expiry_notify_enabled: true,
    account_quota_notify_enabled: false,
    account_quota_notify_emails: [] as NotifyEmailEntry[],
    // Channel Monitor feature switch
    channel_monitor_enabled: true,
    channel_monitor_mode: 'v1' as 'v1' | 'v2' | 'v3',
    channel_monitor_default_interval_seconds: 60,
    channel_monitor_hide_throughput: false,
    channel_monitor_show_quota: false,
    channel_monitor_hide_user_ranking: false,
    // Available Channels feature switch
    available_channels_enabled: false,
    // Subscription feature switch (user sidebar "My Subscriptions" entry)
    subscription_enabled: true,
    api_key_multi_group_enabled: true,
    api_key_group_quality_routing_enabled: false,
    api_key_group_failover_enabled: false,
    public_transit_enabled: false,
    public_transit_page_enabled: false,
    // Model Plaza feature switches + description
    model_plaza_enabled: false,
    model_plaza_mode: 'v1',
    model_plaza_performance_enabled: false,
    model_plaza_require_auth: false,
    model_plaza_description: '',
    model_plaza_usd_to_cny_rate: 7,
    model_plaza_currency: defaultPlazaCurrencySettings(),
    // Plugin management menu visibility; plugin runtime is unaffected.
    plugin_management_enabled: false,
    // Support tickets (网站工单) switch + form config
    support_ticket_enabled: false,
    support_ticket_config: ticketConfigForEdit(),
    // Affiliate (邀请返利) feature switch
    affiliate_enabled: false,
    agent_reseller_enabled: false,
    // Allow user view error requests
    error_requests_balance_mode: 'hide' as 'hide' | 'collapse',
    allow_user_view_error_requests: false,
    // 使用详情中长上下文计费 x2 徽标展示（默认开启）
    usage_show_long_context_badge: true,
    usage_show_cache_rate: true,
    usage_show_cache_rate_to_users: false,
    usage_show_upstream_response_model_to_users: false,
    sidebar_hidden_menu_items: [],
    smart_ops_hidden_menu_items: [...DEFAULT_SMART_OPS_HIDDEN_MENU_ITEMS],
    request_capture_enabled: false,
    request_capture_quota_mib: 1024,
    request_capture_retention_days: 7,
    excel_bps_image_mode: 'native' as 'relay' | 'native',
    excel_bps_image_relay_enabled: true,
    excel_bps_image_base_url: '',
    excel_bps_image_body_limit_mib: 64,
    excel_bps_image_budget_mib: 1024,
    excel_bps_image_max_requests: 128,
    excel_bps_image_max_image_mib: 20,
    excel_bps_image_max_images: 20,
    excel_bps_image_limit_policy: "off" as "off" | "auto_compact" | "warn",
    excel_bps_image_warning_remaining: 8,
    excel_bps_image_compact_reserve: 3,
    excel_bps_image_max_total_mib: 32,
    excel_bps_image_storage_mib: 1024,
    excel_bps_image_storage_entries: 512,
    excel_bps_image_ttl_minutes: 30,
  });
}
