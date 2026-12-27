import type { SearchNavItem } from '@/utils/featureSearch'
import type { ModelPlazaMode } from '@/types'
import type { SettingTarget } from 'virtual:admin-settings-index'

export const SETTINGS_TABS = ['general', 'agreement', 'features', 'security', 'users', 'gateway', 'payment', 'email', 'backup'] as const
export type SettingsTab = typeof SETTINGS_TABS[number]

interface SettingsSection {
  tab: SettingsTab
  id: string
  titleKey: string
  title?: readonly [string, string]
  keywordKeys?: string[]
}

// Match the headings and stable anchors in SettingsView. These are settings
// entry points, including switches for features whose business pages are hidden.
export const SETTINGS_SECTIONS: SettingsSection[] = [
  { tab: 'security', id: 'admin-api-key', titleKey: 'admin.settings.adminApiKey.title' },
  { tab: 'gateway', id: 'request-failover', titleKey: 'admin.settings.requestFailover.title', keywordKeys: ['admin.settings.requestFailover.standard', 'admin.settings.requestFailover.switches'] },
  { tab: 'gateway', id: 'overload-cooldown', titleKey: 'admin.settings.overloadCooldown.title' },
  { tab: 'gateway', id: 'rate-limit429cooldown', titleKey: 'admin.settings.rateLimit429Cooldown.title' },
  { tab: 'gateway', id: 'openai-websocket-ingress', titleKey: 'admin.settings.openaiWebSocketIngress.title', keywordKeys: ['admin.settings.openaiWebSocketIngress.description'] },
  { tab: 'gateway', id: 'stream-timeout', titleKey: 'admin.settings.streamTimeout.title' },
  { tab: 'gateway', id: 'openai-response-header-timeout', titleKey: 'admin.settings.openaiResponseHeaderTimeout.title', keywordKeys: ['admin.settings.openaiResponseHeaderTimeout.description', 'admin.settings.openaiResponseHeaderTimeout.seconds'] },
  { tab: 'gateway', id: 'account-performance', titleKey: 'accountPerformance.settings.title', keywordKeys: ['accountPerformance.settings.windowMinutes', 'accountPerformance.settings.description'] },
  { tab: 'gateway', id: 'rectifier', titleKey: 'admin.settings.rectifier.title' },
  { tab: 'gateway', id: 'beta-policy', titleKey: 'admin.settings.betaPolicy.title', keywordKeys: ['admin.settings.betaPolicy.accountAllowlist', 'admin.settings.betaPolicy.groupAllowlist'] },
  { tab: 'gateway', id: 'openai-fast-policy', titleKey: 'admin.settings.openaiFastPolicy.title' },
  { tab: 'security', id: 'registration', titleKey: 'admin.settings.registration.title' },
  { tab: 'security', id: 'email-code-protection', titleKey: 'admin.settings.emailCodeProtection.title', keywordKeys: ['admin.settings.emailCodeProtection.description'] },
  { tab: 'security', id: 'api-key-acl', titleKey: 'admin.settings.apiKeyAcl.title' },
  { tab: 'security', id: 'panel-rate-limit', titleKey: 'admin.settings.panelRateLimit.title' },
  { tab: 'security', id: 'captcha', titleKey: 'admin.settings.captcha.title', keywordKeys: ['admin.settings.turnstile.loginExemptThreshold'] },
  { tab: 'security', id: 'linuxdo', titleKey: 'admin.settings.linuxdo.title' },
  { tab: 'security', id: 'email-oauth', titleKey: 'consoleFields.emailOAuthTitle', title: ['邮箱快捷登录', 'Email OAuth Sign-in'] },
  { tab: 'security', id: 'wechat-connect', titleKey: 'admin.settings.wechatConnect.title' },
  { tab: 'security', id: 'dingtalk', titleKey: 'admin.settings.dingtalk.title' },
  { tab: 'security', id: 'qq-connect', titleKey: 'admin.settings.qqConnect.title', keywordKeys: ['searchKeywords', 'enable', 'appId', 'appKey', 'redirectUrl'].map(key => `admin.settings.qqConnect.${key}`) },
  { tab: 'security', id: 'oidc', titleKey: 'admin.settings.oidc.title' },
  { tab: 'users', id: 'defaults', titleKey: 'admin.settings.defaults.title' },
  { tab: 'users', id: 'auth-source-defaults', titleKey: 'admin.settings.authSourceDefaults.title' },
  { tab: 'gateway', id: 'balance-merge-settlement', titleKey: 'admin.settings.balanceMergeSettlement.title', keywordKeys: ['admin.settings.balanceMergeSettlement.userIds'] },
  { tab: 'gateway', id: 'claude-code', titleKey: 'admin.settings.claudeCode.title' },
  { tab: 'gateway', id: 'gateway-forwarding-codex-hardening-title', titleKey: 'admin.settings.gatewayForwarding.codexHardeningTitle' },
  { tab: 'gateway', id: 'upstream-billing-probe', titleKey: 'admin.settings.upstreamBillingProbe.title' },
  { tab: 'gateway', id: 'ollama-cloud-usage', titleKey: 'admin.settings.ollamaCloudUsage.title' },
  { tab: 'gateway', id: 'opencode-go-usage', titleKey: 'admin.settings.opencodeGoUsage.title' },
  { tab: 'gateway', id: 'scheduling', titleKey: 'admin.settings.scheduling.title' },
  { tab: 'gateway', id: 'gateway-forwarding', titleKey: 'admin.settings.gatewayForwarding.title', keywordKeys: ['admin.settings.gatewayForwarding.sameUserContinuation'] },
  { tab: 'gateway', id: 'reasoning-effort-fallback', titleKey: 'admin.settings.reasoningEffortFallback.title', title: ['思考强度', 'reasoning_effort'] },
  { tab: 'gateway', id: 'web-search-emulation', titleKey: 'admin.settings.webSearchEmulation.title', title: ['SearchApi', 'Search API'] },
  { tab: 'gateway', id: 'usage-records', titleKey: 'admin.settings.usageRecords.title', keywordKeys: ['admin.settings.cache_rate.label', 'admin.settings.cache_rate_to_users.label'] },
  { tab: 'general', id: 'site', titleKey: 'admin.settings.site.title' },
  { tab: 'general', id: 'custom-menu', titleKey: 'admin.settings.customMenu.title' },
  { tab: 'agreement', id: 'login-agreement', titleKey: 'consoleFields.loginAgreementTitle', title: ['登录条款确认', 'Login agreement'] },
  { tab: 'features', id: 'error-requests', titleKey: 'errorInsights.settingsTitle', keywordKeys: ['errorInsights.balanceLabel', 'errorInsights.hide', 'errorInsights.collapse'] },
  { tab: 'features', id: 'api-key-multi-group', titleKey: 'admin.settings.features.apiKeyMultiGroup.title', keywordKeys: ['description', 'enabled'].map(key => `admin.settings.features.apiKeyMultiGroup.${key}`) },
  { tab: 'features', id: 'api-key-group-failover', titleKey: 'admin.settings.features.groupFailover.title' },
  { tab: 'features', id: 'request-capture', titleKey: 'admin.requestCapture.title' },
  { tab: 'features', id: 'smart-ops-sidebar', titleKey: 'admin.settings.features.smartOpsSidebar.title', keywordKeys: ['accountOps.smartTitle', 'admin.settings.features.smartOpsSidebar.description'] },
  { tab: 'features', id: 'features-excel-bps-images', titleKey: 'admin.settings.features.excelBpsImages.title' },
  { tab: 'features', id: 'features-channel-monitor', titleKey: 'admin.settings.features.channelMonitor.title' },
  { tab: 'features', id: 'features-available-channels', titleKey: 'admin.settings.features.availableChannels.title' },
  { tab: 'features', id: 'features-pelican-showcase', titleKey: 'admin.settings.features.pelicanShowcase.title' },
  { tab: 'features', id: 'features-model-plaza', titleKey: 'admin.settings.features.modelPlaza.title', keywordKeys: ['mode', 'modeV1', 'modeV2'].map(key => `admin.settings.features.modelPlaza.${key}`) },
  { tab: 'features', id: 'features-public-transit', titleKey: 'admin.settings.features.publicTransit.title' },
  { tab: 'features', id: 'features-site-billing-mode', titleKey: 'admin.settings.features.siteBillingMode.title' },
  { tab: 'features', id: 'features-plugin-management', titleKey: 'admin.settings.features.pluginManagement.title' },
  { tab: 'features', id: 'features-support-tickets', titleKey: 'admin.settings.features.supportTickets.title', keywordKeys: [
    'enabled', 'categories', 'maxOpen', 'notice', 'attachmentMaxSize', 'attachmentMaxPerMessage', 'minAccountAgeDays',
    'minTotalRecharge', 'maxMessageChars', 'maxPendingUserMessages', 'violationLimit', 'violationWindowHours', 'tempBanHours', 'aiReview',
  ].map(key => `admin.settings.features.supportTickets.${key}`) },
  { tab: 'features', id: 'features-risk-control', titleKey: 'admin.settings.features.riskControl.title', keywordKeys: ['enabled', 'cyberSessionBlock', 'cyberSessionBlockTTL', 'cyberSessionIdentityStrict'].map(key => `admin.settings.features.riskControl.${key}`) },
  { tab: 'features', id: 'features-affiliate', titleKey: 'admin.settings.features.affiliate.title' },
  { tab: 'payment', id: 'payment', titleKey: 'admin.settings.payment.title', keywordKeys: [
    'admin.settings.paymentVisibleMethods.sourceLabel', 'admin.settings.payment.providerQufu', 'admin.settings.payment.waiverTitle',
  ] },
  { tab: 'payment', id: 'payment-catfk', titleKey: 'admin.settings.payment.catfkEnabled' },
  { tab: 'email', id: 'smtp', titleKey: 'admin.settings.smtp.title' },
  { tab: 'email', id: 'test-email', titleKey: 'admin.settings.testEmail.title' }
]

