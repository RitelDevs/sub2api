import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, defineStore, disposePinia, setActivePinia, type Pinia } from 'pinia'
import { reactive, ref } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppLayout from '../AppLayout.vue'
import CustomerSidebarSummary from '../customer/CustomerSidebarSummary.vue'
import zh from '@/i18n/locales/zh'
import { redirectLegacyRedeem } from '@/router/legacyRedeemRedirect'
import type { PublicSettings, User } from '@/types'

const fixture = vi.hoisted(() => ({ today: vi.fn(), autoCredit: vi.fn(), payment: vi.fn() }))
const useAuth = defineStore('auth', {
  state: () => ({
    user: { id: 1177, role: 'user', balance: 1280.5 } as Pick<User, 'id' | 'role' | 'balance'> | null,
    isAuthenticated: true, isSimpleMode: false, sessionIdentity: 'test',
  }),
  getters: {
    isAdmin: state => state.user?.role === 'admin',
    isObserver: state => state.user?.role === 'observer',
  },
})
const app = reactive({
  mobileOpen: false, backendModeEnabled: false,
  cachedPublicSettings: {} as Partial<PublicSettings>,
  setMobileOpen(value: boolean) { app.mobileOpen = value },
})
vi.mock('@/stores/auth', () => ({ useAuthStore: () => useAuth() }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores', () => ({
  useAuthStore: () => useAuth(), useAppStore: () => app,
  useSupportTicketStore: () => ({ userUnread: 0, adminPending: 0 }),
  useAdminSettingsStore: () => ({ customMenuItems: [], smartOpsHiddenMenuItems: [], fetch: vi.fn() }),
}))
vi.mock('@/composables/useBatchImageAccess', () => ({
  useBatchImageAccess: () => ({ canUseBatchImage: ref(false), refreshBatchImageAccess: vi.fn() }),
}))
vi.mock('@/api/usage', () => ({ usageAPI: { getDashboardTodayStats: fixture.today } }))
vi.mock('@/api/autoCredit', () => ({ getMyAutoCredit: fixture.autoCredit }))
vi.mock('@/api/payment', () => ({ paymentAPI: { getConfig: fixture.payment } }))
vi.mock('../ConsoleHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('../ConsoleAccount.vue', () => ({ default: { template: '<span />' } }))

let pinia: Pinia
enableAutoUnmount(afterEach)
beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  app.mobileOpen = false
  app.backendModeEnabled = false
  app.cachedPublicSettings = { payment_enabled: true, teams_enabled: true }
  fixture.today.mockReset().mockResolvedValue({ today_actual_cost: 96.35 })
  fixture.autoCredit.mockReset().mockResolvedValue({ enabled: true, outstanding: '0' })
  fixture.payment.mockReset().mockResolvedValue({ data: { enabled: false } })
})
afterEach(() => { disposePinia(pinia) })
const i18n = () => createI18n({ legacy: false, locale: 'zh', messages: { zh } })
function mountCard(showPurchase = true) {
  return mount(CustomerSidebarSummary, {
    props: { showPurchase },
    global: {
      plugins: [pinia, i18n()],
      stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } },
    },
  })
}

describe('customer balance summary', () => {
  it('shows balance and today usage with top-up and usage shortcuts, and no explanatory extras', async () => {
    const wrapper = mountCard()
    await flushPromises()
    expect(wrapper.get('[data-testid="sidebar-balance"]').text()).toBe('$1,280.50')
    expect(wrapper.get('[data-testid="sidebar-today-cost"]').text()).toBe('$96.35')
    expect(fixture.today).toHaveBeenCalledTimes(1)
    expect(wrapper.get('a[href="/purchase"]').text()).toBe('充值')
    expect(wrapper.get('a[href="/usage"]').text()).toBe('用量')
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('时区')
    expect(wrapper.text()).not.toContain('摘要更新于')
  })

  it.each([true, false])('keeps existing debt on the balance line (advances enabled=%s)', async enabled => {
    fixture.autoCredit.mockResolvedValue({ enabled, outstanding: '5000' })
    const wrapper = mountCard()
    await flushPromises()
    const balance = wrapper.get('[data-testid="sidebar-balance"]')
    const outstanding = wrapper.get('[data-testid="sidebar-outstanding"]')
    expect(outstanding.text()).toBe('（待付款：$5,000.00）')
    expect(outstanding.element.parentElement).toBe(balance.element.parentElement)
    expect(outstanding.classes()).not.toContain('block')
    expect(balance.classes()).toContain('shrink-0')
    expect(outstanding.classes()).toContain('min-w-0')
    expect(outstanding.classes()).toContain('truncate')
  })

  it('omits zero or unavailable credit and falls back to redemption without paid top-up', async () => {
    const clean = mountCard(false)
    await flushPromises()
    expect(clean.find('[data-testid="sidebar-outstanding"]').exists()).toBe(false)
    expect(clean.get('a[href="/redeem"]').text()).toBe('充值')
    fixture.autoCredit.mockRejectedValue(new Error('offline'))
    const failing = mountCard()
    await flushPromises()
    expect(failing.find('[data-testid="sidebar-outstanding"]').exists()).toBe(false)
    expect(failing.get('[data-testid="sidebar-balance"]').text()).toBe('$1,280.50')
  })

  it('shows a dash for unknown balance and usage', async () => {
    useAuth().user = null
    const wrapper = mountCard()
    await flushPromises()
    expect(wrapper.get('[data-testid="sidebar-balance"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="sidebar-today-cost"]').text()).toBe('—')
    expect(fixture.today).not.toHaveBeenCalled()
    expect(fixture.autoCredit).not.toHaveBeenCalled()
  })
})

