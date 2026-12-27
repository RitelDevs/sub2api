import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, h, nextTick, reactive } from 'vue'
import { createPinia } from 'pinia'
import ConsoleRail from '../ConsoleRail.vue'
import ConsoleSectionTabs from '../ConsoleSectionTabs.vue'
import { provideConsoleNav, type ConsoleNavSource } from '@/navigation/useConsoleNavSource'
import { buildFeatureSearchEntries } from '@/utils/featureSearch'
import type { CustomMenuItem, PublicSettings } from '@/types'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { DEFAULT_SMART_OPS_HIDDEN_MENU_ITEMS, SMART_OPS_MENU_ITEMS } from '@/constants/smartOpsMenu'

const mocks = vi.hoisted(() => ({ getConfig: vi.fn(), fetchAdminSettings: vi.fn(), push: vi.fn(), getRoutes: vi.fn() }))

interface AuthState {
  user: { id: number; role: string } | null
  token: string | null
  readonly sessionIdentity: string | null
  readonly isAuthenticated: boolean
  readonly isAdmin: boolean
  readonly isObserver: boolean
  isSimpleMode: boolean
}

let authState: AuthState
let navigation: ConsoleNavSource | undefined
let appState: {
  cachedPublicSettings: Partial<PublicSettings>
  siteName: string
  mobileOpen: boolean
  backendModeEnabled: boolean
  docUrl: string
  siteVersion: string
  setMobileOpen: (value: boolean) => void
}
let adminState: { requestCaptureEnabled: boolean; smartOpsHiddenMenuItems: string[]; paymentEnabled: boolean; customMenuItems: CustomMenuItem[]; fetch: typeof mocks.fetchAdminSettings }
const locale = reactive({ value: 'en' })
const route = reactive({ path: '/admin/dashboard', query: {} as Record<string, string> })
vi.mock('@/api/payment', () => ({ paymentAPI: { getConfig: mocks.getConfig } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => authState }))
vi.mock('@/stores/app', () => ({ useAppStore: () => appState }))
vi.mock('@/stores', () => ({
  useAuthStore: () => authState,
  useAppStore: () => appState,
  useAdminSettingsStore: () => adminState,
  useSupportTicketStore: () => ({ userUnread: 123, adminPending: 2 }),
}))
vi.mock('@/composables/useBatchImageAccess', () => ({
  useBatchImageAccess: () => ({ canUseBatchImage: computed(() => false), refreshBatchImageAccess: vi.fn() }),
}))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push: mocks.push, getRoutes: mocks.getRoutes }) }))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ locale, t: (key: string) => locale.value === 'en' ? key : `${locale.value}:${key}` }),
  createI18n: () => ({}),
}))
vi.mock('@/components/common/VersionBadge.vue', () => ({ default: { template: '<span />' } }))

let wrapper: VueWrapper | undefined