export function settingsSearchItems(t: (key: string) => string, _locale: string, plazaMode?: ModelPlazaMode, fields: readonly SettingTarget[] = []): SearchNavItem[] {
  const tabs: SearchNavItem[] = SETTINGS_TABS.map(tab => ({
    path: `/admin/settings?tab=${tab}`,
    label: t(`admin.settings.tabs.${tab}`),
    children: SETTINGS_SECTIONS.filter(section => section.tab === tab).map(section => ({
      path: `/admin/settings?tab=${tab}#settings-section-${section.id}`,
      label: t(section.titleKey),
      keywords: [
        section.titleKey, ...(section.title ?? []), ...(section.keywordKeys ?? []).map(key => t(key)),
        ...(section.id === 'features-model-plaza' && plazaMode === 'v2'
          ? [t('admin.settings.features.modelPlaza.performance'), t('admin.settings.features.modelPlaza.performanceHint')]
          : [])
      ].filter(Boolean).join(' ')
    }))
  }))
  const sections = new Map(tabs.flatMap(tab => tab.children ?? []).map(item => [item.path, item]))
  const groups = new Map<string, SearchNavItem>()
  for (const field of fields) {
    if (field.id === 'features.modelPlaza.performance' && plazaMode !== 'v2') continue
    if (field.id === 'features.modelPlaza.officialCurrency' && plazaMode === 'v2') continue
    const tab = tabs.find(item => item.path === `/admin/settings?tab=${field.tab}`)
    if (!tab) continue
    const hash = field.section ? `#settings-section-${field.section}` : ''
    const section = sections.get(tab.path + hash)
    const hint = field.hint ? t(field.hint) : ''
    if (!field.id) {
      if (section && hint) section.keywords += ' ' + hint
      continue
    }
    let parent = section ?? tab
    if (field.group) {
      const path = `${parent.path}/${field.group}`
      if (!groups.has(path)) {
        const group = { path, label: t(field.group), expandOnly: true }
        parent.children ??= []
        parent.children.push(group)
        groups.set(path, group)
      }
      parent = groups.get(path)!
    }
    const alias = field.id === 'features.affiliate.rebateRate' ? t('admin.settings.defaults.affiliateRebateRate') : ''
    parent.children ??= []
    parent.children.push({
      path: `${tab.path}&field=${field.id}${section ? hash : ''}`,
      label: t(field.label), fieldHint: hint,
      keywords: [tab.label, parent.label, alias].join(' '),
    })
  }
  return tabs
}

const isSettings = (item: SearchNavItem) => item.path === '/admin/settings' && !item.expandOnly

export function hasSettingsSearch(items: SearchNavItem[]): boolean {
  return items.some(item => isSettings(item) || (item.children && hasSettingsSearch(item.children)))
}

// Only augment a settings entry that the existing navigation permits.
export function withSettingsSearch(items: SearchNavItem[], t: (key: string) => string, locale: string, plazaMode?: ModelPlazaMode, fields?: readonly SettingTarget[]): SearchNavItem[] {
  return items.map(item => ({
    ...item,
    children: isSettings(item)
      ? [...(item.children ?? []), ...settingsSearchItems(t, locale, plazaMode, fields)]
      : item.children ? withSettingsSearch(item.children, t, locale, plazaMode, fields) : undefined
  }))
}

export function settingsLocation(tab: unknown, hash: string) {
  const section = SETTINGS_SECTIONS.find(item => hash === `#settings-section-${item.id}`)
  const validTab = SETTINGS_TABS.find(item => item === tab)
  return { tab: section?.tab ?? validTab ?? 'general', anchor: section ? `settings-section-${section.id}` : undefined, linked: Boolean(section || validTab) }
}