async function mountConsole(path = '/dashboard') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/billing', component: { template: '<div />' } },
      { path: '/redeem', redirect: redirectLegacyRedeem },
      { path: '/:pathMatch(.*)*', component: { template: '<div />' } },
    ],
  })
  await router.push(path)
  const view = mount(AppLayout, { attachTo: document.body, global: { plugins: [pinia, router, i18n()] } })
  const open = async () => {
    await view.get('.dock button').trigger('click')
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  }
  return { view, router, open }
}
const card = () => document.querySelector<HTMLElement>('[data-testid="customer-sidebar-summary"]')
function expectNoSummary() {
  expect(card()).toBeNull()
  expect(fixture.today).not.toHaveBeenCalled()
  expect(fixture.autoCredit).not.toHaveBeenCalled()
}

describe('customer summary in the mobile menu', () => {
  it('keeps the desktop rail free of summary requests and closes the drawer even on the current route', async () => {
    const { view, router, open } = await mountConsole()
    for (const path of ['/dashboard', '/teams/7', '/billing', '/usage']) {
      await router.push(path)
      await flushPromises()
      expectNoSummary()
      for (const href of ['/usage?view=analysis', '/purchase', '/teams']) {
        expect(view.findAll(`.rail nav a[href="${href}"]`)).toHaveLength(1)
      }
      if (path === '/billing') expect(view.findAll('.section-tabs a[href="/billing"]')).toHaveLength(1)
    }
    await open()
    expect(document.querySelectorAll('[role="dialog"] [data-testid="customer-sidebar-summary"]')).toHaveLength(1)
    expect(fixture.today).toHaveBeenCalledTimes(1)
    expect(fixture.autoCredit).toHaveBeenCalledTimes(1)
    card()!.querySelector<HTMLAnchorElement>('a[href="/usage"]')!.click()
    await flushPromises()
    expect(app.mobileOpen).toBe(false)
    expect(card()).toBeNull()
    useAuth().user!.balance += 1
    await flushPromises()
    expect(fixture.today).toHaveBeenCalledTimes(1)
    expect(fixture.autoCredit).toHaveBeenCalledTimes(1)
  })

  it('aborts a pending usage request on close and fetches fresh data when reopened', async () => {
    fixture.today.mockReturnValueOnce(new Promise(() => {}))
    const { open } = await mountConsole()
    await open()
    const signal = fixture.today.mock.calls[0][1].signal
    expect(signal.aborted).toBe(false)
    document.querySelector<HTMLButtonElement>('[role="dialog"] .modal-close')!.click()
    await flushPromises()
    expect(signal.aborted).toBe(true)
    await open()
    expect(card()!.querySelector('[data-testid="sidebar-today-cost"]')?.textContent).toBe('$96.35')
    expect(fixture.today).toHaveBeenCalledTimes(2)
  })

  it.each(['anonymous', 'admin', 'observer', 'simple', 'backend', 'management'])('does not load either resource in %s mode', async mode => {
    const auth = useAuth()
    if (mode === 'anonymous') auth.isAuthenticated = false
    if (mode === 'admin' || mode === 'observer') auth.user!.role = mode
    auth.isSimpleMode = mode === 'simple'
    app.backendModeEnabled = mode === 'backend'
    const { open } = await mountConsole(mode === 'management' ? '/admin/dashboard' : '/dashboard')
    await open()
    expectNoSummary()
  })

  it('drops the old account’s data and ignores its pending credit when identity or eligibility changes', async () => {
    let finish!: (value: { outstanding: string }) => void
    fixture.autoCredit.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const { open } = await mountConsole()
    await open()
    fixture.today.mockResolvedValueOnce({ today_actual_cost: 0 })
    useAuth().user = { id: 1188, role: 'user', balance: 12.3456 }
    await flushPromises()
    finish({ outstanding: '5000' })
    await flushPromises()
    expect(fixture.today).toHaveBeenCalledTimes(2)
    expect(fixture.autoCredit).toHaveBeenCalledTimes(2)
    expect(card()!.textContent).toContain('$12.3456')
    expect(card()!.textContent).toContain('$0.00')
    expect(card()!.querySelector('[data-testid="sidebar-outstanding"]')).toBeNull()
    useAuth().user!.role = 'observer'
    await flushPromises()
    expect(card()).toBeNull()
  })

  it.each([
    { payment: true, disabled: false, target: '/purchase' },
    { payment: false, disabled: false, target: '/billing?tab=redeem' },
    { payment: true, disabled: true, target: '/billing?tab=redeem' },
  ])('closes on top-up and lands on $target (payment=$payment, disabled=$disabled)', async ({ payment, disabled, target }) => {
    app.cachedPublicSettings = { payment_enabled: payment, payment_balance_disabled: disabled }
    const { open, router } = await mountConsole()
    await open()
    card()!.querySelector<HTMLAnchorElement>('a')!.click()
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe(target)
    expect(app.mobileOpen).toBe(false)
  })

  it('follows protected merchant access when public payment is off', async () => {
    app.cachedPublicSettings.payment_enabled = false
    fixture.payment.mockResolvedValueOnce({ data: { enabled: true, merchant_test_access: true } })
    const { open } = await mountConsole()
    await open()
    expect(card()!.querySelector('a[href="/purchase"]')).not.toBeNull()
    expect(fixture.payment).toHaveBeenCalledTimes(1)
  })
})
