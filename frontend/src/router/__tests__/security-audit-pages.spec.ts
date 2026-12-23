import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import IPRiskSettings from '@/features/ip-risk/IPRiskSettings.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import type { IPRiskSnapshot } from '@/features/ip-risk/api'
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { RouterView } from 'vue-router'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'
import zh from '@/i18n/locales/zh'
import { i18n } from '@/i18n'
import { BRAND_NAME } from '@/utils/branding'
import { arrangeConsoleSections, consoleNavigationText, resolveConsoleLocation } from '@/navigation/consoleNavigation'

const state = vi.hoisted(() => ({
  auth: { checkAuth: vi.fn(), isAuthenticated: true, isAdmin: true, isObserver: false, canManageAccounts: true, isSimpleMode: false, hasPendingAuthSession: false },
  app: { siteName: 'Test', publicSettingsLoaded: true, cachedPublicSettings: { risk_control_enabled: true }, backendModeEnabled: false, showError: vi.fn(), showSuccess: vi.fn() },
  prompt: { getConfig: vi.fn(), getRuntime: vi.fn(), listGroups: vi.fn(), listEvents: vi.fn() },
  listIPAudit: vi.fn(),
  risk: { get: vi.fn(), save: vi.fn(), events: vi.fn(), bans: vi.fn(), anonymousBans: vi.fn(), unban: vi.fn(), unbanAnonymous: vi.fn(), clearEvents: vi.fn(), check: vi.fn() },
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => state.auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => state.app }))
vi.mock('@/stores/adminSettings', () => ({ useAdminSettingsStore: () => ({ customMenuItems: [] }) }))
vi.mock('@/stores/adminCompliance', () => ({ useAdminComplianceStore: () => ({ initialized: true }) }))
vi.mock('@/composables/useNavigationLoading', () => ({ useNavigationLoadingState: () => ({ startNavigation: vi.fn(), endNavigation: vi.fn() }) }))
vi.mock('@/composables/useRoutePrefetch', () => ({ useRoutePrefetch: () => ({ triggerPrefetch: vi.fn() }) }))
vi.mock('@/features/ip-risk/api', () => ({ ipRiskAPI: state.risk }))
vi.mock('@/features/prompt-audit/api', () => ({ default: state.prompt }))
vi.mock('@/features/ip-audit/api', async () => ({ ...await vi.importActual('@/features/ip-audit/api'), listIPAudit: state.listIPAudit }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: defineComponent({ props: ['title'], template: '<main><h1>{{ title }}</h1><slot name="actions" /><slot /></main>' }) }))
// Keep unrelated landing pages out of this focused route integration test.
vi.mock('@/views/user/DashboardView.vue', () => ({ default: defineComponent({ template: '<div>Dashboard</div>' }) }))
vi.mock('@/views/admin/SettingsView.vue', () => ({ default: defineComponent({ template: '<div>Settings</div>' }) }))
vi.mock('@/views/auth/LoginView.vue', () => ({ default: defineComponent({ template: '<div>Login</div>' }) }))
import router from '@/router'

