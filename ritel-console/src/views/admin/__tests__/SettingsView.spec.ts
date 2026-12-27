import { SETTINGS_SECTIONS, SETTINGS_TABS } from '@/utils/settingsSearch'
import DataTable from '@/components/common/DataTable.vue';
import ColumnSettings from '@/components/common/ColumnSettings.vue';
import { excelBPSImageLimits } from "@/utils/excelBPSImageLimits";
import { createPinia } from "pinia";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, reactive, ref, type Component } from "vue";
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";

import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import zhSettings from '@/i18n/locales/zh/admin/settings'
import enSettings from '@/i18n/locales/en/admin/settings'
import SettingsView from "../SettingsView.vue";
import { adminAPI } from '@/api'
import { apiClient } from "@/api/client";
import NewFeatureBadge from "@/components/common/NewFeatureBadge.vue";
import PaymentProviderDialog from "@/components/payment/PaymentProviderDialog.vue";
import PaymentProviderList from "@/components/payment/PaymentProviderList.vue";
import { NEW_FEATURE_NOTICES } from "@/constants/newFeatureNotices";
import { useAdminSettingsStore } from '@/stores/adminSettings'

import { panelLoaders } from '@/features/admin-settings/settingsTabRegistry'

// Resolve the real split modules once. Mounting remains lazy, exactly as in production.
beforeAll(async () => { await Promise.all(Object.values(panelLoaders).map(load => load())) })
enableAutoUnmount(afterEach);

const routeGuard = vi.hoisted(() => ({ leave: null as null | (() => Promise<boolean>) }));
const settingsRoute = reactive({ query: {} as Record<string, unknown>, hash: '' });
vi.mock('vue-router', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-router')>(),
  useRoute: () => settingsRoute,
  onBeforeRouteLeave: (guard: () => Promise<boolean>) => { routeGuard.leave = guard; },
  useRouter: () => ({ replace: vi.fn(async (location) => Object.assign(settingsRoute, location)) }),
}));
beforeEach(() => {
  getGroups.mockReset().mockResolvedValue([]);
  settingsRoute.query = {};
  settingsRoute.hash = '';
  Element.prototype.scrollIntoView = vi.fn();
  getOpenAIResponseHeaderTimeoutSettings.mockReset().mockResolvedValue({ enabled: false, seconds: 20 });
  updateOpenAIResponseHeaderTimeoutSettings.mockReset().mockImplementation(async (payload) => payload);
  getOpenAIWebSocketIngressSettings.mockReset().mockResolvedValue({ mode: 'auto', enabled: true });
  updateOpenAIWebSocketIngressSettings.mockReset().mockImplementation(async payload => ({ ...payload, enabled: payload.mode !== 'disabled' }));
  updateBetaPolicySettings.mockReset().mockImplementation(async payload => payload);
  listBetaAccounts.mockReset();
  listBetaGroups.mockReset();
  getModelAllowlistCandidates.mockReset().mockResolvedValue([]);
  getAccountPerformanceSettings.mockReset().mockResolvedValue({ window_minutes: 60 });
});

const {
  getSettings,
  updateSettings,
  sendTestEmail,
  getWebSearchEmulationConfig,
  updateWebSearchEmulationConfig,
  getAdminApiKey,
  getOverloadCooldownSettings,
  getRateLimit429CooldownSettings,
  updateRateLimit429CooldownSettings,
  getPanelRateLimitSettings,
  updatePanelRateLimitSettings,
  getRequestFailoverSettings,
  getStreamTimeoutSettings,
  getOpenAIResponseHeaderTimeoutSettings,
  updateOpenAIResponseHeaderTimeoutSettings,
  getOpenAIWebSocketIngressSettings,
  updateOpenAIWebSocketIngressSettings,
  getAccountPerformanceSettings,
  updateAccountPerformanceSettings,
  getRectifierSettings,
  getBetaPolicySettings,
  updateBetaPolicySettings,
  listBetaAccounts,
  listBetaGroups,
  getModelAllowlistCandidates,
  getUpstreamBillingProbeSettings,
  updateUpstreamBillingProbeSettings,
  getOllamaCloudUsageSettings,
  updateOllamaCloudUsageSettings,
  getGroups,
  listProxies,
  getProviders,
  getPaymentConfig,
  updateProvider,
  createProvider,
  deleteProvider,
  fetchPublicSettings,
  adminSettingsFetch,
  showError,
  showSuccess,
} = vi.hoisted(() => ({
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
  sendTestEmail: vi.fn(),
  getWebSearchEmulationConfig: vi.fn(),
  updateWebSearchEmulationConfig: vi.fn(),
  getAdminApiKey: vi.fn(),
  getOverloadCooldownSettings: vi.fn(),
  getRateLimit429CooldownSettings: vi.fn(),
  updateRateLimit429CooldownSettings: vi.fn(),
  getPanelRateLimitSettings: vi.fn().mockResolvedValue({
    enabled: true,
    user_rpm: 240,
    heavy_rpm: 60,
    exempt_admin: true,
    public_ip_rpm: 300,
  }),
  updatePanelRateLimitSettings: vi.fn().mockImplementation(async (payload) => payload),
  getRequestFailoverSettings: vi.fn(),
  getStreamTimeoutSettings: vi.fn(),
  getOpenAIResponseHeaderTimeoutSettings: vi.fn(),
  updateOpenAIResponseHeaderTimeoutSettings: vi.fn(),
  getOpenAIWebSocketIngressSettings: vi.fn(),
  updateOpenAIWebSocketIngressSettings: vi.fn(),
  getAccountPerformanceSettings: vi.fn(),
  updateAccountPerformanceSettings: vi.fn().mockImplementation(async (payload) => payload),
  getRectifierSettings: vi.fn(),
  getBetaPolicySettings: vi.fn(),
  updateBetaPolicySettings: vi.fn(),
  listBetaAccounts: vi.fn(),
  listBetaGroups: vi.fn(),
  getModelAllowlistCandidates: vi.fn(),
  getUpstreamBillingProbeSettings: vi.fn().mockResolvedValue({
    enabled: true,
    interval_minutes: 30,
  }),
  updateUpstreamBillingProbeSettings: vi.fn().mockImplementation(async (payload) => payload),
  getOllamaCloudUsageSettings: vi.fn().mockResolvedValue({
    enabled: false,
    interval_minutes: 60,
    debounce_minutes: 1,
  }),
  updateOllamaCloudUsageSettings: vi.fn().mockImplementation(async (payload) => payload),
  getGroups: vi.fn(),
  listProxies: vi.fn(),
  getProviders: vi.fn(),
  getPaymentConfig: vi.fn(),
  updateProvider: vi.fn(),
  createProvider: vi.fn(),
  deleteProvider: vi.fn(),
  fetchPublicSettings: vi.fn(),
  adminSettingsFetch: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

const affiliateListMock = vi.hoisted(() => vi.fn())
vi.mock('@/api/admin/affiliates', () => { const api = {
  listUsers: affiliateListMock,
  lookupUsers: vi.fn().mockResolvedValue([]),
  updateUserSettings: vi.fn(), clearUserSettings: vi.fn(), batchSetRate: vi.fn()
}; return { affiliatesAPI: api, default: api } })
beforeEach(() => { affiliateListMock.mockReset(); affiliateListMock.mockResolvedValue({ items: [], total: 0, pages: 0 }) })

const localeRef = ref("zh-CN");

vi.mock("@/api", () => ({
  adminAPI: {
    settings: {
      getSettings,
      updateSettings,
      sendTestEmail,
      getWebSearchEmulationConfig,
      updateWebSearchEmulationConfig,
      testWebSearchEmulation: vi.fn(),
      getAdminApiKey,
      getOverloadCooldownSettings,
      getRateLimit429CooldownSettings,
      updateRateLimit429CooldownSettings,
      getPanelRateLimitSettings,
      updatePanelRateLimitSettings,
      getRequestFailoverSettings,
      getStreamTimeoutSettings,
      getOpenAIResponseHeaderTimeoutSettings,
      updateOpenAIResponseHeaderTimeoutSettings,
      getOpenAIWebSocketIngressSettings,
      updateOpenAIWebSocketIngressSettings,
      getAccountPerformanceSettings,
      updateAccountPerformanceSettings,
      getRectifierSettings,
      getBetaPolicySettings,
      updateBetaPolicySettings,
    },
    accounts: {
      list: listBetaAccounts,
      getUpstreamBillingProbeSettings,
      updateUpstreamBillingProbeSettings,
      getOpenCodeGoUsageSettings: vi.fn(async () => ({ enabled: false, debounce_minutes: 1, interval_minutes: 15 })),
      updateOpenCodeGoUsageSettings: vi.fn(async payload => payload),
      getOllamaCloudUsageSettings,
      updateOllamaCloudUsageSettings,
    },
    groups: {
      list: listBetaGroups,
      getModelAllowlistCandidates,
      getAll: getGroups,
    },
    proxies: {
      list: listProxies,
    },
    payment: {
      getConfig: getPaymentConfig,
      getProviders,
      updateProvider,
      createProvider,
      deleteProvider,
    },
  },
}));

// The real quick-key child imports the endpoint directly, while SettingsView
// uses the API barrel. Both must receive the same AdminGroup[] fixture.
vi.mock("@/api/admin/groups", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/api/admin/groups")>(),
  getAll: getGroups,
}));

vi.mock("@/stores", () => ({
  useAuthStore: () => ({ user: { id: 41 }, isAdmin: true }),
  useAppStore: () => ({
    showError,
    showSuccess,
    showWarning: vi.fn(),
    showInfo: vi.fn(),
    fetchPublicSettings,
  }),
}));

vi.mock('@/stores/adminSettings', () => {
  const store = { fetch: adminSettingsFetch, sidebarHiddenMenuItems: [], smartOpsHiddenMenuItems: [], customMenuItems: [] }
  return { useAdminSettingsStore: () => store }
})

vi.mock("@/composables/useClipboard", () => ({
  useClipboard: () => ({
    copyToClipboard: vi.fn(),
  }),
}));

vi.mock("@/utils/apiError", () => ({
  extractApiErrorMessage: () => "error",
  extractI18nErrorMessage: () => "error",
}));

vi.mock("vue-i18n", async () => {
  const actual = await vi.importActual<typeof import("vue-i18n")>("vue-i18n");
  const { consoleTestT } = await import('@/__tests__/consoleLocale');
  const translations: Record<string, string> = {
    'admin.settings.payment.pendingDisables': 'Pending: {names}',
    "admin.settings.wechatConnect.title": "微信登录",
    "admin.settings.wechatConnect.description": "用于微信开放平台或公众号/小程序的第三方登录配置。",
    "admin.settings.wechatConnect.enabledLabel": "启用微信登录",
    "admin.settings.smtp.resendAPIKey": "Resend API Key",
    "admin.settings.wechatConnect.enabledHint": "开启后可使用微信第三方登录回调与授权配置。",
    "admin.settings.wechatConnect.appIdLabel": "AppID",
    "admin.settings.wechatConnect.appIdPlaceholder": "微信开放平台 AppID",
    "admin.settings.wechatConnect.appSecretLabel": "AppSecret",
    "admin.settings.wechatConnect.appSecretConfiguredPlaceholder": "密钥已配置，留空以保留当前值。",
    "admin.settings.wechatConnect.appSecretPlaceholder": "微信开放平台 AppSecret",
    "admin.settings.wechatConnect.appSecretConfiguredHint": "密钥已配置，留空以保留当前值。",
    "admin.settings.wechatConnect.appSecretHint": "填写后会覆盖当前微信密钥。",
    "admin.settings.wechatConnect.modeLabel": "模式",
    "admin.settings.wechatConnect.openModeLabel": "非微信环境使用开放平台",
    "admin.settings.wechatConnect.openModeHint": "浏览器不在微信内时，自动走开放平台扫码授权。",
    "admin.settings.wechatConnect.mpModeLabel": "微信环境使用公众号",
    "admin.settings.wechatConnect.mpModeHint": "浏览器在微信内时，自动走公众号授权。",
    "admin.settings.wechatConnect.redirectUrlLabel": "回调地址",
    "admin.settings.wechatConnect.redirectUrlPlaceholder": "https://your-site.com/api/v1/auth/oauth/wechat/callback",
    "admin.settings.wechatConnect.generateAndCopy": "使用当前站点生成并复制",
    "admin.settings.wechatConnect.redirectUrlSetAndCopied": "已使用当前站点生成回调地址并复制到剪贴板",
    "admin.settings.wechatConnect.frontendRedirectUrlLabel": "前端回调地址",
    "admin.settings.wechatConnect.frontendRedirectUrlPlaceholder": "/auth/wechat/callback",
    "admin.settings.wechatConnect.frontendRedirectUrlHint": "通常用于前端路由回调地址，需与后端配置保持一致。",
    "admin.settings.authSourceDefaults.title": "认证来源默认值",
    "admin.settings.authSourceDefaults.description": "按注册来源配置新用户默认余额、并发、订阅与授权策略。",
    "admin.settings.authSourceDefaults.requireEmailLabel": "第三方注册强制补充邮箱",
    "admin.settings.authSourceDefaults.requireEmailHint": "启用后，Linux DO、OIDC、微信注册缺少邮箱时必须先补充邮箱地址。",
    "admin.settings.authSourceDefaults.enabledHint": "以下默认值会在该来源注册新用户时发放；首次绑定时授权仅作用于已有账号绑定该来源。",
    "admin.settings.authSourceDefaults.sources.email.title": "邮箱注册",
    "admin.settings.authSourceDefaults.sources.email.description": "适用于邮箱密码注册的新用户默认配额。",
    "admin.settings.authSourceDefaults.sources.linuxdo.title": "Linux DO 登录",
    "admin.settings.authSourceDefaults.sources.linuxdo.description": "适用于 Linux DO 第三方注册的新用户默认配额。",
    "admin.settings.authSourceDefaults.sources.oidc.title": "OIDC 登录",
    "admin.settings.authSourceDefaults.sources.oidc.description": "适用于 OIDC 第三方注册的新用户默认配额。",
    "admin.settings.authSourceDefaults.sources.wechat.title": "微信登录",
    "admin.settings.authSourceDefaults.sources.wechat.description": "适用于微信第三方注册的新用户默认配额。",
    "admin.settings.authSourceDefaults.grantOnFirstBindLabel": "首次绑定时授权",
    "admin.settings.authSourceDefaults.grantOnFirstBindHint": "已有账号首次绑定该来源时发放默认权益。",
    "admin.settings.authSourceDefaults.defaultSubscriptionsLabel": "默认订阅",
    "admin.settings.authSourceDefaults.defaultSubscriptionsHint": "仅对当前认证来源生效，未配置时不追加来源专属订阅。",
    "admin.settings.authSourceDefaults.noSourceSubscriptions": "当前来源未配置专属默认订阅。",
    "admin.settings.paymentVisibleMethods.methodLabel": "{title} 可见方式",
    "admin.settings.paymentVisibleMethods.methodHint": "控制前台结算页是否展示该方式，以及展示时使用的来源键。",
    "admin.settings.paymentVisibleMethods.sourceLabel": "支付来源",
    "admin.settings.paymentVisibleMethods.sourceHint": "启用后必须明确选择一个来源；未配置状态不会对外展示该支付方式。",
    "admin.settings.paymentVisibleMethods.sourceRequiredError": "{title} 已启用，请先选择支付来源。",
    "admin.settings.payment.configGuide": "查看支付配置说明",
    "admin.settings.payment.findProvider": "查看支持的支付方式",
    "admin.settings.openaiExperimentalScheduler.title": "OpenAI 实验调度策略",
    "admin.settings.openaiExperimentalScheduler.description": "默认关闭。开启后仅影响本网关在 OpenAI 账号间的实验性调度选择逻辑，不代表上游 OpenAI 官方能力。",
    "admin.settings.openaiExperimentalScheduler.lowRatePriorityTitle": "低倍率优先",
    "admin.settings.openaiExperimentalScheduler.lowRatePriorityDescription": "开启后优先选择计费倍率较低的账号；倍率相同时，再比较账号优先级和当前负载等。启用实验调度策略后，此开关不生效。",
    "admin.settings.openaiExperimentalScheduler.oauthRateTitle": "OAuth 调度参考倍率",
    "admin.settings.openaiExperimentalScheduler.oauthRatePriorityDescription": "OAuth 账号按此参考倍率参与低倍率优先排序；留空时使用各自的账号倍率。API Key 账号优先使用有效探测倍率，无有效探测时使用账号倍率。",
    "admin.settings.openaiExperimentalScheduler.oauthRateWeightedDescription": "计算“计费倍率”得分时，OAuth 账号使用此参考倍率；留空时使用各自的账号倍率。API Key 账号优先使用有效探测倍率，无有效探测时使用账号倍率。",
    "admin.settings.openaiExperimentalScheduler.oauthRateInvalid": "OAuth 调度参考倍率必须是非负数字，或留空以使用账号倍率。",
    "admin.settings.openaiExperimentalScheduler.stickyWeightedTitle": "粘性加权",
    "admin.settings.openaiExperimentalScheduler.stickyWeightedDescription": "开启后 previous_response_id 和 session_hash 粘性进入高级调度打分；关闭时仍按旧逻辑硬命中粘性账号。",
    "admin.settings.openaiExperimentalScheduler.subscriptionPriorityTitle": "订阅优先",
    "admin.settings.openaiExperimentalScheduler.subscriptionPriorityDescription": "开启后先在 ChatGPT 订阅账号池中按权值选取；订阅池拿不到席位时再回退到非订阅账号池。",
    "admin.settings.openaiExperimentalScheduler.weightsTitle": "调度权值覆盖",
    "admin.settings.openaiExperimentalScheduler.weightsDescription": "留空时使用配置/环境变量值；配置未设置时使用内置默认值。页面非空设置优先。",
    "admin.settings.openaiExperimentalScheduler.defaultPlaceholder": "配置/默认：{value}",
    "admin.settings.openaiExperimentalScheduler.topKLabel": "TopK",
    "admin.settings.openaiExperimentalScheduler.priorityWeight": "优先级",
    "admin.settings.openaiExperimentalScheduler.loadWeight": "负载",
    "admin.settings.openaiExperimentalScheduler.queueWeight": "排队",
    "admin.settings.openaiExperimentalScheduler.errorRateWeight": "错误率",
    "admin.settings.openaiExperimentalScheduler.ttftWeight": "首包延迟",
    "admin.settings.openaiExperimentalScheduler.resetWeight": "重置窗口",
    "admin.settings.openaiExperimentalScheduler.quotaHeadroomWeight": "额度余量",
    "admin.settings.openaiExperimentalScheduler.upstreamCostWeight": "计费倍率",
    "admin.settings.openaiExperimentalScheduler.previousResponseWeight": "previous_response 粘性",
    "admin.settings.openaiExperimentalScheduler.sessionStickyWeight": "session_hash 粘性",
    "admin.settings.upstreamBillingProbe.title": "上游倍率自动探测",
    "admin.settings.upstreamBillingProbe.balanceRecoveryHint": "余额不足 403 充值后自动恢复；人工关闭调度保持关闭。",
    "admin.settings.upstreamBillingProbe.description": "定期获取 OpenAI API Key 所连接上游 Sub2API 站点声明的计费倍率。",
    "admin.settings.upstreamBillingProbe.enabled": "启用全局自动探测",
    "admin.settings.upstreamBillingProbe.enabledHint": "开启后，仅对账号自身已启用自动检测的账号执行定时探测。",
    "admin.settings.upstreamBillingProbe.intervalMinutes": "探测周期（分钟）",
    "admin.settings.upstreamBillingProbe.intervalHint": "范围 5–1440 分钟。",
    "admin.settings.upstreamBillingProbe.saved": "上游倍率自动探测设置已保存",
    "admin.settings.upstreamBillingProbe.saveFailed": "保存上游倍率自动探测设置失败",
    "admin.settings.openaiFastPolicy.summaryTargetModels": "目标模型",
    "admin.settings.openaiFastPolicy.summaryAllModels": "全部模型",
    "admin.settings.openaiFastPolicy.summaryOtherModels": "其他模型",
    "admin.settings.openaiFastPolicy.summaryAction.filter": "过滤",
    "admin.settings.openaiFastPolicy.summaryAction.pass": "透传",
    "admin.settings.security.passkeyDeploymentHint":
      "请由服务器运维在部署配置中将 webauthn.enabled 设为 true，填写 webauthn.rp_id（仅域名）与 webauthn.rp_origins（完整 HTTPS 来源），然后重启服务。",
    "admin.settings.platformQuota.platform": "平台",
    "admin.settings.platformQuota.daily": "日限额 (USD)",
    "admin.settings.platformQuota.weekly": "周限额 (USD)",
    "admin.settings.platformQuota.monthly": "月限额 (USD, 30天滚动)",
    "admin.settings.platformQuota.placeholder": "不限",
    "admin.settings.defaults.defaultPlatformQuotas": "默认平台限额（注册时分配）",
    "admin.settings.defaults.defaultPlatformQuotasHint": "新用户注册时自动写入平台限额记录；已有用户不受影响。留空 = 该平台该窗口不限制。",
    "admin.settings.defaults.platformQuotaNotice": "月限额为 30 天滚动窗口，非自然月",
    "admin.settings.authSourceDefaults.platformQuotasOverride": "平台限额覆盖",
    "admin.settings.authSourceDefaults.platformQuotasOverrideHint": "留空的字段继承「系统默认平台限额」；填 0 表示禁止该窗口使用。",
  };
  return {
    ...actual,
    useI18n: () => ({
      t: consoleTestT(actual.createI18n, () => localeRef.value, (key: string, params?: Record<string, string>) =>
        (translations[key] ?? key).replace(/\{(\w+)\}/g, (_, token) => params?.[token] ?? `{${token}}`)),
      locale: localeRef,
    }),
  };
});

const AppLayoutStub = { template: "<div><slot /></div>" };
const RouterLinkStub = defineComponent({
  props: { to: String },
  setup(props, { slots }) {
    return () => h("router-link", { to: props.to }, slots.default?.());
  },
});

const ToggleStub = defineComponent({
  props: {
    size: String,
    modelValue: {
      type: Boolean,
      default: false,
    },
  },
  emits: ["update:modelValue"],
  inheritAttrs: false,
  setup(props, { attrs, emit }) {
    return () =>
      h("input", {
        ...attrs,
        class: "toggle-stub",
        type: "checkbox",
        checked: props.modelValue,
        onChange: (event: Event) => {
          emit("update:modelValue", (event.target as HTMLInputElement).checked);
        },
      });
  },
});

const SelectStub = defineComponent({
  props: {
    modelValue: {
      type: [String, Number, Boolean, null],
      default: "",
    },
    options: {
      type: Array,
      default: () => [],
    },
    placeholder: {
      type: String,
      default: "",
    },
  },
  emits: ["update:modelValue", "change"],
  setup(props, { emit }) {
    const onChange = (event: Event) => {
      const target = event.target as HTMLSelectElement;
      emit("update:modelValue", target.value);
      const option =
        (props.options as Array<Record<string, unknown>>).find(
          (item) => String(item.value ?? "") === target.value,
        ) ?? null;
      emit("change", target.value, option);
    };

    return () =>
      h(
        "select",
        {
          class: "select-stub",
          value: props.modelValue ?? "",
          "data-placeholder": props.placeholder,
          onChange,
        },
        (props.options as Array<Record<string, unknown>>).map((option) =>
          h(
            "option",
            {
              key: `${String(option.value ?? "")}:${String(option.label ?? "")}`,
              value: option.value as string,
            },
            String(option.label ?? ""),
          ),
        ),
      );
  },
});

const baseSettingsResponse = {
  registration_enabled: true,
  login_rate_limit_enabled: true,
  email_verify_enabled: false,
  registration_email_suffix_whitelist: [],
  promo_code_enabled: true,
  invitation_code_enabled: false,
  password_reset_enabled: false,
  totp_enabled: false,
  totp_encryption_key_configured: false,
  passkey_enabled: true,
  passkey_configured: true,
  passkey_rp_id: "sub3.nebula-spaces.com",
  passkey_rp_origins: ["https://sub3.nebula-spaces.com"],
  default_balance: 0,
  default_concurrency: 1,
  default_subscriptions: [],
  site_name: "Sub2API",
  site_logo: "",
  site_subtitle: "",
  api_base_url: "",
  contact_info: "",
  doc_url: "",
  home_content: "",
  compact_home_enabled: false,
  excel_bps_enabled: true,
  excel_bps_image_mode: 'native',
  excel_bps_image_relay_enabled: true,
  excel_bps_image_base_url: '',
  excel_bps_image_max_image_mib: 20,
  excel_bps_image_max_images: 20,
  excel_bps_image_max_total_mib: 32,
  excel_bps_image_storage_mib: 1024,
  excel_bps_image_storage_entries: 512,
  excel_bps_image_ttl_minutes: 30,

  hide_ccs_import_button: false,
  table_default_page_size: 20,
  table_page_size_options: [10, 20, 50, 100],
  backend_mode_enabled: false,
  custom_menu_items: [],
  custom_endpoints: [],
  frontend_url: "",
  smtp_host: "",
  email_provider: "smtp",
  resend_api_key_configured: false,
  smtp_port: 587,
  smtp_username: "",
  smtp_password_configured: false,
  smtp_from_email: "",
  smtp_from_name: "",
  smtp_use_tls: true,
  turnstile_enabled: false,
  turnstile_site_key: "",
  turnstile_secret_key_configured: false,
  turnstile_login_exempt_threshold: 100,
  tencent_captcha_enabled: false,
  tencent_captcha_app_id: "",
  tencent_captcha_app_secret_key_configured: false,
  tencent_captcha_cloud_secret_id_configured: false,
  tencent_captcha_cloud_secret_key_configured: false,
  api_key_acl_trust_forwarded_ip: true,
  forwarded_client_ip_headers: [],
  linuxdo_connect_enabled: false,
  linuxdo_connect_client_id: "",
  linuxdo_connect_client_secret_configured: false,
  linuxdo_connect_redirect_url: "",
  wechat_connect_enabled: true,
  wechat_connect_app_id: "wx-app-id-123",
  wechat_connect_app_secret_configured: true,
  wechat_connect_open_enabled: false,
  wechat_connect_mp_enabled: true,
  wechat_connect_mode: "mp",
  wechat_connect_scopes: "",
  wechat_connect_redirect_url:
    "https://admin.example.com/api/v1/auth/oauth/wechat/callback",
  wechat_connect_frontend_redirect_url: "/auth/wechat/callback",
  oidc_connect_enabled: false,
  oidc_connect_provider_name: "OIDC",
  oidc_connect_client_id: "",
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
  oidc_connect_use_pkce: true,
  oidc_connect_validate_id_token: true,
  oidc_connect_allowed_signing_algs: "RS256,ES256,PS256",
  oidc_connect_clock_skew_seconds: 120,
  oidc_connect_require_email_verified: false,
  oidc_connect_userinfo_email_path: "",
  oidc_connect_userinfo_id_path: "",
  oidc_connect_userinfo_username_path: "",
  enable_model_fallback: false,
  fallback_model_anthropic: "",
  fallback_model_openai: "",
  fallback_model_gemini: "",
  fallback_model_antigravity: "",
  grok_default_text_model: "grok-4.5",
  grok_cross_client_model_map_enabled: false,
  grok_video_source_url_enabled: false,
  enable_identity_patch: false,
  identity_patch_prompt: "",
  ops_monitoring_enabled: false,
  ops_realtime_monitoring_enabled: false,
  ops_query_mode_default: "auto",
  ops_metrics_interval_seconds: 60,
  balance_merge_settlement_enabled: false,
  balance_merge_settlement_user_ids: [],
  min_claude_code_version: "",
  max_claude_code_version: "",
  allow_ungrouped_key_scheduling: false,
  openai_ttft_mode: "semantic",
  enable_fingerprint_unification: true,
  enable_metadata_passthrough: false,
  enable_cch_signing: false,
  enable_claude_oauth_system_prompt_injection: true,
  claude_oauth_system_prompt: "",
  claude_oauth_system_prompt_blocks: "",
  enable_anthropic_cache_ttl_1h_injection: false,
  rewrite_message_cache_control: false,
  enable_client_dateline_normalization: true,
  antigravity_user_agent_version: "",
  openai_codex_user_agent: "",
  payment_enabled: true,
  payment_min_amount: 1,
  payment_max_amount: 10000,
  payment_daily_limit: 50000,
  payment_order_timeout_minutes: 30,
  payment_max_pending_orders: 3,
  payment_enabled_types: [],
  payment_balance_disabled: false,
  payment_balance_recharge_multiplier: 1,
  payment_subscription_usd_to_cny_rate: 0,
  payment_recharge_fee_rate: 0,
  payment_recharge_bonus_tiers: [],
  payment_recharge_bonus_mode: "bonus",
  payment_recharge_bonus_notice: "",
  payment_load_balance_strategy: "round-robin",
  payment_product_name_prefix: "",
  payment_product_name_suffix: "",
  payment_help_image_url: "",
  payment_help_text: "",
  payment_cancel_rate_limit_enabled: false,
  payment_cancel_rate_limit_max: 10,
  payment_cancel_rate_limit_window: 1,
  payment_cancel_rate_limit_unit: "day",
  payment_cancel_rate_limit_window_mode: "rolling",
  payment_visible_method_alipay_source: "alipay_direct",
  payment_visible_method_wxpay_source: "invalid-source",
  payment_visible_method_alipay_enabled: true,
  payment_visible_method_wxpay_enabled: true,
  openai_low_upstream_rate_priority_enabled: false,
  openai_oauth_scheduling_rate_multiplier: 1,
  openai_advanced_scheduler_enabled: false,
  openai_advanced_scheduler_sticky_weighted_enabled: false,
  openai_advanced_scheduler_subscription_priority_enabled: false,
  openai_advanced_scheduler_lb_top_k: "",
  openai_advanced_scheduler_weight_priority: "",
  openai_advanced_scheduler_weight_load: "",
  openai_advanced_scheduler_weight_queue: "",
  openai_advanced_scheduler_weight_error_rate: "",
  openai_advanced_scheduler_weight_ttft: "",
  openai_advanced_scheduler_weight_reset: "",
  openai_advanced_scheduler_weight_quota_headroom: "",
  openai_advanced_scheduler_weight_upstream_cost: "",
  openai_advanced_scheduler_weight_previous_response: "",
  openai_advanced_scheduler_weight_session_sticky: "",
  openai_advanced_scheduler_effective_lb_top_k: "7",
  openai_advanced_scheduler_effective_weight_priority: "1",
  openai_advanced_scheduler_effective_weight_load: "1",
  openai_advanced_scheduler_effective_weight_queue: "0.7",
  openai_advanced_scheduler_effective_weight_error_rate: "0.8",
  openai_advanced_scheduler_effective_weight_ttft: "0.5",
  openai_advanced_scheduler_effective_weight_reset: "0",
  openai_advanced_scheduler_effective_weight_quota_headroom: "0",
  openai_advanced_scheduler_effective_weight_upstream_cost: "0",
  openai_advanced_scheduler_effective_weight_previous_response: "5",
  openai_advanced_scheduler_effective_weight_session_sticky: "3",
  balance_low_notify_enabled: false,
  balance_low_notify_threshold: 0,
  balance_low_notify_recharge_url: "",
  subscription_expiry_notify_enabled: true,
  account_quota_notify_enabled: false,
  account_quota_notify_emails: [],
  // 平台限额嵌套字段（新后端契约）
  default_platform_quotas: {
    anthropic:   { daily: null, weekly: null, monthly: null },
    openai:      { daily: null, weekly: 12.5, monthly: null },
    gemini:      { daily: null, weekly: null, monthly: 200 },
    antigravity: { daily: null, weekly: null, monthly: null },
  },
};

function mountView(realToggle = false, realServerless = false, extraStubs: Record<string, Component | boolean> = {}) {
  return mount(SettingsView, {
    global: {
      stubs: {
        teleport: true,
        AppLayout: AppLayoutStub,
        RouterLink: RouterLinkStub,
        Select: SelectStub,
        Toggle: realToggle ? false : ToggleStub,
        Icon: true,
        ConfirmDialog: true,
        PaymentProviderList: true,
        PaymentProviderDialog: true,
        GroupBadge: true,
        GroupOptionItem: true,
        ProxySelector: true,
        ImageUpload: true,
        BackupSettings: defineComponent({ setup(_props, { expose }) { expose({ dirty: false, valid: true, save: vi.fn(), discard: vi.fn() }); return () => h('div'); } }),
        EmailTemplateEditor: true,
        ServerlessSettings: realServerless ? false : defineComponent({ setup(_props, { expose }) { expose({ dirty: false, save: vi.fn(), discard: vi.fn() }); return () => h('div'); } }),
        AdminAccessKeysSettings: true,
        ...extraStubs,
      },
      plugins: [createPinia()],
    },
  });
}

type SettingsWrapper = ReturnType<typeof mountView>;

function resetSettingsMocks(settings: Record<string, unknown> = {}) {
  [
    getSettings, updateSettings, getWebSearchEmulationConfig, updateWebSearchEmulationConfig,
    getAdminApiKey, getOverloadCooldownSettings, getRateLimit429CooldownSettings,
    updateRateLimit429CooldownSettings, getStreamTimeoutSettings, getRectifierSettings,
    getBetaPolicySettings, getUpstreamBillingProbeSettings, updateUpstreamBillingProbeSettings,
    getOllamaCloudUsageSettings, updateOllamaCloudUsageSettings, getGroups, listProxies,
    getProviders, getPaymentConfig, updateProvider, createProvider, deleteProvider, fetchPublicSettings,
    adminSettingsFetch, showError, showSuccess,
  ].forEach(mock => mock.mockReset());
  localeRef.value = "zh-CN";
  localStorage.removeItem("sub2api:new-feature-notices:v1:41");

  getSettings.mockResolvedValue({ ...baseSettingsResponse, ...settings });
  updateSettings.mockImplementation(async (payload) => ({
    ...baseSettingsResponse,
    ...settings,
    ...payload,
  }));
  getWebSearchEmulationConfig.mockResolvedValue({
    enabled: false,
    providers: [],
  });
  updateWebSearchEmulationConfig.mockResolvedValue({
    enabled: false,
    providers: [],
  });
  getAdminApiKey.mockResolvedValue({
    exists: false,
    masked_key: "",
  });
  getOverloadCooldownSettings.mockResolvedValue({
    enabled: true,
    cooldown_minutes: 10,
  });
  getRateLimit429CooldownSettings.mockResolvedValue({
    enabled: true,
    cooldown_seconds: 5,
  });
  updateRateLimit429CooldownSettings.mockImplementation(async (payload) => payload);
  getRequestFailoverSettings.mockReset().mockResolvedValue({ enabled: false, first_output_seconds: 30, high_effort_first_output_seconds: 120, max_timeout_switches: 2 });
  getStreamTimeoutSettings.mockResolvedValue({
    enabled: true,
    action: "temp_unsched",
    temp_unsched_minutes: 5,
    threshold_count: 3,
    threshold_window_minutes: 10,
  });
  getRectifierSettings.mockResolvedValue({
    enabled: true,
    thinking_signature_enabled: true,
    thinking_budget_enabled: true,
    apikey_signature_enabled: false,
    apikey_signature_patterns: [],
  });
  getBetaPolicySettings.mockResolvedValue({
    rules: [],
  });
  getUpstreamBillingProbeSettings.mockResolvedValue({
    enabled: true,
    interval_minutes: 30,
  });
  updateUpstreamBillingProbeSettings.mockImplementation(async (payload) => payload);
  getOllamaCloudUsageSettings.mockResolvedValue({
    enabled: false,
    interval_minutes: 60,
    debounce_minutes: 1,
  });
  updateOllamaCloudUsageSettings.mockImplementation(async (payload) => payload);
  getGroups.mockResolvedValue([]);
  listProxies.mockResolvedValue({
    items: [],
  });
  getProviders.mockResolvedValue({
    data: [],
  });
  fetchPublicSettings.mockResolvedValue(undefined);
  adminSettingsFetch.mockResolvedValue(undefined);
}

function noticeBadges(view: SettingsWrapper, ...ids: string[]) {
  return view.findAllComponents(NewFeatureBadge)
    .filter(badge => ids.includes(badge.props("noticeId")))
    .flatMap(badge => badge.findAll('[data-testid="new-feature-badge"]'));
}

async function openTab(wrapper: SettingsWrapper, tab: string) {
  await wrapper.get('#settings-tab-' + tab).trigger('click');
  await flushPromises();
}

async function submitTab(wrapper: SettingsWrapper, tab: string) {
  await openTab(wrapper, tab);
  // Serialization cases still need an intentional edit under the dirty-only contract.
  const vm = wrapper.vm as any;
  if (!vm.sectionDirty(tab)) {
    const marker: Record<string, string> = { general: 'site_subtitle', features: 'model_plaza_description', security: 'contact_info', users: 'default_concurrency', gateway: 'enable_metadata_passthrough', payment: 'payment_help_text', email: 'smtp_from_name' };
    const key = marker[tab];
    if (tab === 'users') vm.form[key] = Number(vm.form[key]) + 1;
    else if (tab === 'gateway') vm.form[key] = !vm.form[key];
    else if (tab === 'security') vm.form.audit_log_retention_days = Number(vm.form.audit_log_retention_days) + 1;
    else vm.form[key] = String(vm.form[key] || '') + ' (edited)';
    await flushPromises();
  }
  await wrapper.find('form').trigger('submit.prevent');
  await flushPromises();
}

describe("admin SettingsView Resend provider", () => {
  beforeEach(() => {
    let saved = {
      ...baseSettingsResponse,
      email_verify_enabled: true,
      email_provider: "smtp",
      resend_api_key_configured: false,
    };
    getSettings.mockReset().mockImplementation(async () => structuredClone(saved));
    updateSettings.mockReset().mockImplementation(async (payload) => {
      const publicPayload = JSON.parse(JSON.stringify(payload));
      const configured = saved.resend_api_key_configured || Boolean(publicPayload.resend_api_key);
      // The server never echoes write-only secrets in PUT or GET responses.
      delete publicPayload.resend_api_key;
      delete publicPayload.smtp_password;
      saved = { ...saved, ...publicPayload, resend_api_key_configured: configured };
      return structuredClone(saved);
    });
    sendTestEmail.mockReset().mockResolvedValue({ message: "Fixture test email accepted" });
    getWebSearchEmulationConfig.mockResolvedValue({ enabled: false, providers: [] });
    updateWebSearchEmulationConfig.mockResolvedValue({ enabled: false, providers: [] });
    getGroups.mockResolvedValue([]);
    getProviders.mockResolvedValue({ data: [] });
    fetchPublicSettings.mockResolvedValue(undefined);
    adminSettingsFetch.mockResolvedValue(undefined);
  });

  it('persists the error balance display mode and resolves its settings anchor', async () => {
    settingsRoute.query = { tab: 'features' };
    settingsRoute.hash = '#settings-section-error-requests';
    const wrapper = mountView();
    await flushPromises();
    const selector = '[name="error-requests-balance-mode"]';
    expect(wrapper.get<HTMLInputElement>(`${selector}[value="hide"]`).element.checked).toBe(true);
    await wrapper.get(`${selector}[value="collapse"]`).setValue();
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({ error_requests_balance_mode: 'collapse' }));
    wrapper.unmount();
    const reloaded = mountView();
    await flushPromises();
    expect(reloaded.get<HTMLInputElement>(`${selector}[value="collapse"]`).element.checked).toBe(true);
    expect(reloaded.get('#settings-section-error-requests').isVisible()).toBe(true);
  });

  it("saves explicit provider/key, clears the key, reloads configured-only, omits blank saves, and tests saved or replacement keys", async () => {
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, 'email');
    expect(wrapper.find('[data-testid="resend-api-key"]').exists()).toBe(false);
    await wrapper.get('[data-testid="email-provider-select"]').setValue('resend');
    const key = wrapper.get<HTMLInputElement>('[data-testid="resend-api-key"]');
    expect(key.attributes('type')).toBe('password');
    await key.setValue('re_fictional_first');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings.mock.calls[0]![0]).toMatchObject({ email_provider: 'resend', resend_api_key: 're_fictional_first' });
    expect(key.element.value).toBe('');
    expect(key.attributes('placeholder')).toBe('admin.settings.smtp.resendKeyConfiguredPlaceholder');
    const response = await getSettings();
    expect(response).toMatchObject({ email_provider: 'resend', resend_api_key_configured: true });
    expect(response).not.toHaveProperty('resend_api_key');
    expect(JSON.stringify(response)).not.toContain('re_fictional_first');
    wrapper.unmount();

    const reloaded = mountView();
    await flushPromises();
    await openTab(reloaded, 'email');
    expect(reloaded.get<HTMLSelectElement>('[data-testid="email-provider-select"]').element.value).toBe('resend');
    const reloadedKey = reloaded.get<HTMLInputElement>('[data-testid="resend-api-key"]');
    expect(reloadedKey.element.value).toBe('');
    expect(reloadedKey.attributes('placeholder')).toBe('admin.settings.smtp.resendKeyConfiguredPlaceholder');
    await reloaded.get('form').trigger('submit');
    await flushPromises();
    expect(updateSettings).toHaveBeenCalledTimes(1);
    await reloaded.get('[placeholder="admin.settings.smtp.fromNamePlaceholder"]').setValue('Fixture sender');
    await reloaded.get('form').trigger('submit');
    await flushPromises();
    expect(updateSettings).toHaveBeenCalledTimes(2);
    const blankSave = JSON.parse(JSON.stringify(updateSettings.mock.calls[1]![0]));
    expect(blankSave.email_provider).toBe('resend');
    expect(blankSave).not.toHaveProperty('resend_api_key');
    expect(await getSettings()).toMatchObject({ resend_api_key_configured: true });

    const testCard = reloaded.get('#settings-section-test-email').element.closest('.open-settings-section')!;
    const recipient = reloaded.findAll('input').find(node => testCard.contains(node.element) && node.attributes('type') === 'email')!;
    const send = reloaded.findAll('button').find(node => testCard.contains(node.element))!;
    await recipient.setValue('recipient@example.net');
    await send.trigger('click');
    await flushPromises();
    expect(sendTestEmail).toHaveBeenCalledTimes(1);
    const savedKeyTest = JSON.parse(JSON.stringify(sendTestEmail.mock.calls[0]![0]));
    expect(savedKeyTest).toMatchObject({ email: 'recipient@example.net', email_provider: 'resend' });
    expect(savedKeyTest).not.toHaveProperty('resend_api_key');
    await reloadedKey.setValue('re_fictional_replacement');
    await send.trigger('click');
    await flushPromises();
    expect(sendTestEmail).toHaveBeenCalledTimes(2);
    expect(sendTestEmail.mock.calls[1]![0]).toMatchObject({ email: 'recipient@example.net', email_provider: 'resend', resend_api_key: 're_fictional_replacement' });
    expect(await getSettings()).not.toHaveProperty('resend_api_key');
  });

});

