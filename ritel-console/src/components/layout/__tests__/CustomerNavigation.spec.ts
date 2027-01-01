import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createPinia } from 'pinia'
import { reactive } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppLayout from '../AppLayout.vue'
import FeatureSearch from '../FeatureSearch.vue'
import zh from '@/i18n/locales/zh'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { buildFeatureSearchEntries } from '@/utils/featureSearch'
import type { CustomMenuItem, PublicSettings, User } from '@/types'

const services = vi.hoisted(() => ({ keys: vi.fn(), payment: vi.fn(), settings: vi.fn() }))
const auth = reactive({
  user: { id: 1177, role: 'user' } as Pick<User, 'id' | 'role' | 'supplier_id' | 'usage_wrapped_enabled'>,
  isAuthenticated: true, sessionIdentity: 'test', isSimpleMode: false,
  get isAdmin() { return this.user.role === 'admin' },
  get isObserver() { return this.user.role === 'observer' },
})
const app = reactive({
  mobileOpen: false, backendModeEnabled: false, docUrl: '', cachedPublicSettings: {} as Partial<PublicSettings>,
  setMobileOpen(value: boolean) { app.mobileOpen = value },
})
const admin = reactive({
  customMenuItems: [] as CustomMenuItem[], smartOpsHiddenMenuItems: [] as string[],
  sidebarHiddenMenuItems: [] as string[], fetch: services.settings, paofuOpsEnabled: undefined as boolean | undefined,
})
vi.mock('@/stores', () => ({
  useAuthStore: () => auth, useAppStore: () => app, useAdminSettingsStore: () => admin,
  useSupportTicketStore: () => ({ userUnread: 123, adminPending: 2 }),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/api/payment', () => ({ paymentAPI: { getConfig: services.payment } }))
vi.mock('@/composables/useBatchImageAccess', () => ({
  useBatchImageAccess: () => ({ canUseBatchImage: { value: false }, refreshBatchImageAccess: services.keys }),
}))

let wrapper: VueWrapper
const optional = ['/connect', '/billing', '/video-tasks', '/settings/app-grants']
const noticeKey = 'sub2api:new-feature-notices:v1:1177'
beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  vi.clearAllMocks()
  auth.user = { id: 1177, role: 'user' }
  auth.isSimpleMode = app.mobileOpen = app.backendModeEnabled = false
  app.docUrl = 'https://example.com/docs'
  app.cachedPublicSettings = { payment_enabled: true, subscription_enabled: true, support_ticket_enabled: true, channel_monitor_enabled: true }
  admin.customMenuItems = []
  admin.smartOpsHiddenMenuItems = []
  admin.sidebarHiddenMenuItems = []
  services.payment.mockResolvedValue({ data: { enabled: false } })
})
afterEach(() => { wrapper?.unmount(); document.body.innerHTML = ''; vi.restoreAllMocks() })

async function setup(path = '/dashboard', enabled = optional) {
  // Keep optional routes distinct from the fallback record, just like a reduced installation.
  const routes = ['/dashboard', '/keys', '/usage', '/custom/:id', '/support-tickets/:id', '/supplier/:section?', ...enabled, '/:pathMatch(.*)*']
  const router = createRouter({ history: createMemoryHistory(), routes: routes.map(path => ({ path, name: path === '/custom/:id' ? 'CustomPage' : undefined, component: { template: '<div />' } })) })
  await router.push(path)
  wrapper = mount(AppLayout, { attachTo: document.body, global: {
    plugins: [createPinia(), router, createI18n({ legacy: false, locale: 'zh', messages: { zh } })],
    stubs: { CustomerSidebarSummary: true, VersionBadge: true, HeaderNotice: true, AnnouncementBell: true, LocaleSwitcher: true },
  } })
  await flushPromises()
  return router
}
function directory() {
  const search = wrapper.findComponent(FeatureSearch)
  return search.exists() ? buildFeatureSearchEntries(search.props('items')).map(entry => entry.path) : []
}
function rail() { return wrapper.findAll('.rail .nav-item[href^="/"]').map(link => link.attributes('href')) }
async function switchWorkspace() {
  await wrapper.get('.rail-workspace [aria-checked="false"]').trigger('click')
  await flushPromises()
}
async function search(query = '') {
  await wrapper.get('.search-trigger').trigger('click')
  await flushPromises()
  const input = new DOMWrapper(document.querySelector<HTMLInputElement>('[role="combobox"]')!)
  await input.setValue(query)
  return input
}
const notice = (path: string) => `a[href="${path}"] + .tab-notice button, .nav-item[href="${path}"] + [data-testid="new-feature-badge"]`

describe('2027 console navigation', () => {
  it('updates the annual rail and search together when the site or account changes', async () => {
    const path = '/usage/wrapped'
    await setup('/dashboard', [...optional, path])
    expect([...rail(), ...directory()]).not.toContain(path)
    auth.user.usage_wrapped_enabled = true
    await flushPromises()
    expect(rail()).toContain(path)
    expect(directory()).toContain(path)
    app.cachedPublicSettings.subsite_id = 9
    await flushPromises()
    expect([...rail(), ...directory()]).not.toContain(path)
    app.cachedPublicSettings.subsite_id = null
    auth.user = { id: 511, role: 'user', usage_wrapped_enabled: false }
    await flushPromises()
    expect([...rail(), ...directory()]).not.toContain(path)
  })

  it('keeps hidden custom pages addressable and retains their workspace and title', async () => {
    auth.user.role = 'admin'
    const item = { id: 'docs', label: 'Docs', visibility: 'user' as const, icon_svg: '', url: 'https://example.com', sort_order: 1 }
    app.cachedPublicSettings.custom_menu_items = [item]
    admin.customMenuItems = [{ ...item, id: 'tools', label: 'Tools', visibility: 'admin' }]
    const router = await setup('/custom/docs')
    expect(rail()).toContain('/custom/docs')
    app.cachedPublicSettings.custom_menu_items[0].hide_in_sidebar = true
    await flushPromises()
    expect(directory()).not.toContain('/custom/docs')
    await router.push('/custom/tools')
    expect(rail()).toContain('/custom/tools')
    admin.customMenuItems[0].hide_in_sidebar = true
    await flushPromises()
    expect(rail()).not.toContain('/custom/tools')
    expect(directory()).not.toContain('/custom/tools')
    expect(directory()).toContain('/admin/settings')
    expect(wrapper.get('h1').text()).toBe('Tools')
  })

  it('filters optional links before grouping and search, but keeps direct access', async () => {
    const hidden = [...optional, '/security-records']
    app.cachedPublicSettings.sidebar_hidden_menu_items = hidden
    const router = await setup()
    for (const path of hidden) expect([...rail(), ...directory()]).not.toContain(path)
    await wrapper.get('.rail .account-pill').trigger('click')
    expect(wrapper.find('a[href="/security-records"]').exists()).toBe(false)
    await search()
    expect(document.querySelector('[role=listbox]')!.textContent).not.toMatch(/已授权应用|视频任务|安全记录/)
    await router.push('/connect')
    expect(router.currentRoute.value.path).toBe('/connect')
    app.cachedPublicSettings.sidebar_hidden_menu_items = []
    await flushPromises()
    expect(directory()).toEqual(expect.arrayContaining(hidden))
    expect(wrapper.get('.rail a[href="/connect"]').attributes('aria-current')).toBe('page')
  })

  it.each([false, true])('applies combined preferences to nested and simple-mode links (simple=%s)', async simple => {
    auth.user.role = 'admin'
    auth.isSimpleMode = simple
    app.cachedPublicSettings.sidebar_hidden_menu_items = ['/settings/app-grants']
    admin.sidebarHiddenMenuItems = ['/connect', '/admin/media-generation', '/admin/proxies', '/admin/ip-audit', '/admin/redeem', '/admin/promo-codes']
    await setup('/admin/accounts')
    for (const path of [...admin.sidebarHiddenMenuItems, '/settings/app-grants']) expect(directory()).not.toContain(path)
    expect(wrapper.find('.section-tabs a[href="/admin/proxies"]').exists()).toBe(false)
    expect(directory()).toContain('/admin/settings')
    if (!simple) {
      await switchWorkspace()
      expect(directory()).not.toContain('/connect')
      expect(directory()).not.toContain('/settings/app-grants')
    }
  })

  it('keeps one desktop entry per task, a grouped dock and no duplicate account card', async () => {
    app.cachedPublicSettings.teams_enabled = true
    const router = await setup()
    for (const path of ['/dashboard', '/teams/7']) {
      await router.push(path)
      expect(wrapper.find('[data-testid="customer-sidebar-summary"]').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('今日已用')
      for (const destination of ['/keys', '/usage?view=analysis', '/usage?view=records', '/billing', '/teams']) {
        expect(rail().filter(link => link === destination)).toHaveLength(1)
      }
      expect(wrapper.findAll('.dock a[href^="/usage"]')).toHaveLength(1)
    }
    expect(wrapper.get('.rail a[href="/teams"]').attributes('aria-current')).toBe('page')
  })

  it('keeps video tasks available in the drawer and search for ordinary users only', async () => {
    await setup()
    expect(directory()).toContain('/video-tasks')
    await wrapper.get('.dock button').trigger('click')
    await flushPromises()
    expect(document.querySelector('[role=dialog] a[href="/video-tasks"]')).not.toBeNull()
    auth.user.role = 'admin'
    await flushPromises()
    expect(directory()).not.toContain('/video-tasks')
    expect(document.querySelector('[role=dialog] a[href="/video-tasks"]')).toBeNull()
  })

  it('uses the configured guide safely and links to Visora', async () => {
    await setup()
    expect(wrapper.get('a[href="https://example.com/docs"]').attributes('rel')).toBe('noopener noreferrer')
    expect(wrapper.get('a[href="https://visora.ritel.si"]').text()).toBe('Visora')
    app.docUrl = 'javascript:alert(1)'
    await flushPromises()
    expect(wrapper.find('a[href^="javascript:"]').exists()).toBe(false)
  })

  it('does not mistake the fallback for optional hubs, and preserves capped unread counts', async () => {
    await setup('/dashboard', [])
    for (const path of optional) expect(directory()).not.toContain(path)
    expect(rail()).toContain('/keys')
    expect(wrapper.get('.rail a[href="/support-tickets"] .nav-badge').text()).toBe('99+')
    expect(wrapper.get('.rail a[href="/support-tickets"] .nav-badge').attributes('aria-label')).toContain('123')
  })

  it('offers grants independently of connect, including simple management', async () => {
    await setup('/dashboard', ['/settings/app-grants'])
    expect(wrapper.get('.rail details a[href="/settings/app-grants"]').exists()).toBe(true)
    expect(directory()).not.toContain('/connect')
    auth.user.role = 'admin'
    auth.isSimpleMode = true
    await flushPromises()
    expect(directory().filter(path => path === '/settings/app-grants')).toHaveLength(1)
  })

  it('uses one billing entry for balance, orders and redemption', async () => {
    await setup('/billing?tab=redeem')
    expect(rail()).toContain('/billing')
    expect(directory()).not.toContain('/redeem')
    expect(wrapper.get('.section-tabs a[aria-current="page"]').attributes('href')).toBe('/billing')
    expect(wrapper.find('.section-tabs a[href="/orders"]').exists()).toBe(true)
  })

  it('filters payment, subscription, tickets and batch images before grouping and searching', async () => {
    Object.assign(app.cachedPublicSettings, { payment_enabled: false, subscription_enabled: false, support_ticket_enabled: false })
    await setup()
    for (const path of ['/purchase', '/orders', '/subscriptions', '/support-tickets', '/batch-image']) expect(directory()).not.toContain(path)
    await search()
    const options = document.querySelector('[role=listbox]')!.textContent!
    expect(options).toContain('API 密钥')
    expect(options).not.toMatch(/我的订单|系统设置|网站工单/)
  })

  it('reveals nested routes and reopens folded tools on a repeated search selection', async () => {
    const router = await setup('/support-tickets/42')
    expect(wrapper.get('.rail a[href="/support-tickets"]').attributes('aria-current')).toBe('page')
    await router.push('/settings/app-grants')
    const tools = wrapper.get('details').element as HTMLDetailsElement
    expect(tools.open).toBe(true)
    tools.open = false
    const input = await search('/settings/app-grants')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(tools.open).toBe(true)
    expect(router.currentRoute.value.path).toBe('/settings/app-grants')
  })

  it('preserves simple mode and excludes backend-only customers from search', async () => {
    auth.isSimpleMode = true
    await setup()
    expect(rail()).toContain('/connect')
    for (const path of ['/usage?view=analysis', '/usage?view=records', '/purchase', '/billing', '/redeem']) expect(directory()).not.toContain(path)
    app.backendModeEnabled = true
    await flushPromises()
    expect(wrapper.find('.search-trigger').exists()).toBe(false)
    expect(rail()).toEqual([])
  })

  it('keeps QQ active on nested routes and clears it when leaving', async () => {
    auth.user.role = 'admin'
    const router = await setup('/admin/qqbot/records')
    expect(wrapper.get('.section-tabs a[aria-current="page"]').attributes('href')).toBe('/admin/qqbot/overview')
    await router.push('/admin/lottery')
    expect(wrapper.get('.section-tabs a[aria-current="page"]').attributes('href')).toBe('/admin/lottery')
  })

  it('puts load balancing and collaboration in their own management sections and respects simple mode', async () => {
    auth.user.role = 'admin'
    const router = await setup()
    expect(directory()).not.toContain('/admin/load-balancer')
    expect(directory()).not.toContain('/admin/collaboration')
    await router.push('/admin/load-balancer')
    expect(wrapper.get('.section-tabs a[aria-current="page"]').attributes('href')).toBe('/admin/load-balancer')
    expect(directory()).toContain('/admin/collaboration')
    auth.isSimpleMode = true
    await flushPromises()
    expect(directory()).toContain('/admin/load-balancer')
    expect(directory()).toContain('/admin/ai-ops')
    for (const path of ['/admin/usage-discount', '/admin/collaboration', '/admin/lottery']) expect(directory()).not.toContain(path)
  })

  it.each((['admin', 'user', 'observer'] as const).flatMap(role => [false, true].flatMap(backend =>
    [false, true].map(simple => ({ role, backend, simple }))
  )))('scopes both workspaces for $role (backend=$backend, simple=$simple)', async ({ role, backend, simple }) => {
    auth.user.role = role
    app.backendModeEnabled = backend
    auth.isSimpleMode = simple
    const management = role !== 'user'
    const personal = role === 'admin' ? !simple : !backend
    await setup(personal ? '/dashboard' : management ? '/admin/accounts' : '/dashboard')
    expect(wrapper.find('.rail-workspace').exists()).toBe(personal && management)
    if (personal) {
      const paths = directory()
      for (const path of ['/keys', '/profile', '/dashboard']) expect(paths).toContain(path)
      expect(paths.includes('/usage?view=records')).toBe(!simple || role === 'observer')
      expect(paths.some(path => path.startsWith('/admin/'))).toBe(false)
      expect(paths.includes('/video-tasks')).toBe(!simple && role === 'user')
      if (management) await switchWorkspace()
    }
    if (management) {
      const paths = directory()
      expect(paths).toContain('/admin/accounts')
      expect(paths.includes('/admin/users')).toBe(role === 'admin' && !simple)
      expect(paths.includes('/admin/suppliers')).toBe(role === 'admin')
      expect(paths.includes('/admin/profit-operations')).toBe(role === 'admin')
      expect(paths).not.toContain('/profile')
      if (role === 'observer') expect(paths).toEqual(backend ? ['/admin/accounts', '/usage?view=records'] : ['/admin/accounts'])
    } else if (backend) expect(directory()).toEqual([])
  })

  it('keeps legacy supplier management until an explicit menu preference is available', async () => {
    auth.user.role = 'admin'
    await setup('/admin/accounts')
    try {
      expect(directory()).toContain('/admin/suppliers')
      admin.paofuOpsEnabled = false
      await flushPromises()
      expect(directory()).not.toContain('/admin/suppliers')
      admin.paofuOpsEnabled = true
      await flushPromises()
      expect(directory()).toContain('/admin/suppliers')
    } finally { admin.paofuOpsEnabled = undefined }
  })

  it('limits observer search by workspace and feature switches, and closes the drawer on selection', async () => {
    auth.user.role = 'observer'
    auth.isSimpleMode = true
    Object.assign(app.cachedPublicSettings, { payment_enabled: false, subscription_enabled: false, support_ticket_enabled: false })
    const router = await setup()
    await search()
    const results = document.querySelector('[role=listbox]')!.textContent!
    expect(results).toContain('API 密钥')
    expect(results).toContain('个人资料')
    expect(results).not.toMatch(/我的订单|我的订阅|网站工单|用户管理|系统设置|账号管理/)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    await switchWorkspace()
    expect(router.currentRoute.value.path).toBe('/admin/accounts')
    expect(directory()).toEqual(['/admin/accounts'])
    app.backendModeEnabled = true
    await wrapper.get('.dock button').trigger('click')
    await flushPromises()
    expect(app.mobileOpen).toBe(true)
    await wrapper.get('.dock a[href="/usage?view=records"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/usage?view=records')
    expect(app.mobileOpen).toBe(false)
  })

  it.each(['user', 'admin'] as const)('keeps the owner notice independent of collaboration for %s', async role => {
    auth.user.role = role
    app.cachedPublicSettings.subsites_enabled = true
    localStorage.setItem(noticeKey, JSON.stringify([NEW_FEATURE_NOTICES.companyCollaboration]))
    await setup('/my-sites')
    await wrapper.get(notice('/my-sites')).trigger('click')
    expect(wrapper.find(notice('/my-sites')).exists()).toBe(false)
    expect(JSON.parse(localStorage.getItem(noticeKey)!)).toEqual(expect.arrayContaining([
      NEW_FEATURE_NOTICES.companyCollaboration, NEW_FEATURE_NOTICES.subsiteConsole,
    ]))
    wrapper.unmount()
    await setup('/my-sites')
    expect(wrapper.find(notice('/my-sites')).exists()).toBe(false)
  })

  it('persists independent team, connect and billing notices without reviving older dismissals', async () => {
    auth.user.role = 'admin'
    app.cachedPublicSettings.teams_enabled = true
    localStorage.setItem(noticeKey, JSON.stringify([NEW_FEATURE_NOTICES.protocolFeatureSwitches, NEW_FEATURE_NOTICES.companyCollaboration]))
    const router = await setup('/teams')
    await wrapper.get(notice('/teams')).trigger('click')
    expect(wrapper.find(notice('/teams')).exists()).toBe(false)
    await wrapper.get(notice('/connect')).trigger('click')
    await router.push('/billing')
    expect(wrapper.find(notice('/billing')).exists()).toBe(true)
    expect(JSON.parse(localStorage.getItem(noticeKey)!)).toEqual(expect.arrayContaining([
      NEW_FEATURE_NOTICES.protocolFeatureSwitches, NEW_FEATURE_NOTICES.teamWorkspace, NEW_FEATURE_NOTICES.connectHub,
    ]))
    wrapper.unmount()
    await setup('/teams')
    expect(wrapper.find(notice('/connect')).exists()).toBe(false)
    expect(wrapper.find(notice('/teams')).exists()).toBe(false)
  })

  it('keeps supplier navigation, search and the account menu separate from personal tools', async () => {
    auth.user.supplier_id = 5
    app.cachedPublicSettings.payment_enabled = false
    const router = await setup('/supplier/accounts')
    const paths = ['/supplier', '/supplier/accounts', '/supplier/usage', '/supplier/billing']
    expect(directory()).toEqual(paths)
    expect(rail()).toEqual(paths)
    expect(wrapper.findAll('.dock a').map(link => link.attributes('href'))).toEqual(paths)
    expect(wrapper.get('.rail-logo').attributes('href')).toBe('/supplier')
    expect(wrapper.find('.rail-workspace').exists()).toBe(false)
    expect(wrapper.get('.rail a[aria-current="page"]').attributes('href')).toBe('/supplier/accounts')
    await wrapper.get('.rail .account-pill').trigger('click')
    expect(wrapper.find('.account-balance, a[href="/profile"], announcement-bell-stub').exists()).toBe(false)
    expect(wrapper.get('.account-menu').text()).toContain('退出登录')
    await wrapper.get('.dock a[href="/supplier/usage"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/supplier/usage')
    expect(services.keys).not.toHaveBeenCalled()
    expect(services.settings).not.toHaveBeenCalled()
    expect(services.payment).not.toHaveBeenCalled()
  })
})