function riskSnapshot(): IPRiskSnapshot {
  return {
    current_ip: '192.0.2.10', trusted_proxies_configured: true,
    health: { redis_available: true, emergency_disabled: false, config_error: '' },
    config: {
      enabled: true, observe_only: false, whitelist: ['192.0.2.10'],
      blacklist: [{ network: '198.51.100.0/24', note: 'fixture', enabled: true, expires_at: 0 }],
      allowed_countries: ['CN'], blocked_countries: ['US'], block_unknown_country: true,
      deny_user_agents: ['fixture-agent'], block_empty_ua: true, ipv6_prefix: 96, ban_seconds: 7200, event_retention_hours: 48,
      anonymous_api: { enabled: true, threshold: 43, window_seconds: 120, ban_seconds: 600, max_tracked_ips: 500, reset_on_success: true },
      login_attempts: { limit: 14, window_seconds: 90 }, login_failures: { limit: 6, window_seconds: 600 },
      register_attempts: { limit: 9, window_seconds: 300 }, register_failures: { limit: 4, window_seconds: 300 },
      verification_attempts: { limit: 8, window_seconds: 450 },
    },
  }
}
let wrapper: ReturnType<typeof mount> | undefined
async function open(url: string, locale: 'en' | 'zh' = 'en') {
  wrapper?.unmount()
  wrapper = undefined
  i18n.global.setLocaleMessage(locale, locale === 'en' ? en : zh)
  i18n.global.locale.value = locale
  await router.push(url)
  await router.isReady()
  wrapper = mount(RouterView, { global: { plugins: [createPinia(), router, createI18n({ legacy: false, locale, messages: { en, zh } })], stubs: { KeyRiskPanel: true, RuntimeOverview: true, EndpointPool: true, PolicyPanel: true, PenaltyPolicyPanel: true, EventWorkspace: true, EventDetailDialog: true, FilterDeleteDialog: true, ConfirmDialog: true } } })
  await flushPromises()
  return wrapper
}
function dialog() {
  return new DOMWrapper(document.querySelector('[role="dialog"]:not(.modal-leave-active)')!)
}
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('scrollTo', vi.fn())
  Object.assign(state.auth, { isAuthenticated: true, isAdmin: true, isObserver: false })
  state.app.cachedPublicSettings.risk_control_enabled = true
  state.prompt.getConfig.mockRejectedValue(new Error('prompt offline'))
  state.prompt.getRuntime.mockResolvedValue(null)
  state.prompt.listGroups.mockResolvedValue([])
  state.prompt.listEvents.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20, pages: 0 })
  state.risk.get.mockResolvedValue(riskSnapshot())
  state.risk.save.mockImplementation(async config => structuredClone(config))
  state.risk.events.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20, pages: 1 })
  state.risk.bans.mockResolvedValue([])
  state.risk.anonymousBans.mockResolvedValue([])
  state.listIPAudit.mockResolvedValue({ items: [], sources: [], has_more: false, next_cursor: 0, unrestricted: false })
})
afterEach(() => { wrapper?.unmount(); wrapper = undefined; vi.unstubAllGlobals() })