describe("admin SettingsView payment visible method controls", () => {
  it('keeps web search open while busy and closes with Escape after completion', async () => {
    settingsRoute.query = { tab: 'gateway' }
    getWebSearchEmulationConfig.mockResolvedValueOnce({ enabled: true, providers: [{ type: 'brave', api_key_configured: true }] })
    let finish!: () => void
    vi.mocked(adminAPI.settings.testWebSearchEmulation).mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ provider: 'brave', results: [] })
    }))
    const wrapper = mountView(false, false, { teleport: false })
    await flushPromises()
    const provider = wrapper.get<HTMLDetailsElement>('[data-testid="web-search-settings"] details')
    provider.element.open = true
    await provider.trigger('toggle')
    await wrapper.get('[data-testid="web-search-test"]').trigger('click')
    await flushPromises()
    const dialog = document.body.querySelector('[role="dialog"][aria-modal="true"]')!
    expect(dialog).not.toBeNull()
    dialog.querySelector<HTMLInputElement>('[data-testid="web-search-test-query"]')!.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }))
    await flushPromises()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(document.body.contains(dialog)).toBe(true)
    finish()
    await flushPromises()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(document.body.contains(dialog)).toBe(false)
    wrapper.unmount()
  })

  it('keeps unverified dedicated defaults read-only while allowing a missing web-search config', async () => {
    getRateLimit429CooldownSettings.mockRejectedValueOnce(new Error('load failed'));
    getWebSearchEmulationConfig.mockRejectedValueOnce({ status: 404 });
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView(); await flushPromises(); const vm = wrapper.vm as any;
    expect(wrapper.get('#settings-section-rate-limit429cooldown').element.closest('fieldset')?.disabled).toBe(true);
    expect(wrapper.get('#settings-section-web-search-emulation').element.closest('fieldset')?.disabled).toBe(false);
    await wrapper.get('[data-testid="web-search-enabled"]').setValue(true); await vm.saveSection('gateway');
    expect(updateWebSearchEmulationConfig).toHaveBeenCalledTimes(1);
    expect(updateRateLimit429CooldownSettings).not.toHaveBeenCalled();
  });
  it('9b contract: feature save isolates the Prism switch from gateway URL and secret drafts', async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, prism_browser_base_url: 'http://saved-adapter:8319/v1', prism_browser_api_key_configured: true });
    const wrapper = mountView(); await flushPromises(); const vm = wrapper.vm as any;
    vm.form.prism_browser_base_url = 'http://unsaved-adapter:8319/v1';
    vm.form.prism_browser_api_key = 'unsaved-gateway-secret';
    vm.form.prism_browser_enabled = true;
    await vm.saveSection('features');
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings.mock.calls[0][0]).toMatchObject({ prism_browser_enabled: true });
    expect(updateSettings.mock.calls[0][0]).not.toHaveProperty('prism_browser_base_url');
    expect(updateSettings.mock.calls[0][0]).not.toHaveProperty('prism_browser_api_key');
    expect(vm.form.prism_browser_base_url).toBe('http://unsaved-adapter:8319/v1');
    expect(vm.form.prism_browser_api_key).toBe('unsaved-gateway-secret');
    expect(vm.sectionDirty('gateway')).toBe(true);
    expect(vm.sectionDirty('features')).toBe(false);
  });

  it('9b contract: leave decision expires when the settings tab context changes', async () => {
    const wrapper = mountView(); await flushPromises(); const vm = wrapper.vm as any;
    vm.form.site_name = 'Keep this draft';
    const leaving = routeGuard.leave!(); await flushPromises();
    const prompt = wrapper.findAllComponents({ name: 'ConfirmationPrompt' }).find(prompt => prompt.props('confirmation').show.value)!;
    expect(prompt).toBeDefined();
    settingsRoute.query = { tab: 'gateway' }; await flushPromises();
    expect(prompt.props('confirmation').show.value).toBe(false);
    expect(await leaving).toBe(false);
    expect(vm.form.site_name).toBe('Keep this draft');
    expect(vm.sectionDirty('general')).toBe(true);
  });

  it('9b contract: delayed full readback preserves another partition edited during the request', async () => {
    const wrapper = mountView(); await flushPromises(); const vm = wrapper.vm as any;
    let resolveUpdate!: (value: unknown) => void;
    updateSettings.mockImplementationOnce(() => new Promise(resolve => { resolveUpdate = resolve; }));
    vm.form.site_name = '  Normalized name  ';
    const saving = vm.saveSection('general'); await flushPromises();
    expect(await routeGuard.leave!()).toBe(false);
    vm.form.google_oauth_client_secret = 'newer-security-draft';
    settingsRoute.query = { tab: 'security' }; await flushPromises();
    resolveUpdate({ ...baseSettingsResponse, site_name: 'Normalized name', google_oauth_client_secret_configured: true });
    await saving;
    expect(vm.form.site_name).toBe('Normalized name');
    expect(vm.form.google_oauth_client_secret).toBe('newer-security-draft');
    expect(vm.sectionDirty('general')).toBe(false);
    expect(vm.sectionDirty('security')).toBe(true);
  });

  it('9b contract: accepting leave discards drafts only after an explicit decision', async () => {
    const wrapper = mountView(); await flushPromises(); const vm = wrapper.vm as any;
    vm.form.site_name = 'General draft'; vm.form.smtp_password = 'Email draft';
    const leaving = routeGuard.leave!(); await flushPromises();
    const prompt = wrapper.findAllComponents({ name: 'ConfirmationPrompt' }).find(prompt => prompt.props('confirmation').show.value)!;
    expect(vm.hasUnsavedSettings).toBe(true);
    prompt.findComponent({ name: 'ConfirmDialog' }).vm.$emit('confirm');
    expect(await leaving).toBe(true);
    expect(vm.hasUnsavedSettings).toBe(false);
    expect(vm.form.smtp_password).toBe('');
    expect(updateSettings).not.toHaveBeenCalled();
  });
  it('9b contract: shared email verification rebases security while keeping its secret draft', async () => {
    const wrapper = mountView(); await flushPromises(); const vm = wrapper.vm as any;
    vm.form.email_verify_enabled = !vm.form.email_verify_enabled;
    vm.form.google_oauth_client_secret = 'unsaved-security-secret';
    const emailVerify = vm.form.email_verify_enabled;
    updateSettings.mockResolvedValueOnce({ ...baseSettingsResponse, email_verify_enabled: emailVerify });
    await vm.saveSection('email');
    expect(updateSettings.mock.calls[0][0].email_verify_enabled).toBe(emailVerify);
    expect(updateSettings.mock.calls[0][0]).not.toHaveProperty('google_oauth_client_secret');
    expect(vm.sectionDirty('email')).toBe(false);
    expect(vm.sectionDirty('security')).toBe(true);
    vm.discardSection('security');
    expect(vm.form.email_verify_enabled).toBe(emailVerify);
    expect(vm.form.google_oauth_client_secret).toBe('');
    expect(vm.hasUnsavedSettings).toBe(false);
  });

  it('9b contract: unmount cancels a pending leave without executing discard', async () => {
    const wrapper = mountView(); await flushPromises(); const vm = wrapper.vm as any;
    vm.form.site_name = 'Pending draft';
    const leaving = routeGuard.leave!(); await flushPromises();
    wrapper.unmount();
    expect(await leaving).toBe(false);
    expect(vm.form.site_name).toBe('Pending draft');
    expect(updateSettings).not.toHaveBeenCalled();
  });
  it('clears only the saved partition secrets when readback omits secret values', async () => {
    const wrapper = mountView(); await flushPromises(); const vm = wrapper.vm as any;
    const response: Record<string, unknown> = { ...baseSettingsResponse, google_oauth_client_secret_configured: true };
    delete response.google_oauth_client_secret;
    updateSettings.mockResolvedValueOnce(response);
    vm.form.google_oauth_client_secret = 'new-private-value';
    vm.form.smtp_password = 'other-partition-draft';
    await vm.saveSection('security');
    expect(vm.form.google_oauth_client_secret).toBe('');
    expect(vm.form.google_oauth_client_secret_configured).toBe(true);
    expect(vm.form.smtp_password).toBe('other-partition-draft');
    expect(vm.sectionDirty('security')).toBe(false);
    expect(vm.sectionDirty('email')).toBe(true);
  });
  it('tracks quick key defaults, QQ credentials and feature flags in their own partitions', async () => {
    const wrapper = mountView(); await flushPromises();
    const vm = wrapper.vm as any;
    vm.form.quick_key_default_groups = { openai: 10 };
    vm.form.qq_connect_enabled = true;
    vm.form.qq_connect_app_id = 'demo';
    vm.form.qq_connect_app_key = 'private';
    vm.form.qq_connect_redirect_url = 'https://example.test/callback';
    vm.form.api_key_group_quality_routing_enabled = true;
    vm.form.agent_reseller_enabled = true;
    await vm.saveSection('general');
    expect(updateSettings.mock.calls[0][0].quick_key_default_groups).toEqual({ openai: 10 });
    expect(updateSettings.mock.calls[0][0]).not.toHaveProperty('qq_connect_app_key');
    await vm.saveSection('security');
    expect(updateSettings.mock.calls[1][0]).toMatchObject({ qq_connect_enabled: true, qq_connect_app_id: 'demo', qq_connect_app_key: 'private', qq_connect_redirect_url: 'https://example.test/callback' });
    expect(vm.form.qq_connect_app_key).toBe('');
    await vm.saveSection('features');
    expect(updateSettings.mock.calls[2][0]).toMatchObject({ api_key_group_quality_routing_enabled: true, agent_reseller_enabled: true });
    expect(vm.hasUnsavedSettings).toBe(false);
  });

  it('retries a failed initial load without exposing editable defaults', async () => {
    getSettings.mockRejectedValueOnce(new Error('offline'));
    const wrapper = mountView(); await flushPromises();
    expect(wrapper.find('form').exists()).toBe(false);
    await wrapper.get('[role="alert"] button').trigger('click'); await flushPromises();
    expect(wrapper.find('#settings-tab-general').exists()).toBe(true);
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('shows no save bar for a clean page and performs no no-op save', async () => {
    const wrapper = mountView(); await flushPromises();
    expect(wrapper.findAll('[data-testid="settings-save-bar"]')).toHaveLength(0);
    await wrapper.find('form').trigger('submit.prevent'); await flushPromises();
    expect(updateSettings).not.toHaveBeenCalled();
    expect(updateWebSearchEmulationConfig).not.toHaveBeenCalled();
    const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
  it('saves only the visible partition and preserves other drafts and secret inputs', async () => {
    const wrapper = mountView(); await flushPromises(); const vm = wrapper.vm as any;
    vm.form.site_name = 'General draft';
    vm.form.grok_default_text_model = 'grok-next';
    vm.form.google_oauth_client_secret = 'pending-secret';
    await flushPromises();
    expect(wrapper.findAll('[data-testid="settings-save-bar"]')).toHaveLength(1);
    await wrapper.get('[data-testid="settings-save-bar"] .btn-primary').trigger('click'); await flushPromises();
    expect(updateSettings).toHaveBeenCalledTimes(1);
    const payload = updateSettings.mock.calls[0][0];
    expect(payload.site_name).toBe('General draft');
    expect(payload).not.toHaveProperty('ccs_import_config');
    expect(payload).not.toHaveProperty('quick_key_default_groups');
    expect(payload).not.toHaveProperty('grok_default_text_model');
    expect(payload).not.toHaveProperty('google_oauth_client_secret');
    expect(vm.form.grok_default_text_model).toBe('grok-next');
    expect(vm.form.google_oauth_client_secret).toBe('pending-secret');
    expect(vm.sectionDirty('general')).toBe(false);
    expect(vm.sectionDirty('gateway')).toBe(true);
    expect(vm.sectionDirty('security')).toBe(true);
    expect(updateWebSearchEmulationConfig).not.toHaveBeenCalled();
    vm.discardSection('gateway'); vm.discardSection('security'); await flushPromises();
    expect(vm.hasUnsavedSettings).toBe(false);
  });
  it('retains dirty state after failure and cancels navigation without discarding input', async () => {
    const wrapper = mountView(); await flushPromises(); const vm = wrapper.vm as any;
    vm.form.site_name = 'Retry me'; await flushPromises();
    updateSettings.mockRejectedValueOnce(new Error('save failed'));
    await vm.saveSection('general');
    expect(vm.sectionDirty('general')).toBe(true);
    expect(vm.form.site_name).toBe('Retry me');
    const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    const leaving = routeGuard.leave!(); await flushPromises();
    const prompt = wrapper.findAllComponents({ name: 'ConfirmationPrompt' }).find(prompt => prompt.props('confirmation').show.value)!;
    const dialog = prompt.findComponent({ name: 'ConfirmDialog' });
    expect(dialog.props('show')).toBe(true);
    dialog.vm.$emit('cancel');
    expect(await leaving).toBe(false);
    expect(vm.form.site_name).toBe('Retry me');
    vm.discardSection('general'); await flushPromises();
    expect(await routeGuard.leave!()).toBe(true);
  });
  it('keeps every indexed heading in its actual settings tab with a unique anchor', async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, email_verify_enabled: true })
    getAdminApiKey.mockResolvedValueOnce({ exists: true, masked_key: 'fixture' })
    const wrapper = mountView()
    await flushPromises()
    for (const tab of SETTINGS_TABS) {
      await wrapper.get(`#settings-tab-${tab}`).trigger('click')
      await flushPromises()
      const panel = wrapper.get(`#settings-panel-${tab}`)
      expect(panel.isVisible()).toBe(true)
      const ids = panel.findAll('[id^="settings-section-"]').map(item => item.attributes('id'))
      const expected = SETTINGS_SECTIONS.filter(entry => entry.tab === tab).map(entry => `settings-section-${entry.id}`)
      expect(ids.sort(), tab).toEqual(expected.sort())
    }
    expect(wrapper.findAll('[id^="settings-section-"]')).toHaveLength(SETTINGS_SECTIONS.length)
  })

  it('defers hidden requests, retains text when revisiting a tab and loads each resource only once', async () => {
    getPanelRateLimitSettings.mockClear()
    getAdminApiKey.mockClear()
    const wrapper = mountView()
    await flushPromises()
    expect(getWebSearchEmulationConfig).not.toHaveBeenCalled()
    expect(getPanelRateLimitSettings).not.toHaveBeenCalled()
    expect(getAdminApiKey).not.toHaveBeenCalled()
    expect(wrapper.find('#settings-section-usage-records').exists()).toBe(false)
    await openTab(wrapper, "gateway")
    const cooldown = '#rate-limit429-cooldown-seconds'
    await wrapper.get(cooldown).setValue(19)
    await openTab(wrapper, "security")
    expect(getPanelRateLimitSettings).toHaveBeenCalledTimes(1)
    await openTab(wrapper, "gateway")
    expect(getWebSearchEmulationConfig).toHaveBeenCalledTimes(1)
    expect(wrapper.get<HTMLInputElement>(cooldown).element.value).toBe('19')
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(true)
    expect(updateSettings).not.toHaveBeenCalled()
  })

  it('keeps a changed monitor mode as the new baseline even when switching back to the initial mode', async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, channel_monitor_enabled: true, channel_monitor_mode: 'v3' })
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView()
    await flushPromises()
    for (const mode of ['v1', 'v3']) {
      await wrapper.get(`[data-testid="settings-monitor-mode-${mode}"]`).trigger('click')
      await wrapper.get('[data-testid="settings-save-bar"] .btn-primary').trigger('click')
      await flushPromises()
      expect(updateSettings).toHaveBeenLastCalledWith(expect.objectContaining({ channel_monitor_mode: mode }))
    }
    expect(updateSettings).toHaveBeenCalledTimes(2)
  })

  it('keeps successful dedicated saves acknowledged when a later API fails', async () => {
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView(); await flushPromises(); const vm = wrapper.vm as any;
    await wrapper.get('#rate-limit429-cooldown-seconds').setValue('17');
    await wrapper.get('[data-testid="ollama-cloud-usage-global-enabled"]').setValue(true);
    updateOllamaCloudUsageSettings.mockRejectedValueOnce(new Error('temporary failure'));
    await vm.saveSection('gateway');
    expect(updateRateLimit429CooldownSettings).toHaveBeenCalledTimes(1);
    expect(updateOllamaCloudUsageSettings).toHaveBeenCalledTimes(1);
    expect(vm.sectionDirty('gateway')).toBe(true);
    updateOllamaCloudUsageSettings.mockImplementation(async payload => payload);
    await vm.saveSection('gateway');
    expect(updateRateLimit429CooldownSettings).toHaveBeenCalledTimes(1);
    expect(updateOllamaCloudUsageSettings).toHaveBeenCalledTimes(2);
    expect(vm.sectionDirty('gateway')).toBe(false);
  });
  it('exposes the same switch state for all three payment toggles', async () => {
    const wrapper = mountView(true);
    await flushPromises();
    await openTab(wrapper, "payment");
    for (const label of ['cancelRateLimit', 'alipayForceQRCode', 'alipayMobilePrecreateDeepLink']) {
      const control = wrapper.get('[role="switch"][aria-label="admin.settings.payment.' + label + '"]');
      const previous = control.attributes('aria-checked');
      await control.trigger('click');
      expect(control.attributes('aria-checked')).toBe(previous === 'true' ? 'false' : 'true');
    }
    wrapper.unmount();
  });

  beforeEach(() => resetSettingsMocks());

  it('omits unloaded key, monitor and plaza preferences until edited', async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, channel_monitor_enabled: true, channel_monitor_default_interval_seconds: 120 })
    // An unrelated PUT can return preferences that were never loaded into this draft.
    updateSettings.mockResolvedValueOnce({ excel_bps_enabled: false, api_key_multi_group_enabled: false })
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('[data-testid="protocol-feature-switches"] input').setValue(false)
    await submitTab(wrapper, 'features')
    const submitted = updateSettings.mock.calls[0][0]
    expect(submitted).toMatchObject({ excel_bps_enabled: false, channel_monitor_default_interval_seconds: 120 })
    expect(submitted).not.toHaveProperty('payment_enabled')
    expect(submitted).not.toHaveProperty('payment_balance_disabled')
    const unloaded = [
      'api_key_multi_group_enabled', 'api_key_group_quality_routing_enabled', 'api_key_group_failover_enabled',
      'channel_monitor_show_quota', 'channel_monitor_hide_throughput', 'channel_monitor_hide_user_ranking',
      'model_plaza_currency', 'model_plaza_usd_to_cny_rate',
    ]
    expect(unloaded.filter(key => key in submitted)).toEqual([])

    const quota = wrapper.get('[aria-label="admin.settings.features.channelMonitor.showQuota"]')
    for (const enabled of [true, false]) {
      await quota.setValue(enabled)
      await wrapper.get('#group-quality-routing').setValue(enabled)
      await submitTab(wrapper, 'features')
      const payload = updateSettings.mock.calls.at(-1)![0]
      expect(payload).toMatchObject({ channel_monitor_show_quota: enabled, api_key_group_quality_routing_enabled: enabled })
      expect(payload).not.toHaveProperty('api_key_multi_group_enabled')
    }
  })

  it('keeps cross-group failover opt-in and retains the choice while multi-group is disabled', async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, api_key_group_quality_routing_enabled: false })
    settingsRoute.hash = '#settings-section-api-key-group-failover'
    const wrapper = mountView()
    await flushPromises()
    const toggle = wrapper.get<HTMLInputElement>('#group-failover')
    expect(toggle.element.closest('details')?.open).toBe(true)
    expect(toggle.element.checked).toBe(false)
    await toggle.setValue(true)
    await wrapper.get('#api-key-multi-group-enabled').setValue(false)
    expect(toggle.element.checked).toBe(true)
    expect(toggle.element.disabled).toBe(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    const submitted = updateSettings.mock.calls[0][0]
    expect(submitted).toMatchObject({ api_key_multi_group_enabled: false, api_key_group_failover_enabled: true, api_key_group_quality_routing_enabled: false })
    expect(submitted).not.toHaveProperty('reasoning_effort_fallback_enabled')
    expect(submitted).not.toHaveProperty('sidebar_hidden_menu_items')
    wrapper.unmount()
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, ...submitted })
    const reloaded = mountView()
    await flushPromises()
    const preference = reloaded.get<HTMLInputElement>('#group-failover')
    expect(preference.element.disabled).toBe(true)
    expect(preference.element.checked).toBe(true)
    await reloaded.get('#api-key-multi-group-enabled').setValue(true)
    expect(preference.element.disabled).toBe(false)
    await preference.setValue(false)
    await reloaded.get('form').trigger('submit')
    await flushPromises()
    expect(updateSettings.mock.calls[1][0].api_key_group_failover_enabled).toBe(false)
  })

  it('only offers supplier operations on capable servers and saves an explicit off separately', async () => {
    settingsRoute.hash = '#settings-section-smart-ops-sidebar'
    resetSettingsMocks()
    const previous = mountView()
    await flushPromises()
    expect(previous.find('#supplier-ops-enabled').exists()).toBe(false)
    previous.unmount()
    resetSettingsMocks({ paofu_ops_enabled: true })
    const wrapper = mountView()
    await flushPromises()
    const toggle = wrapper.get<HTMLInputElement>('#supplier-ops-enabled')
    expect(toggle.element.checked).toBe(true)
    await toggle.setValue(false)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(updateSettings).toHaveBeenCalledWith({ paofu_ops_enabled: false })
    expect(useAdminSettingsStore().paofuOpsEnabled).toBe(false)
    const multi = wrapper.get<HTMLInputElement>('#api-key-multi-group-enabled')
    await multi.setValue(!multi.element.checked)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(updateSettings).toHaveBeenCalledTimes(2)
    expect(updateSettings.mock.lastCall![0]).not.toHaveProperty('paofu_ops_enabled')
  })

  it('isolates simultaneous supplier and multi-group changes from unchanged rebate settings', async () => {
    settingsRoute.hash = '#settings-section-smart-ops-sidebar'
    resetSettingsMocks({ paofu_ops_enabled: false, api_key_multi_group_enabled: true, affiliate_rebate_rate: 12 })
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('#supplier-ops-enabled').setValue(true)
    await wrapper.get('#api-key-multi-group-enabled').setValue(false)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(updateSettings).toHaveBeenCalledWith({ paofu_ops_enabled: true, api_key_multi_group_enabled: false })
  })

  it('retains a supplier menu edit when the server omits its acknowledgement', async () => {
    settingsRoute.hash = '#settings-section-smart-ops-sidebar'
    resetSettingsMocks({ paofu_ops_enabled: false })
    updateSettings.mockResolvedValueOnce({})
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('#supplier-ops-enabled').setValue(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('admin.settings.features.supplierMenu.unconfirmed')
    expect(showSuccess).not.toHaveBeenCalled()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(updateSettings).toHaveBeenCalledTimes(2)
    expect(useAdminSettingsStore().paofuOpsEnabled).toBe(true)
  })

  it('isolates sidebar drafts from gateway saves and applies only acknowledged visibility', async () => {
    const store = useAdminSettingsStore()
    store.sidebarHiddenMenuItems = ['/connect']
    store.smartOpsHiddenMenuItems = []
    resetSettingsMocks({ sidebar_hidden_menu_items: ['/connect'], smart_ops_hidden_menu_items: [] })
    settingsRoute.hash = '#settings-section-smart-ops-sidebar'
    const wrapper = mountView()
    await flushPromises()
    const connect = wrapper.get<HTMLInputElement>('#smart-ops-sidebar-connect')
    const profit = wrapper.get<HTMLInputElement>('#smart-ops-sidebar-profit-operations')
    expect(connect.element.checked).toBe(false)
    expect(profit.element.checked).toBe(true)
    await connect.setValue(true)
    await profit.setValue(false)
    await openTab(wrapper, 'gateway')
    const effort = wrapper.get<HTMLSelectElement>('#reasoning-effort-fallback-default')
    expect(effort.element.value).toBe('medium')
    expect(effort.element.disabled).toBe(false)
    expect(Array.from(effort.element.options, option => option.value)).toEqual(['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'])
    await effort.setValue('ultra')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    const gateway = updateSettings.mock.calls[0][0]
    expect(gateway.reasoning_effort_fallback_default).toBe('ultra')
    for (const key of ['reasoning_effort_fallback_enabled', 'sidebar_hidden_menu_items', 'smart_ops_hidden_menu_items', 'api_key_group_failover_enabled']) {
      expect(gateway).not.toHaveProperty(key)
    }
    await openTab(wrapper, 'features')
    expect(connect.element.checked).toBe(true)
    expect(profit.element.checked).toBe(false)
    updateSettings.mockRejectedValueOnce(new Error('offline'))
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(store.sidebarHiddenMenuItems).toEqual(['/connect'])
    expect(store.smartOpsHiddenMenuItems).toEqual([])
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(true)
    updateSettings.mockResolvedValueOnce({ smart_ops_hidden_menu_items: ['/admin/profit-operations', '/admin/ai-ops'] })
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(updateSettings.mock.calls[2][0]).toMatchObject({ sidebar_hidden_menu_items: [], smart_ops_hidden_menu_items: ['/admin/profit-operations'] })
    expect(updateSettings.mock.calls[2][0]).not.toHaveProperty('reasoning_effort_fallback_default')
    expect(store.sidebarHiddenMenuItems).toEqual([])
    expect(store.smartOpsHiddenMenuItems).toEqual(['/admin/profit-operations', '/admin/ai-ops'])
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false)
  })

  it('restores and saves the normalized reasoning effort even if fallback is turned off', async () => {
    resetSettingsMocks({ reasoning_effort_fallback_enabled: false, reasoning_effort_fallback_default: 'extra-high' })
    settingsRoute.hash = '#settings-section-reasoning-effort-fallback'
    const wrapper = mountView()
    await flushPromises()
    const enabled = wrapper.get<HTMLInputElement>('#reasoning-effort-fallback-enabled')
    const effort = wrapper.get<HTMLSelectElement>('#reasoning-effort-fallback-default')
    expect(effort.element.closest('details')?.open).toBe(true)
    expect(effort.element.disabled).toBe(true)
    expect(effort.element.value).toBe('xhigh')
    await enabled.setValue(true)
    await effort.setValue('low')
    await wrapper.get('[data-testid="settings-save-bar"] .btn-secondary').trigger('click')
    expect(effort.element.disabled).toBe(true)
    expect(effort.element.value).toBe('xhigh')
    expect(updateSettings).not.toHaveBeenCalled()
    await enabled.setValue(true)
    await effort.setValue('max')
    await enabled.setValue(false)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(updateSettings.mock.calls[0][0]).toMatchObject({ reasoning_effort_fallback_enabled: false, reasoning_effort_fallback_default: 'max' })
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false)
  })

  it.each(['deepseek', 'searchapi'])("offers %s alongside existing search providers and saves its settings", async (type) => {
    getWebSearchEmulationConfig.mockResolvedValue({ enabled: true, providers: [] });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "gateway");
    const add = wrapper.findAll('button').find(b => b.text() === 'admin.settings.webSearchEmulation.addProvider');
    await add!.trigger('click');
    const providerSelect = wrapper.get('select[aria-label="admin.settings.webSearchEmulation.providerType"]');
    expect(providerSelect.findAll('option').map(o => o.attributes('value'))).toEqual(['brave', 'tavily', 'deepseek', 'exa', 'searchapi']);
    await providerSelect.setValue(type);
    if (type === 'deepseek') expect(wrapper.text()).toContain('admin.settings.webSearchEmulation.deepSeekHint');
    else expect(noticeBadges(wrapper, NEW_FEATURE_NOTICES.searchApiProvider)).toHaveLength(1);
    await wrapper.get('input[placeholder="admin.settings.webSearchEmulation.apiKeyPlaceholder"]').setValue('fictional-provider-key');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(updateWebSearchEmulationConfig).toHaveBeenCalledWith({ enabled: true, providers: [expect.objectContaining({ type, api_key: 'fictional-provider-key', proxy_id: null })] });
  });

  it.each([
    { feature: "Resend", tab: "email", notice: NEW_FEATURE_NOTICES.resendEmailProvider, entries: 2,
      settings: { email_verify_enabled: true },
      open: (wrapper: SettingsWrapper) => wrapper.get('[data-testid="email-provider-select"]').setValue("resend") },
    { feature: "DeepSeek search", tab: "gateway", notice: NEW_FEATURE_NOTICES.deepSeekSearch, entries: 3,
      prepare: () => getWebSearchEmulationConfig.mockResolvedValue({ enabled: true, providers: [{ type: "deepseek", api_key: "", api_key_configured: true, quota_limit: null, proxy_id: null }] }) },
    { feature: "Mistral budget", tab: "gateway", notice: NEW_FEATURE_NOTICES.mistralBudgetUsage, entries: 1 },
    { feature: "BEpusdt", tab: "payment", notice: NEW_FEATURE_NOTICES.bepusdtPayment, entries: 3,
      settings: { payment_enabled_types: ["bepusdt"] },
      entry: (wrapper: SettingsWrapper) => wrapper.findComponent({ name: "BEpusdtManager" }).get('summary [data-testid="new-feature-badge"]'),
      unchanged: (wrapper: SettingsWrapper) => {
        expect(wrapper.get('[data-testid="bepusdt-payment-type"]').attributes("aria-pressed")).toBe("true");
        expect((wrapper.findComponent({ name: "BEpusdtManager" }).get("details").element as HTMLDetailsElement).open).toBe(false);
      } },
    { feature: "balance merge", tab: "gateway", notice: NEW_FEATURE_NOTICES.balanceMergeSettlement, entries: 2 },
    { feature: "API key multi-group", tab: "features", notice: NEW_FEATURE_NOTICES.apiKeyMultiGroupPolicy, entries: 2 },
    { feature: "image header timeout", tab: "gateway", notice: NEW_FEATURE_NOTICES.openaiImageHeaderTimeoutGroups, entries: 1,
      prepare: () => getOpenAIResponseHeaderTimeoutSettings.mockResolvedValue({ enabled: true, seconds: 60, image_group_ids: [], image_seconds: 180 }) },
    { feature: 'email code protection', tab: 'security', notice: NEW_FEATURE_NOTICES.emailCodeProtection, entries: 2 },
    { feature: 'ingress policy', tab: 'gateway', notice: NEW_FEATURE_NOTICES.openaiWebSocketIngress, entries: 2 },
    { feature: 'same-user continuation', tab: 'gateway', notice: NEW_FEATURE_NOTICES.openaiSameUserContinuation, entries: 2 },
    { feature: 'Beta allowlists', tab: 'gateway', notice: NEW_FEATURE_NOTICES.betaPolicyAllowlists, entries: 3,
      prepare: () => getBetaPolicySettings.mockResolvedValue({ rules: ['a', 'b'].map(beta_token => ({ beta_token, scope: 'all', action: 'filter' })) }),
      entry: (wrapper: SettingsWrapper) => noticeBadges(wrapper, NEW_FEATURE_NOTICES.betaPolicyAllowlists)[1]! },
    { feature: 'Wanfubao', tab: 'payment', notice: NEW_FEATURE_NOTICES.wanfubaoPayment, entries: 2,
      unchanged: (wrapper: SettingsWrapper) => { expect(noticeBadges(wrapper, NEW_FEATURE_NOTICES.rechargeFeeWaiver)).toHaveLength(2) } },
    { feature: "409 history omission", tab: "gateway", notice: NEW_FEATURE_NOTICES.openai409OmitEncryptedHistory, entries: 2,
      unchanged: (wrapper: SettingsWrapper) => {
        expect((wrapper.get('[data-testid="openai-409-omit-encrypted-history-toggle"]').element as HTMLInputElement).checked).toBe(false);
      } },
  ])("dismisses the $feature notice everywhere, persistently and without saving settings", async ({ tab, notice, entries, settings, prepare, open, entry, unchanged }) => {
    const old = NEW_FEATURE_NOTICES.protocolFeatureSwitches;
    localStorage.setItem("sub2api:new-feature-notices:v1:41", JSON.stringify([old]));
    getSettings.mockResolvedValue({ ...baseSettingsResponse, ...settings });
    prepare?.();
    const openView = async () => {
      const wrapper = mountView();
      await flushPromises();
      await openTab(wrapper, tab);
      await open?.(wrapper);
      await flushPromises();
      return wrapper;
    };
    const wrapper = await openView();
    expect(noticeBadges(wrapper, notice)).toHaveLength(entries);
    await (entry ? entry(wrapper) : noticeBadges(wrapper, notice)[0]!).trigger("click");
    await flushPromises();
    expect(noticeBadges(wrapper, notice)).toHaveLength(0);
    unchanged?.(wrapper);
    expect(updateSettings).not.toHaveBeenCalled();
    expect(updateWebSearchEmulationConfig).not.toHaveBeenCalled();
    wrapper.unmount();
    const reloaded = await openView();
    expect(noticeBadges(reloaded, old, notice)).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem("sub2api:new-feature-notices:v1:41") ?? "[]")).toEqual([old, notice]);
  });

  it("ignores retired forecast settings while saving amount notifications", async () => {
    settingsRoute.query = { tab: 'email' };
    getSettings.mockResolvedValue({ ...baseSettingsResponse,
      balance_forecast_enabled: true, balance_forecast_threshold_hours: -1,
      balance_forecast_max_notifications: 99, balance_low_notify_enabled: true });
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.find('[data-testid="balance-forecast-settings"]').exists()).toBe(false);
    expect(wrapper.findAllComponents(NewFeatureBadge)
      .some(b => b.props('noticeId') === 'balance-exhaustion-forecast-initial-announcement')).toBe(false);
    await submitTab(wrapper, 'email');
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({ balance_low_notify_enabled: true }));
    const payload = updateSettings.mock.calls[0]![0];
    for (const field of ['balance_forecast_enabled', 'balance_forecast_threshold_hours', 'balance_forecast_max_notifications']) {
      expect(payload).not.toHaveProperty(field);
    }
  });

  it("edits the balance merge allowlist, validates and reloads normalized IDs", async () => {
    let saved = { ...baseSettingsResponse };
    getSettings.mockImplementation(async () => structuredClone(saved));
    updateSettings.mockImplementation(async payload => {
      saved = { ...saved, ...JSON.parse(JSON.stringify(payload)) };
      return structuredClone(saved);
    });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "gateway");
    const input = wrapper.get('[data-testid="balance-merge-settlement-user-ids"]');
    const toggle = wrapper.get('[data-testid="balance-merge-settlement-toggle"]');
    const save = async () => {
      await wrapper.get("form").trigger("submit");
      await flushPromises();
    };
    await submitTab(wrapper, 'gateway');
    expect(updateSettings).toHaveBeenCalledOnce();
    expect(updateSettings.mock.calls[0]?.[0]).not.toHaveProperty("balance_merge_settlement_enabled");
    expect(updateSettings.mock.calls[0]?.[0]).not.toHaveProperty("balance_merge_settlement_user_ids");
    updateSettings.mockClear();
    await toggle.setValue(true);
    await save();
    expect(updateSettings).toHaveBeenLastCalledWith(expect.objectContaining({
      balance_merge_settlement_enabled: true, balance_merge_settlement_user_ids: [],
    }));
    updateSettings.mockClear();
    await input.setValue(",，");
    await save();
    expect(updateSettings).not.toHaveBeenCalled();
    await input.setValue("41 -7");
    await save();
    expect(updateSettings).not.toHaveBeenCalled();
    await input.setValue("41，42 41");
    await save();
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      balance_merge_settlement_enabled: true, balance_merge_settlement_user_ids: [41, 42],
    }));
    wrapper.unmount();
    const reloaded = mountView();
    await flushPromises();
    await openTab(reloaded, "gateway");
    expect(reloaded.get<HTMLInputElement>('[data-testid="balance-merge-settlement-user-ids"]').element.value).toBe("41, 42");
    await reloaded.get('[data-testid="balance-merge-settlement-user-ids"]').setValue("");
    await reloaded.get("form").trigger("submit");
    await flushPromises();
    expect(updateSettings).toHaveBeenLastCalledWith(expect.objectContaining({
      balance_merge_settlement_enabled: true, balance_merge_settlement_user_ids: [],
    }));
    await reloaded.get('[data-testid="balance-merge-settlement-toggle"]').setValue(false);
    await reloaded.get("form").trigger("submit");
    await flushPromises();
    expect(updateSettings).toHaveBeenLastCalledWith(expect.objectContaining({
      balance_merge_settlement_enabled: false, balance_merge_settlement_user_ids: [],
    }));
    reloaded.unmount();
  });

  it('keeps invalid balance merge drafts local to the gateway tab and discards them on demand', async () => {
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "gateway");
    const input = wrapper.get<HTMLInputElement>('[data-testid="balance-merge-settlement-user-ids"]');
    await input.setValue('41 -7');
    await submitTab(wrapper, 'general');
    expect(updateSettings).toHaveBeenCalledOnce();
    expect(updateSettings.mock.calls[0]?.[0]).not.toHaveProperty('balance_merge_settlement_user_ids');
    expect(input.element.value).toBe('41 -7');
    const vm = wrapper.vm as any;
    expect(vm.sectionDirty('gateway')).toBe(true);
    vm.discardSection('gateway');
    await flushPromises();
    expect(input.element.value).toBe('');
    expect(vm.sectionDirty('gateway')).toBe(false);
    wrapper.unmount();
  });

  it("shares one dismissible notice between the feature tab and its settings section", async () => {
    const wrapper = mountView();
    await flushPromises();

    await wrapper.get('#settings-tab-features').trigger('click'); await flushPromises();
    await wrapper.get('#settings-tab-general').trigger('click'); await flushPromises();
    const badges = wrapper.findAllComponents(NewFeatureBadge)
      .filter((badge) => badge.props('noticeId') === NEW_FEATURE_NOTICES.protocolFeatureSwitches);
    expect(badges).toHaveLength(2);
    await badges[0]!.trigger("click");
    await flushPromises();
    expect(noticeBadges(wrapper, NEW_FEATURE_NOTICES.protocolFeatureSwitches)).toHaveLength(0);
    expect(noticeBadges(wrapper, NEW_FEATURE_NOTICES.serverlessIPRouting)).toHaveLength(1);
    expect(wrapper.get("#settings-tab-features").attributes("aria-selected")).toBe("false");
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it("saves and clears each Beta's account and group exceptions independently", async () => {
    const first = { beta_token: "test-a", action: "filter", scope: "all" };
    const second = {
      beta_token: "test-b", action: "pass", scope: "apikey",
      model_whitelist: ["example-*"], fallback_action: "filter", allow_group_ids: [77],
    };
    getBetaPolicySettings.mockResolvedValue({ rules: [first, second] });
    listBetaAccounts.mockReset().mockResolvedValue({
      pages: 1, items: [{ id: 12, name: "Account A", platform: "anthropic" }],
    });
    listBetaGroups.mockReset().mockResolvedValue({
      pages: 1, items: [{ id: 34, name: "Group X", platform: "anthropic" }],
    });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "gateway");
    expect(listBetaAccounts).not.toHaveBeenCalled();
    expect(listBetaGroups).not.toHaveBeenCalled();
    const pickers = wrapper.findAll("fieldset[data-kind]");
    expect(pickers).toHaveLength(4);
    for (const picker of pickers.slice(0, 2)) {
      const details = picker.get<HTMLDetailsElement>('details');
      details.element.open = true;
      await details.trigger('toggle');
      const choice = await vi.waitFor(() => picker.get('input[type="checkbox"]'));
      await choice.setValue(true);
    }
    const save = () => wrapper.get('[data-testid="settings-save-bar"] .btn-primary').trigger("click");
    await save();
    await flushPromises();
    expect(updateBetaPolicySettings).toHaveBeenCalledWith({ rules: [
      expect.objectContaining({ ...first, allow_account_ids: [12], allow_group_ids: [34] }),
      expect.objectContaining({ ...second, allow_account_ids: [] }),
    ] });
    expect(pickers[3].get("[data-selected-id]").text()).toContain("#77");
    for (const picker of pickers.slice(0, 2)) {
      await picker.get("[data-selected-id]").trigger("click");
    }
    await save();
    await flushPromises();
    expect(updateBetaPolicySettings).toHaveBeenLastCalledWith({ rules: [
      expect.objectContaining({ allow_account_ids: [], allow_group_ids: [] }),
      expect.objectContaining({ allow_group_ids: [77] }),
    ] });
  });

  it("prevents a failed policy read from overwriting the Beta rules", async () => {
    getBetaPolicySettings.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ rules: null }).mockResolvedValue({
      rules: [{ beta_token: "test-a", action: "filter", scope: "all" }],
    });
    updateBetaPolicySettings.mockClear();
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "gateway");
    expect(wrapper.find("fieldset[data-kind]").exists()).toBe(false);
    await wrapper.get("form").trigger("submit.prevent");
    await flushPromises();
    expect(updateBetaPolicySettings).not.toHaveBeenCalled();
    const retry = wrapper.get('[data-testid="retry-beta-policy"]');
    expect(retry.element.matches(":disabled")).toBe(false);
    await retry.trigger("click");
    await flushPromises();
    expect(wrapper.find("fieldset[data-kind]").exists()).toBe(false);
    await wrapper.get('[data-testid="retry-beta-policy"]').trigger('click');
    await flushPromises();
    expect(wrapper.findAll("fieldset[data-kind]")).toHaveLength(2);
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false);
  });

  it("counts grouped notices and keeps each dismissal independent from settings and other tabs", async () => {
    const wrapper = mountView();
    await flushPromises();
    const tabBadge = (tab: string) => wrapper.find(`details[data-notices="${tab}"] [data-testid="new-feature-badge"]`);

    expect(wrapper.get('details[data-notices="general"]').text()).toContain('admin.settings.customMenu.title');
    expect(wrapper.get('details[data-notices="gateway"]').text()).toContain('admin.settings.user_error_view.label');
    expect(wrapper.get('#settings-tab-features .settings-notice-count').text()).toBe('7');
    expect(wrapper.get('#settings-tab-gateway .settings-notice-count').text()).toBe('9');
    expect(tabBadge("email").exists()).toBe(true);
    expect(wrapper.get('[role="tablist"]').element.querySelector('button:not([role="tab"])')).toBeNull();

    await wrapper.get('#settings-tab-gateway').trigger('click');
    await flushPromises();
    const group = wrapper.get('details[data-notices="gateway"]');
    expect(wrapper.get('#settings-tab-gateway').attributes('aria-selected')).toBe('true');
    expect((group.element as HTMLElement).style.display).not.toBe('none');
    await group.get('summary').trigger('click');
    for (let remaining = 9; remaining > 0; remaining--) {
      expect(group.findAll('li')).toHaveLength(remaining);
      expect(wrapper.get('#settings-tab-gateway .settings-notice-count').text()).toBe(String(remaining));
      await group.get('[data-testid="new-feature-badge"]').trigger('click');
      await flushPromises();
    }
    expect((group.element as HTMLElement).style.display).toBe('none');
    expect(wrapper.find('#settings-tab-gateway .settings-notice-count').exists()).toBe(false);
    expect(wrapper.get('#settings-tab-features .settings-notice-count').text()).toBe('7');
    expect(tabBadge('general').exists()).toBe(true);
    expect(updateSettings).not.toHaveBeenCalled();
    expect(tabBadge("payment").exists()).toBe(true);
  });

  it("dismisses the gateway notice across the tab and both routing controls without dismissing protocol settings", async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { config: { enabled: false, pods: [], regions: [] }, pods: [], stats: {} } });
    try {
      settingsRoute.query = { tab: 'features' }
      const wrapper = mountView(false, true);
      await flushPromises();
      await openTab(wrapper, "gateway");
      const gatewayBadges = () => noticeBadges(wrapper, NEW_FEATURE_NOTICES.serverlessIPRouting);
      expect(gatewayBadges()).toHaveLength(3);
      await gatewayBadges()[0]!.trigger('click');
      await flushPromises();
      expect(gatewayBadges()).toHaveLength(0);
      expect(noticeBadges(wrapper, NEW_FEATURE_NOTICES.protocolFeatureSwitches)).toHaveLength(2);
      expect(wrapper.get('#settings-tab-gateway').attributes('aria-selected')).toBe('true');
      expect(updateSettings).not.toHaveBeenCalled();
    } finally {
      get.mockRestore();
    }
  });

  it("keeps the IP risk form on IP Audit without loading or saving it from Settings", async () => {
    settingsRoute.query = { tab: 'security' };
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: {} });
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue({ data: {} });
    try {
      const wrapper = mountView();
      await flushPromises();
      expect(wrapper.find('[data-testid="ip-risk-settings"]').exists()).toBe(false);
      expect(wrapper.find('#settings-section-registration').exists()).toBe(true);
      expect(get.mock.calls.some(([url]) => String(url).startsWith('/admin/settings/ip-risk'))).toBe(false);
      expect(put).not.toHaveBeenCalled();
      expect(updateSettings).not.toHaveBeenCalled();
    } finally {
      get.mockRestore();
      put.mockRestore();
    }
  });

  it("opens the risk settings from a deep link after loading without changing switches", async () => {
    settingsRoute.query = { tab: 'features' };
    settingsRoute.hash = '#settings-section-features-risk-control';
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, risk_control_enabled: false, cyber_session_block_enabled: false });
    const wrapper = mountView();
    document.body.appendChild(wrapper.element);
    await flushPromises();
    expect(wrapper.get('#settings-tab-features').attributes('aria-selected')).toBe('true');
    const heading = wrapper.get('#settings-section-features-risk-control');
    expect(heading.isVisible()).toBe(true);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    const vm = wrapper.vm as unknown as { form: { risk_control_enabled: boolean; cyber_session_block_enabled: boolean } };
    expect(vm.form.risk_control_enabled).toBe(false);
    expect(vm.form.cyber_session_block_enabled).toBe(false);
    expect(updateSettings).not.toHaveBeenCalled();

    await wrapper.get('#settings-tab-general').trigger('click');
    await flushPromises();
    expect(settingsRoute.hash).toBe('');
    settingsRoute.query = { tab: 'features' };
    settingsRoute.hash = '#settings-section-features-risk-control';
    await flushPromises();
    expect(heading.isVisible()).toBe(true);
    expect(document.activeElement).toBe(heading.element);

    settingsRoute.query = { tab: 'invalid' };
    settingsRoute.hash = '#unknown';
    await flushPromises();
    expect(wrapper.get('#settings-tab-general').attributes('aria-selected')).toBe('true');
    expect(updateSettings).not.toHaveBeenCalled();
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it("points to Smart Ops for the Pelican showcase and never saves its settings", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      pelican_showcase_enabled: true,
      pelican_showcase_config: { max_items: 30, auto_cleanup: true, retention_days: 7 },
    });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    const card = wrapper.get('[data-testid="pelican-showcase-moved"]');
    expect(card.get("router-link").attributes("to")).toBe("/admin/pelican-tests");

    await submitTab(wrapper, "features");
    const payload = updateSettings.mock.calls[0]?.[0] ?? {};
    // Saving system settings must not overwrite what the Smart Ops page saved.
    expect(payload).not.toHaveProperty("pelican_showcase_enabled");
    expect(payload).not.toHaveProperty("pelican_showcase_config");
    wrapper.unmount();
  });

  it("leaves the monitor mode alone unless it was changed here", async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, channel_monitor_enabled: true, channel_monitor_mode: "v3" });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await submitTab(wrapper, "features");
    // The monitor page may have switched the mode since this page loaded.
    expect(updateSettings.mock.calls[0]?.[0]?.channel_monitor_mode).toBeUndefined();

    const featuresTab = wrapper.findAll("button").find((node) => node.text().includes("admin.settings.tabs.features"));
    await featuresTab?.trigger("click");
    await flushPromises();
    await wrapper.get('[data-testid="settings-monitor-mode-v1"]').trigger("click");
    await submitTab(wrapper, "features");
    expect(updateSettings.mock.calls[1]?.[0]).toMatchObject({ channel_monitor_mode: "v1" });
    wrapper.unmount();
  });

  it("defaults the model plaza to V1 and saves V2 customer prices without overwriting hidden V1 settings", async () => {
    const savedCurrency = {
      wallet_currency: "USD", wallet_unit_value: 1, customer_currency: "USD", official_currency: "CNY",
      official_platform_currencies: { custom: "CNY" }, official_model_currencies: { example: "USD" },
    };
    const settings = {
      ...baseSettingsResponse,
      model_plaza_enabled: false,
      model_plaza_require_auth: true,
      model_plaza_usd_to_cny_rate: 7.2,
      model_plaza_description: "Sample pricing",
      model_plaza_currency: savedCurrency,
    };
    getSettings.mockResolvedValueOnce(settings);
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await wrapper.get("#settings-tab-features").trigger("click");
    const v1 = '[data-testid="settings-model-plaza-mode-v1"]';
    const v2 = '[data-testid="settings-model-plaza-mode-v2"]';
    expect(wrapper.find(v1).exists()).toBe(false);
    await wrapper.get("#model-plaza-enabled").setValue(true);
    expect(wrapper.get(v1).attributes("aria-checked")).toBe("true");
    const official = '[data-testid="plaza-official-currency"]';
    await wrapper.get(official).setValue("USD");
    await wrapper.get("[data-rule-target]").setValue("draft");
    await wrapper.get("[data-rule-target]").setValue("");
    await wrapper.get(v2).trigger("click");
    expect(wrapper.find(official).exists()).toBe(false);
    expect(wrapper.find("[data-rule-target]").exists()).toBe(false);
    await wrapper.get('[data-testid="plaza-customer-currency"]').setValue("CNY");
    await wrapper.get("#plaza-wallet-value").setValue("2");
    expect(wrapper.get(v2).attributes("aria-checked")).toBe("true");
    expect(wrapper.get(v1).attributes("aria-checked")).toBe("false");
    expect(updateSettings).not.toHaveBeenCalled();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(updateSettings.mock.calls[0]?.[0]).toMatchObject({
      model_plaza_enabled: true,
      model_plaza_mode: "v2",
      model_plaza_require_auth: true,
      model_plaza_usd_to_cny_rate: 7.2,
      model_plaza_description: "Sample pricing",
    });
    const saved = updateSettings.mock.calls[0]![0];
    expect(saved.model_plaza_currency).toEqual({ ...savedCurrency, customer_currency: "CNY", wallet_unit_value: 2 });
    expect(fetchPublicSettings).toHaveBeenCalledWith(true);
    wrapper.unmount();

    getSettings.mockResolvedValueOnce({ ...settings, model_plaza_enabled: true, model_plaza_mode: "v2", model_plaza_currency: saved.model_plaza_currency });
    const reloaded = mountView();
    await flushPromises();
    expect(reloaded.get(v2).attributes("aria-checked")).toBe("true");
    expect(reloaded.find(official).exists()).toBe(false);
    await reloaded.get(v1).trigger("click");
    expect(reloaded.get(official).element).toHaveProperty("value", "CNY");
    expect(reloaded.findAll("[data-rule-target]").map(row => (row.element as HTMLInputElement).value)).toEqual(["custom", "example"]);
    await submitTab(reloaded, 'features');
    expect(updateSettings.mock.calls[1]?.[0]).toMatchObject({ model_plaza_mode: "v1" });
  });

  it("falls back to V1 for unknown model plaza versions and omits an unchanged selection", async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, model_plaza_enabled: true, model_plaza_mode: "unknown" });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.get('[data-testid="settings-model-plaza-mode-v1"]').attributes("aria-checked")).toBe("true");
    await submitTab(wrapper, 'features');
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings.mock.calls[0]?.[0]?.model_plaza_mode).toBeUndefined();
  });

  it('keeps the returned mode when saving independent feature changes', async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, model_plaza_enabled: true, model_plaza_mode: 'v1' });
    updateSettings.mockImplementation(async payload => ({ ...baseSettingsResponse, ...payload, model_plaza_mode: 'v2' }));
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await submitTab(wrapper, 'features');
    expect(wrapper.get('[data-testid="settings-model-plaza-mode-v2"]').attributes('aria-checked')).toBe('true');
    await submitTab(wrapper, 'features');
    expect(updateSettings).toHaveBeenCalledTimes(2);
    for (const [payload] of updateSettings.mock.calls) expect(payload).not.toHaveProperty('model_plaza_mode');
  });

  it("only edits model plaza performance in V2 and preserves the saved preference across V1", async () => {
    const key = "model_plaza_performance_enabled";
    const selector = "#model-plaza-performance-enabled";
    const v1 = '[data-testid="settings-model-plaza-mode-v1"]';
    const v2 = '[data-testid="settings-model-plaza-mode-v2"]';
    const settings = { ...baseSettingsResponse, model_plaza_enabled: false };
    getSettings.mockImplementation(async () => ({ ...settings }));
    updateSettings.mockImplementation(async payload => {
      Object.assign(settings, JSON.parse(JSON.stringify(payload)));
      return { ...settings };
    });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await wrapper.get("#settings-tab-features").trigger("click");
    expect(wrapper.find(selector).exists()).toBe(false);
    await wrapper.get("#model-plaza-enabled").setValue(true);
    expect(wrapper.find(selector).exists()).toBe(false);
    await wrapper.get(v2).trigger("click");
    const toggle = () => wrapper.get<HTMLInputElement>(selector);
    expect(toggle().element.checked).toBe(false);
    await toggle().setValue(true);
    await wrapper.get(v1).trigger("click");
    expect(wrapper.find(selector).exists()).toBe(false);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(updateSettings.mock.calls[0]![0]).not.toHaveProperty(key);

    await wrapper.get(v2).trigger("click");
    expect(toggle().element.checked).toBe(false);
    await toggle().setValue(true);
    await wrapper.get(v1).trigger("click");
    await wrapper.get(v2).trigger("click");
    expect(toggle().element.checked).toBe(true);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(updateSettings.mock.calls[1]![0]).toMatchObject({ [key]: true, model_plaza_mode: "v2" });
    await submitTab(wrapper, 'features');
    expect(updateSettings.mock.calls[2]![0]).not.toHaveProperty(key);
    await wrapper.get(v1).trigger("click");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(updateSettings.mock.calls[3]![0]).toHaveProperty("model_plaza_mode", "v1");
    expect(updateSettings.mock.calls[3]![0]).not.toHaveProperty(key);
    wrapper.unmount();

    const reloaded = mountView();
    await flushPromises();
    expect(reloaded.find(selector).exists()).toBe(false);
    await reloaded.get(v2).trigger("click");
    expect(reloaded.get<HTMLInputElement>(selector).element.checked).toBe(true);
    await reloaded.get(selector).setValue(false);
    await submitTab(reloaded, 'features');
    expect(updateSettings.mock.calls[4]![0]).toHaveProperty(key, false);
  });

  const { modelPlazaCurrency, modelPlazaMode, modelPlazaPerformance } = NEW_FEATURE_NOTICES;
  it.each([
    { previous: modelPlazaCurrency, notice: modelPlazaMode, entry: "#settings-section-features-model-plaza", enabled: false },
    { previous: modelPlazaMode, notice: modelPlazaPerformance, entry: "#model-plaza-performance", enabled: true },
  ])("shares model plaza notice $notice dismissal from $entry across toggles and reloads", async ({ previous, notice, entry, enabled }) => {
    localStorage.setItem("sub2api:new-feature-notices:v1:41", JSON.stringify([previous]));
    const mode = notice === modelPlazaPerformance ? "v2" : "v1";
    getSettings.mockResolvedValue({ ...baseSettingsResponse, model_plaza_enabled: true, model_plaza_mode: mode });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await wrapper.get("#settings-tab-features").trigger("click");
    expect(noticeBadges(wrapper, previous)).toHaveLength(0);
    if (mode === "v2") {
      await wrapper.get('[data-testid="settings-model-plaza-mode-v1"]').trigger("click");
      expect(noticeBadges(wrapper, modelPlazaPerformance)).toHaveLength(0);
      await wrapper.get('[data-testid="settings-model-plaza-mode-v2"]').trigger("click");
    } else {
      expect(noticeBadges(wrapper, modelPlazaPerformance)).toHaveLength(0);
    }
    if (!enabled) await wrapper.get("#model-plaza-enabled").setValue(false);
    if (mode === "v1") expect(noticeBadges(wrapper, modelPlazaPerformance)).toHaveLength(0);
    expect(noticeBadges(wrapper, notice)).toHaveLength(2);
    await noticeBadges(wrapper, notice).find(b => b.element.closest(entry))!.trigger("click");
    expect(noticeBadges(wrapper, notice)).toHaveLength(0);
    await wrapper.get("#model-plaza-enabled").setValue(!enabled);
    expect(noticeBadges(wrapper, notice)).toHaveLength(0);
    expect(updateSettings).not.toHaveBeenCalled();
    wrapper.unmount();
    const reloaded = mountView();
    await flushPromises();
    expect(noticeBadges(reloaded, previous)).toHaveLength(0);
    expect(noticeBadges(reloaded, notice)).toHaveLength(0);
  });

  it("edits the support ticket card and sends a cleaned config", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      support_ticket_enabled: false,
      support_ticket_config: { categories: ["账户与充值", "其他"], max_open_per_user: 5, notice: "" },
    });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    const card = wrapper.get('[data-testid="support-ticket-settings"]');
    expect(card.find('[data-testid="support-ticket-categories"]').exists()).toBe(false);
    await wrapper.get("#support-ticket-enabled").setValue(true);
    const inputs = () => wrapper.get('[data-testid="support-ticket-categories"]').findAll("input");
    expect(inputs().map((input) => (input.element as HTMLInputElement).value)).toEqual(["账户与充值", "其他"]);
    await wrapper.get('[data-testid="support-ticket-add-category"]').trigger("click");
    await inputs()[2].setValue("  退款  ");
    await wrapper.get('[data-testid="support-ticket-add-category"]').trigger("click");
    await wrapper.get("#support-ticket-max-open").setValue("8");
    await wrapper.get("#support-ticket-notice").setValue("工作时间 9–21 点");
    await submitTab(wrapper, "features");
    expect(updateSettings.mock.calls[0]?.[0]).toMatchObject({
      support_ticket_enabled: true,
      support_ticket_config: { categories: ["账户与充值", "其他", "退款"], max_open_per_user: 8, notice: "工作时间 9–21 点" },
    });
    wrapper.unmount();
  });

  it('loads old ticket settings, preserves explicit zero limits and saves only the selected group’s model', async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse, support_ticket_enabled: true,
      support_ticket_config: { categories: [], min_account_age_days: 0, violation_limit: 0, max_pending_user_messages: 0 },
    });
    getGroups.mockResolvedValue([
      { id: 1, status: 'active', name: 'A' }, { id: 2, status: 'active', name: 'B' }, { id: 3, status: 'inactive', name: 'C' },
    ]);
    let finish!: (names: string[]) => void;
    getModelAllowlistCandidates.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce(['new-model']);
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, 'features');
    expect(getModelAllowlistCandidates).not.toHaveBeenCalled();
    const input = (id: string) => wrapper.get<HTMLInputElement>(`#support-ticket-${id}`);
    expect(input('min-age').element.value).toBe('0');
    expect(input('min-recharge').element.value).toBe('500');
    expect(input('attachment-max-size').attributes('max')).toBe('20');
    expect(input('attachment-max-per-message').attributes('max')).toBe('10');
    await input('min-recharge').setValue('0.5');
    await input('attachment-max-size').setValue('12');
    await input('attachment-max-per-message').setValue('7');
    await input('ai-review-enabled').setValue(true);
    await flushPromises();
    const group = wrapper.get('[data-testid="support-ticket-ai-group"]');
    expect(group.findAll('option').map(option => option.text())).toEqual(['A', 'B']);
    await group.setValue('1');
    await group.setValue('2');
    await flushPromises();
    expect(getModelAllowlistCandidates.mock.calls).toEqual([[1], [2]]);
    finish(['stale-model']);
    await flushPromises();
    const model = wrapper.get('[data-testid="support-ticket-ai-model"]');
    expect(model.findAll('option').map(option => option.text())).toEqual(['new-model']);
    // Older responses can omit the nested review object even after accepting it.
    updateSettings.mockResolvedValueOnce({ support_ticket_config: { categories: [] } });
    await model.setValue('new-model');
    await wrapper.get('[data-testid="settings-save-bar"] .btn-primary').trigger('click');
    await flushPromises();
    expect(updateSettings.mock.calls[0][0].support_ticket_config).toEqual({
      categories: [], notice: '', max_open_per_user: 5, min_account_age_days: 0, min_total_recharge: 0.5,
      max_message_chars: 10000, max_pending_user_messages: 0, violation_limit: 0, violation_window_hours: 24, temp_ban_hours: 24,
      attachment_max_size_mb: 12, attachment_max_per_message: 7,
      ai_review: { enabled: true, group_id: 2, model: 'new-model' },
    });
    expect(input('attachment-max-size').element.value).toBe('12');
    expect(wrapper.get<HTMLSelectElement>('[data-testid="support-ticket-ai-model"]').element.value).toBe('new-model');
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false);
  });

  it('retries model loading without clearing a saved review selection and validates the attachment ceiling', async () => {
    settingsRoute.query = { tab: 'features' };
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, support_ticket_enabled: true,
      support_ticket_config: { ai_review: { enabled: true, group_id: 42, model: 'saved-model' } } });
    getModelAllowlistCandidates.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(['saved-model']);
    const wrapper = mountView();
    await flushPromises();
    const review = wrapper.get('[data-testid="support-ticket-ai-review-settings"]');
    expect(review.get('[data-testid="support-ticket-ai-model"]').text()).toContain('saved-model');
    await review.get('[role="alert"] button').trigger('click');
    await flushPromises();
    expect(getModelAllowlistCandidates.mock.calls).toEqual([[42], [42]]);
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false);
    await wrapper.get('#support-ticket-attachment-max-size').setValue('21');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(showError).toHaveBeenCalled();
    expect(updateSettings).not.toHaveBeenCalled();
    await wrapper.get('[data-testid="settings-save-bar"] .btn-secondary').trigger('click');
    expect(wrapper.get<HTMLInputElement>('#support-ticket-attachment-max-size').element.value).toBe('5');
  });

  it("saves expanded image capacity and rejects values above each ceiling", async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, excel_bps_image_mode: 'relay' });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await wrapper.get('#excel-bps-image-enabled').setValue(true);
    await wrapper.get('#excel-bps-image-base-url').setValue('https://images.example');
    const fields = [
      ['body-limit', 'body_limit_mib', excelBPSImageLimits.bodyMiB],
      ['budget', 'budget_mib', excelBPSImageLimits.budgetMiB],
      ['max-requests', 'max_requests', excelBPSImageLimits.requests],
      ['max-image-mib', 'max_image_mib', excelBPSImageLimits.imageMiB],
      ['max-total-mib', 'max_total_mib', excelBPSImageLimits.totalMiB],
      ['max-images', 'max_images', excelBPSImageLimits.images],
      ['storage-mib', 'storage_mib', excelBPSImageLimits.storageMiB],
      ['storage-entries', 'storage_entries', excelBPSImageLimits.storageEntries],
      ['ttl-minutes', 'ttl_minutes', excelBPSImageLimits.ttlMinutes],
    ] as const;
    for (const [id, , maximum] of fields) {
      const input = wrapper.get('#excel-bps-image-' + id);
      expect(input.attributes('max')).toBe(String(maximum));
      await input.setValue(String(maximum));
    }
    // Check each invalid field independently while all other fields are valid.
    for (const [id, , maximum] of fields) {
      const input = wrapper.get('#excel-bps-image-' + id);
      await input.setValue(String(maximum + 1));
      await submitTab(wrapper, "features");
      expect(updateSettings).not.toHaveBeenCalled();
      await input.setValue(String(maximum));
    }
    showError.mockClear();
    await submitTab(wrapper, "features");
    expect(updateSettings).toHaveBeenCalledTimes(1);
    for (const [, key, maximum] of fields) {
      expect(updateSettings.mock.calls[0]?.[0]).toHaveProperty('excel_bps_image_' + key, maximum);
    }
    expect(showError).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("saves Excel BPS image relay from the feature switches tab", async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, excel_bps_image_mode: 'relay', excel_bps_image_relay_enabled: false });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    const tab = wrapper.findAll('button').find((node) => node.text().includes('admin.settings.tabs.features'));
    expect(tab).toBeDefined();
    await tab?.trigger('click');
    await wrapper.get('[data-task="protocols"] > summary').trigger('click');
    const card = wrapper.get('[data-testid="excel-bps-image-settings"]');
    expect(card.isVisible()).toBe(true);
    expect(card.find('#excel-bps-image-base-url').exists()).toBe(false);
    await card.get('#excel-bps-image-enabled').setValue(true);
    await card.get('#excel-bps-image-base-url').setValue(' https://images.example/ ');
    await card.get('#excel-bps-image-body-limit').setValue('32');
    await card.get('#excel-bps-image-budget').setValue('768');
    await card.get('#excel-bps-image-max-requests').setValue('512');
    await card.get('#excel-bps-image-max-image-mib').setValue('30');
    await card.get('#excel-bps-image-max-images').setValue('100');
    await card.get('#excel-bps-image-max-total-mib').setValue('64');
    await card.get('#excel-bps-image-storage-mib').setValue('2048');
    await card.get('#excel-bps-image-storage-entries').setValue('2048');
    await card.get('#excel-bps-image-ttl-minutes').setValue('60');

    await submitTab(wrapper, "features");
    expect(updateSettings.mock.calls[0]?.[0]).toMatchObject({
      excel_bps_image_relay_enabled: true,
      excel_bps_image_base_url: 'https://images.example',
      excel_bps_image_body_limit_mib: 32,
      excel_bps_image_budget_mib: 768,
      excel_bps_image_max_requests: 512,
      excel_bps_image_max_image_mib: 30,
      excel_bps_image_max_images: 100,
      excel_bps_image_max_total_mib: 64,
      excel_bps_image_storage_mib: 2048,
      excel_bps_image_storage_entries: 2048,
      excel_bps_image_ttl_minutes: 60,

    });
    expect(showError).not.toHaveBeenCalled();
    expect(showSuccess).toHaveBeenCalledWith('admin.settings.settingsSaved');
    wrapper.unmount();
  });

  it.each([undefined, true, false])("Issue1081 defaults, saves and reloads multi-group policy %s", async enabled => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, ...(enabled === undefined ? {} : { api_key_multi_group_enabled: enabled }) });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await wrapper.get('#settings-tab-features').trigger('click');
    const input = wrapper.get<HTMLInputElement>('#api-key-multi-group-enabled');
    expect(input.element.checked).toBe(enabled !== false);
    const next = enabled === false;
    await input.setValue(next);
    await wrapper.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(updateSettings.mock.calls[0]?.[0]).toMatchObject({ api_key_multi_group_enabled: next });
    wrapper.unmount();
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, api_key_multi_group_enabled: false });
    const loaded = mountView();
    await flushPromises();
    expect(loaded.get<HTMLInputElement>('#api-key-multi-group-enabled').element.checked).toBe(false);
    loaded.unmount();
  });

  it("saves the BPS and Prism protocol switches", async () => {
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    const tab = wrapper.findAll('button').find((node) => node.text().includes('admin.settings.tabs.features'));
    await tab?.trigger('click');
    const protocolSwitches = wrapper.get('[data-testid="protocol-feature-switches"]');
    await protocolSwitches.get('input').setValue(false);
    await protocolSwitches.findAll('input')[1].setValue(true);
    await submitTab(wrapper, "features");
    expect(updateSettings.mock.calls[0]?.[0]).toMatchObject({ excel_bps_enabled: false, prism_browser_enabled: true });
    wrapper.unmount();
  });

  it("defaults to native image uploads without a public origin and reloads the mode", async () => {
    const settings: Partial<typeof baseSettingsResponse> = { ...baseSettingsResponse };
    delete settings.excel_bps_image_mode;
    delete settings.excel_bps_image_relay_enabled;
    getSettings.mockResolvedValueOnce(settings);
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    expect((wrapper.get('#excel-bps-image-enabled').element as HTMLInputElement).checked).toBe(true);
    expect((wrapper.get('#excel-bps-image-mode').element as HTMLSelectElement).value).toBe('native');
    expect(wrapper.find('#excel-bps-image-base-url').exists()).toBe(false);
    expect(wrapper.find('#excel-bps-image-max-images').exists()).toBe(true);
    expect(wrapper.find('#excel-bps-image-storage-mib').exists()).toBe(false);
    await submitTab(wrapper, "features");
    expect(updateSettings.mock.calls[0]?.[0]).toMatchObject({ excel_bps_image_mode: 'native', excel_bps_image_relay_enabled: true, excel_bps_image_base_url: '' });
    expect(showError).not.toHaveBeenCalled();
    wrapper.unmount();
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, excel_bps_image_mode: 'native', excel_bps_image_relay_enabled: true });
    const loaded = mountView();
    await flushPromises();
    expect((loaded.get('#excel-bps-image-mode').element as HTMLSelectElement).value).toBe('native');
    expect(loaded.find('#excel-bps-image-base-url').exists()).toBe(false);
    expect(loaded.find('#excel-bps-image-max-images').exists()).toBe(true);
    await loaded.get('#excel-bps-image-mode').setValue('relay');
    expect(loaded.find('#excel-bps-image-max-images').exists()).toBe(true);
    loaded.unmount();
  });

  it("preserves explicitly disabled BPS image support", async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, excel_bps_image_relay_enabled: false });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    expect((wrapper.get('#excel-bps-image-enabled').element as HTMLInputElement).checked).toBe(false);
    expect(wrapper.find('#excel-bps-image-mode').exists()).toBe(false);
    await submitTab(wrapper, "features");
    expect(updateSettings.mock.calls[0]?.[0]).toMatchObject({ excel_bps_image_relay_enabled: false });
    wrapper.unmount();
  });

  it("defaults the image policy off and saves auto compaction", async () => {
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await wrapper.get('#excel-bps-image-enabled').setValue(true);
    await wrapper.get('#excel-bps-image-mode').setValue('native');
    expect((wrapper.get('#bps-image-limit-policy').element as HTMLSelectElement).value).toBe('off');
    await wrapper.get('#bps-image-limit-policy').setValue('auto_compact');
    expect(wrapper.find('#bps-image-compact-reserve').exists()).toBe(false);
    await submitTab(wrapper, "features");
    expect(updateSettings.mock.calls[0]?.[0]).toMatchObject({ excel_bps_image_limit_policy: 'auto_compact', excel_bps_image_warning_remaining: 8, excel_bps_image_compact_reserve: 3 });
    expect(showError).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("validates warning margins and reloads the policy", async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, excel_bps_image_relay_enabled: true, excel_bps_image_mode: 'native', excel_bps_image_limit_policy: 'warn', excel_bps_image_warning_remaining: 8, excel_bps_image_compact_reserve: 3 });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    expect((wrapper.get('#bps-image-limit-policy').element as HTMLSelectElement).value).toBe('warn');
    for (const [selector, value, original] of [
      ['#bps-image-warning-remaining', '20', '8'],
      ['#bps-image-compact-reserve', '8', '3'],
      ['#bps-image-compact-reserve', '0', '3'],
      ['#bps-image-warning-remaining', '8.5', '8'],
    ]) {
      await wrapper.get(selector).setValue(value);
      await submitTab(wrapper, "features");
      expect(updateSettings).not.toHaveBeenCalled();
      expect(showError).toHaveBeenLastCalledWith('admin.settings.features.excelBpsImages.invalidLimits');
      await wrapper.get(selector).setValue(original);
    }
    await wrapper.get('#bps-image-warning-remaining').setValue('9');
    await wrapper.get('#bps-image-compact-reserve').setValue('4');
    await submitTab(wrapper, "features");
    expect(updateSettings.mock.calls[0]?.[0]).toMatchObject({ excel_bps_image_limit_policy: 'warn', excel_bps_image_warning_remaining: 9, excel_bps_image_compact_reserve: 4 });
    wrapper.unmount();
  });

  it("loads saved Excel BPS image settings and preserves the address when disabled", async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, excel_bps_image_mode: 'relay', excel_bps_image_relay_enabled: true, excel_bps_image_base_url: 'https://saved.example', excel_bps_image_body_limit_mib: 24, excel_bps_image_budget_mib: 896, excel_bps_image_max_requests: 40 });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    expect((wrapper.get('#excel-bps-image-base-url').element as HTMLInputElement).value).toBe('https://saved.example');
    expect((wrapper.get('#excel-bps-image-body-limit').element as HTMLInputElement).value).toBe('24');
    expect((wrapper.get('#excel-bps-image-budget').element as HTMLInputElement).value).toBe('896');
    expect((wrapper.get('#excel-bps-image-max-requests').element as HTMLInputElement).value).toBe('40');
    await wrapper.get('#excel-bps-image-enabled').setValue(false);
    await submitTab(wrapper, "features");
    expect(updateSettings.mock.calls[0]?.[0]).toMatchObject({ excel_bps_image_relay_enabled: false, excel_bps_image_base_url: 'https://saved.example', excel_bps_image_body_limit_mib: 24, excel_bps_image_budget_mib: 896, excel_bps_image_max_requests: 40 });
    wrapper.unmount();
  });

  it("rejects inconsistent image limits and preserves saved limits when disabling", async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, excel_bps_image_mode: 'relay', excel_bps_image_relay_enabled: true, excel_bps_image_base_url: 'https://images.example', excel_bps_image_max_images: 100, excel_bps_image_ttl_minutes: 60 });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    expect((wrapper.get('#excel-bps-image-max-images').element as HTMLInputElement).value).toBe('100');
    for (const [id, value, original] of [
      ['max-images', '0', '100'], ['max-images', String(excelBPSImageLimits.images + 1), '100'], ['ttl-minutes', String(excelBPSImageLimits.ttlMinutes + 1), '60'],
      ['max-total-mib', '1', '32'], ['storage-entries', '99', '512'], ['storage-mib', '1', '1024'],
    ]) {
      await wrapper.get(`#excel-bps-image-${id}`).setValue(value);
      await submitTab(wrapper, "features");
      expect(updateSettings).not.toHaveBeenCalled();
      expect(showError).toHaveBeenLastCalledWith('admin.settings.features.excelBpsImages.invalidLimits');
      await wrapper.get(`#excel-bps-image-${id}`).setValue(original);
    }
    await wrapper.get('#excel-bps-image-enabled').setValue(false);
    await submitTab(wrapper, "features");
    expect(updateSettings.mock.calls[0]?.[0]).toMatchObject({ excel_bps_image_relay_enabled: false, excel_bps_image_max_images: 100, excel_bps_image_ttl_minutes: 60 });
    wrapper.unmount();
  });

  it("rejects missing or unsafe Excel BPS image origins before saving", async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, excel_bps_image_mode: 'relay' });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await wrapper.get('#excel-bps-image-enabled').setValue(true);
    for (const value of ['', 'http://images.example', 'https://images.example/v1', 'https://user:secret@images.example', 'https://images.example?token=secret', 'https://images.example#']) {
      await wrapper.get('#excel-bps-image-base-url').setValue(value);
      await submitTab(wrapper, "features");
      expect(updateSettings).not.toHaveBeenCalled();
      expect(showError).toHaveBeenLastCalledWith('admin.settings.features.excelBpsImages.invalidBaseUrl');
    }
    wrapper.unmount();
  });

  it("rejects out-of-range image relay capacity before saving", async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, excel_bps_image_mode: 'relay' });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await wrapper.get('#excel-bps-image-enabled').setValue(true);
    await wrapper.get('#excel-bps-image-base-url').setValue('https://images.example');
    for (const [selector, value] of [
      ['#excel-bps-image-body-limit', String(excelBPSImageLimits.bodyMiB + 1)],
      ['#excel-bps-image-budget', '511'],
      ['#excel-bps-image-max-requests', '0'],
      ['#excel-bps-image-max-requests', String(excelBPSImageLimits.requests + 1)],
      ['#excel-bps-image-max-requests', '1.5'],
    ]) {
      const input = wrapper.get(selector);
      const original = (input.element as HTMLInputElement).value;
      await input.setValue(value);
      await submitTab(wrapper, "features");
      expect(updateSettings).not.toHaveBeenCalled();
      expect(showError).toHaveBeenLastCalledWith('admin.settings.features.excelBpsImages.invalidCapacity');
      await input.setValue(original);
    }
    await wrapper.get('#excel-bps-image-body-limit').setValue('128');
    await wrapper.get('#excel-bps-image-budget').setValue('512');
    await submitTab(wrapper, "features");
    expect(updateSettings).not.toHaveBeenCalled();
    expect(showError).toHaveBeenLastCalledWith('admin.settings.features.excelBpsImages.invalidCapacity');
    wrapper.unmount();
  });


  it("loads and saves uniform retail pricing without changing legacy settings", async () => {
    const initial = {
      ...baseSettingsResponse,
      payment_enabled: true,
      payment_balance_recharge_multiplier: 1.5,
      payment_recharge_fee_rate: 3,
      balance_retail_pricing_enabled: true,
      balance_retail_cost_rate: 4,
      balance_retail_fixed_cost_gbp: 0.25,
      balance_retail_quote_ttl_seconds: 900,
      balance_retail_fx_source: "manual",
      balance_retail_fx_usd_per_gbp: 1.34,
      balance_retail_fx_cny_per_gbp: 9.6,
      balance_retail_fx_asof: "2026-09-30T00:00:00Z",
      balance_retail_fx_max_age_hours: 120,
    };
    getSettings.mockResolvedValueOnce(initial);
    const edits = { balance_retail_fixed_cost_gbp: 0, balance_retail_quote_ttl_seconds: 600 };
    updateSettings.mockResolvedValueOnce({ ...initial, ...edits });
    getPaymentConfig.mockResolvedValueOnce({ data: { ...edits, balance_retail_fx_source: 'manual', recharge_fee_rate: 3 } });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "payment");
    expect((wrapper.get('#retail-fx-usd').element as HTMLInputElement).value).toBe('1.34');
    expect((wrapper.get('#retail-fx-cny').element as HTMLInputElement).value).toBe('9.6');
    expect(wrapper.text()).not.toContain('admin.settings.payment.balanceRechargeMultiplierHint');
    expect(wrapper.text()).not.toContain('admin.settings.payment.rechargeFeeRateHint');
    await wrapper.get('#retail-fixed-cost').setValue('0');
    await wrapper.get('#retail-quote-ttl').setValue('600');
    await submitTab(wrapper, "payment");
    expect(updateSettings.mock.calls[0]?.[0]).toEqual(edits);
    expect(wrapper.get<HTMLInputElement>('#retail-fx-usd').element.value).toBe('1.34');
    expect(wrapper.findComponent(PaymentProviderList).props('globalFeeRate')).toBe(3);
    expect(showSuccess).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it.each([false, true])('omits edited manual rates when switching to off or ECB (retail enabled: %s)', async enabled => {
    const initial = {
      ...baseSettingsResponse, payment_enabled: true,
      balance_retail_pricing_enabled: true, balance_retail_cost_rate: 2, balance_retail_fx_source: 'manual',
      balance_retail_fx_usd_per_gbp: 1.3, balance_retail_fx_cny_per_gbp: 9.6, balance_retail_fx_asof: '2026-09-30T00:00:00Z',
    };
    const change = enabled ? { balance_retail_fx_source: 'ecb' } : { balance_retail_pricing_enabled: false };
    getSettings.mockResolvedValueOnce(initial);
    updateSettings.mockResolvedValueOnce({ ...initial, ...change });
    getPaymentConfig.mockResolvedValueOnce({ data: { ...initial, ...change } });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, 'payment');
    await wrapper.get('#retail-fx-usd').setValue('1.5');
    if (enabled) await wrapper.get('#retail-fx-source').setValue('ecb');
    else await wrapper.get('[data-testid="balance-retail-settings"] input[type="checkbox"]').setValue(false);
    await submitTab(wrapper, 'payment');
    expect(updateSettings.mock.calls[0][0]).toEqual(change);
    expect(wrapper.find('#retail-fx-usd').exists()).toBe(false);
    expect(showSuccess).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it('keeps a retail edit pending until the server confirms the submitted value', async () => {
    const settings = { ...baseSettingsResponse, payment_enabled: true, balance_retail_pricing_enabled: true,
      balance_retail_quote_ttl_seconds: 900, balance_retail_fx_source: 'ecb' };
    getSettings.mockResolvedValueOnce(settings);
    updateSettings.mockResolvedValueOnce(settings);
    getPaymentConfig.mockResolvedValueOnce({ data: settings }).mockResolvedValueOnce({ data: { ...settings, balance_retail_quote_ttl_seconds: 600 } });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, 'payment');
    await wrapper.get('#retail-quote-ttl').setValue('600');
    await submitTab(wrapper, 'payment');
    expect(showError).toHaveBeenCalledWith('squarespaceProvider.retail.notConfirmed');
    expect(wrapper.get('[role="alert"]').text()).toContain('admin.settings.payment.notSaved');
    expect(showSuccess).not.toHaveBeenCalled();
    expect(wrapper.get<HTMLInputElement>('#retail-quote-ttl').element.value).toBe('600');
    await submitTab(wrapper, 'payment');
    expect(updateSettings.mock.calls[1][0]).toEqual({ balance_retail_quote_ttl_seconds: 600 });
    expect(showSuccess).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it('retries only missing retail changes after a partial payment save and adopts untouched prices', async () => {
    const initial = { ...baseSettingsResponse, catfk_enabled: false, balance_retail_pricing_enabled: true,
      balance_retail_fx_source: 'ecb', balance_retail_cost_rate: 2, balance_retail_fixed_cost_gbp: 0.25, balance_retail_quote_ttl_seconds: 900 }
    const partial = { ...initial, catfk_enabled: true, balance_retail_quote_ttl_seconds: 600, balance_retail_cost_rate: 3 }
    const later = { ...partial, balance_retail_quote_ttl_seconds: 660 }
    const saved = { ...later, balance_retail_fixed_cost_gbp: 0 }
    getSettings.mockResolvedValueOnce(initial).mockResolvedValueOnce(partial).mockResolvedValue(later)
    updateSettings.mockRejectedValueOnce({ status: 500 }).mockResolvedValue(saved)
    getPaymentConfig.mockResolvedValueOnce({ data: partial }).mockResolvedValueOnce({ data: later }).mockResolvedValue({ data: saved })
    const wrapper = mountView()
    await flushPromises()
    await openTab(wrapper, 'payment')
    await wrapper.get('[data-testid="catfk-enabled-toggle"]').setValue(true)
    await wrapper.get('#retail-quote-ttl').setValue('600')
    await wrapper.get('#retail-fixed-cost').setValue('0')
    await submitTab(wrapper, 'payment')
    expect(updateSettings.mock.calls[0][0]).toEqual({ catfk_enabled: true, balance_retail_quote_ttl_seconds: 600, balance_retail_fixed_cost_gbp: 0 })
    expect(showSuccess).not.toHaveBeenCalled()
    expect(wrapper.get<HTMLInputElement>('#retail-cost-rate').element.value).toBe('3')
    expect(wrapper.get<HTMLInputElement>('#retail-fixed-cost').element.value).toBe('0')
    // After the TTL was confirmed, another admin changed it again.
    await wrapper.get('[data-testid="recheck-payment"]').trigger('click')
    await flushPromises()
    expect(wrapper.get<HTMLInputElement>('#retail-quote-ttl').element.value).toBe('660')
    await submitTab(wrapper, 'payment')
    expect(updateSettings.mock.calls[1][0]).toEqual({ balance_retail_fixed_cost_gbp: 0 })
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false)
    expect(showSuccess).toHaveBeenCalledOnce()
  })

  it('requires the payment config switch to agree even without retail settings', async () => {
    const saved = { ...baseSettingsResponse, payment_enabled: false }
    getSettings.mockResolvedValueOnce(baseSettingsResponse).mockResolvedValue(saved)
    getPaymentConfig.mockResolvedValueOnce({ data: { enabled: true } })
      .mockResolvedValueOnce({ data: {} }).mockResolvedValueOnce({ data: { enabled: false } })
    settingsRoute.query = { tab: 'payment' }
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('[aria-label="admin.settings.payment.enabled"]').setValue(false)
    await submitTab(wrapper, 'payment')
    const check = async () => {
      expect(showSuccess).not.toHaveBeenCalled()
      expect(wrapper.get('[data-testid="settings-save-bar"] .btn-primary').attributes('disabled')).toBeDefined()
      await wrapper.get('[data-testid="recheck-payment"]').trigger('click')
      await flushPromises()
    }
    await check()
    await check()
    expect(showSuccess).toHaveBeenCalledOnce()
    expect(updateSettings.mock.calls).toEqual([[{ payment_enabled: false }]])
  })

  it('keeps the billing mode pair in Features across a payment retry', async () => {
    const initial = { ...baseSettingsResponse, subscription_enabled: false, catfk_enabled: false,
      balance_retail_pricing_enabled: true, balance_retail_fx_source: 'ecb', balance_retail_quote_ttl_seconds: 900 }
    const partial = { ...initial, catfk_enabled: true }
    getSettings.mockResolvedValueOnce(initial).mockResolvedValue(partial)
    updateSettings.mockRejectedValueOnce({ status: 500 }).mockImplementation(async patch => ({ ...partial, ...patch }))
    getPaymentConfig.mockResolvedValueOnce({ data: partial }).mockResolvedValueOnce({ data: { ...partial, balance_retail_quote_ttl_seconds: 600 } })
      .mockResolvedValueOnce({ data: { balance_disabled: false } }).mockResolvedValueOnce({ data: { balance_disabled: true } })
    settingsRoute.query = { tab: 'payment' }
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('[data-testid="catfk-enabled-toggle"]').setValue(true)
    await wrapper.get('#retail-quote-ttl').setValue('600')
    await submitTab(wrapper, 'payment')
    await openTab(wrapper, 'features')
    const mode = wrapper.get('[data-testid="settings-billing-mode-subscription_only"]')
    await mode.trigger('click')
    await submitTab(wrapper, 'payment')
    expect(updateSettings.mock.calls[1][0]).toEqual({ balance_retail_quote_ttl_seconds: 600 })
    expect(mode.attributes('aria-checked')).toBe('true')
    await submitTab(wrapper, 'features')
    expect(updateSettings.mock.calls[2][0]).toEqual({ payment_balance_disabled: true, subscription_enabled: true })
    expect(wrapper.get('[role="alert"]').text()).toContain('admin.settings.payment.unverified')
    getSettings.mockResolvedValueOnce({ ...partial, payment_balance_disabled: true, subscription_enabled: true })
    await wrapper.get('[data-testid="recheck-payment"]').trigger('click')
    await flushPromises()
    expect(updateSettings).toHaveBeenCalledTimes(3)
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false)
  })

  it('reads a cleared payment minimum as 1 while the maximum and daily limit stay unlimited', async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, payment_min_amount: 5, balance_retail_pricing_enabled: false })
    updateSettings.mockResolvedValueOnce({ ...baseSettingsResponse, payment_max_amount: 0, payment_daily_limit: 0, balance_retail_pricing_enabled: false })
    getPaymentConfig.mockResolvedValueOnce({ data: { min_amount: 1, max_amount: 0, daily_limit: 0, balance_retail_pricing_enabled: false } })
    settingsRoute.query = { tab: 'payment' }
    const wrapper = mountView()
    await flushPromises()
    const min = wrapper.get<HTMLInputElement>('#payment_min_amount')
    await min.setValue('')
    await wrapper.get('#payment_max_amount').setValue('0')
    await wrapper.get('#payment_daily_limit').setValue('')
    await submitTab(wrapper, 'payment')
    expect(updateSettings.mock.calls[0][0]).toEqual({ payment_min_amount: 0, payment_max_amount: 0, payment_daily_limit: 0 })
    expect(min.element.value).toBe('1')
    expect(min.attributes('placeholder')).toBe('1')
    expect(showSuccess).toHaveBeenCalledOnce()
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false)
  })

  it('rechecks both payment reads without replaying a write after a lost response', async () => {
    const initial = { ...baseSettingsResponse, balance_retail_pricing_enabled: true, balance_retail_fx_source: 'manual',
      balance_retail_fx_usd_per_gbp: 1.34, balance_retail_fx_cny_per_gbp: 9.6, balance_retail_fx_asof: '2026-09-30T00:00:00Z' }
    const saved = { ...initial, payment_help_text: 'Card only', balance_retail_fx_usd_per_gbp: 1.4 }
    getSettings.mockResolvedValueOnce(initial).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(saved)
    getPaymentConfig.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ data: { balance_retail_fx_usd_per_gbp: 1.34, help_text: 'Card only' } })
      .mockResolvedValue({ data: { balance_retail_fx_usd_per_gbp: 1.4, help_text: 'Card only' } })
    updateSettings.mockRejectedValueOnce({ status: 500 })
    const wrapper = mountView()
    await flushPromises()
    await openTab(wrapper, 'payment')
    await wrapper.get('#retail-fx-usd').setValue('1.4')
    await wrapper.get('.payment-help textarea').setValue('Card only')
    await submitTab(wrapper, 'payment')
    expect(wrapper.get('[role="alert"]').text()).toContain('admin.settings.payment.unverified')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(updateSettings).toHaveBeenCalledOnce()
    const check = async () => {
      await wrapper.get('[data-testid="recheck-payment"]').trigger('click')
      await flushPromises()
    }
    await check()
    expect(showSuccess).not.toHaveBeenCalled()
    expect(wrapper.get<HTMLInputElement>('#retail-fx-usd').element.value).toBe('1.4')
    await check()
    expect(updateSettings).toHaveBeenCalledOnce()
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false)
    expect(showSuccess).toHaveBeenCalledOnce()
  })

  it('keeps newer input and retries just the unconfirmed setting after retail is switched off', async () => {
    const initial = { ...baseSettingsResponse, balance_retail_pricing_enabled: true, balance_retail_fx_source: 'ecb' }
    const disabled = { ...initial, balance_retail_pricing_enabled: false }
    getSettings.mockResolvedValueOnce(initial).mockResolvedValue({ ...disabled, payment_help_text: 'First draft' })
    updateSettings.mockResolvedValueOnce({ balance_retail_pricing_enabled: false }).mockResolvedValue({ ...disabled, payment_help_text: 'Revised' })
    getPaymentConfig.mockResolvedValueOnce({ data: { balance_retail_pricing_enabled: false } })
      .mockResolvedValueOnce({ data: { balance_retail_pricing_enabled: false, help_text: 'First draft' } })
      .mockResolvedValue({ data: { help_text: 'Revised' } })
    const wrapper = mountView()
    await flushPromises()
    await openTab(wrapper, 'payment')
    await wrapper.get('[data-testid="balance-retail-settings"] input[type="checkbox"]').setValue(false)
    const help = wrapper.get<HTMLTextAreaElement>('.payment-help textarea')
    await help.setValue('First draft')
    await submitTab(wrapper, 'payment')
    expect(showSuccess).not.toHaveBeenCalled()
    expect(help.element.value).toBe('First draft')
    await help.setValue('Revised')
    await wrapper.get('[data-testid="recheck-payment"]').trigger('click')
    await flushPromises()
    expect(help.element.value).toBe('Revised')
    await submitTab(wrapper, 'payment')
    expect(updateSettings.mock.calls[1][0]).toEqual({ payment_help_text: 'Revised' })
    expect(wrapper.find('#retail-quote-ttl').exists()).toBe(false)
    expect(showSuccess).toHaveBeenCalledOnce()
  })

  it('discards only outstanding payment edits and keeps other tabs intact after a partial save', async () => {
    const initial = { ...baseSettingsResponse, catfk_enabled: false, balance_retail_pricing_enabled: true,
      balance_retail_fx_source: 'ecb', balance_retail_quote_ttl_seconds: 900 }
    getSettings.mockResolvedValueOnce(initial)
    updateSettings.mockResolvedValueOnce({ ...initial, catfk_enabled: true })
    getPaymentConfig.mockResolvedValueOnce({ data: initial })
    const wrapper = mountView()
    await flushPromises()
    const vm = wrapper.vm as any
    vm.form.smtp_password = 'other-draft'
    await openTab(wrapper, 'payment')
    const catfk = wrapper.get<HTMLInputElement>('[data-testid="catfk-enabled-toggle"]')
    await catfk.setValue(true)
    const ttl = wrapper.get<HTMLInputElement>('#retail-quote-ttl')
    await ttl.setValue('600')
    await submitTab(wrapper, 'payment')
    expect(wrapper.get('[role="alert"]').text()).toContain('admin.settings.payment.partial')
    await wrapper.get('[data-testid="settings-save-bar"] .btn-secondary').trigger('click')
    expect(catfk.element.checked).toBe(true)
    expect(ttl.element.value).toBe('900')
    expect(vm.form.smtp_password).toBe('other-draft')
    expect(wrapper.find('[data-testid="recheck-payment"]').exists()).toBe(false)
    expect(updateSettings).toHaveBeenCalledOnce()
  })

  it('does not replay a pending payment switch when saving an unrelated feature', async () => {
    const initial = { ...baseSettingsResponse, balance_retail_pricing_enabled: true, balance_retail_fx_source: 'ecb',
      balance_retail_quote_ttl_seconds: 900 }
    getSettings.mockResolvedValueOnce(initial).mockRejectedValueOnce(new Error('offline'))
    getPaymentConfig.mockRejectedValueOnce(new Error('offline'))
    updateSettings.mockRejectedValueOnce({ status: 500 })
    const wrapper = mountView()
    await flushPromises()
    await openTab(wrapper, 'payment')
    await wrapper.get('#retail-quote-ttl').setValue('600')
    const enabled = wrapper.get<HTMLInputElement>('[aria-label="admin.settings.payment.enabled"]')
    await enabled.setValue(false)
    await submitTab(wrapper, 'payment')
    await openTab(wrapper, 'features')
    await wrapper.get('[data-testid="protocol-feature-switches"] input').setValue(false)
    await submitTab(wrapper, 'features')
    expect(updateSettings.mock.calls[1][0]).not.toHaveProperty('payment_enabled')
    await openTab(wrapper, 'payment')
    expect(enabled.element.checked).toBe(false)
    expect(wrapper.get('[data-testid="recheck-payment"]').exists()).toBe(true)
    await wrapper.get('[data-testid="settings-save-bar"] .btn-secondary').trigger('click')
    expect(updateSettings).toHaveBeenCalledTimes(2)
    await openTab(wrapper, 'features')
    await wrapper.get('[data-testid="protocol-feature-switches"] input').setValue(true)
    await submitTab(wrapper, 'features')
    expect(updateSettings.mock.calls[2][0]).not.toHaveProperty('payment_enabled')
    await openTab(wrapper, 'payment')
    await wrapper.get('.payment-help textarea').setValue('Card only')
    getPaymentConfig.mockResolvedValueOnce({ data: { enabled: false, help_text: 'Card only', balance_retail_quote_ttl_seconds: 600 } })
    updateSettings.mockResolvedValueOnce({ ...initial, payment_enabled: false, payment_help_text: 'Card only', balance_retail_quote_ttl_seconds: 600 })
    await submitTab(wrapper, 'payment')
    expect(updateSettings.mock.calls[3][0]).toEqual({ payment_help_text: 'Card only' })
    expect(enabled.element.checked).toBe(false)
    await enabled.setValue(true)
    expect(wrapper.get<HTMLInputElement>('#retail-quote-ttl').element.value).toBe('600')
  })

  it("rejects invalid manual retail rates before saving any settings", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      payment_enabled: true,
      balance_retail_pricing_enabled: true,
      balance_retail_fx_source: "manual",
      balance_retail_fx_usd_per_gbp: 0,
      balance_retail_fx_cny_per_gbp: 9.6,
      balance_retail_fx_asof: "2026-09-30T00:00:00Z",
    });
    const wrapper = mountView();
    await flushPromises();
    await submitTab(wrapper, "payment");
    expect(updateSettings).not.toHaveBeenCalled();
    expect(showError).toHaveBeenLastCalledWith('squarespaceProvider.retail.validationFXRates');
    wrapper.unmount();
  });

  it('keeps absent timezone settings off and enables manual mode without opting into egress detection', async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      openai_request_timezone_enabled: undefined,
      openai_request_timezone_auto: undefined,
    });
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView();
    await flushPromises();
    const toggle = wrapper.get<HTMLInputElement>('#request-timezone-enabled');
    expect(toggle.element.checked).toBe(false);
    expect(wrapper.find('#request-timezone-mode').exists()).toBe(false);
    await submitTab(wrapper, "gateway");
    expect(updateSettings).toHaveBeenLastCalledWith(expect.objectContaining({
      openai_request_timezone_enabled: false,
      openai_request_timezone_auto: false,
    }));
    await toggle.setValue(true);
    expect(wrapper.get<HTMLSelectElement>('#request-timezone-mode').element.value).toBe('manual');
    await submitTab(wrapper, "gateway");
    expect(updateSettings).toHaveBeenLastCalledWith(expect.objectContaining({
      openai_request_timezone_enabled: true,
      openai_request_timezone_auto: false,
    }));
  });

  it.each([false, true])("loads and toggles request timezone binding from %s", async (enabled) => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, openai_request_timezone_enabled: enabled });
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView();
    await flushPromises();
    const toggle = wrapper.get<HTMLInputElement>("#request-timezone-enabled");
    expect(toggle.element.checked).toBe(enabled);
    await toggle.setValue(!enabled);
    await submitTab(wrapper, "gateway");
    expect(updateSettings.mock.calls[0]?.[0].openai_request_timezone_enabled).toBe(!enabled);
  });

  it.each([false, true])("loads and saves timezone source from %s", async (auto) => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, openai_request_timezone_enabled: true, openai_request_timezone_auto: auto });
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.get<HTMLSelectElement>('#request-timezone-mode').element.value).toBe(auto ? 'auto' : 'manual');
    await wrapper.get('#request-timezone-mode').setValue(auto ? 'manual' : 'auto');
    await submitTab(wrapper, "gateway");
    expect(updateSettings.mock.calls[0]?.[0].openai_request_timezone_auto).toBe(!auto);
    wrapper.unmount();
  });

  it("keeps harvest policy and exit settings in their dedicated pages", async () => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse,
      openai_codex_ticket_enabled: true,
      openai_codex_ticket_harvest_proxy_url: "ippool://active",
    });
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.find("#codex-ticket-enabled").exists()).toBe(false);
    expect(wrapper.find("#codex-ticket-harvest-proxy").exists()).toBe(false);
    expect(wrapper.find('[data-testid="codex-management-links"]').exists()).toBe(true);
    await submitTab(wrapper, "general");
    expect(Object.keys(updateSettings.mock.calls[0]?.[0] ?? {}).filter(key => key.startsWith('openai_codex_ticket_'))).toEqual([]);
    wrapper.unmount();
  });

  it("loads and saves sidebar and open button visibility independently for each custom menu", async () => {
    const menuItems = [
      { id: "docs", label: "Docs", url: "https://example.com/docs", icon_svg: "", visibility: "user", sort_order: 0, hide_in_sidebar: true },
      { id: "help", label: "Help", url: "https://example.com/help", icon_svg: "", visibility: "user", sort_order: 1, hide_open_button: true },
    ];
    getSettings.mockResolvedValue({ ...baseSettingsResponse, custom_menu_items: menuItems });
    const wrapper = mountView();
    await flushPromises();

    const toggles = wrapper.findAll<HTMLInputElement>('[data-testid="custom-menu-hide-open-button"]');
    expect(toggles.map(toggle => toggle.element.checked)).toEqual([false, true]);
    const visibility = wrapper.findAll<HTMLInputElement>('[data-testid="custom-menu-hide-in-sidebar"]')
    expect(visibility.map(toggle => toggle.element.checked)).toEqual([true, false])
    await visibility[0].setValue(false)
    await visibility[1].setValue(true)
    await toggles[0].setValue(true);
    await toggles[1].setValue(false);
    await submitTab(wrapper, "general");

    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      custom_menu_items: [
        { ...menuItems[0], hide_open_button: true, hide_in_sidebar: false },
        { ...menuItems[1], hide_open_button: false, hide_in_sidebar: true },
      ],
    }));
    expect(updateSettings.mock.calls[0][0]).not.toHaveProperty('sidebar_hidden_menu_items')
    expect(useAdminSettingsStore().customMenuItems.map(item => item.hide_in_sidebar)).toEqual([false, true])
    wrapper.unmount();
  });

  it("saves localized custom menu names with a legacy fallback", async () => {
    getSettings.mockResolvedValue({ ...baseSettingsResponse, custom_menu_items: [] });
    const wrapper = mountView();
    await flushPromises();

    await wrapper.get('[data-testid="custom-menu-add"]').trigger("click");
    await wrapper.get('[data-testid="custom-menu-label-zh"]').setValue("充值中心");
    await wrapper.get('[data-testid="custom-menu-label-en"]').setValue("Recharge Center");
    await submitTab(wrapper, "general");

    expect(updateSettings.mock.calls[0]?.[0].custom_menu_items).toEqual([
      expect.objectContaining({
        label: "充值中心",
        label_zh: "充值中心",
        label_en: "Recharge Center",
      }),
    ]);
    wrapper.unmount();
  });

  it("requires explicit Catfk opt-in on the payment tab even with an existing shop URL", async () => {
    const shopURL = "https://catfk.com/shop/store/category";
    getSettings.mockResolvedValue({ ...baseSettingsResponse, payment_enabled: false, catfk_shop_url: shopURL });
    const wrapper = mountView();
    await flushPromises();

    await openTab(wrapper, "payment");
    const toggle = wrapper.get('[data-testid="catfk-enabled-toggle"]');
    const badges = () => wrapper.findAllComponents(NewFeatureBadge)
      .filter(badge => badge.props('noticeId') === NEW_FEATURE_NOTICES.catfkRecharge)
      .flatMap(badge => badge.findAll('[data-testid="new-feature-badge"]'));
    expect(badges()).toHaveLength(2);
    await wrapper.get('#settings-section-payment-catfk + [data-testid="new-feature-badge"]').trigger('click');
    expect(badges()).toHaveLength(0);
    expect(toggle.isVisible()).toBe(true);
    expect((toggle.element as HTMLInputElement).checked).toBe(false);
    expect(wrapper.find("#catfk-shop-url").exists()).toBe(false);

    await toggle.setValue(true);
    const input = wrapper.get("#catfk-shop-url");
    expect((input.element as HTMLInputElement).value).toBe(shopURL);
    await input.setValue(" https://catfk.com/shop/new ");
    await wrapper.get("form").trigger("submit.prevent");
    await flushPromises();
    expect(updateSettings.mock.calls[0][0]).toEqual({ catfk_enabled: true, catfk_shop_url: "https://catfk.com/shop/new" });
    expect(getPaymentConfig).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("keeps the configured shop URL when disabling Catfk", async () => {
    const shopURL = "https://catfk.com/shop/store";
    getSettings.mockResolvedValue({ ...baseSettingsResponse, catfk_enabled: true, catfk_shop_url: shopURL });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "payment");
    expect(wrapper.get("#catfk-shop-url").isVisible()).toBe(true);
    await wrapper.get('[data-testid="catfk-enabled-toggle"]').setValue(false);
    await wrapper.get("form").trigger("submit.prevent");
    await flushPromises();
    expect(updateSettings.mock.calls[0][0]).toEqual({ catfk_enabled: false });
    await wrapper.get('[data-testid="catfk-enabled-toggle"]').setValue(true);
    expect(wrapper.get<HTMLInputElement>('#catfk-shop-url').element.value).toBe(shopURL);
    wrapper.unmount();
  });

  it("submits the compact home page toggle", async () => {
    const wrapper = mountView();
    await flushPromises();

    const toggle = wrapper.get('[data-testid="compact-home-toggle"]');
    expect((toggle.element as HTMLInputElement).checked).toBe(false);

    await toggle.setValue(true);
    await submitTab(wrapper, "general");

    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ compact_home_enabled: true }),
    );
  });

  it("starts with the OpenAI header timeout disabled and retains seconds for manual enabling", async () => {
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView();
    expect(getOpenAIResponseHeaderTimeoutSettings).not.toHaveBeenCalled();

    await flushPromises();
    await openTab(wrapper, "gateway");
    expect((wrapper.get('[data-testid="openai-header-timeout-enabled"]').element as HTMLInputElement).checked).toBe(false);
    expect(wrapper.find('[data-testid="openai-header-timeout-seconds"]').exists()).toBe(false);
    await wrapper.get('[data-testid="openai-header-timeout-save"]').trigger('click');
    await flushPromises();
    expect(updateOpenAIResponseHeaderTimeoutSettings).toHaveBeenLastCalledWith({ enabled: false, seconds: 20, image_group_ids: [], image_seconds: 180 });

    await wrapper.get('[data-testid="openai-header-timeout-enabled"]').setValue(true);
    expect((wrapper.get('[data-testid="openai-header-timeout-seconds"]').element as HTMLInputElement).value).toBe('20');
    await wrapper.get('[data-testid="openai-header-timeout-save"]').trigger('click');
    await flushPromises();
    expect(updateOpenAIResponseHeaderTimeoutSettings).toHaveBeenLastCalledWith({ enabled: true, seconds: 20, image_group_ids: [], image_seconds: 180 });
  });

  it("saves the image timeout groups with the OpenAI header timeout", async () => {
    getOpenAIResponseHeaderTimeoutSettings.mockResolvedValueOnce({ enabled: true, seconds: 60, image_group_ids: [7], image_seconds: 150 });
    getGroups.mockResolvedValue([
      { id: 7, name: "image-a", platform: "openai", status: "active", rate_multiplier: 1, subscription_type: "standard" },
      { id: 8, name: "image-b", platform: "openai", status: "active", rate_multiplier: 1, subscription_type: "standard" },
      { id: 9, name: "claude", platform: "anthropic", status: "active", rate_multiplier: 1, subscription_type: "standard" },
    ]);
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "gateway");
    const selector = wrapper.get('[data-testid="openai-image-header-timeout-groups"]');
    const checkboxes = selector.findAll('input[type="checkbox"]');
    expect(checkboxes).toHaveLength(2);
    expect((checkboxes[0].element as HTMLInputElement).checked).toBe(true);
    await checkboxes[1].setValue(true);
    expect((wrapper.get('[data-testid="openai-image-header-timeout-seconds"]').element as HTMLInputElement).value).toBe('150');
    await wrapper.get('[data-testid="openai-image-header-timeout-seconds"]').setValue('200');
    await wrapper.get('[data-testid="openai-header-timeout-save"]').trigger('click');
    await flushPromises();
    expect(updateOpenAIResponseHeaderTimeoutSettings).toHaveBeenLastCalledWith({ enabled: true, seconds: 60, image_group_ids: [7, 8], image_seconds: 200 });
  });

  it("loads, disables, enables and saves the OpenAI header timeout with server readback", async () => {
    getOpenAIResponseHeaderTimeoutSettings.mockResolvedValueOnce({ enabled: false, seconds: 45 });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "gateway");
    expect(wrapper.find('[data-testid="openai-header-timeout-seconds"]').exists()).toBe(false);
    await wrapper.get('[data-testid="openai-header-timeout-enabled"]').setValue(true);
    await wrapper.get('[data-testid="openai-header-timeout-seconds"]').setValue('60');
    updateOpenAIResponseHeaderTimeoutSettings.mockResolvedValueOnce({ enabled: true, seconds: 61 });
    await wrapper.get('[data-testid="openai-header-timeout-save"]').trigger('click');
    await flushPromises();
    expect(updateOpenAIResponseHeaderTimeoutSettings).toHaveBeenLastCalledWith({ enabled: true, seconds: 60, image_group_ids: [], image_seconds: 180 });
    expect((wrapper.get('[data-testid="openai-header-timeout-seconds"]').element as HTMLInputElement).value).toBe('61');
    expect(showSuccess).toHaveBeenCalledWith('admin.settings.openaiResponseHeaderTimeout.saved');
    await wrapper.get('[data-testid="openai-header-timeout-enabled"]').setValue(false);
    await wrapper.get('[data-testid="openai-header-timeout-save"]').trigger('click');
    await flushPromises();
    expect(updateOpenAIResponseHeaderTimeoutSettings).toHaveBeenLastCalledWith({ enabled: false, seconds: 61, image_group_ids: [], image_seconds: 180 });
  });

  it('loads WebSocket ingress lazily, discards drafts and saves all modes without other settings', async () => {
    const wrapper = mountView();
    await flushPromises();
    expect(getOpenAIWebSocketIngressSettings).not.toHaveBeenCalled();
    await openTab(wrapper, 'gateway');
    const modeButton = (mode: string) => wrapper.get(`[data-testid="openai-ws-ingress-mode-${mode}"]`);
    expect(modeButton('auto').attributes('aria-checked')).toBe('true');
    await modeButton('disabled').trigger('click');
    await wrapper.get('[data-testid="settings-save-bar"] .btn-secondary').trigger('click');
    expect(modeButton('auto').attributes('aria-checked')).toBe('true');
    expect(updateOpenAIWebSocketIngressSettings).not.toHaveBeenCalled();
    for (const mode of ['disabled', 'enabled', 'auto']) {
      await modeButton(mode).trigger('click');
      const selector = mode === 'enabled' ? '[data-testid="settings-save-bar"] .btn-primary' : '[data-testid="openai-ws-ingress-save"]';
      await wrapper.get(selector).trigger('click');
      await flushPromises();
      expect(updateOpenAIWebSocketIngressSettings).toHaveBeenLastCalledWith({ mode });
      expect(modeButton(mode).attributes('aria-checked')).toBe('true');
      expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false);
    }
    expect(updateOpenAIWebSocketIngressSettings).toHaveBeenCalledTimes(3);
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('acknowledges the main gateway edit without reporting a successful batch on an ingress mismatch', async () => {
    settingsRoute.hash = '#settings-section-openai-websocket-ingress';
    updateOpenAIWebSocketIngressSettings.mockResolvedValueOnce({ mode: 'auto', enabled: true });
    const wrapper = mountView(true);
    await flushPromises();
    expect(wrapper.get('#settings-section-openai-websocket-ingress').element.closest('details')?.open).toBe(true);
    await wrapper.get('[data-testid="openai-409-omit-encrypted-history-toggle"]').trigger('click');
    await wrapper.get('[data-testid="openai-ws-ingress-mode-disabled"]').trigger('click');
    await wrapper.get('[data-testid="settings-save-bar"] .btn-primary').trigger('click');
    await flushPromises();
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({ openai_409_omit_encrypted_history_enabled: true }));
    expect(updateOpenAIWebSocketIngressSettings).toHaveBeenCalledWith({ mode: 'disabled' });
    expect(showError).toHaveBeenCalledWith('admin.settings.openaiWebSocketIngress.mismatch');
    expect(showSuccess).not.toHaveBeenCalled();
    expect(wrapper.get('[data-testid="openai-ws-ingress-mode-auto"]').attributes('aria-checked')).toBe('true');
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false);
  });

  it("keeps the edited timeout after a save error and allows retry", async () => {
    getOpenAIResponseHeaderTimeoutSettings.mockResolvedValueOnce({ enabled: true, seconds: 20 });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "gateway");
    await wrapper.get('[data-testid="openai-header-timeout-seconds"]').setValue('42');
    updateOpenAIResponseHeaderTimeoutSettings.mockRejectedValueOnce(new Error('synthetic save failure'));
    await wrapper.get('[data-testid="openai-header-timeout-save"]').trigger('click');
    await flushPromises();
    expect(showError).toHaveBeenCalledWith('error');
    expect((wrapper.get('[data-testid="openai-header-timeout-seconds"]').element as HTMLInputElement).value).toBe('42');
    expect(wrapper.get('[data-testid="openai-header-timeout-save"]').attributes('disabled')).toBeUndefined();
    await wrapper.get('[data-testid="openai-header-timeout-save"]').trigger('click');
    await flushPromises();
    expect(updateOpenAIResponseHeaderTimeoutSettings).toHaveBeenLastCalledWith({ enabled: true, seconds: 42, image_group_ids: [], image_seconds: 180 });
  });

  it("requires a successful reload after a timeout settings load failure", async () => {
    getOpenAIResponseHeaderTimeoutSettings.mockRejectedValueOnce(new Error('synthetic load failure'));
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "gateway");
    const card = wrapper.get('#settings-section-openai-response-header-timeout').element.closest('.card')!;
    expect(card.textContent).toContain('admin.settings.openaiResponseHeaderTimeout.loadFailed');
    expect(wrapper.find('[data-testid="openai-header-timeout-save"]').exists()).toBe(false);
    const retry = card.querySelector('button')!;
    retry.click();
    await flushPromises();
    expect(getOpenAIResponseHeaderTimeoutSettings).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[data-testid="openai-header-timeout-save"]').exists()).toBe(true);
    expect(updateOpenAIResponseHeaderTimeoutSettings).not.toHaveBeenCalled();
  });

  it("keeps retired appearance links on the general tab without offering to save", async () => {
    settingsRoute.query = { tab: 'appearance' };
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.find('#settings-tab-appearance').exists()).toBe(false);
    expect(wrapper.get('#settings-tab-general').attributes('aria-selected')).toBe('true');
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false);
    const save = wrapper
      .findAll('button[type="submit"]')
      .find((node) => node.text().includes("admin.settings.saveSettings"));
    expect(save).toBeUndefined();
    wrapper.unmount();
  });

  it("renders panel rate limit card and saves settings", async () => {
    getPanelRateLimitSettings.mockClear();
    updatePanelRateLimitSettings.mockClear();
    getPanelRateLimitSettings.mockResolvedValue({
      enabled: true,
      user_rpm: 240,
      heavy_rpm: 60,
      exempt_admin: true,
      public_ip_rpm: 300,
    });
    updatePanelRateLimitSettings.mockImplementation(async (payload) => payload);

    settingsRoute.query = { tab: 'security' }
    const wrapper = mountView();
    await flushPromises();

    expect(getPanelRateLimitSettings).toHaveBeenCalled();
    expect(wrapper.text()).toContain("admin.settings.panelRateLimit.title");
    expect(wrapper.text()).toContain("admin.settings.panelRateLimit.proxySafeNote");

    const userRpmInput = wrapper.find('[data-testid="panel-rate-limit-user-rpm"]');
    expect(userRpmInput.exists()).toBe(true);
    await userRpmInput.setValue("120");

    await openTab(wrapper, "security");
    expect(wrapper.find('[data-testid="panel-rate-limit-save"]').exists()).toBe(false);
    await submitTab(wrapper, 'security');

    expect(updatePanelRateLimitSettings).toHaveBeenCalledWith({
      enabled: true,
      user_rpm: 120,
      heavy_rpm: 60,
      exempt_admin: true,
      public_ip_rpm: 300,
    });
    expect(showSuccess).toHaveBeenCalled();
  });

  it("loads and saves the registration IP limit independently of login protection", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      registration_ip_limit_enabled: false,
      login_rate_limit_enabled: true,
    });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");
    const toggle = wrapper.get('[data-testid="registration-ip-limit-toggle"]');
    expect((toggle.element as HTMLInputElement).checked).toBe(false);
    await toggle.setValue(true);
    await submitTab(wrapper, "security");
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ registration_ip_limit_enabled: true, login_rate_limit_enabled: true }),
    );
    await toggle.setValue(false);
    await submitTab(wrapper, "security");
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ registration_ip_limit_enabled: false, login_rate_limit_enabled: true }),
    );
  });

  it.each([undefined, false, true])("loads and saves the email alias block switch from %s", async (enabled) => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      registration_email_alias_block_enabled: enabled,
    });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");
    const toggle = wrapper.get<HTMLInputElement>('[data-testid="registration-email-alias-block-toggle"]');
    const initial = enabled ?? true;
    expect(toggle.element.checked).toBe(initial);
    await toggle.setValue(!initial);
    await submitTab(wrapper, "security");
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ registration_email_alias_block_enabled: !initial }),
    );
    await toggle.setValue(initial);
    await submitTab(wrapper, "security");
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ registration_email_alias_block_enabled: initial }),
    );
  });

  it("loads and saves the login rate limit switch in security settings", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      login_rate_limit_enabled: false,
    });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");

    const toggle = wrapper.get('[data-testid="login-rate-limit-toggle"]');
    expect((toggle.element as HTMLInputElement).checked).toBe(false);
    await toggle.setValue(true);
    await submitTab(wrapper, "security");
    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ login_rate_limit_enabled: true }),
    );

    await toggle.setValue(false);
    await submitTab(wrapper, "security");
    expect(updateSettings).toHaveBeenLastCalledWith(
      expect.objectContaining({ login_rate_limit_enabled: false }),
    );
  });

  it("preserves concurrent policy edits and rejects cooldowns longer than code validity", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      email_code_protection: { enabled: true, ip_max: 14, cooldown_seconds: 90 },
      email_code_protection_revision: "existing-version",
    });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");
    const input = wrapper.get('[data-testid="email-code-cooldown_seconds"]');
    expect(input.attributes("max")).toBe("900");
    await input.setValue("901");
    await wrapper.find("form").trigger("submit.prevent");
    await flushPromises();
    expect(updateSettings).not.toHaveBeenCalled();
    await input.setValue("180");
    updateSettings.mockRejectedValueOnce({ status: 409, reason: "EMAIL_CODE_PROTECTION_CHANGED" });
    await wrapper.find("form").trigger("submit.prevent");
    await flushPromises();
    expect(updateSettings.mock.calls[0]![0].email_code_protection).toEqual({ cooldown_seconds: 180 });
    expect(updateSettings.mock.calls[0]![0].email_code_protection_revision).toBe("existing-version");
    expect(showError).toHaveBeenLastCalledWith("admin.settings.emailCodeProtection.conflict");
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect((input.element as HTMLInputElement).value).toBe('180');
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(true);
  });

  it("saves email code protection only after editing and validates its limits", async () => {
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");
    const toggle = wrapper.get<HTMLInputElement>('[data-testid="email-code-protection-toggle"]');
    expect(toggle.element.checked).toBe(false);
    expect(wrapper.find('[data-testid="email-code-ip_max"]').exists()).toBe(false);
    const save = () => submitTab(wrapper, "security");
    await save();
    expect(updateSettings.mock.calls[0]![0]).not.toHaveProperty("email_code_protection");
    await toggle.setValue(true);
    const limit = wrapper.get<HTMLInputElement>('[data-testid="email-code-ip_max"]');
    expect(limit.element.value).toBe("20");
    await limit.setValue("0");
    await save();
    expect(showError).toHaveBeenCalled();
    expect(updateSettings).toHaveBeenCalledTimes(1);
    await limit.setValue("12");
    await save();
    expect(updateSettings.mock.calls[1]![0].email_code_protection).toEqual({ enabled: true, ip_max: 12 });
    expect(updateSettings.mock.calls[1]![0].email_code_protection_revision).toBe("0");
    await toggle.setValue(false);
    await save();
    expect(updateSettings.mock.calls[2]![0].email_code_protection).toEqual({ enabled: false });
    expect(zhSettings.settings.emailCodeProtection.title).toBe("邮件验证码滥用防护");
    expect(enSettings.settings.emailCodeProtection.title).toContain("Email verification");
  });

  it('merges a partial policy readback and uses its revision even when disabling with an invalid hidden limit', async () => {
    settingsRoute.hash = '#settings-section-email-code-protection';
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse,
      email_code_protection: { enabled: true, ip_max: 35, user_max: 19 }, email_code_protection_revision: 'v1',
    });
    updateSettings.mockResolvedValueOnce({ email_code_protection: { ip_max: 40 }, email_code_protection_revision: 'v2' });
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.get('#settings-section-email-code-protection').element.closest('details')?.open).toBe(true);
    const limit = (key: string) => wrapper.get<HTMLInputElement>(`[data-testid="email-code-${key}"]`);
    await limit('ip_max').setValue('41');
    await limit('email_max').setValue('6');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(limit('ip_max').element.value).toBe('40');
    expect(limit('user_max').element.value).toBe('19');
    expect(limit('email_max').element.value).toBe('6');
    await limit('ip_max').setValue('');
    await wrapper.get('[data-testid="email-code-protection-toggle"]').setValue(false);
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(updateSettings.mock.calls[1][0].email_code_protection).toEqual({ enabled: false });
    expect(updateSettings.mock.calls[1][0].email_code_protection_revision).toBe('v2');
    await wrapper.get('[data-testid="email-code-protection-toggle"]').setValue(true);
    expect(limit('ip_max').element.value).toBe('40');
  });

  it('keeps an explicit Turnstile exemption of zero and updates only locally edited security switches', async () => {
    settingsRoute.query = { tab: 'security' };
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, turnstile_enabled: true, totp_encryption_key_configured: true });
    const wrapper = mountView();
    await flushPromises();
    const threshold = wrapper.get<HTMLInputElement>('[data-testid="turnstile-login-exempt-threshold"]');
    expect(threshold.element.value).toBe('100');
    await threshold.setValue('0');
    await wrapper.get('[data-testid="totp-toggle"]').setValue(true);
    await openTab(wrapper, 'general');
    updateSettings.mockResolvedValueOnce({ totp_enabled: false, session_binding_enabled: true });
    await wrapper.get('[data-testid="compact-home-toggle"]').setValue(true);
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(updateSettings.mock.calls[0][0]).not.toHaveProperty('turnstile_login_exempt_threshold');
    await openTab(wrapper, 'security');
    expect(wrapper.get<HTMLInputElement>('[data-testid="session-binding-toggle"]').element.checked).toBe(true);
    expect(wrapper.get<HTMLInputElement>('[data-testid="totp-toggle"]').element.checked).toBe(true);
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    const payload = updateSettings.mock.calls[1][0];
    expect(payload).toMatchObject({ totp_enabled: true, turnstile_login_exempt_threshold: 0 });
    expect(payload).not.toHaveProperty('session_binding_enabled');
    expect(payload).not.toHaveProperty('email_code_protection_revision');
  });

  it("does not replay stale security switches when saving another tab", async () => {
    getSettings.mockResolvedValue({
      ...baseSettingsResponse,
      step_up_enabled: false,
      session_binding_enabled: false,
    });
    const wrapper = mountView();
    await flushPromises();

    const current = {
      ...baseSettingsResponse,
      totp_enabled: true,
      step_up_enabled: true,
      session_binding_enabled: true,
      passkey_enabled: false,
    };
    updateSettings.mockImplementation(async (payload) => ({ ...current, ...payload }));
    await wrapper.get('[data-testid="compact-home-toggle"]').setValue(true);
    await wrapper.get("form").trigger("submit.prevent");
    await flushPromises();

    await openTab(wrapper, "security");
    expect(wrapper.get<HTMLInputElement>('[data-testid="totp-toggle"]').element.checked).toBe(true);
    expect(wrapper.get<HTMLInputElement>('[data-testid="step-up-toggle"]').element.checked).toBe(true);
    await wrapper.get("#settings-tab-general").trigger("click");
    await wrapper.get('[data-testid="compact-home-toggle"]').setValue(false);
    await wrapper.get("form").trigger("submit.prevent");
    await flushPromises();

    expect(updateSettings.mock.calls.map(([payload]) => payload.compact_home_enabled)).toEqual([true, false]);
    for (const [payload] of updateSettings.mock.calls) {
      expect(payload).not.toHaveProperty("totp_enabled");
      expect(payload).not.toHaveProperty("step_up_enabled");
      expect(payload).not.toHaveProperty("passkey_enabled");
      expect(payload).not.toHaveProperty("session_binding_enabled");
    }
  });

  it("keeps an explicit step-up disable across verification without replaying TOTP", async () => {
    getSettings.mockResolvedValue({
      ...baseSettingsResponse,
      step_up_enabled: true,
      totp_enabled: true,
      totp_encryption_key_configured: true,
    });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");
    const totp = wrapper.get('[data-testid="totp-toggle"]');
    await totp.setValue(false);
    await totp.setValue(true);
    await wrapper.get('[data-testid="step-up-toggle"]').setValue(false);
    updateSettings.mockRejectedValueOnce({ reason: "STEP_UP_REQUIRED" });
    await wrapper.get("form").trigger("submit.prevent");
    await flushPromises();
    expect(updateSettings).toHaveBeenCalledTimes(1);
    const prompt = wrapper.findAllComponents(TotpStepUpDialog).map(dialog => dialog.props('controller'))
      .find(controller => controller.visible.value)!;
    expect(prompt.visible.value).toBe(true);
    prompt.onVerified();
    await flushPromises();

    expect(updateSettings).toHaveBeenCalledTimes(2);
    for (const [payload] of updateSettings.mock.calls) {
      expect(payload.step_up_enabled).toBe(false);
      expect(payload).not.toHaveProperty("totp_enabled");
    }
  });

  it("retries explicit TOTP edits after a failed save and clears them only on success", async () => {
    getSettings.mockResolvedValue({ ...baseSettingsResponse, totp_encryption_key_configured: true });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");
    await wrapper.get('[data-testid="totp-toggle"]').setValue(true);
    updateSettings.mockRejectedValueOnce(new Error("save failed"));
    await submitTab(wrapper, "security");
    await submitTab(wrapper, "security");
    await submitTab(wrapper, "security");
    expect(updateSettings.mock.calls.map(([payload]) => payload.totp_enabled)).toEqual([true, true, undefined]);
  });

  it("shows valid passkey RP configuration and persists the sign-in toggle", async () => {
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "security");

    const settings = wrapper.get('[data-testid="passkey-settings"]');
    const toggle = settings.get('[data-testid="passkey-toggle"]');
    expect(toggle.attributes("disabled")).toBeUndefined();
    expect(settings.text()).toContain("sub3.nebula-spaces.com");
    expect(settings.text()).toContain("https://sub3.nebula-spaces.com");
    expect(settings.text()).not.toContain("webauthn.enabled");

    await toggle.setValue(false);
    await submitTab(wrapper, "security");

    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ passkey_enabled: false }),
    );
  });

  it("人机验证切换到腾讯天御并保存四项配置", async () => {
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");

    const masterToggle = wrapper.get('[data-testid="captcha-enabled-toggle"]');
    await masterToggle.setValue(true);
    // 默认选中 Turnstile
    expect(wrapper.text()).toContain("admin.settings.turnstile.siteKey");

    await wrapper.get('[data-testid="captcha-provider-tencent"]').trigger("click");
    await flushPromises();

    const card = wrapper
      .findAll(".open-settings-section")
      .find((node) => node.text().includes("admin.settings.captcha.title"));
    expect(card).toBeDefined();
    expect(card!.text()).not.toContain("admin.settings.turnstile.siteKey");
    expect(card!.get('a[href="https://console.cloud.tencent.com/captcha"]').exists()).toBe(true);
    expect(card!.get('a[href="https://console.cloud.tencent.com/cam/capi"]').exists()).toBe(true);
    expect(
      card!.get('a[href="https://cloud.tencent.com/document/product/1110/36841"]').exists(),
    ).toBe(true);
    const inputs = card!.findAll("input").filter((input) => input.attributes("type") !== "checkbox");
    await inputs[0]!.setValue("123456789");
    await inputs[1]!.setValue("app-secret-value");
    await inputs[2]!.setValue("cloud-secret-id-value");
    await inputs[3]!.setValue("cloud-secret-key-value");

    await submitTab(wrapper, "security");

    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        turnstile_enabled: false,
        tencent_captcha_enabled: true,
        aliyun_captcha_enabled: false,
        tencent_captcha_app_id: "123456789",
        tencent_captcha_app_secret_key: "app-secret-value",
        tencent_captcha_cloud_secret_id: "cloud-secret-id-value",
        tencent_captcha_cloud_secret_key: "cloud-secret-key-value",
        tencent_captcha_region: "cn",
      }),
    );
  });

  it("腾讯天御切换到国际站后保存站点并更新控制台入口", async () => {
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");

    await wrapper.get('[data-testid="captcha-enabled-toggle"]').setValue(true);
    await wrapper.get('[data-testid="captcha-provider-tencent"]').trigger("click");
    await wrapper.get('[data-testid="tencent-captcha-region-intl"]').trigger("click");

    const card = wrapper
      .findAll(".open-settings-section")
      .find((node) => node.text().includes("admin.settings.captcha.title"));
    expect(card).toBeDefined();
    expect(card!.get('a[href="https://console.tencentcloud.com/captcha/graphical"]').exists()).toBe(
      true,
    );
    expect(card!.get('a[href="https://console.tencentcloud.com/cam/capi"]').exists()).toBe(true);

    await submitTab(wrapper, "security");

    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        tencent_captcha_enabled: true,
        tencent_captcha_region: "intl",
      }),
    );
  });

  it("人机验证切换到阿里云并保存配置", async () => {
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");

    const masterToggle = wrapper.get('[data-testid="captcha-enabled-toggle"]');
    await masterToggle.setValue(true);

    await wrapper.get('[data-testid="captcha-provider-aliyun"]').trigger("click");
    await flushPromises();

    const card = wrapper
      .findAll(".open-settings-section")
      .find((node) => node.text().includes("admin.settings.captcha.title"));
    expect(card).toBeDefined();
    expect(card!.text()).toContain("admin.settings.aliyunCaptcha.region");
    expect(card!.text()).not.toContain("admin.settings.turnstile.siteKey");
    const inputs = card!.findAll("input").filter((input) => input.attributes("type") !== "checkbox");
    await inputs[0]!.setValue("prefix-1");
    await inputs[1]!.setValue("scene-1");
    await inputs[2]!.setValue("ak-id");
    await inputs[3]!.setValue("ak-secret-value");

    await submitTab(wrapper, "security");

    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        turnstile_enabled: false,
        tencent_captcha_enabled: false,
        aliyun_captcha_enabled: true,
        aliyun_captcha_prefix: "prefix-1",
        aliyun_captcha_scene_id: "scene-1",
        aliyun_captcha_access_key_id: "ak-id",
        aliyun_captcha_access_key_secret: "ak-secret-value",
        aliyun_captcha_region: "cn",
      }),
    );
  });

  it("关闭人机验证总开关会同时关闭所有服务商", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      tencent_captcha_enabled: true,
      tencent_captcha_app_id: "123456789",
      tencent_captcha_app_secret_key_configured: true,
      tencent_captcha_cloud_secret_id_configured: true,
      tencent_captcha_cloud_secret_key_configured: true,
    });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");

    const masterToggle = wrapper.get('[data-testid="captcha-enabled-toggle"]');
    expect((masterToggle.element as HTMLInputElement).checked).toBe(true);
    // 加载后选中项跟随已启用的服务商
    expect(wrapper.text()).toContain("admin.settings.tencentCaptcha.appId");

    await masterToggle.setValue(false);
    await submitTab(wrapper, "security");

    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        turnstile_enabled: false,
        tencent_captcha_enabled: false,
        aliyun_captcha_enabled: false,
      }),
    );
  });

  it("disables passkey sign-in when the RP configuration is unavailable", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      passkey_enabled: false,
      passkey_configured: false,
      passkey_rp_id: "",
      passkey_rp_origins: [],
    });
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "security");

    const settings = wrapper.get('[data-testid="passkey-settings"]');
    expect(settings.get('[data-testid="passkey-toggle"]').attributes("disabled")).toBeDefined();
    const status = settings.get('[data-testid="passkey-config-status"]');
    expect(status.text()).toContain(
      "admin.settings.security.passkeyNotConfigured",
    );
    expect(status.text()).toContain("webauthn.enabled");
    expect(status.text()).toContain("webauthn.rp_id");
    expect(status.text()).toContain("webauthn.rp_origins");
    expect(status.text()).toContain("然后重启服务");
  });

  it("loads, edits, validates, and saves forwarded client-IP headers", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      api_key_acl_trust_forwarded_ip: false,
      forwarded_client_ip_headers: ["cf-connecting-ip", "X-Real-IP"],
    });
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "security");

    const card = wrapper
      .findAll(".open-settings-section")
      .find((node) => node.text().includes("admin.settings.apiKeyAcl.title"));
    expect(card).toBeDefined();
    const toggle = card!.get('input[type="checkbox"]');
    expect((toggle.element as HTMLInputElement).checked).toBe(false);
    expect(card!.find('[data-testid="forwarded-client-ip-headers-input"]').exists()).toBe(false);

    await toggle.setValue(true);
    expect(card!.findAll('[data-testid="forwarded-client-ip-header-tag"]')).toHaveLength(2);
    expect(card!.text()).toContain("Cf-Connecting-Ip");
    expect(card!.text()).toContain("X-Real-Ip");
    showError.mockClear();

    const input = card!.get('[data-testid="forwarded-client-ip-headers-input"]');
    await input.setValue("x-client-ip");
    await input.trigger("keydown", { key: "Enter" });
    await input.setValue("X-CLIENT-IP");
    await input.trigger("keydown", { key: "Enter" });
    await input.setValue("invalid header");
    await input.trigger("keydown", { key: "Enter" });
    expect(showError).toHaveBeenCalledTimes(1);
    expect(card!.findAll('[data-testid="forwarded-client-ip-header-tag"]')).toHaveLength(3);

    const realIpTag = card!
      .findAll('[data-testid="forwarded-client-ip-header-tag"]')
      .find((tag) => tag.text().includes("X-Real-Ip"));
    expect(realIpTag).toBeDefined();
    await realIpTag!.get("button").trigger("click");
    expect(card!.text()).not.toContain("X-Real-Ip");

    await toggle.setValue(false);
    expect(card!.find('[data-testid="forwarded-client-ip-headers-input"]').exists()).toBe(false);
    await toggle.setValue(true);
    expect(card!.text()).toContain("X-Client-Ip");

    await submitTab(wrapper, "security");

    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        api_key_acl_trust_forwarded_ip: true,
        forwarded_client_ip_headers: ["Cf-Connecting-Ip", "X-Client-Ip"],
      }),
    );
  });

  it("loads, edits, and saves recharge bonus tiers and the notice", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      payment_recharge_bonus_tiers: [
        { min_amount: 500, bonus_percent: 30 },
        { min_amount: 100, bonus_percent: 20 },
      ],
      payment_recharge_bonus_notice: "满 100 送 20%",
    });
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "payment");

    // 回填按阈值升序，并渲染区间预览（首段为「不赠送」）
    let rows = wrapper.findAll('[data-testid="recharge-bonus-tier-row"]');
    expect(rows).toHaveLength(2);
    const minValue = (row: (typeof rows)[number]) =>
      (row.get('[data-testid="recharge-bonus-tier-min-input"]').element as HTMLInputElement).value;
    expect(minValue(rows[0]!)).toBe("100");
    expect(minValue(rows[1]!)).toBe("500");
    expect(wrapper.get('[data-testid="recharge-bonus-tier-preview"]').text()).toContain(
      "admin.settings.payment.rechargeBonus.previewRangeNone",
    );

    await wrapper.get('[data-testid="recharge-bonus-tier-add"]').trigger("click");
    rows = wrapper.findAll('[data-testid="recharge-bonus-tier-row"]');
    expect(rows).toHaveLength(3);
    expect(rows[2]!.find('[data-testid="recharge-bonus-tier-incomplete"]').exists()).toBe(true);

    // 与已有档位重复的阈值行内报错，改成新阈值后消失
    await rows[2]!.get('[data-testid="recharge-bonus-tier-min-input"]').setValue("100");
    await rows[2]!.get('[data-testid="recharge-bonus-tier-percent-input"]').setValue("25");
    rows = wrapper.findAll('[data-testid="recharge-bonus-tier-row"]');
    expect(rows[2]!.find('[data-testid="recharge-bonus-tier-error"]').exists()).toBe(true);
    await rows[2]!.get('[data-testid="recharge-bonus-tier-min-input"]').setValue("1000");
    rows = wrapper.findAll('[data-testid="recharge-bonus-tier-row"]');
    expect(rows[2]!.find('[data-testid="recharge-bonus-tier-error"]').exists()).toBe(false);

    // 切到折扣模式：百分比 ≥ 100 行内报错，改回 < 100 后消失
    await wrapper.get('[data-testid="recharge-bonus-mode-discount"]').trigger("click");
    rows = wrapper.findAll('[data-testid="recharge-bonus-tier-row"]');
    await rows[2]!.get('[data-testid="recharge-bonus-tier-percent-input"]').setValue("100");
    rows = wrapper.findAll('[data-testid="recharge-bonus-tier-row"]');
    expect(rows[2]!.get('[data-testid="recharge-bonus-tier-error"]').text()).toContain("invalidDiscountPercent");
    await rows[2]!.get('[data-testid="recharge-bonus-tier-percent-input"]').setValue("25");
    rows = wrapper.findAll('[data-testid="recharge-bonus-tier-row"]');
    expect(rows[2]!.find('[data-testid="recharge-bonus-tier-error"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="recharge-bonus-tier-preview"]').text()).toContain(
      "admin.settings.payment.rechargeBonus.previewRangeDiscount",
    );

    const notice = wrapper.get('[data-testid="recharge-bonus-notice-input"]');
    expect((notice.element as HTMLTextAreaElement).value).toBe("满 100 送 20%");
    await notice.setValue("**新活动**");
    const tiers = [
      { min_amount: 100, bonus_percent: 20 },
      { min_amount: 500, bonus_percent: 30 },
      { min_amount: 1000, bonus_percent: 25 },
    ];
    getPaymentConfig.mockResolvedValueOnce({ data: {
      recharge_bonus_tiers: tiers, recharge_bonus_mode: 'discount', recharge_bonus_notice: '**新活动**',
    } });
    await submitTab(wrapper, "payment");
    expect(updateSettings.mock.calls[0][0]).toEqual({
      payment_recharge_bonus_tiers: tiers, payment_recharge_bonus_mode: 'discount', payment_recharge_bonus_notice: '**新活动**',
    });
    expect(showSuccess).toHaveBeenCalledOnce();
  });

  it("drops incomplete recharge bonus rows and submits an empty list when cleared", async () => {
    getPaymentConfig.mockResolvedValueOnce({ data: { recharge_bonus_tiers: null } });
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      payment_recharge_bonus_tiers: [{ min_amount: 100, bonus_percent: 20 }],
    });
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "payment");

    await wrapper.get('[data-testid="recharge-bonus-tier-remove"]').trigger("click");
    await wrapper.get('[data-testid="recharge-bonus-tier-add"]').trigger("click");
    expect(wrapper.findAll('[data-testid="recharge-bonus-tier-row"]')).toHaveLength(1);

    await submitTab(wrapper, "payment");

    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ payment_recharge_bonus_tiers: [] }),
    );
    expect(showSuccess).toHaveBeenCalledOnce();
  });

  it("links payment guidance to README sections instead of removed payment docs", async () => {
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "payment");

    const paymentLinks = wrapper
      .findAll("a")
      .filter((node) =>
        ["查看支付配置说明", "查看支持的支付方式"].includes(node.text()),
      );

    expect(paymentLinks).toHaveLength(2);
    expect(paymentLinks[0]?.attributes("href")).toBe(
      "https://github.com/Wei-Shaw/sub2api/blob/main/docs/PAYMENT_CN.md",
    );
    expect(paymentLinks[1]?.attributes("href")).toBe(
      "https://github.com/Wei-Shaw/sub2api/blob/main/docs/PAYMENT_CN.md#支持的支付方式",
    );
  });

  it("shows explicit payment sources without switching to a newly available provider", async () => {
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "payment");

    expect(wrapper.text()).toContain("支付来源");
    const alipaySource = wrapper.get('[data-testid="payment-visible-alipay-source"]');
    expect((alipaySource.element as HTMLSelectElement).value).toBe('official_alipay');
    expect(alipaySource.find('option[value="qufu_alipay"]').exists()).toBe(true);
    const wxpaySource = wrapper.get('[data-testid="payment-visible-wxpay-source"]');
    expect((wxpaySource.element as HTMLSelectElement).value).toBe('');
    expect(wxpaySource.find('option[value="qufu_wxpay"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="payment-visible-alipay-enabled"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="payment-visible-wxpay-enabled"]').exists()).toBe(false);
  });

  it("preserves normalized payment source settings when saving unrelated settings", async () => {
    getPaymentConfig.mockResolvedValueOnce({ data: { help_text: ' (edited)' } });
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "payment");
    await submitTab(wrapper, "payment");
    await flushPromises();

    expect(updateSettings).toHaveBeenCalledTimes(1);
    const payload = updateSettings.mock.calls[0]?.[0];
    expect(payload).toEqual({ payment_help_text: ' (edited)' });
    expect(wrapper.get<HTMLSelectElement>('#payment-visible-alipay-source').element.value).toBe('official_alipay');
    expect(wrapper.get<HTMLSelectElement>('#payment-visible-wxpay-source').element.value).toBe('');
    expect(showSuccess).toHaveBeenCalledOnce();
  });

  it("keeps the two recharge thresholds independent of the default fee and payment source", async () => {
    getPaymentConfig.mockResolvedValueOnce({ data: { usdt_recharge_fee_waiver_min: 0 } });
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse, payment_recharge_fee_rate: 2,
      payment_recharge_fee_waiver_min: 1000, payment_usdt_recharge_fee_waiver_min: 200,
    });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "payment");
    expect((wrapper.get('[data-testid="ordinary-waiver-min"]').element as HTMLInputElement).value).toBe('1000');
    await wrapper.get('[data-testid="usdt-waiver-min"]').setValue('0');
    await wrapper.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(updateSettings.mock.calls[0][0]).toEqual({ payment_usdt_recharge_fee_waiver_min: 0 });
    expect(wrapper.get<HTMLInputElement>('[data-testid="ordinary-waiver-min"]').element.value).toBe('1000');
    expect(wrapper.findComponent(PaymentProviderList).props('globalFeeRate')).toBe(2);
    expect(showSuccess).toHaveBeenCalledOnce();
  });

  it("saves Qufu only after an explicit source selection and retains the other method's source", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      payment_visible_method_alipay_source: 'official_alipay',
      payment_visible_method_wxpay_source: 'easypay_wxpay',
    });
    updateSettings.mockResolvedValueOnce({ payment_visible_method_alipay_source: 'qufu' });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "payment");
    await wrapper.get('[data-testid="payment-visible-alipay-source"]').setValue('qufu_alipay');
    await wrapper.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(updateSettings.mock.calls[0][0]).toEqual({ payment_visible_method_alipay_source: 'qufu_alipay' });
    expect(wrapper.get<HTMLSelectElement>('[data-testid="payment-visible-alipay-source"]').element.value).toBe('qufu_alipay');
    expect(wrapper.get<HTMLSelectElement>('[data-testid="payment-visible-wxpay-source"]').element.value).toBe('easypay_wxpay');
  });

  it.each(['qufu', 'easypay'])('allows enabling %s alongside an official provider without changing the chosen source', async (key) => {
    const official = {
      id: 71, provider_key: 'alipay', name: 'Official', config: {}, supported_types: ['alipay'],
      enabled: true, payment_mode: '', refund_enabled: false, allow_user_refund: false, limits: '', sort_order: 0,
    };
    const other = { ...official, id: 72, provider_key: key, name: key, supported_types: ['alipay', 'wxpay'], enabled: false };
    getProviders.mockResolvedValue({ data: [official, other] });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "payment");
    wrapper.findComponent(PaymentProviderList).vm.$emit('toggleField', other, 'enabled');
    await flushPromises();
    expect(updateProvider).toHaveBeenCalledWith(72, { enabled: true });
    expect((wrapper.get('[data-testid="payment-visible-alipay-source"]').element as HTMLSelectElement).value).toBe('official_alipay');
    expect(showError).not.toHaveBeenCalled();
  });


  it.each(['affiliate', 'affiliate-batch'])('keeps %s open while busy and closes with Escape after completion', async kind => {
    const { affiliatesAPI } = await import('@/api/admin/affiliates');
    const update = vi.mocked(affiliatesAPI.updateUserSettings).mockReset();
    const batch = vi.mocked(affiliatesAPI.batchSetRate).mockReset();
    let fail!: (error: Error) => void;
    const pending = new Promise<never>((_, reject) => { fail = reject; });
    if (kind === 'affiliate') update.mockReturnValueOnce(pending);
    else batch.mockReturnValueOnce(pending);
    settingsRoute.query = { tab: 'features' };
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, affiliate_enabled: true });
    affiliateListMock.mockResolvedValueOnce({
      items: [{ user_id: 7, email: 'seven@example.com', username: 'seven', aff_code: 'AUTO7', aff_code_custom: false, aff_rebate_rate_percent: 12 }],
      total: 1, pages: 1,
    });
    const wrapper = mountView(false, false, { teleport: false });
    const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
    const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    try {
      await vi.waitFor(() => expect(wrapper.find('[data-testid="affiliate-edit"]').exists()).toBe(true));
      if (kind === 'affiliate') {
        await wrapper.get('[data-testid="affiliate-edit"]').trigger('click');
      } else {
        await wrapper.get('[data-testid="affiliate-custom-users"] [data-test="select-row"]').setValue(true);
        await wrapper.get('[data-testid="affiliate-batch-rate"]').trigger('click');
      }
      expect(dialog()).not.toBeNull();
      const rate = dialog()!.querySelector<HTMLInputElement>('#affiliate-override-rate')!;
      rate.value = '0';
      rate.dispatchEvent(new Event('input', { bubbles: true }));
      await flushPromises();
      const save = dialog()!.querySelector<HTMLButtonElement>('.modal-footer .btn-primary')!;
      save.click();
      await flushPromises();
      if (kind === 'affiliate') expect(update).toHaveBeenCalledWith(7, { aff_rebate_rate_percent: 0 });
      else expect(batch).toHaveBeenCalledWith({ user_ids: [7], aff_rebate_rate_percent: 0 });
      expect(save.disabled).toBe(true);
      escape();
      await flushPromises();
      expect(dialog()).not.toBeNull();
      // A failed save releases the lock while retaining the draft for retry.
      fail(new Error('Save failed'));
      await flushPromises();
      expect(dialog()).not.toBeNull();
      expect(save.disabled).toBe(false);
      expect(rate.value).toBe('0');
      escape();
      await flushPromises();
      expect(dialog()).toBeNull();
      expect(updateSettings).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
    }
  });

  it('retains affiliate selections and original edit targets through shared column preferences', async () => {
    const { affiliatesAPI } = await import('@/api/admin/affiliates');
    const update = vi.mocked(affiliatesAPI.updateUserSettings).mockReset().mockResolvedValueOnce({ user_id: 1 });
    const key = 'admin-settings-affiliate-users';
    localStorage.removeItem(key);
    settingsRoute.query = { tab: 'features' };
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, affiliate_enabled: true });
    const rows = [1, 2].map(id => ({ user_id: id, email: `affiliate-${id}@example.com`, username: `user-${id}`, aff_code: `code-${id}`, aff_code_custom: true, aff_rebate_rate_percent: id === 1 ? 0 : null }));
    affiliateListMock.mockResolvedValueOnce({ items: rows, total: 2, pages: 1 });
    const wrapper = mountView();
    try {
      await vi.waitFor(() => expect(wrapper.find('[data-testid="affiliate-edit"]').exists()).toBe(true));
      const table = wrapper.findAllComponents(DataTable).find(item => item.props('columnOrderKey') === key)!;
      expect(table.props('rowKey')).toBe('user_id');
      expect(table.props('selectable')).toBe(true);
      // Seed an off-page key through the public table event, then select visible rows.
      table.vm.$emit('update:selectedKeys', [99]);
      await flushPromises();
      await table.get('[data-test="select-all"]').setValue(true);
      expect(table.props('selectedKeys')).toEqual([99, 1, 2]);
      const columns = table.getComponent(ColumnSettings);
      await columns.get('button[aria-haspopup="dialog"]').trigger('click');
      await columns.get('[data-column-key="aff_code"] + label input').setValue(false);
      await columns.get('button[aria-haspopup="dialog"]').trigger('click');
      expect(JSON.parse(localStorage.getItem(key)!).primary.aff_code).toBe(false);
      await table.get('[data-test="toggle-details"]').trigger('click');
      expect(table.text()).toContain('code-1');
      expect(table.text()).toContain('0%');
      await table.get('[data-testid="affiliate-edit"]').trigger('click');
      expect(wrapper.get<HTMLInputElement>('#affiliate-edit-user').element.value).toBe(rows[0].email);
      expect(wrapper.get<HTMLInputElement>('#affiliate-override-rate').element.value).toBe('0');
      expect(table.props('selectedKeys')).toEqual([99, 1, 2]);
      await wrapper.get('#affiliate-code').setValue(' abc_1 ');
      await wrapper.get('#affiliate-override-rate').setValue('');
      await wrapper.get('[role="dialog"] .modal-footer .btn-primary').trigger('click');
      await flushPromises();
      expect(update).toHaveBeenCalledWith(1, { aff_code: 'ABC_1', clear_rebate_rate: true });
      expect(table.props('selectedKeys')).toEqual([]);
      expect(updateSettings).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
      localStorage.removeItem(key);
    }
  });

  it('appends affiliate custom users and resets the query without changing settings', async () => {
    settingsRoute.query = { tab: 'features' };
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, affiliate_enabled: true });
    const entry = (id: number) => ({ user_id: id, email: `affiliate-${id}@example.com`, username: `user-${id}`, aff_code: `code-${id}`, aff_code_custom: true });
    affiliateListMock.mockResolvedValueOnce({ items: [entry(1)], total: 2, pages: 2 });
    const wrapper = mountView();
    await vi.waitFor(() => expect(wrapper.find('[data-testid="affiliate-custom-users"] .infinite-list-action').exists()).toBe(true));
    const panel = wrapper.get('[data-testid="affiliate-custom-users"]');
    const table = wrapper.findAllComponents(DataTable).find(item => item.props('columnOrderKey') === 'admin-settings-affiliate-users')!;
    expect(table.props('data')).toEqual([entry(1)]);
    affiliateListMock.mockResolvedValueOnce({ items: [entry(2)], total: 2, pages: 2 });
    await panel.get('.infinite-list-action').trigger('click');
    await flushPromises();
    expect(table.props('data')).toEqual([entry(1), entry(2)]);
    expect(affiliateListMock).toHaveBeenLastCalledWith({ page: 2, page_size: 50, search: '' }, { signal: expect.any(AbortSignal) });
    await table.get('[data-test="select-row"]').setValue(true);
    expect(table.props('selectedKeys')).toEqual([1]);
    affiliateListMock.mockResolvedValueOnce({ items: [entry(2)], total: 1, pages: 1 });
    const search = panel.get('[data-field-role="filter"] input');
    await search.setValue('affiliate-2');
    await search.trigger('keydown', { key: 'Enter' });
    await flushPromises();
    expect(table.props('data')).toEqual([entry(2)]);
    expect(table.props('selectedKeys')).toEqual([]);
    expect(affiliateListMock).toHaveBeenLastCalledWith({ page: 1, page_size: 50, search: 'affiliate-2' }, { signal: expect.any(AbortSignal) });
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('locks affiliate reset and suppresses stale completion after changing tabs', async () => {
    const { affiliatesAPI } = await import('@/api/admin/affiliates');
    let finish!: () => void;
    const clear = vi.mocked(affiliatesAPI.clearUserSettings).mockReset().mockImplementationOnce(id =>
      new Promise(resolve => { finish = () => resolve({ user_id: id }); }),
    );
    settingsRoute.query = { tab: 'features' };
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, affiliate_enabled: true });
    affiliateListMock.mockResolvedValueOnce({
      items: [{ user_id: 7, email: 'seven@example.com', username: 'seven', aff_code: 'SEVEN', aff_code_custom: true }],
      total: 1, pages: 1,
    });
    const wrapper = mountView(false, false, { ConfirmDialog: false });
    await vi.waitFor(() => expect(wrapper.find('[data-testid="affiliate-reset"]').exists()).toBe(true));
    await wrapper.get('[data-testid="affiliate-reset"]').trigger('click');
    const dialog = '[role="dialog"][aria-modal="true"]';
    const confirm = wrapper.get<HTMLButtonElement>(`${dialog} .btn-danger`);
    confirm.element.click();
    confirm.element.click();
    await flushPromises();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledWith(7);
    expect(wrapper.get<HTMLButtonElement>(`${dialog} .btn-danger`).element.disabled).toBe(true);
    showError.mockClear();
    showSuccess.mockClear();
    await wrapper.get('#settings-tab-security').trigger('click');
    await flushPromises();
    expect(wrapper.get('#settings-tab-security').attributes('aria-selected')).toBe('true');
    expect(wrapper.find(dialog).exists()).toBe(false);
    finish();
    await flushPromises();
    expect(showError).not.toHaveBeenCalled();
    expect(showSuccess).not.toHaveBeenCalled();
    expect(affiliateListMock).toHaveBeenCalledTimes(1);
    expect(wrapper.find(dialog).exists()).toBe(false);
  });

  it("submits the admin recharge affiliate rebate setting", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      affiliate_enabled: true,
      affiliate_admin_recharge_enabled: true,
    });

    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();

    await flushPromises();
    await submitTab(wrapper, "features");

    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        affiliate_admin_recharge_enabled: true,
      }),
    );
  });

  it("submits the affiliate signup bonus independently of the default balance", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      affiliate_enabled: true,
      affiliate_signup_bonus: 5,
      default_balance: 2,
    });

    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await submitTab(wrapper, "features");

    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ affiliate_signup_bonus: 5 }),
    );
    expect(updateSettings.mock.calls.at(-1)?.[0]).not.toHaveProperty("default_balance");
  });

  it("round-trips first-recharge gift settings independently of signup gifts and regular rebates", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse, affiliate_enabled: true,
      affiliate_signup_bonus: 5, affiliate_rebate_rate: 10,
      affiliate_first_recharge_bonus: 5, affiliate_first_recharge_min_amount: 10,
    });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    expect((wrapper.find('#affiliate-first-recharge-bonus').element as HTMLInputElement).value).toBe('5');
    expect((wrapper.find('#affiliate-first-recharge-min-amount').element as HTMLInputElement).value).toBe('10');
    await wrapper.find('#affiliate-first-recharge-bonus').setValue('7.25');
    await wrapper.find('#affiliate-first-recharge-min-amount').setValue('12.50');
    updateSettings.mockResolvedValueOnce({
      ...baseSettingsResponse, affiliate_enabled: true,
      affiliate_signup_bonus: 5, affiliate_rebate_rate: 10,
      affiliate_first_recharge_bonus: 7.25, affiliate_first_recharge_min_amount: 12.5,
    });
    await submitTab(wrapper, "features");
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      affiliate_first_recharge_bonus: 7.25, affiliate_first_recharge_min_amount: 12.5,
      affiliate_signup_bonus: 5, affiliate_rebate_rate: 10,
    }));
    expect((wrapper.find('#affiliate-first-recharge-bonus').element as HTMLInputElement).value).toBe('7.25');
    expect((wrapper.find('#affiliate-first-recharge-min-amount').element as HTMLInputElement).value).toBe('12.5');
  });

  it.each(['affiliate-first-recharge-bonus', 'affiliate-first-recharge-min-amount'])("rejects a negative %s without saving", async (id) => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse, affiliate_enabled: true,
      affiliate_first_recharge_bonus: 5, affiliate_first_recharge_min_amount: 10,
    });
    settingsRoute.query = { tab: 'features' }
    const wrapper = mountView();
    await flushPromises();
    await wrapper.find(`#${id}`).setValue('-1');
    await submitTab(wrapper, "features");
    expect(updateSettings).not.toHaveBeenCalled();
    expect(showError).toHaveBeenCalledWith('admin.settings.features.affiliate.firstRechargeAmountInvalid');
  });

  it.each([
    ["Anthropic cache TTL injection", "enable_anthropic_cache_ttl_1h_injection", true],
    ["message cache_control rewrite", "rewrite_message_cache_control", true],
    ["Antigravity user agent version", "antigravity_user_agent_version", "1.23.2"],
  ])("submits the %s gateway setting", async (_setting, key, value) => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, [key]: value });
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView();

    await flushPromises();
    await submitTab(wrapper, "gateway");

    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({ [key]: value }));
  });

  it("submits Claude OAuth system prompt injection gateway settings", async () => {
    const blocks = `[{"type":"text","text":"custom block","cache_control":true}]`;
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      enable_claude_oauth_system_prompt_injection: false,
      claude_oauth_system_prompt_blocks: blocks,
    });

    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView();

    await flushPromises();
    await submitTab(wrapper, "gateway");

    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        enable_claude_oauth_system_prompt_injection: false,
      }),
    );
    const payload = updateSettings.mock.calls[0][0] as {
      claude_oauth_system_prompt_blocks: string;
    };
    expect(JSON.parse(payload.claude_oauth_system_prompt_blocks)).toEqual([
      {
        enabled: true,
        type: "text",
        text: "custom block",
        cache_control: {
          type: "ephemeral",
          ttl: "5m",
        },
      },
    ]);
  });

  it('only disables payment instances after saving the type and retries only the failed instance', async () => {
    settingsRoute.query = { tab: 'payment' }
    getSettings.mockResolvedValue({ ...baseSettingsResponse, payment_enabled_types: ['bepusdt'] })
    getPaymentConfig.mockResolvedValueOnce({ data: { enabled_payment_types: ['bepusdt'] } })
      .mockResolvedValueOnce({ data: { enabled_payment_types: null } })
    getProviders.mockResolvedValueOnce({ data: [1, 2].map(id => ({ id, name: `instance-${id}`, enabled: true, provider_key: 'bepusdt' })) })
    updateProvider.mockReset().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({})
    const wrapper = mountView()
    await flushPromises()
    const toggle = wrapper.get('[data-testid="bepusdt-payment-type"]')
    const save = async () => {
      await wrapper.get('[data-testid="settings-save-bar"] .btn-primary').trigger('click')
      await flushPromises()
    }
    await toggle.trigger('click')
    expect(wrapper.get('[role="status"][class*="orange-deep"]').text()).toContain('instance-1')
    await wrapper.get('[data-testid="settings-save-bar"] .btn-secondary').trigger('click')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(updateProvider).not.toHaveBeenCalled()
    await toggle.trigger('click')
    updateSettings.mockRejectedValueOnce(new Error('offline'))
    await save()
    expect(updateProvider).not.toHaveBeenCalled()
    await save()
    expect(updateProvider.mock.calls.map(([id]) => id)).toEqual([1, 2])
    await save()
    expect(updateProvider.mock.calls.map(([id]) => id)).toEqual([1, 2, 2])
    expect(updateSettings).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="settings-save-bar"]').exists()).toBe(false)
  })

  it("updates provider enablement immediately and reloads providers", async () => {
    const provider = {
      id: 7,
      provider_key: "alipay",
      name: "Official Alipay",
      config: {},
      supported_types: ["alipay"],
      enabled: false,
      payment_mode: "",
      refund_enabled: false,
      allow_user_refund: false,
      limits: "",
      sort_order: 0,
    };
    getProviders.mockReset();
    getProviders
      .mockResolvedValueOnce({ data: [provider] })
      .mockResolvedValueOnce({ data: [{ ...provider, enabled: true }] });
    updateProvider.mockResolvedValue({ data: { ...provider, enabled: true } });

    const PaymentProviderListStub = defineComponent({
      emits: ["toggleField"],
      setup(_, { emit }) {
        return () =>
          h(
            "button",
            {
              class: "provider-toggle-stub",
              onClick: () => emit("toggleField", provider, "enabled"),
            },
            "toggle provider",
          );
      },
    });

    const wrapper = mountView(false, false, { PaymentProviderList: PaymentProviderListStub });

    await flushPromises();
    await openTab(wrapper, "payment");
    await wrapper.get(".provider-toggle-stub").trigger("click");
    await flushPromises();

    expect(updateProvider).toHaveBeenCalledWith(7, { enabled: true });
    expect(getProviders).toHaveBeenCalledTimes(2);
  });

  it("summarizes target and other-model actions, then switches to all models", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      openai_fast_policy_settings: {
        rules: [
          {
            service_tier: "all",
            action: "filter",
            scope: "all",
            model_whitelist: ["gpt-5.6-sol"],
            fallback_action: "pass",
          },
        ],
      },
    });
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "gateway");

    const summary = wrapper.get('[data-testid="openai-fast-policy-summary-0"]');
    expect(summary.text()).toContain("目标模型");
    expect(summary.text()).toContain("过滤");
    expect(summary.text()).toContain("其他模型");
    expect(summary.text()).toContain("透传");

    await wrapper
      .get(
        '[role="group"][aria-labelledby="openai-fast-policy-models-label-0"] input[type="text"]',
      )
      .setValue("");
    expect(summary.text()).toContain("全部模型");
    expect(summary.text()).toContain("过滤");
    expect(summary.text()).not.toContain("其他模型");
    expect(summary.text()).not.toContain("透传");
  });

  it("loads and saves upstream billing probe settings from the gateway tab", async () => {
    getUpstreamBillingProbeSettings.mockResolvedValueOnce({
      enabled: false,
      interval_minutes: 45,
    });

    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "gateway");

    await wrapper.get('[data-task="probes"] > summary').trigger('click');
    const card = wrapper.get('[data-testid="upstream-billing-probe-settings"]');
    expect(card.isVisible()).toBe(true);
    expect(card.text()).toContain("上游倍率自动探测");
    expect(card.get('[data-testid="upstream-balance-recovery-hint"]').text()).toContain("人工关闭调度保持关闭");
    expect(
      (card.get('[data-testid="upstream-billing-probe-enabled"]').element as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(card.find('[data-testid="upstream-billing-probe-interval"]').exists()).toBe(false);

    await card.get('[data-testid="upstream-billing-probe-enabled"]').setValue(true);
    await card.get('[data-testid="upstream-billing-probe-interval"]').setValue(60);
    await submitTab(wrapper, 'gateway');

    expect(updateUpstreamBillingProbeSettings).toHaveBeenCalledWith({
      enabled: true,
      interval_minutes: 60,
    });
    expect(showSuccess).toHaveBeenCalledWith("上游倍率自动探测设置已保存");
  });

  it("loads and saves configurable Grok cross-client model mapping", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      grok_default_text_model: "grok-4.1-fast",
      grok_cross_client_model_map_enabled: true,
    });
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "gateway");

    const modelInput = wrapper.get('[data-testid="grok-default-text-model"]');
    const mappingToggle = wrapper.get(
      '[data-testid="grok-cross-client-model-map-toggle"]',
    );
    expect((modelInput.element as HTMLInputElement).value).toBe("grok-4.1-fast");
    expect((mappingToggle.element as HTMLInputElement).checked).toBe(true);

    await modelInput.setValue("grok-custom-text");
    await mappingToggle.setValue(false);
    await submitTab(wrapper, "gateway");

    const payload = updateSettings.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(payload.grok_default_text_model).toBe("grok-custom-text");
    expect(payload.grok_cross_client_model_map_enabled).toBe(false);
  });

  it.each([
    ["Grok video source URL", "grok-video-source-url-toggle",
      { grok_video_source_url_enabled: true }, { grok_video_source_url_enabled: false }],
    ["409 encrypted history omission", "openai-409-omit-encrypted-history-toggle",
      { openai_409_omit_encrypted_history_enabled: true }, { openai_409_omit_encrypted_history_enabled: false }],
    ["400 encrypted history omission", "openai-400-omit-encrypted-history-toggle",
      { openai_400_omit_encrypted_history_enabled: true, openai_409_omit_encrypted_history_enabled: false },
      { openai_400_omit_encrypted_history_enabled: false, openai_409_omit_encrypted_history_enabled: false }],
  ])("loads and saves the %s switch", async (_setting, testid, loaded, saved) => {
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, ...loaded });
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "gateway");

    const toggle = wrapper.get(`[data-testid="${testid}"]`);
    expect((toggle.element as HTMLInputElement).checked).toBe(true);

    await toggle.setValue(false);
    await submitTab(wrapper, "gateway");

    expect(updateSettings.mock.calls.at(-1)?.[0]).toMatchObject(saved);
  });

  it("defaults same-user continuation off and saves only an explicit opt-in with 409 recovery", async () => {
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "gateway");
    const toggle = wrapper.get<HTMLInputElement>('[data-testid="openai-same-user-continuation-toggle"]');
    expect(toggle.element.checked).toBe(false);
    expect(toggle.element.disabled).toBe(true);
    await wrapper.get('[data-testid="openai-409-omit-encrypted-history-toggle"]').setValue(true);
    expect(toggle.element.disabled).toBe(false);
    expect(toggle.element.checked).toBe(false);
    await toggle.setValue(true);
    await wrapper.find("form").trigger("submit.prevent");
    await flushPromises();
    expect(updateSettings.mock.calls.at(-1)?.[0]).toMatchObject({
      openai_same_user_continuation_enabled: true,
      openai_409_omit_encrypted_history_enabled: true,
    });
  });

  it("loads same-user continuation and allows disabling it independently", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      openai_409_omit_encrypted_history_enabled: true,
      openai_same_user_continuation_enabled: true,
    });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "gateway");
    const toggle = wrapper.get<HTMLInputElement>('[data-testid="openai-same-user-continuation-toggle"]');
    expect(toggle.element.checked).toBe(true);
    await toggle.setValue(false);
    await wrapper.find("form").trigger("submit.prevent");
    await flushPromises();
    expect(updateSettings.mock.calls.at(-1)?.[0]).toMatchObject({
      openai_same_user_continuation_enabled: false,
      openai_409_omit_encrypted_history_enabled: true,
    });
  });

  it("loads and saves the OpenAI Responses first-token metric mode", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      openai_ttft_mode: "visible",
    });
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "gateway");

    const modeSelect = wrapper.get('[data-testid="openai-ttft-mode"]');
    expect((modeSelect.element as HTMLSelectElement).value).toBe("visible");

    await modeSelect.setValue("semantic");
    await submitTab(wrapper, "gateway");

    const payload = updateSettings.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(payload.openai_ttft_mode).toBe("semantic");
  });

  it("loads fail-safe-off Ollama Cloud usage refresh settings and saves an explicit opt-in", async () => {
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "gateway");

    await wrapper.get('[data-task="probes"] > summary').trigger('click');
    const card = wrapper.get('[data-testid="ollama-cloud-usage-global-settings"]');
    expect(card.isVisible()).toBe(true);
    expect(
      (card.get('[data-testid="ollama-cloud-usage-global-enabled"]').element as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(card.find('[data-testid="ollama-cloud-usage-global-interval"]').exists()).toBe(false);

    await card.get('[data-testid="ollama-cloud-usage-global-enabled"]').setValue(true);
    await card.get('[data-testid="ollama-cloud-usage-global-debounce"]').setValue(3);
    await card.get('[data-testid="ollama-cloud-usage-global-interval"]').setValue(90);
    await submitTab(wrapper, 'gateway');

    expect(updateOllamaCloudUsageSettings).toHaveBeenCalledWith({
      enabled: true,
      interval_minutes: 90,
      debounce_minutes: 3,
    });
  });

  it('omits unloaded scheduling defaults but accepts an explicit zero rate', async () => {
    const settings: Partial<typeof baseSettingsResponse> = { ...baseSettingsResponse }
    delete settings.openai_oauth_scheduling_rate_multiplier
    delete settings.openai_advanced_scheduler_enabled
    delete settings.openai_advanced_scheduler_weight_load
    getSettings.mockResolvedValueOnce(settings)
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('[data-testid="openai-low-rate-priority-toggle"]').setValue(true)
    await submitTab(wrapper, 'gateway')
    const submitted = updateSettings.mock.calls[0][0]
    expect(submitted.openai_low_upstream_rate_priority_enabled).toBe(true)
    expect(submitted).not.toHaveProperty('openai_oauth_scheduling_rate_multiplier')
    expect(submitted).not.toHaveProperty('openai_advanced_scheduler_enabled')
    expect(submitted).not.toHaveProperty('openai_advanced_scheduler_weight_load')
    expect(submitted).not.toHaveProperty('account_scheduling_thresholds')
    await wrapper.get('[data-testid="openai-oauth-scheduling-rate-multiplier"]').setValue('0')
    await submitTab(wrapper, 'gateway')
    expect(updateSettings.mock.calls[1][0].openai_oauth_scheduling_rate_multiplier).toBe(0)
  })

  it.each([false, true])("clears the OAuth rate without losing zero (weighted=%s)", async (weighted) => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      openai_low_upstream_rate_priority_enabled: !weighted,
      openai_advanced_scheduler_enabled: weighted,
      openai_oauth_scheduling_rate_multiplier: 0.7,
    });
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView();
    await flushPromises();
    const input = wrapper.get('[data-testid="openai-oauth-scheduling-rate-multiplier"]');
    expect(input.attributes("required")).toBeUndefined();
    await input.setValue("");
    await submitTab(wrapper, "gateway");
    expect(updateSettings).toHaveBeenLastCalledWith(expect.objectContaining({
      openai_oauth_scheduling_rate_multiplier: null,
    }));
    await input.setValue("0");
    await submitTab(wrapper, "gateway");
    expect(updateSettings).toHaveBeenLastCalledWith(expect.objectContaining({
      openai_oauth_scheduling_rate_multiplier: 0,
    }));
    updateSettings.mockClear();
    await input.setValue("-1");
    await submitTab(wrapper, "gateway");
    expect(updateSettings).not.toHaveBeenCalled();
    expect(showError).toHaveBeenCalledWith("OAuth 调度参考倍率必须是非负数字，或留空以使用账号倍率。");
  });

  it("loads and preserves an explicitly cleared OAuth rate", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      openai_advanced_scheduler_enabled: true,
      openai_oauth_scheduling_rate_multiplier: null,
    });
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView();
    await flushPromises();
    const input = wrapper.get<HTMLInputElement>('[data-testid="openai-oauth-scheduling-rate-multiplier"]');
    expect(input.element.value).toBe("");
    await submitTab(wrapper, "gateway");
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      openai_oauth_scheduling_rate_multiplier: null,
    }));
  });

  it("places and explains rate controls for both scheduling modes", async () => {
    settingsRoute.query = { tab: 'gateway' }
    const wrapper = mountView();

    await flushPromises();
    expect(
      wrapper.find('[data-testid="openai-oauth-scheduling-rate-multiplier"]').exists(),
    ).toBe(false);

    const lowRateToggle = wrapper.get('[data-testid="openai-low-rate-priority-toggle"]');
    await lowRateToggle.setValue(true);
    const priorityModeText = wrapper.text();
    expect(priorityModeText).toContain(
      "OAuth 账号按此参考倍率参与低倍率优先排序；留空时使用各自的账号倍率。",
    );

    const oauthRateInput = wrapper.get(
      '[data-testid="openai-oauth-scheduling-rate-multiplier"]',
    );
    await oauthRateInput.setValue("0.05");
    await submitTab(wrapper, "gateway");

    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        openai_low_upstream_rate_priority_enabled: true,
        openai_oauth_scheduling_rate_multiplier: 0.05,
      }),
    );

    await wrapper
      .get('[data-testid="openai-advanced-scheduler-toggle"]')
      .setValue(true);
    expect(
      wrapper.find('[data-testid="openai-low-rate-priority-toggle"]').exists(),
    ).toBe(false);
    expect(
      wrapper.find('[data-testid="openai-oauth-scheduling-rate-multiplier"]').exists(),
    ).toBe(true);
    const weightedModeText = wrapper.text();
    expect(weightedModeText).toContain(
      "计算“计费倍率”得分时，OAuth 账号使用此参考倍率；留空时使用各自的账号倍率。",
    );
    expect(weightedModeText).not.toContain(
      "OAuth 账号按此参考倍率参与低倍率优先排序；",
    );
    expect(weightedModeText).toContain("计费倍率");
  });

  it("uses saved global fees for providers until settings are successfully saved", async () => {
    getPaymentConfig.mockResolvedValueOnce({ data: { recharge_fee_rate: 5 } });
    getSettings.mockResolvedValue({ ...baseSettingsResponse, payment_recharge_fee_rate: 2.5 });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "payment");
    expect(wrapper.findComponent(PaymentProviderDialog).props("globalFeeRate")).toBe(2.5);
    expect(wrapper.findComponent(PaymentProviderList).props("globalFeeRate")).toBe(2.5);
    await wrapper.get('[data-testid="payment-global-fee-rate"]').setValue("5");
    expect(wrapper.findComponent(PaymentProviderDialog).props("globalFeeRate")).toBe(2.5);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({ payment_recharge_fee_rate: 5 }));
    expect(wrapper.findComponent(PaymentProviderDialog).props("globalFeeRate")).toBe(5);
    expect(wrapper.findComponent(PaymentProviderList).props("globalFeeRate")).toBe(5);
  });

  it("normalizes null supported_types from API so provider card stays visible", async () => {
    // Backend returns null for supported_types when the list is empty
    // (Go nil slice → JSON null). Without normalization, ProviderCard's
    // isSelected() throws TypeError on null.includes(), causing the card
    // to vanish from the list.
    const providerWithNullTypes = {
      id: 42,
      provider_key: "easypay",
      name: "EasyPay",
      config: {},
      supported_types: null as unknown as string[],
      enabled: true,
      payment_mode: "",
      refund_enabled: false,
      allow_user_refund: false,
      limits: "",
      sort_order: 0,
    };
    getProviders.mockReset();
    getProviders.mockResolvedValue({ data: [providerWithNullTypes] });

    let receivedProviders: Array<Record<string, unknown>> = [];
    const PaymentProviderListCapture = defineComponent({
      props: {
        providers: {
          type: Array,
          default: () => [],
        },
      },
      setup(props) {
        return () => {
          receivedProviders = props.providers as Array<Record<string, unknown>>;
          return h("div", { class: "provider-list-capture" });
        };
      },
    });

    const wrapper = mountView(false, false, { PaymentProviderList: PaymentProviderListCapture });

    await flushPromises();
    await openTab(wrapper, "payment");

    // The provider should still be in the list
    expect(receivedProviders.length).toBe(1);
    // supported_types should be normalized to an empty array, not null
    expect(Array.isArray(receivedProviders[0].supported_types)).toBe(true);
    expect(receivedProviders[0].supported_types).toEqual([]);
  });
});

