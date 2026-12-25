import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import SubscriptionsView from '../SubscriptionsView.vue'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  config: vi.fn(),
  subscriptions: vi.fn(),
  app: {
    cachedPublicSettings: { payment_enabled: false },
    fetchPublicSettings: vi.fn(),
    showInfo: vi.fn(),
    showError: vi.fn(),
  },
}))

vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<div><slot /></div>' } }))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => mocks.app }))
vi.mock('@/api/payment', () => ({ paymentAPI: { getConfig: mocks.config } }))
vi.mock('@/api/subscriptions', () => ({
  default: {
    getMySubscriptions: mocks.subscriptions.mockResolvedValue([
      { id: 1, group_id: 7, status: 'active', group: { name: 'Test', platform: 'openai' } },
    ]),
  },
}))

describe('subscription renewal navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.app.cachedPublicSettings = { payment_enabled: false }
    mocks.app.fetchPublicSettings.mockResolvedValue(null)
    mocks.config.mockResolvedValue({ data: { enabled: false, merchant_test_access: false } })
  })

  async function clickRenew() {
    const wrapper = shallowMount(SubscriptionsView, {
      global: { stubs: { AppLayout: { template: '<div><slot /></div>' } } },
    })
    await flushPromises()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    wrapper.unmount()
  }

  it('shows the smallest usable quota and keeps expired plans out of available balances', async () => {
    const group = { name: 'Team', platform: 'openai', daily_limit_usd: 50, weekly_limit_usd: 100, monthly_limit_usd: 500 }
    const sub = { group, group_id: 7, daily_usage_usd: 15, weekly_usage_usd: 80, monthly_usage_usd: 475, status: 'active' }
    mocks.subscriptions.mockResolvedValueOnce([
      { ...sub, id: 1 }, { ...sub, id: 2, monthly_usage_usd: 501 }, { ...sub, id: 3, status: 'expired' },
      { ...sub, id: 4, group: undefined },
    ])
    const wrapper = shallowMount(SubscriptionsView, { global: { stubs: { QuotaBar: false, AppLayout: { template: '<div><slot /></div>' } } } })
    await flushPromises()
    expect(wrapper.findAll('[data-testid=available-quota]').map(n => n.text())).toEqual(['$20.00', '$0.00'])
    const remaining = wrapper.findAll('article').map(card => card.findAll('details [role=progressbar]').map(bar => bar.attributes('aria-valuenow')))
    expect(remaining).toEqual([['70', '20', '5'], ['70', '20', '0'], []])
    expect(wrapper.get('article details').text()).toContain('$35.00')
    expect(wrapper.get('article details').text()).toContain('$25.00')
    expect(wrapper.get('.past-subscription').find('button').exists()).toBe(false)
    expect(wrapper.text()).toContain('missingQuota')
    wrapper.unmount()
  })

  it('ends the quota at expiry for a day pass without promising another reset', async () => {
    mocks.subscriptions.mockResolvedValueOnce([{
      id: 1, group_id: 1, group: { name: 'Day', daily_limit_usd: 10 }, status: 'active',
      starts_at: new Date(Date.now() - 3600000).toISOString(), expires_at: new Date(Date.now() + 3600000).toISOString(),
    }])
    const wrapper = shallowMount(SubscriptionsView, { global: { stubs: { AppLayout: { template: '<div><slot /></div>' } } } })
    await flushPromises()
    expect(wrapper.text()).toContain('userSubscriptions.quotaEndsIn')
    expect(wrapper.text()).not.toContain('userSubscriptions.resetIn')
    wrapper.unmount()
  })

  it('checks availability before opening a new subscription from the header', async () => {
    const wrapper = shallowMount(SubscriptionsView, {
      global: { stubs: { AppLayout: { template: '<div><slot name="actions" /></div>' } } },
    })
    await flushPromises()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(mocks.push).not.toHaveBeenCalled()
    mocks.app.cachedPublicSettings.payment_enabled = true
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith({ path: '/purchase', query: { tab: 'subscription' } })
    wrapper.unmount()
  })

  it('stays on subscriptions and explains when payment is disabled', async () => {
    await clickRenew()
    expect(mocks.app.fetchPublicSettings).toHaveBeenCalledWith(true)
    expect(mocks.push).not.toHaveBeenCalled()
    expect(mocks.app.showInfo).toHaveBeenCalledWith('purchase.notEnabledDesc')
  })

  it('permits renewal for a protected merchant tester while public payments are closed', async () => {
    mocks.config.mockResolvedValue({ data: { enabled: true, merchant_test_access: true } })
    await clickRenew()
    expect(mocks.push).toHaveBeenCalledWith({ path: '/purchase', query: { tab: 'subscription', group: '7' } })
  })

  it('uses refreshed settings and opens the matching subscription group', async () => {
    mocks.app.fetchPublicSettings.mockImplementation(async () => {
      mocks.app.cachedPublicSettings = { payment_enabled: true }
    })
    await clickRenew()
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/purchase', query: { tab: 'subscription', group: '7' },
    })
    expect(mocks.app.showInfo).not.toHaveBeenCalled()
  })
})