describe('security audit real routes', () => {
  it('redirects the old IP tab before mounting prompt code and keeps other query/hash values', async () => {
    const page = await open('/admin/prompt-audit?tab=ip&source=login_failures#retained')
    expect(router.currentRoute.value.fullPath).toBe('/admin/ip-audit?source=login_failures#retained')
    expect(page.find('[data-testid="ip-audit-panel"]').exists()).toBe(true)
    expect(state.listIPAudit).toHaveBeenCalledWith(expect.objectContaining({ source: 'login_failures' }), expect.anything())
    expect(state.prompt.getConfig).not.toHaveBeenCalled()
    expect(page.text()).not.toContain(en.admin.promptAudit.description)
  })
  it.each(['en', 'zh'] as const)('renders separate full-width %s pages with active shared console navigation', async locale => {
    const messages = locale === 'en' ? en : zh
    const navPaths = ['/admin/ip-audit', '/admin/prompt-audit']
    const sharedSections = arrangeConsoleSections(navPaths.map(path => ({ path, label: path, icon: null })), 'management', consoleNavigationText(locale))
    const activeSharedPath = () => resolveConsoleLocation(sharedSections, router.currentRoute.value.path, router.currentRoute.value.query)?.tab.path
    const page = await open('/admin/ip-audit', locale)
    expect(page.get('h1').text()).toBe(messages.ipAudit.title)
    expect(document.title).toBe(`${messages.ipAudit.title} - ${BRAND_NAME}`)
    expect(activeSharedPath()).toBe('/admin/ip-audit')
    expect(page.find('a[href="/admin/ip-audit"]').exists()).toBe(false)
    expect(page.findAll('h1')).toHaveLength(1)
    await router.push('/admin/prompt-audit')
    await flushPromises()
    await vi.waitFor(() => expect(page.get('h1').text()).toBe(messages.admin.promptAudit.title))
    expect(page.find('[data-testid="ip-audit-panel"]').exists()).toBe(false)
    expect(page.find('[data-test="tab-ip"]').exists()).toBe(false)
    expect(activeSharedPath()).toBe('/admin/prompt-audit')
    expect(page.find('a[href="/admin/prompt-audit"]').exists()).toBe(false)
  })
  it('restores configuration/events deep links and browser back/forward without rewriting history', async () => {
    const page = await open('/admin/prompt-audit?tab=config&keep=1')
    expect(page.get('[data-testid="tab-config"]').attributes('aria-checked')).toBe('true')
    await page.get('[data-testid="tab-events"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'events', keep: '1' })
    router.back()
    await vi.waitFor(() => expect(router.currentRoute.value.query.tab).toBe('config'))
    expect(page.get('[data-testid="tab-config"]').attributes('aria-checked')).toBe('true')
    router.forward()
    await vi.waitFor(() => expect(router.currentRoute.value.query.tab).toBe('events'))
    await router.push('/admin/prompt-audit?tab=ip')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/admin/ip-audit')
    expect(page.find('[data-test="tab-panel-config"]').exists()).toBe(false)
  })
  it.each(['observer', 'user'] as const)('keeps %s roles out of direct and legacy pages without sensitive requests', async role => {
    Object.assign(state.auth, { isAdmin: false, isObserver: role === 'observer' })
    for (const url of ['/admin/prompt-audit?tab=config', '/admin/ip-audit', '/admin/prompt-audit?tab=ip', '/admin/ip-audit?tab=config', '/admin/settings?tab=security#ip-risk-settings']) {
      await open(url)
      expect(router.currentRoute.value.path).toBe('/dashboard')
      expect(state.prompt.getConfig).not.toHaveBeenCalled()
      expect(state.listIPAudit).not.toHaveBeenCalled()
      expect(state.risk.get).not.toHaveBeenCalled()
      expect(state.risk.events).not.toHaveBeenCalled()
      expect(state.risk.save).not.toHaveBeenCalled()
      wrapper?.unmount()
      wrapper = undefined
    }
  })
  it('keeps anonymous deep links behind login with a canonical return URL', async () => {
    state.auth.isAuthenticated = false; state.auth.isAdmin = false
    await open('/admin/prompt-audit?tab=ip')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/admin/ip-audit')
    expect(state.prompt.getConfig).not.toHaveBeenCalled()
    expect(state.listIPAudit).not.toHaveBeenCalled()
  })
  it('keeps prompt feature gating without preventing IP-only audit access', async () => {
    state.app.cachedPublicSettings.risk_control_enabled = false
    const page = await open('/admin/ip-audit')
    expect(router.currentRoute.value.path).toBe('/admin/ip-audit')
    expect(page.find('a[href="/admin/prompt-audit"]').exists()).toBe(false)
    await router.push('/admin/prompt-audit?tab=config')
    expect(router.currentRoute.value.path).toBe('/admin/settings')
    expect(state.prompt.getConfig).not.toHaveBeenCalled()
  })
})


describe('IP settings migration through real routes', () => {
  it('closes the blacklist dialog and releases scroll lock when leaving the cached configuration tab', async () => {
    const page = await open('/admin/ip-audit?tab=config')
    await page.get('[data-testid="risk-manage-blacklist"]').trigger('click'); await flushPromises()
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    expect(document.body.classList.contains('modal-open')).toBe(true)
    await router.push('/admin/ip-audit?tab=sources'); await flushPromises()
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())
    expect(document.body.classList.contains('modal-open')).toBe(false)
    await router.push('/admin/ip-audit?tab=config'); await flushPromises()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(state.risk.save).not.toHaveBeenCalled()
  })

  it.each([
    '/admin/settings?tab=security#ip-risk-settings',
    '/admin/settings#ip-risk-settings',
    '/admin/settings?tab=general&keep=1#ip-risk-settings',
  ])('redirects %s to the actual configuration component without saving', async url => {
    const page = await open(url)
    expect(router.currentRoute.value.path).toBe('/admin/ip-audit')
    expect(router.currentRoute.value.query.tab).toBe('config')
    expect(router.currentRoute.value.hash).toBe('#ip-risk-settings')
    if (url.includes('keep=1')) expect(router.currentRoute.value.query.keep).toBe('1')
    expect(page.findAll('[data-testid="ip-risk-settings"]')).toHaveLength(1)
    expect(page.find('[data-testid="ip-audit-panel"]').exists()).toBe(false)
    expect(state.risk.get).toHaveBeenCalledOnce()
    expect(state.risk.events).toHaveBeenCalledOnce()
    expect(state.risk.save).not.toHaveBeenCalled()
    expect(page.findAll('form')).toHaveLength(1)
  })
  it.each(['en', 'zh'] as const)('loads existing values on the %s mobile configuration deep link and preserves the draft across tabs', async locale => {
    vi.stubGlobal('innerWidth', 375)
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })))
    const event = {
      id: 'mobile-configuration-event', at: 1700000000, ip: '198.51.100.42', network: '198.51.100.42/32',
      peer: '192.0.2.44', ip_source: 'trusted_proxy_chain', country: 'CN', method: 'POST',
      category: 'login', path: '/api/v1/auth/login', user_agent: 'Long mobile user agent '.repeat(8),
      status: 401, reason: 'login_failures', error_reason: 'INVALID_CREDENTIALS', decision: 'auto_banned'
    }
    state.risk.events.mockResolvedValueOnce({ items: [event], total: 1, page: 1, page_size: 20, pages: 1 })
    const page = await open('/admin/ip-audit?tab=config', locale)
    const settings = page.getComponent(IPRiskSettings)
    const recentEvents = settings.get('[data-testid="ip-risk-recent-events"]')
    const records = recentEvents.getComponent(DataTable)
    expect(records.props('rowKey')).toBe('id')
    expect(records.props('data')).toEqual([event])
    const mobileRecord = recentEvents.get('.table-record[data-index="0"]')
    expect(recentEvents.find('table').exists()).toBe(false)
    expect(mobileRecord.findAll('[data-field]')).toHaveLength(6)
    expect(mobileRecord.text()).toContain(event.ip)
    expect(mobileRecord.text()).toContain(event.peer)
    expect(mobileRecord.text()).toContain(event.path)
    expect(mobileRecord.text()).toContain(event.error_reason)
    const agentField = mobileRecord.get('[data-field="user_agent"]')
    expect(agentField.text()).toContain(event.user_agent.trim())
    expect(page.get('[role="radiogroup"]').classes()).toContain('is-scrollable')
    expect(page.get('[data-testid="ip-tab-config"]').text()).toBe(locale === 'zh' ? '风控配置' : 'Risk settings')
    expect((settings.get('[data-testid="anonymous-threshold"]').element as HTMLInputElement).value).toBe('43')
    expect((settings.get('[data-testid="risk-enabled"]').element as HTMLInputElement).checked).toBe(true)
    expect((settings.get('[data-testid="risk-observe"]').element as HTMLInputElement).checked).toBe(false)
    expect(state.risk.save).not.toHaveBeenCalled()
    await settings.get('[data-testid="risk-manage-whitelist"]').trigger('click')
    await dialog().get('[data-testid="risk-add-rule"]').trigger('click')
    await dialog().get('[data-testid="risk-rule-network"]').setValue('192.0.2.11')
    await dialog().get('[data-testid="risk-rule-form"]').trigger('submit')
    await dialog().get('[data-testid="risk-whitelist-apply"]').trigger('click')
    await page.get('[data-testid="ip-tab-sources"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('sources')
    expect(page.find('[data-testid="ip-risk-settings"]').exists()).toBe(false)
    await page.get('[data-testid="ip-tab-config"]').trigger('click'); await flushPromises()
    expect(state.risk.get).toHaveBeenCalledOnce()
    await settings.get('[data-testid="risk-manage-whitelist"]').trigger('click')
    expect(dialog().get('[data-testid="risk-whitelist-table"]').text()).toContain('192.0.2.11')
    await dialog().get('[data-testid="risk-whitelist-cancel"]').trigger('click')
    expect(state.risk.save).not.toHaveBeenCalled()
    await settings.get('form').trigger('submit'); await flushPromises()
    expect(state.risk.save).toHaveBeenCalledOnce()
    expect(state.risk.save).toHaveBeenCalledWith({ ...riskSnapshot().config, whitelist: [], whitelist_rules: [
      { network: '192.0.2.10', note: '', enabled: true, expires_at: 0 },
      { network: '192.0.2.11', note: '', enabled: true, expires_at: 0 }
    ] })
    expect(page.find('[data-test="tab-panel-config"]').exists()).toBe(false)
    expect(state.prompt.getConfig).not.toHaveBeenCalled()
  })
  it('keeps the event page and unsaved configuration when returning through tab history', async () => {
    const event = {
      id: 'page-one', at: 1700000000, ip: '198.51.100.42', network: '198.51.100.42/32',
      peer: '192.0.2.44', ip_source: 'trusted_proxy_chain', country: 'CN', method: 'POST',
      category: 'login', path: '/api/v1/auth/login', user_agent: 'Pagination fixture',
      status: 401, reason: 'login_failures', error_reason: 'INVALID_CREDENTIALS', decision: 'auto_banned'
    }
    const secondPageEvent = { ...event, id: 'page-two', ip: '198.51.100.43' }
    state.risk.events
      .mockResolvedValueOnce({ items: [event], total: 41, page: 1, page_size: 20, pages: 3 })
      .mockResolvedValueOnce({ items: [secondPageEvent], total: 41, page: 2, page_size: 20, pages: 3 })
    const page = await open('/admin/ip-audit?tab=records&keep=1#ip-risk-settings')
    const settings = page.getComponent(IPRiskSettings)
    await page.get('[data-testid="ip-tab-config"]').trigger('click'); await flushPromises()
    await settings.get('[data-testid="anonymous-threshold"]').setValue(47)
    await page.get('[data-testid="ip-tab-records"]').trigger('click'); await flushPromises()
    await settings.get(`button[aria-label="${en.pagination.next}"]`).trigger('click')
    await flushPromises()
    expect(state.risk.events).toHaveBeenLastCalledWith('', '', '', 2, 20)
    expect(settings.getComponent(Pagination).props('page')).toBe(2)
    expect(settings.getComponent(DataTable).props('data')).toEqual([secondPageEvent])

    await page.get('[data-testid="ip-tab-sources"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'sources', keep: '1' })
    expect(page.find('[data-testid="ip-risk-settings"]').exists()).toBe(false)
    router.back()
    await vi.waitFor(() => expect(router.currentRoute.value.query.tab).toBe('records'))
    await flushPromises()
    const restored = page.getComponent(IPRiskSettings)
    expect(restored.vm.$).toBe(settings.vm.$)
    expect(restored.getComponent(Pagination).props('page')).toBe(2)
    expect(restored.getComponent(DataTable).props('data')).toEqual([secondPageEvent])
    expect((restored.get('[data-testid="anonymous-threshold"]').element as HTMLInputElement).value).toBe('47')
    expect(state.risk.get).toHaveBeenCalledOnce()
    expect(state.risk.events).toHaveBeenCalledTimes(2)
  })

  it('opens access records independently, preserves config drafts and supports tab history', async () => {
    const page = await open('/admin/ip-audit?tab=records&keep=1')
    const settings = page.getComponent(IPRiskSettings)
    expect(page.get('[data-testid="ip-tab-records"]').attributes('aria-checked')).toBe('true')
    expect(settings.get('[data-testid="risk-records-panel"]').isVisible()).toBe(true)
    expect(settings.get('[data-testid="risk-config-panel"]').isVisible()).toBe(false)
    await page.get('[data-testid="ip-tab-config"]').trigger('click'); await flushPromises()
    await settings.get('[data-testid="risk-login_failures-limit"]').setValue(21)
    await page.get('[data-testid="ip-tab-records"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'records', keep: '1' })
    expect(settings.get('[data-testid="risk-records-panel"]').isVisible()).toBe(true)
    router.back()
    await vi.waitFor(() => expect(router.currentRoute.value.query.tab).toBe('config'))
    expect((settings.get('[data-testid="risk-login_failures-limit"]').element as HTMLInputElement).value).toBe('21')
    expect(state.risk.get).toHaveBeenCalledOnce()
    expect(state.risk.save).not.toHaveBeenCalled()
  })

  it('supports keyboard tab selection and closes dialogs when switching to access records', async () => {
    const page = await open('/admin/ip-audit?tab=config')
    await page.get('[data-testid="risk-manage-whitelist"]').trigger('click'); await flushPromises()
    expect(document.body.classList.contains('modal-open')).toBe(true)
    await page.get('[data-testid="ip-tab-config"]').trigger('keydown', { key: 'ArrowRight' }); await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('records')
    expect(page.get('[data-testid="ip-tab-records"]').attributes('tabindex')).toBe('0')
    expect(document.body.classList.contains('modal-open')).toBe(false)
    await page.get('[data-testid="ip-tab-records"]').trigger('keydown', { key: 'Home' }); await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('keys')
    await page.get('[data-testid="ip-tab-keys"]').trigger('keydown', { key: 'End' }); await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('records')
    expect(state.risk.get).toHaveBeenCalledOnce()
    expect(state.risk.save).not.toHaveBeenCalled()
  })

  it('opens settings from source management and restores both tabs through history', async () => {
    const page = await open('/admin/ip-audit?tab=sources')
    expect(state.risk.get).not.toHaveBeenCalled()
    await page.get('[data-testid="ip-open-settings"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/admin/ip-audit?tab=config#ip-risk-settings')
    expect(page.findAll('[data-testid="ip-risk-settings"]')).toHaveLength(1)
    expect(state.risk.get).toHaveBeenCalledOnce()
    router.back()
    await vi.waitFor(() => expect(router.currentRoute.value.query.tab).toBe('sources'))
    expect(page.find('[data-testid="ip-audit-panel"]').exists()).toBe(true)
    router.forward()
    await vi.waitFor(() => expect(router.currentRoute.value.query.tab).toBe('config'))
    expect(page.find('[data-testid="ip-risk-settings"]').exists()).toBe(true)
    expect(state.risk.get).toHaveBeenCalledOnce()
    expect(state.risk.save).not.toHaveBeenCalled()
  })
  it('retains validation constraints and server rejection without clearing the migrated draft', async () => {
    const page = await open('/admin/ip-audit?tab=config')
    const settings = page.getComponent(IPRiskSettings)
    await settings.get('[data-testid="anonymous-threshold"]').setValue('1')
    expect((settings.get('form').element as HTMLFormElement).checkValidity()).toBe(false)
    expect(state.risk.save).not.toHaveBeenCalled()
    await settings.get('[data-testid="anonymous-threshold"]').setValue('43')
    state.risk.save.mockRejectedValueOnce(new Error('fixture self-lockout validation'))
    await settings.get('form').trigger('submit'); await flushPromises()
    expect(settings.get('[role="alert"]').text()).toBe('fixture self-lockout validation')
    await settings.get('[data-testid="risk-manage-whitelist"]').trigger('click')
    expect(dialog().get('[data-testid="risk-whitelist-table"]').text()).toContain('192.0.2.10')
  })
  it('keeps unrelated settings routes and removes the duplicate settings form/import', async () => {
    const page = await open('/admin/settings?tab=security#settings-section-registration')
    expect(router.currentRoute.value.path).toBe('/admin/settings')
    expect(page.text()).toBe('Settings')
    expect(state.risk.get).not.toHaveBeenCalled()
  })
  it('normalizes anonymous legacy links to a guarded configuration return URL', async () => {
    state.auth.isAuthenticated = false; state.auth.isAdmin = false
    await open('/admin/settings?tab=security#ip-risk-settings')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/admin/ip-audit?tab=config#ip-risk-settings')
    expect(state.risk.get).not.toHaveBeenCalled()
    expect(state.risk.save).not.toHaveBeenCalled()
  })
})