describe("admin SettingsView wechat connect controls", () => {
  beforeEach(() => resetSettingsMocks({ payment_visible_method_wxpay_source: "official_wxpay" }));

  it("loads and echoes WeChat Connect fields from the backend payload", async () => {
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "security");

    expect(
      (
        wrapper.get('[data-testid="wechat-connect-mp-app-id"]')
          .element as HTMLInputElement
      ).value,
    ).toBe("wx-app-id-123");
    expect(
      (
        wrapper.get('[data-testid="wechat-connect-open-enabled"]')
          .element as HTMLInputElement
      ).checked,
    ).toBe(false);
    expect(
      (
        wrapper.get('[data-testid="wechat-connect-mp-enabled"]')
          .element as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(wrapper.find('[data-testid="wechat-connect-scopes"]').exists()).toBe(
      false,
    );
    expect(
      wrapper
        .get('[data-testid="wechat-connect-mp-app-secret"]')
        .attributes("placeholder"),
    ).toContain("密钥已配置");
    expect(
      (
        wrapper.get('[data-testid="wechat-connect-frontend-redirect-url"]')
          .element as HTMLInputElement
      ).value,
    ).toBe("/auth/wechat/callback");
  });

  it("renders Hong Kong email OAuth settings and preserves the GitHub setup link", async () => {
    localeRef.value = "zh-Hant-HK";
    getSettings.mockResolvedValueOnce({ ...baseSettingsResponse, github_oauth_enabled: true });
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "security");
    expect(wrapper.get("#settings-section-email-oauth").text()).toBe("電郵快捷登入");
    expect(wrapper.text()).toContain("開啟 GitHub 或 Google 電郵授權登入後");
    expect(wrapper.text()).toContain("Homepage URL 填站點域名");
    expect(wrapper.text()).not.toContain("邮箱快捷登录");
    expect(wrapper.text()).not.toContain("开通引导");
    const link = wrapper.get('[data-testid="github-oauth-apps-guide-link"]');
    expect(link.attributes("href")).toBe("https://github.com/settings/developers");
    expect(link.text()).toContain("OAuth Apps");
    expect(link.attributes("target")).toBe("_blank");
    expect(link.attributes("rel")).toContain("noopener");
  });

  it("saves WeChat Connect fields using the backend contract and clears the secret after save", async () => {
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "security");

    await wrapper
      .get('[data-testid="wechat-connect-mp-app-id"]')
      .setValue("wx-app-id-updated");
    await wrapper
      .get('[data-testid="wechat-connect-mp-app-secret"]')
      .setValue("new-secret");
    await wrapper
      .get('[data-testid="wechat-connect-open-enabled"]')
      .setValue(true);
    await wrapper
      .get('[data-testid="wechat-connect-mp-enabled"]')
      .setValue(true);
    await wrapper
      .get('[data-testid="wechat-connect-redirect-url"]')
      .setValue("https://admin.example.com/api/v1/auth/oauth/wechat/callback");
    await wrapper
      .get('[data-testid="wechat-connect-frontend-redirect-url"]')
      .setValue("/auth/wechat/callback");
    await submitTab(wrapper, "security");

    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        wechat_connect_enabled: true,
        wechat_connect_app_id: "wx-app-id-updated",
        wechat_connect_open_enabled: true,
        wechat_connect_mp_enabled: true,
        wechat_connect_mp_app_id: "wx-app-id-updated",
        wechat_connect_mp_app_secret: "new-secret",
        wechat_connect_redirect_url:
          "https://admin.example.com/api/v1/auth/oauth/wechat/callback",
        wechat_connect_frontend_redirect_url: "/auth/wechat/callback",
      }),
    );
    expect(
      (
        wrapper.get('[data-testid="wechat-connect-mp-app-secret"]')
          .element as HTMLInputElement
      ).value,
    ).toBe("");
    expect(
      wrapper
        .get('[data-testid="wechat-connect-mp-app-secret"]')
        .attributes("placeholder"),
    ).toContain("密钥已配置");
  });

  it("collapses auth source defaults until the source is enabled", async () => {
    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "users");

    expect(
      (
        wrapper.get('[data-testid="auth-source-email-enabled"]')
          .element as HTMLInputElement
      ).checked,
    ).toBe(false);
    expect(
      wrapper.find('[data-testid="auth-source-email-panel"]').exists(),
    ).toBe(false);
    expect(wrapper.text()).not.toContain("注册即授权");

    await wrapper
      .get('[data-testid="auth-source-email-enabled"]')
      .setValue(true);

    expect(
      wrapper.find('[data-testid="auth-source-email-panel"]').exists(),
    ).toBe(true);
    expect(wrapper.text()).toContain("首次绑定时授权");
  });

  it("preserves optional OIDC compatibility flags instead of forcing them on save", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      oidc_connect_enabled: true,
      oidc_connect_use_pkce: false,
      oidc_connect_validate_id_token: false,
    });

    const wrapper = mountView();

    await flushPromises();
    await openTab(wrapper, "security");
    await submitTab(wrapper, "security");

    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        oidc_connect_use_pkce: false,
        oidc_connect_validate_id_token: false,
      }),
    );
  });
});

