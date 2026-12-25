// Adapted from kiss-kedaya/sub2api 7c17e8a01 BillingView.spec.ts:
// reactive account/settings fixtures and feature-gated billing assertions.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { computed, reactive } from 'vue'
import BillingView from '../BillingView.vue'

const state = vi.hoisted(() => ({
  user: { id: 7, balance: 25.5, frozen_balance: 4 }, isAuthenticated: true, $onAction: () => () => {}, isAdmin: false, isSimpleMode: false, refreshUserIfCurrent: vi.fn(),
}))
const settings = vi.hoisted(() => ({ payment_enabled: true, subscription_enabled: true, payment_balance_disabled: false }))
const summaryAPI = vi.hoisted(() => ({ getDashboardTodayStats: vi.fn() }))
vi.mock('@/api/usage', () => ({ usageAPI: summaryAPI }))
vi.mock('@/navigation/useConsoleNavSource', () => ({
  useConsoleNav: () => ({ canPurchase: computed(() => app.cachedPublicSettings.payment_enabled && !auth.isSimpleMode) }),
}))
let auth: typeof state
let app: { cachedPublicSettings: typeof settings }
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('vue-i18n', async original => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('../UserOrdersView.vue', () => ({ __esModule: true, default: { template: '<div data-testid="orders">Existing orders</div>' } }))
vi.mock('../RedeemView.vue', () => ({ __esModule: true, default: { template: '<div data-testid="redeem">Existing redemption form and history</div>' } }))
enableAutoUnmount(afterEach)
beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  auth = reactive({ ...state, user: { id: 7, balance: 25.5, frozen_balance: 4 } })
  app = reactive({ cachedPublicSettings: { ...settings } })
  state.refreshUserIfCurrent.mockImplementation(async () => auth.user)
  summaryAPI.getDashboardTodayStats.mockResolvedValue({ today_actual_cost: 1.25 })
})
async function open(path = '/billing', initialProfile?: 'loaded' | Promise<void>) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: BillingView, meta: { initialProfile } }],
  })
  await router.push(path)
  const wrapper = mount(BillingView, { global: { plugins: [router, createPinia()], stubs: { AppLayout: { template: '<main><slot name="actions" /><slot /></main>' } } } })
  await flushPromises()
  return { wrapper, router }
}
describe('billing hub', () => {
  it('groups large balances and daily spending without changing fixed precision', async () => {
    auth.user.balance = 1234567.89
    auth.user.frozen_balance = 1257.34
    summaryAPI.getDashboardTodayStats.mockResolvedValueOnce({ today_actual_cost: 12589.38 })
    const { wrapper } = await open('/billing', 'loaded')
    expect(wrapper.get('[data-testid="billing-balance"]').text()).toBe('$1,234,567.89')
    expect(wrapper.get('[data-testid="billing-today"]').text()).toBe('$12,589.3800')
    expect(wrapper.get('[data-testid="billing-frozen"]').text()).toBe('$1,257.34')
    expect(wrapper.get('[data-testid="billing-total"]').text()).toBe('$1,235,825.23')
  })
  it('uses the initial central balance, including zero, and still loads daily spending', async () => {
    auth.user.balance = 0
    const { wrapper } = await open('/billing', 'loaded')
    expect(state.refreshUserIfCurrent).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="billing-balance"]').text()).toBe('$0.00')
    expect(wrapper.get('[data-testid="billing-today"]').text()).toBe('$1.2500')
    expect(summaryAPI.getDashboardTodayStats).toHaveBeenCalledTimes(1)
  })
  it('refreshes an incomplete initial balance and allows an explicit retry', async () => {
    auth.user.balance = Number.NaN
    state.refreshUserIfCurrent.mockRejectedValueOnce(new Error('offline'))
    const { wrapper } = await open('/billing', 'loaded')
    expect(wrapper.get('[role="alert"]').text()).toBe('billing.balanceMissing')
    auth.user.balance = 42
    await wrapper.get('[role="alert"] + button').trigger('click')
    await flushPromises()
    expect(state.refreshUserIfCurrent).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
  it('reports a discarded read even when the previous balance is available', async () => {
    state.refreshUserIfCurrent.mockResolvedValueOnce(null)
    const { wrapper } = await open()
    expect(wrapper.get('[role="alert"]').text()).toBe('billing.balanceError')
    expect(wrapper.get('[data-testid="billing-balance"]').text()).toBe('$25.50')
  })
  it('offers retry without a second automatic request when restoration returns no balance', async () => {
    auth.user.balance = Number.NaN
    const { wrapper } = await open('/billing', Promise.resolve())
    expect(state.refreshUserIfCurrent).not.toHaveBeenCalled()
    expect(wrapper.get('[role="alert"]').text()).toBe('billing.balanceMissing')
    auth.user.balance = 0
    await wrapper.get('[role="alert"] + button').trigger('click')
    await flushPromises()
    expect(state.refreshUserIfCurrent).toHaveBeenCalledOnce()
    expect(state.refreshUserIfCurrent).toHaveBeenCalledWith(7)
    expect(wrapper.get('[data-testid="billing-balance"]').text()).toBe('$0.00')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
  it('keeps the existing embedded order flow for old bookmarks and links back to redemption', async () => {
    const { wrapper, router } = await open('/billing?tab=orders')
    expect(wrapper.get('[data-testid="billing-balance"]').text()).toBe('$25.50')
    expect(wrapper.get('[data-testid="billing-frozen"]').text()).toBe('$4.00')
    expect(wrapper.get('[data-testid="billing-total"]').text()).toBe('$29.50')
    expect(wrapper.get('[data-testid="billing-today"]').text()).toBe('$1.2500')
    expect(summaryAPI.getDashboardTodayStats).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="orders"]').exists()).toBe(true)
    await wrapper.get('[data-testid="billing-tab-redeem"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('redeem')
    expect(wrapper.find('[data-testid="redeem"]').exists()).toBe(true)
    auth.user.balance = 42
    await flushPromises()
    expect(wrapper.get('[data-testid="billing-balance"]').text()).toBe('$42.00')
  })
  it.each(['/billing', '/billing?tab=redeem'])('offers direct actions and immediate redemption without nested navigation on %s', async path => {
    const { wrapper } = await open(path)
    expect(wrapper.get('[data-testid="billing-recharge"]').attributes('href')).toBe('/purchase?tab=recharge')
    expect(wrapper.get('[data-testid="billing-buy-subscription"]').attributes('href')).toBe('/purchase?tab=subscription')
    expect(wrapper.find('[data-testid="billing-tab-redeem"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="redeem"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="orders"]').exists()).toBe(false)
  })
  it('hides unavailable checkout and order surfaces and honors direct redemption URLs', async () => {
    app.cachedPublicSettings.payment_enabled = false
    app.cachedPublicSettings.subscription_enabled = false
    const { wrapper } = await open('/billing?tab=orders')
    expect(wrapper.find('[data-testid="orders"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="redeem"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="billing-recharge"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="billing-buy-subscription"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/subscriptions"]').exists()).toBe(false)
  })
  it('keeps subscriptions available when balance top-up is closed', async () => {
    app.cachedPublicSettings.payment_balance_disabled = true
    const { wrapper } = await open()
    expect(wrapper.find('[data-testid="billing-recharge"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="billing-buy-subscription"]').exists()).toBe(true)
  })
  it('mounts no money features and does not refresh in simple mode', async () => {
    auth.isSimpleMode = true
    const { wrapper } = await open()
    expect(wrapper.find('[data-testid="orders"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="redeem"]').exists()).toBe(false)
    expect(state.refreshUserIfCurrent).not.toHaveBeenCalled()
    expect(summaryAPI.getDashboardTodayStats).not.toHaveBeenCalled()
  })
  it('retains balance on refresh failure and lets users retry', async () => {
    state.refreshUserIfCurrent.mockRejectedValueOnce(new Error('offline'))
    const { wrapper } = await open()
    expect(wrapper.get('[role="alert"]').text()).toBe('billing.balanceError')
    expect(wrapper.get('[data-testid="billing-balance"]').text()).toBe('$25.50')
    await wrapper.findAll('button').find(button => button.text() === 'common.retry')!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(state.refreshUserIfCurrent).toHaveBeenCalledTimes(2)
  })
  it('clears a failed balance check when the session confirms the same balance', async () => {
    state.refreshUserIfCurrent.mockRejectedValueOnce(new Error('offline'))
    const { wrapper } = await open()
    expect(wrapper.get('[role="alert"]').text()).toBe('billing.balanceError')
    auth.user = { ...auth.user }
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(state.refreshUserIfCurrent).toHaveBeenCalledOnce()
  })
  it('lets administrators dismiss the billing notice', async () => {
    auth.isAdmin = true
    const { wrapper } = await open()
    await wrapper.get('[data-testid="new-feature-badge"]').trigger('click')
    expect(wrapper.find('[data-testid="new-feature-badge"]').exists()).toBe(false)
  })
})