// The rail and the section tabs share one source, exactly as AppLayout provides it.
const Shell = defineComponent({
  setup() {
    navigation = provideConsoleNav()
    return () => [h(ConsoleRail), h(ConsoleSectionTabs)]
  },
})
function mountShell() {
  wrapper = mount(Shell, {
    attachTo: document.body,
    global: { plugins: [createPinia()], stubs: { ConsoleAccount: true, RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>' } } },
  })
  return wrapper
}
function workspaceButton(pressed: boolean) {
  return wrapper!.findAll('.rail-workspace button').find(button => button.attributes('aria-checked') === String(pressed))!
}

interface TestNavItem { path: string; label: string; children?: TestNavItem[] }
function tree(name: 'userNavItems' | 'adminNavItems'): TestNavItem[] {
  return navigation?.[name].value ?? []
}
function hasLink(path: string): boolean {
  return tree('userNavItems').some(item => item.path === path)
}

function hasAdminPayments(): boolean {
  return authState.isAdmin && tree('adminNavItems').some(item => item.path === '/admin/orders')
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

beforeEach(() => {
  navigation = undefined
  locale.value = 'en'
  vi.clearAllMocks()
  mocks.getRoutes.mockReturnValue([{ path: '/video-tasks' }])
  Object.defineProperty(window, 'innerWidth', { value: 390, writable: true, configurable: true })
  sessionStorage.clear()
  localStorage.clear()
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
  mocks.getConfig.mockReset().mockResolvedValue({ data: { enabled: false, merchant_test_access: false } })
  authState = reactive({
    user: { id: 41, role: 'admin' }, token: 'session-41',
    // The auth store exposes its session identity independently of whether
    // the backing session is a central cookie or a legacy token. Keep this
    // fixture's token as the identity source so its synchronous logout/login
    // and old-session response scenarios retain their original transitions.
    get sessionIdentity() { return this.token },
    get isAuthenticated() { return !!this.token && !!this.user },
    get isAdmin() { return this.user?.role === 'admin' },
    get isObserver() { return this.user?.role === 'observer' },
    isSimpleMode: false,
  })
  appState = reactive({
    cachedPublicSettings: { payment_enabled: false, subscription_enabled: false, payment_balance_disabled: false },
    siteName: 'Ritel.SI API',
    mobileOpen: false,
    setMobileOpen(value: boolean) { this.mobileOpen = value },
    backendModeEnabled: false, docUrl: '', siteVersion: 'test',
  })
  adminState = reactive({ requestCaptureEnabled: true, smartOpsHiddenMenuItems: [], paymentEnabled: false, customMenuItems: [], fetch: mocks.fetchAdminSettings })
  route.path = '/admin/dashboard'
  route.query = {}
})

afterEach(() => { wrapper?.unmount(); wrapper = undefined; vi.restoreAllMocks() })

describe('console MCP navigation', () => {
  it('shows the opt-in route in the appropriate workspace, including simple admin mode', async () => {
    route.path = '/keys'
    const view = mountShell()
    expect(hasLink('/settings/mcp')).toBe(false)
    expect(view.find('a[href="/settings/mcp"]').exists()).toBe(false)
    appState.cachedPublicSettings.mcp_enabled = true
    await nextTick()
    expect(hasLink('/settings/mcp')).toBe(true)
    expect(view.find('a[href="/settings/mcp"]').exists()).toBe(true)
    authState.isSimpleMode = true
    await nextTick()
    expect(tree('adminNavItems').some(item => item.path === '/settings/mcp')).toBe(true)
    route.path = '/admin/settings'
    await nextTick()
    expect(view.find('a[href="/settings/mcp"]').exists()).toBe(true)
  })
})

describe('console merchant payment pilot', () => {
  it('shows recharge, owned orders, and admin payments only after fresh explicit protected authorization', async () => {
    const pending = deferred<{ data: unknown }>()
    mocks.getConfig.mockReturnValue(pending.promise)
    mountShell()
    expect(hasLink('/purchase')).toBe(false)
    expect(hasLink('/orders')).toBe(false)
    expect(hasAdminPayments()).toBe(false)
    pending.resolve({ data: { enabled: true, merchant_test_access: true } })
    await flushPromises()
    expect(hasLink('/purchase')).toBe(true)
    expect(hasLink('/orders')).toBe(true)
    expect(hasAdminPayments()).toBe(true)
    expect(mocks.getConfig).toHaveBeenCalledTimes(1)
    expect(tree('userNavItems').find(item => item.path === '/purchase')?.label).toBe('nav.recharge')
  })

  it.each([
    { enabled: true, merchant_test_access: false },
    { enabled: false, merchant_test_access: true },
    { enabled: 'true', merchant_test_access: true },
    { enabled: true, merchant_test_access: 'true' },
    { merchant_test_access: true },
    {}, null, undefined,
  ])('keeps globally closed menus hidden for missing or malformed authorization %j', async data => {
    mocks.getConfig.mockResolvedValue({ data })
    // A previously cached admin flag cannot override the explicit public closure.
    adminState.paymentEnabled = true
    mountShell()
    await flushPromises()
    expect(hasLink('/purchase')).toBe(false)
    expect(hasLink('/orders')).toBe(false)
    expect(hasAdminPayments()).toBe(false)
  })

  it.each([{ status: 401 }, new Error('network unavailable')])('fails closed after protected configuration errors %j', async error => {
    mocks.getConfig.mockRejectedValue(error)
    mountShell()
    await flushPromises()
    expect(hasLink('/purchase')).toBe(false)
    expect(hasLink('/orders')).toBe(false)
    expect(hasAdminPayments()).toBe(false)
  })

  it('keeps public payments working without a merchant configuration request', async () => {
    appState.cachedPublicSettings.payment_enabled = true
    adminState.paymentEnabled = true
    mountShell()
    await flushPromises()
    expect(hasLink('/purchase')).toBe(true)
    expect(hasLink('/orders')).toBe(true)
    expect(hasAdminPayments()).toBe(true)
    expect(tree('adminNavItems').find(item => item.path === '/admin/orders')?.label).toBe('nav.orderManagement')
    expect(mocks.getConfig).not.toHaveBeenCalled()
  })

  it('allows an explicitly authorized regular merchant tester without granting admin menus', async () => {
    authState.user = { id: 52, role: 'user' }
    mocks.getConfig.mockResolvedValue({ data: { enabled: true, merchant_test_access: true } })
    mountShell()
    await flushPromises()
    expect(hasLink('/purchase')).toBe(true)
    expect(hasLink('/orders')).toBe(true)
    expect(hasAdminPayments()).toBe(false)
  })

  it('clears trial menus on logout without starting an anonymous request', async () => {
    mocks.getConfig.mockResolvedValue({ data: { enabled: true, merchant_test_access: true } })
    mountShell()
    await flushPromises()
    expect(hasLink('/purchase')).toBe(true)
    authState.token = null
    authState.user = null
    await nextTick()
    expect(hasLink('/purchase')).toBe(false)
    expect(hasLink('/orders')).toBe(false)
    expect(mocks.getConfig).toHaveBeenCalledTimes(1)
  })

  it('rejects a prior account response after switching accounts', async () => {
    const oldAccount = deferred<{ data: unknown }>()
    const newAccount = deferred<{ data: unknown }>()
    mocks.getConfig.mockReturnValueOnce(oldAccount.promise).mockReturnValue(newAccount.promise)
    mountShell()
    authState.user = { id: 52, role: 'admin' }
    await nextTick()
    expect(hasLink('/purchase')).toBe(false)
    oldAccount.resolve({ data: { enabled: true, merchant_test_access: true } })
    await flushPromises()
    expect(hasLink('/purchase')).toBe(false)
    expect(hasAdminPayments()).toBe(false)
    newAccount.resolve({ data: { enabled: false, merchant_test_access: false } })
    await flushPromises()
    expect(hasLink('/purchase')).toBe(false)
    expect(mocks.getConfig).toHaveBeenCalledTimes(2)
  })

  it('clears accepted authorization before awaiting the switched account response', async () => {
    const newAccount = deferred<{ data: unknown }>()
    mocks.getConfig.mockResolvedValueOnce({ data: { enabled: true, merchant_test_access: true } }).mockReturnValue(newAccount.promise)
    mountShell()
    await flushPromises()
    expect(hasLink('/purchase')).toBe(true)
    authState.user = { id: 52, role: 'admin' }
    await nextTick()
    expect(hasLink('/purchase')).toBe(false)
    expect(hasAdminPayments()).toBe(false)
  })

  it('invalidates pending access even if logout and login restore the same identity and token in one tick', async () => {
    const oldSession = deferred<{ data: unknown }>()
    const newSession = deferred<{ data: unknown }>()
    mocks.getConfig.mockReturnValueOnce(oldSession.promise).mockReturnValue(newSession.promise)
    mountShell()
    authState.token = null
    authState.token = 'session-41'
    oldSession.resolve({ data: { enabled: true, merchant_test_access: true } })
    await flushPromises()
    expect(hasLink('/purchase')).toBe(false)
    newSession.reject({ status: 401 })
    await flushPromises()
    expect(hasLink('/purchase')).toBe(false)
    expect(mocks.getConfig).toHaveBeenCalledTimes(2)
  })

  it('does not query again for route, sidebar, or user profile refreshes with the same identity', async () => {
    mocks.getConfig.mockResolvedValue({ data: { enabled: true, merchant_test_access: true } })
    mountShell()
    await flushPromises()
    route.path = '/profile'
    appState.mobileOpen = true
    authState.user = { id: 41, role: 'admin' }
    await flushPromises()
    expect(mocks.getConfig).toHaveBeenCalledTimes(1)
  })

  it('revalidates when public payments close and preserves simple mode hiding', async () => {
    appState.cachedPublicSettings.payment_enabled = true
    mountShell()
    appState.cachedPublicSettings.payment_enabled = false
    mocks.getConfig.mockResolvedValue({ data: { enabled: true, merchant_test_access: true } })
    // Resolve the request already issued on the closing transition with no access.
    await flushPromises()
    expect(hasLink('/purchase')).toBe(false)
    appState.cachedPublicSettings.payment_enabled = true
    appState.cachedPublicSettings.payment_enabled = false
    await flushPromises()
    expect(hasLink('/purchase')).toBe(true)
    authState.isSimpleMode = true
    await nextTick()
    expect(hasLink('/purchase')).toBe(false)
    expect(hasLink('/orders')).toBe(false)
    expect(hasAdminPayments()).toBe(false)
    expect(mocks.getConfig).toHaveBeenCalledTimes(2)
  })
})

describe('console workspace navigation', () => {
  it('keeps security tabs in order and removes gated entries from search when risk control closes', async () => {
    route.path = '/admin/ip-audit'
    mountShell()
    const group = () => tree('adminNavItems').find(item => item.path === '/admin/security-audit')!
    expect(group().label).toBe('nav.securityAudit')
    expect(group().children?.map(item => item.path)).toEqual(['/admin/ip-audit'])
    appState.cachedPublicSettings.risk_control_enabled = true
    locale.value = 'zh'
    await nextTick()
    expect(group().children?.map(item => item.label)).toEqual([
      'zh:nav.contentModeration', 'zh:nav.promptAudit', 'zh:admin.safetyPromptAudit.nav', 'zh:ipAudit.title',
    ])
    const safety = () => navigation!.searchItems.value.find(item => item.path === '#console-section-safety')!.children!
    expect(safety().map(item => item.path)).toEqual([
      '/admin/risk-control', '/admin/prompt-audit', '/admin/safety-prompt-audit', '/admin/ip-audit', '/admin/audit-logs',
    ])
    appState.cachedPublicSettings.risk_control_enabled = false
    await nextTick()
    expect(safety().map(item => item.path)).toEqual(['/admin/ip-audit', '/admin/audit-logs'])
    expect(navigation!.activeLocation.value?.tab.path).toBe('/admin/ip-audit')
  })

  it('shows one management directory without personal entries and switches workspace', async () => {
    mountShell()
    expect(wrapper!.find('a[href="/admin/accounts"]').exists()).toBe(true)
    expect(wrapper!.find('a[href="/keys"]').exists()).toBe(false)
    // The profile is reached from the account menu, not from the rail.
    expect(wrapper!.find('a[href="/profile"]').exists()).toBe(false)
    expect(workspaceButton(true).text()).toBe('Management')
    await workspaceButton(false).trigger('click')
    expect(mocks.push).toHaveBeenCalledWith('/dashboard')
  })

  it('offers key creation only in the personal workspace', async () => {
    mountShell()
    expect(wrapper!.find('.rail-create').exists()).toBe(false)
    route.path = '/dashboard'
    await nextTick()
    expect(wrapper!.get('.rail-create').attributes('href')).toBe('/keys')
  })

  it('keeps payment routes hidden behind the feature flag', async () => {
    authState.user = { id: 52, role: 'user' }
    route.path = '/dashboard'
    appState.cachedPublicSettings.payment_enabled = true
    mountShell()
    // In user workspace: /purchase appears as a section tab link.
    expect(wrapper?.find('a[href="/purchase"]').exists()).toBe(true)
  })

  it('keeps observer and backend navigation within existing permissions', async () => {
    authState.user = { id: 52, role: 'observer' }
    appState.backendModeEnabled = true
    route.path = '/usage'
    mountShell()
    // Observer in backend mode: no workspace switch (single option).
    expect(wrapper?.find('.rail-workspace').exists()).toBe(false)
    expect(wrapper?.find('a[href="/keys"]').exists()).toBe(false)
  })

  it('keeps the management directory free of personal-key shortcuts in simple mode', async () => {
    authState.isSimpleMode = true
    route.path = '/keys'
    mountShell()
    expect(wrapper?.find('a[href="/keys"]').exists()).toBe(false)
    expect(wrapper?.find('a[href="/admin/accounts"]').exists()).toBe(true)
    // Simple mode: only management workspace → no workspace switch.
    expect(wrapper?.find('.rail-workspace').exists()).toBe(false)
  })

  it('distinguishes usage analytics and request records using the current query', async () => {
    authState.user = { id: 52, role: 'user' }
    route.path = '/usage'
    route.query = { view: 'analysis' }
    mountShell()
    expect(wrapper!.get('a[href="/usage?view=analysis"]').attributes('aria-current')).toBe('page')
    expect(wrapper!.get('a[href="/usage?view=records"]').attributes('aria-current')).toBeUndefined()
    route.query = {}
    await nextTick()
    expect(wrapper!.get('a[href="/usage?view=analysis"]').attributes('aria-current')).toBe('page')
    route.query = { tab: 'errors' }
    await nextTick()
    expect(wrapper!.get('a[href="/usage?view=records"]').attributes('aria-current')).toBe('page')
  })
})

// The rail links to the first tab in each section. Search indexes every permitted tab.
function directoryPaths() {
  return [
    navigation!.sections.value.flatMap(section => section.tabs.map(tab => tab.path)),
    buildFeatureSearchEntries(navigation!.searchItems.value).map(entry => entry.path),
  ]
}

describe('channel navigation', () => {
  beforeEach(() => {
    appState.cachedPublicSettings = { available_channels_enabled: true, channel_monitor_enabled: true }
    route.path = '/admin/channels/monitor'
  })

  it.each(['admin', 'user'])('honors the channel switches independently in simple mode for %s', async role => {
    authState.user = { id: 41, role }
    authState.isSimpleMode = true
    const admin = role === 'admin'
    if (!admin) route.path = '/monitor'
    const view = mountShell()
    const activeLink = () => view.find(`nav a[href="${route.path}"][aria-current="page"]`).exists()
    expect(activeLink()).toBe(true)
    for (const paths of directoryPaths()) {
      expect(paths).toContain('/available-channels')
      expect(paths).toContain('/monitor')
      expect(paths.includes('/admin/channels/monitor')).toBe(admin)
      for (const path of ['/admin/channels/pricing', '/admin/price-catalog', '/admin/subscriptions', '/subscriptions']) {
        expect(paths).not.toContain(path)
      }
    }

    appState.cachedPublicSettings.channel_monitor_enabled = false
    await nextTick()
    expect(navigation!.activeLocation.value).toBeUndefined()
    expect(view.find('nav a[href="/available-channels"]').exists()).toBe(true)
    for (const paths of directoryPaths()) {
      expect(paths).toContain('/available-channels')
      expect(paths).not.toContain('/monitor')
      expect(paths).not.toContain('/admin/channels/monitor')
    }

    appState.cachedPublicSettings = { available_channels_enabled: false, channel_monitor_enabled: true }
    await nextTick()
    expect(activeLink()).toBe(true)
    for (const paths of directoryPaths()) {
      expect(paths).not.toContain('/available-channels')
      expect(paths).toContain('/monitor')
      expect(paths.includes('/admin/channels/monitor')).toBe(admin)
    }
  })

  it('lists each channel once in management and respects the separate Pelican visibility preference', async () => {
    const view = mountShell()
    for (const path of ['/available-channels', '/monitor', '/admin/channels/monitor', '/admin/channels/pricing', '/admin/price-catalog']) {
      expect(view.findAll(`.section-tabs a[href="${path}"]`)).toHaveLength(1)
      for (const paths of directoryPaths()) expect(paths.filter(link => link === path)).toHaveLength(1)
    }
    for (const paths of directoryPaths()) expect(paths.filter(path => path === '/admin/pelican-tests')).toHaveLength(1)
    adminState.smartOpsHiddenMenuItems = ['/admin/pelican-tests']
    await nextTick()
    for (const paths of directoryPaths()) expect(paths).not.toContain('/admin/pelican-tests')
  })

  it('limits backend-only observers to account management and their usage even with both switches on', () => {
    authState.user = { id: 42, role: 'observer' }
    authState.isSimpleMode = true
    appState.backendModeEnabled = true
    route.path = '/admin/accounts'
    const view = mountShell()
    for (const paths of [...directoryPaths(), view.findAll('.nav-list a').map(link => link.attributes('href'))]) {
      expect(paths).toEqual(['/admin/accounts', '/usage?view=records'])
    }
  })
})

describe('ticket navigation', () => {
  it('shows the review notice only on the enabled management tab, independently of unread counts', async () => {
    authState.isSimpleMode = true
    appState.cachedPublicSettings.support_ticket_enabled = true
    route.path = '/admin/support-tickets'
    const view = mountShell()
    const notice = '.section-tabs a[href="/admin/support-tickets"] + .tab-notice button'
    expect(navigation!.activeLocation.value?.tab.item.noticeId).toBe(NEW_FEATURE_NOTICES.supportTicketAIReview)
    await view.get(notice).trigger('click')
    expect(view.find(notice).exists()).toBe(false)
    expect(view.get('.section-tabs a[aria-current="page"] .section-badge').text()).toBe('2')
    appState.cachedPublicSettings.support_ticket_enabled = false
    await nextTick()
    for (const paths of directoryPaths()) expect(paths).not.toContain('/admin/support-tickets')
    expect(navigation!.activeLocation.value).toBeUndefined()

    authState.user = { id: 42, role: 'user' }
    route.path = '/support-tickets/42'
    appState.cachedPublicSettings.support_ticket_enabled = true
    await nextTick()
    expect(navigation!.activeLocation.value?.tab.path).toBe('/support-tickets')
    expect(navigation!.activeLocation.value?.tab.item.noticeId).toBeUndefined()
    expect(view.get('.nav-item[href="/support-tickets"][aria-current="page"] .nav-badge').text()).toBe('99+')
    expect(view.find('.section-tabs .tab-notice').exists()).toBe(false)
  })
})

describe('workspace session restoration', () => {
  it('restores the last granted destination with structural filters and never stores keys or free text', async () => {
    mountShell()
    route.path = '/usage'
    route.query = { view: 'analysis', api_key: 'secret', search: 'private-user', page: '3' }
    await nextTick()
    expect(sessionStorage.getItem('ritel-console:last:41:admin:standard:full:personal')).toBe('/usage?view=analysis&page=3')
    route.path = '/admin/accounts'
    route.query = {}
    await nextTick()
    await workspaceButton(false).trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/usage?view=analysis&page=3')
  })

  it('rejects a previously stored feature after its public switch is disabled', async () => {
    sessionStorage.setItem('ritel-console:last:41:admin:standard:full:personal', '/purchase')
    mountShell()
    await workspaceButton(false).trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/dashboard')
  })

  it('does not copy an outgoing account location into the newly switched account session', async () => {
    mountShell()
    route.path = '/profile'
    await nextTick()
    authState.user = { id: 52, role: 'admin' }
    await nextTick()
    expect(sessionStorage.getItem('ritel-console:last:52:admin:standard:full:personal')).toBeNull()
    route.path = '/admin/accounts'
    await nextTick()
    await workspaceButton(false).trigger('click')
    expect(mocks.push).toHaveBeenLastCalledWith('/dashboard')
  })

  it('sorts and translates custom links within their own workspace without changing the source', async () => {
    const custom = (id: string, visibility: CustomMenuItem['visibility'], sort_order: number): CustomMenuItem => ({
      id, visibility, sort_order, label: id, label_en: `EN ${id}`, label_zh: `中文 ${id}`,
      icon_svg: `<svg id="${id}" />`, url: 'https://example.test',
    })
    const items = [custom('b', 'admin', 2), custom('c', 'user', 1), custom('a', 'admin', 1)]
    adminState.customMenuItems = items
    appState.cachedPublicSettings.custom_menu_items = items
    route.path = '/custom/b'
    mountShell()
    const links = () => navigation!.sections.value.find(section => section.key === 'extensions')!.tabs
    expect(navigation!.workspace.value).toBe('management')
    expect(links().map(tab => tab.label)).toEqual(['EN a', 'EN b'])
    expect(links()[0].item.iconSvg).toBe('<svg id="a" />')
    expect(items.map(item => item.id)).toEqual(['b', 'c', 'a'])
    locale.value = 'zh'
    await nextTick()
    expect(links().map(tab => tab.label)).toEqual(['中文 a', '中文 b'])
    route.path = '/custom/c'
    await nextTick()
    expect(navigation!.workspace.value).toBe('personal')
    expect(links().map(tab => tab.label)).toEqual(['中文 c'])
  })

  it('does not infer management for a custom page that is also in the personal collection', async () => {
    const custom = { id: 'shared', label: 'Shared', icon_svg: '<svg />', url: 'https://example.test', visibility: 'user' as const, sort_order: 0 }
    appState.cachedPublicSettings.custom_menu_items = [custom]
    adminState.customMenuItems = [{ ...custom, visibility: 'admin' }]
    route.path = '/custom/shared'
    mountShell()
    expect(workspaceButton(true).text()).toBe('Personal')
  })
})

describe('merged lottery navigation', () => {
  it('keeps enabled lottery reachable after personal extensions are hidden', async () => {
    authState.user = { id: 52, role: 'user' }
    route.path = '/lottery'
    appState.cachedPublicSettings.lottery_enabled = true
    mountShell()
    expect(wrapper!.get('a[href="/lottery"]').attributes('aria-current')).toBe('page')
    expect(navigation!.searchItems.value.some(item => item.children?.some(child => child.path === '/lottery'))).toBe(true)
    appState.cachedPublicSettings.lottery_enabled = false
    await nextTick()
    expect(wrapper!.find('a[href="/lottery"]').exists()).toBe(false)
  })
})

describe('credential operations navigation', () => {
  it('shows grants only for a registered route and keeps admin tools scoped to authorized workspaces', async () => {
    route.path = '/keys'
    authState.user = { id: 41, role: 'user' }
    const view = mountShell()
    expect(hasLink('/settings/app-grants')).toBe(false)
    mocks.getRoutes.mockReturnValue([{ path: '/settings/app-grants' }])
    authState.isSimpleMode = true
    await nextTick()
    const paths = () => buildFeatureSearchEntries(navigation!.searchItems.value).map(entry => entry.path)
    expect(view.findAll('a[href="/settings/app-grants"]')).toHaveLength(1)
    expect(paths()).not.toContain('/admin/oauth-apps')
    expect(paths()).not.toContain('/admin/usage-discount')
    authState.user = { id: 41, role: 'admin' }
    await nextTick()
    expect(paths().filter(path => path === '/settings/app-grants')).toHaveLength(1)
    expect(paths().filter(path => path === '/admin/oauth-apps')).toHaveLength(1)
    expect(paths()).not.toContain('/admin/usage-discount')
    route.path = '/admin/usage-discount'
    authState.isSimpleMode = false
    await nextTick()
    expect(paths()).toContain('/admin/usage-discount')
    adminState.smartOpsHiddenMenuItems = ['/admin/usage-discount']
    await nextTick()
    expect(paths()).not.toContain('/admin/usage-discount')
  })

  it('files smart operations pages under the section they belong to and preserves simple mode', async () => {
    route.path = '/admin/load-balancer'
    mountShell()
    const paths = () => buildFeatureSearchEntries(navigation!.searchItems.value).map(entry => entry.path)
    expect(navigation!.activeLocation.value?.section.key).toBe('system')
    expect(wrapper!.get('.section-tabs a[href="/admin/load-balancer"]').attributes('aria-current')).toBe('page')
    expect(paths().filter(path => path === '/admin/load-balancer')).toHaveLength(1)
    expect(paths()).toContain('/admin/collaboration')
    authState.isSimpleMode = true
    await nextTick()
    expect(paths()).toContain('/admin/load-balancer')
    expect(paths()).not.toContain('/admin/collaboration')
  })

  it('lists only V2 in the sidebar and search even with no menu items hidden', () => {
    mountShell()
    const group = tree('adminNavItems').find(item => item.path === '/admin/smart-ops')
    const sidebar = group?.children?.map(item => item.path) ?? []
    const search = buildFeatureSearchEntries(navigation!.searchItems.value).map(entry => entry.path)
    for (const paths of [sidebar, search]) {
      expect(paths).toContain('/admin/token-guard-v2')
      for (const retired of ['/admin/token-guard', '/admin/harvest-flow', '/admin/astra-gateway']) {
        expect(paths).not.toContain(retired)
      }
    }
  })
})

describe('optional smart operations navigation', () => {
  it('keeps console order, translated settings labels and the console-specific notices', async () => {
    mountShell()
    const children = () => navigation!.adminNavItems.value.find(item => item.path === '/admin/smart-ops')!.children!
    expect(children().map(item => item.path)).toEqual([
      '/admin/lottery', '/admin/auto-config', '/admin/priority-scheduling', '/admin/qqbot/overview',
      '/admin/channel-config', '/admin/profit-operations', '/admin/account-quality', '/admin/controlled-experiments', '/admin/pelican-tests',
      '/admin/group-cache-tests', '/admin/request-captures', '/admin/token-guard-v2', '/admin/ai-ops',
      '/admin/usage-discount', '/admin/load-balancer', '/admin/collaboration', '/admin/oauth-apps',
    ])
    expect(children().filter(item => item.noticeId).map(item => [item.path, item.noticeId])).toEqual([
      ['/admin/auto-config', NEW_FEATURE_NOTICES.oauthInitialModelSelection],
      ['/admin/priority-scheduling', NEW_FEATURE_NOTICES.prioritySchedulingDashboard],
      ['/admin/qqbot/overview', NEW_FEATURE_NOTICES.qqCommunity],
      ['/admin/channel-config', NEW_FEATURE_NOTICES.channelConfig],
      ['/admin/profit-operations', NEW_FEATURE_NOTICES.providerProfit],
      ['/admin/account-quality', NEW_FEATURE_NOTICES.qualityRetestRest],
      ['/admin/ai-ops', NEW_FEATURE_NOTICES.aiOpsCodex],
      ['/admin/usage-discount', NEW_FEATURE_NOTICES.usageDiscountPreview],
    ])
    locale.value = 'zh'
    await nextTick()
    const labels = new Map(children().map(item => [item.path, item.label]))
    for (const { path, label } of SMART_OPS_MENU_ITEMS) expect(labels.get(path)).toBe(`zh:${label}`)
    expect(labels.get('/admin/ai-ops')).toBe('zh:aiOps.title')
  })

  it('applies settings only to the sidebar and search, after the request capture gate', async () => {
    adminState.smartOpsHiddenMenuItems = SMART_OPS_MENU_ITEMS.map(item => item.path)
    mountShell()
    const group = () => tree('adminNavItems').find(item => item.path === '/admin/smart-ops')
    expect(group()).toBeUndefined()
    for (const path of ['/admin/ai-ops', '/admin/profit-operations']) {
      for (const paths of directoryPaths()) expect(paths).not.toContain(path)
      adminState.smartOpsHiddenMenuItems = adminState.smartOpsHiddenMenuItems.filter(item => item !== path)
      await nextTick()
      for (const paths of directoryPaths()) expect(paths.filter(item => item === path)).toHaveLength(1)
    }
    adminState.requestCaptureEnabled = false
    adminState.smartOpsHiddenMenuItems = []
    await nextTick()
    expect(group()?.children?.some(item => item.path === '/admin/request-captures')).toBe(false)
    expect(group()?.children?.some(item => item.path === '/admin/ai-ops')).toBe(true)
    adminState.requestCaptureEnabled = true
    await nextTick()
    expect(buildFeatureSearchEntries(navigation!.searchItems.value).filter(item => item.path === '/admin/request-captures')).toHaveLength(1)
  })

  it('keeps QQ selected in Messages across its local pages', async () => {
    mountShell()
    for (const name of ['overview', 'setup', 'groups', 'config', 'activities', 'bindings', 'records']) {
      route.path = `/admin/qqbot/${name}`
      await nextTick()
      expect(navigation!.activeLocation.value?.section.key).toBe('messages')
      const selected = wrapper!.findAll('.section-tabs a[aria-current="page"]')
      expect(selected).toHaveLength(1)
      expect(selected[0].attributes('href')).toBe('/admin/qqbot/overview')
    }
  })
  it('omits request capture when the underlying service is disabled', () => {
    adminState.requestCaptureEnabled = false
    mountShell()
    expect(buildFeatureSearchEntries(navigation!.searchItems.value).map(item => item.path)).not.toContain('/admin/request-captures')
  })
  it.each(['/admin/qqbot/overview', '/admin/oauth-apps', '/admin/controlled-experiments', '/admin/request-captures', '/admin/group-cache-tests'])('hides %s by default and exposes it once under smart operations for opted-in admins', async path => {
    adminState.smartOpsHiddenMenuItems = [...DEFAULT_SMART_OPS_HIDDEN_MENU_ITEMS]
    mountShell()
    const hasEntry = () => tree('adminNavItems').find(item => item.path === '/admin/smart-ops')?.children?.some(child => child.path === path)
    const matchingEntries = () => buildFeatureSearchEntries(navigation!.searchItems.value).filter(entry => entry.path === path)
    expect(hasEntry()).toBe(false)
    expect(matchingEntries()).toHaveLength(0)
    adminState.smartOpsHiddenMenuItems = []
    await nextTick()
    expect(hasEntry()).toBe(true)
    expect(matchingEntries()).toHaveLength(1)
    expect(tree('adminNavItems').some(item => item.path === path)).toBe(false)
    authState.user = { id: 52, role: 'observer' }
    await nextTick()
    expect(tree('adminNavItems')).toEqual([])
    expect(matchingEntries()).toHaveLength(0)
  })
})