describe("admin SettingsView platform quota matrix", () => {
  beforeEach(() => resetSettingsMocks());

  it('keeps unloaded quotas and provider defaults out of an explicit signup change', async () => {
    const settings: Partial<typeof baseSettingsResponse> = { ...baseSettingsResponse }
    delete settings.default_platform_quotas
    getSettings.mockResolvedValueOnce({ ...settings, auth_source_default_email_balance: 0 })
    settingsRoute.query = { tab: 'users' }
    const wrapper = mountView()
    await flushPromises()
    const signup = wrapper.get('[data-testid="auth-source-email-enabled"]')
    await signup.setValue(true)
    await submitTab(wrapper, 'users')
    const submitted = updateSettings.mock.calls[0][0]
    expect(submitted).toMatchObject({ default_balance: 0, auth_source_default_email_balance: 0, auth_source_default_email_grant_on_signup: true })
    expect(submitted).not.toHaveProperty('default_platform_quotas')
    expect(submitted).not.toHaveProperty('force_email_on_third_party_signup')
    expect(submitted).not.toHaveProperty('auth_source_default_email_platform_quotas')
    expect(submitted).not.toHaveProperty('auth_source_default_google_concurrency')
    await signup.setValue(false)
    await submitTab(wrapper, 'users')
    expect(updateSettings.mock.calls[1][0].auth_source_default_email_grant_on_signup).toBe(false)
  })

  it('labels each quota input with its platform and the matching visible period', async () => {
    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "users");
    const tables = wrapper.findAll('.platform-quota-table');
    expect(tables.length).toBeGreaterThan(0);
    for (const platform of ["anthropic", "openai", "gemini", "antigravity", "typesafe"]) {
      expect(tables[0]!.text()).toContain(platform);
    }
    for (const table of tables) {
      const rows = table.findAll('tbody tr');
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        const platform = row.get('th[scope="row"]').attributes('id');
        const fields = row.findAll('td');
        expect(fields).toHaveLength(3);
        for (const field of fields) {
          const [platformId, periodId] = field.get('input').attributes('aria-labelledby').split(' ');
          expect(platformId).toBe(platform);
          expect(table.get(`thead [id="${periodId}"]`).text()).toBe(field.get('.quota-period').text());
        }
      }
    }
  });

  it("预置 ollama_cloud/kimi 等新平台默认配额后不做修改直接保存，payload 仍包含（整体替换不丢行）", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      default_platform_quotas: {
        anthropic:   { daily: 5, weekly: null, monthly: null },
        ollama_cloud: { daily: 3, weekly: 30, monthly: 300 },
        kimi:         { daily: 1, weekly: null, monthly: null },
        zhipu:        { daily: null, weekly: 2, monthly: null },
        deepseek:     { daily: null, weekly: null, monthly: 4 },
        minimax:      { daily: 0.5, weekly: null, monthly: null },
        opencode_go:  { daily: 0.6, weekly: 6, monthly: 60 },
      },
    });

    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "users");

    await submitTab(wrapper, "users");

    const payload = updateSettings.mock.calls.at(-1)![0] as Record<string, unknown>;
    const quotas = payload["default_platform_quotas"] as Record<string, Record<string, unknown>>;

    // 整体替换语义下，这些平台配额行必须原样出现在提交 payload 中
    expect(quotas["ollama_cloud"]).toEqual({ daily: 3, weekly: 30, monthly: 300 });
    expect(quotas["kimi"]).toEqual({ daily: 1, weekly: null, monthly: null });
    expect(quotas["zhipu"]).toEqual({ daily: null, weekly: 2, monthly: null });
    expect(quotas["deepseek"]).toEqual({ daily: null, weekly: null, monthly: 4 });
    expect(quotas["minimax"]).toEqual({ daily: 0.5, weekly: null, monthly: null });
    expect(quotas["opencode_go"]).toEqual({ daily: 0.6, weekly: 6, monthly: 60 });
    // 已知平台不受影响
    expect(quotas["anthropic"]).toEqual({ daily: 5, weekly: null, monthly: null });
  });

  it("提交嵌套 default_platform_quotas：含全平台，保留已加载数值，缺失平台补全为 null", async () => {
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      default_platform_quotas: {
        anthropic: { daily: 5, weekly: null, monthly: null },
        openai:    { daily: null, weekly: 12.5, monthly: null },
        // gemini / antigravity 缺失 → 应被归一化为全 null
      },
    });

    const wrapper = mountView();
    await flushPromises();
    await submitTab(wrapper, "users");

    const payload = updateSettings.mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(payload).toHaveProperty("default_platform_quotas");
    const quotas = payload["default_platform_quotas"] as Record<string, Record<string, unknown>>;

    for (const platform of ["anthropic", "openai", "gemini", "antigravity", "grok", "typesafe"]) {
      for (const period of ["daily", "weekly", "monthly"]) {
        expect(quotas).toHaveProperty([platform, period]);
      }
    }
    expect(quotas["anthropic"]?.["daily"]).toBe(5);
    expect(quotas["openai"]?.["weekly"]).toBe(12.5);
    // 缺失平台应补全为 null
    expect(quotas["gemini"]).toEqual({ daily: null, weekly: null, monthly: null });
    expect(quotas["antigravity"]).toEqual({ daily: null, weekly: null, monthly: null });
    expect(quotas["typesafe"]).toEqual({ daily: null, weekly: null, monthly: null });

    // 不应存在旧扁平字段
    expect(payload).not.toHaveProperty("default_platform_quota_anthropic_daily");
    expect(payload).not.toHaveProperty("default_platform_quota_openai_weekly");
  });

  it("空输入（v-model.number 产出 \"\"）在提交时清洗为 null 而非空字符串", async () => {
    // 模拟后端返回带有 anthropic daily 值的配额
    getSettings.mockResolvedValueOnce({
      ...baseSettingsResponse,
      default_platform_quotas: {
        anthropic: { daily: 10, weekly: null, monthly: null },
        openai:    { daily: null, weekly: null, monthly: null },
        gemini:    { daily: null, weekly: null, monthly: null },
        antigravity: { daily: null, weekly: null, monthly: null },
      },
    });

    const wrapper = mountView();
    await flushPromises();
    await openTab(wrapper, "users");

    // 找到 anthropic daily 输入框并清空（模拟用户删除值）
    const inputs = wrapper.findAll('input[type="number"]');
    const anthropicDailyInput = inputs.find((i) => {
      const parent = i.element.closest("tr");
      return parent?.textContent?.includes("anthropic");
    });

    // 设置为空字符串，模拟 v-model.number 在清空时产出 ""
    await anthropicDailyInput!.setValue("");

    await submitTab(wrapper, "users");

    const payload = updateSettings.mock.calls.at(-1)![0] as Record<string, unknown>;
    const quotas = payload["default_platform_quotas"] as Record<string, Record<string, unknown>>;
    // 不管输入是什么，提交值应为 null（而非 "" 或 NaN）
    expect(quotas["anthropic"]?.["daily"]).toBe(null);
  });
});

describe('settings direct confirmation lifecycle', () => {
  it('locks provider deletion and suppresses stale completion after changing tabs', async () => {
    settingsRoute.query = { tab: 'payment' }
    const wrapper = mountView()
    await flushPromises()
    let finish!: () => void
    const pending = vi.fn(() => new Promise<void>(resolve => { finish = resolve }))
    deleteProvider.mockReset().mockImplementation(pending)
    const target = { id: 7, name: 'test' }
    wrapper.getComponent(PaymentProviderList).vm.$emit('delete', target)
    target.id = 8
    await flushPromises()
    const dialog = wrapper.findAllComponents({ name: 'ConfirmDialog' }).find(item => item.props('show'))!
    dialog.vm.$emit('confirm')
    dialog.vm.$emit('confirm')
    expect(pending).toHaveBeenCalledTimes(1)
    expect(deleteProvider).toHaveBeenCalledWith(7)
    showError.mockClear(); showSuccess.mockClear()
    await openTab(wrapper, "security")
    finish()
    await flushPromises()
    expect(showError).not.toHaveBeenCalled()
    expect(showSuccess).not.toHaveBeenCalled()
    expect(dialog.props('show')).toBe(false)
  })
})
