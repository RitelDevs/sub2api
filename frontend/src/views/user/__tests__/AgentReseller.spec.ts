import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AffiliateView from '../AffiliateView.vue'

const mocks = vi.hoisted(() => ({
  settings: { affiliate_enabled: false, agent_reseller_enabled: true },
  rates: vi.fn(), ledger: vi.fn(), totals: vi.fn(), save: vi.fn(),
  copy: vi.fn(), error: vi.fn(), success: vi.fn(),
}))
vi.mock('vue-i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: mocks.settings, showError: mocks.error, showSuccess: mocks.success }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ refreshUser: vi.fn() }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: mocks.copy }) }))
vi.mock('@/api/user', () => ({ default: {
  getAffiliateDetail: vi.fn().mockResolvedValue({user_id: 9, is_agent: true, aff_code: 'AGENTCODE', aff_count: 1, aff_quota: 0, aff_history_quota: 0, aff_frozen_quota: 0, effective_rebate_rate_percent: 20, invitees: [{user_id:11,email:'c***@test.invalid',username:'Customer',total_rebate:0}]}),
  getMyAgentGroupRates: mocks.rates, getMyAgentSettlements: mocks.ledger, getMyAgentTotals: mocks.totals, updateMyAgentSellMultiplier: mocks.save,
} }))
enableAutoUnmount(afterEach)

async function render() {
  const view = mount(AffiliateView, {
    attachTo: document.body,
    global: { stubs: { AppLayout: { template: '<main><slot name="actions" /><slot /></main>' }, Icon: true } },
  })
  await flushPromises()
  expect(mocks.rates).not.toHaveBeenCalled()
  expect(mocks.ledger).not.toHaveBeenCalled()
  expect(mocks.totals).not.toHaveBeenCalled()

  async function open(panel: 'prices' | 'ledger') {
    const control = view.get(`[data-testid="affiliate-${panel}"]`)
    await control.trigger('click')
    await flushPromises()
    expect(control.attributes('aria-checked')).toBe('true')
  }
  return { view, open }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings.affiliate_enabled = false
  mocks.settings.agent_reseller_enabled = true
  mocks.rates.mockResolvedValue([{ group_id: 7, group_name: 'Standard', purchase_multiplier: 0.7, sell_multiplier: 0.9, enabled: true }])
  mocks.ledger.mockResolvedValue([{
    id: 21, user_id: 11, user_email: 'c***@test.invalid', group_name: 'Standard', actual_cost: 12,
    commission_amount: 2.4, kind: 'accrual', settlement_status: 'settled', created_at: '2026-12-01T00:00:00Z',
  }])
  mocks.totals.mockResolvedValue({ commission: 2.4, pending: 0, settled: 2.4 })
  mocks.save.mockResolvedValue(undefined)
})

describe('Independent consumption commission workspace', () => {
  it('shows invite code, customers and group pricing with recharge rebates disabled', async () => {
    const { view, open } = await render()
    expect(view.text()).toContain('AGENTCODE')
    expect(view.text()).toContain('Customer')
    expect(view.text()).not.toContain('affiliate.stats.rebateRate')
    expect(view.text()).not.toContain('affiliate.tips.line2')

    await open('prices')
    expect(mocks.rates).toHaveBeenCalledOnce()
    expect(mocks.ledger).not.toHaveBeenCalled()
    expect(mocks.totals).not.toHaveBeenCalled()
    expect(view.text()).toContain('Standard')
    await view.get('input[type="number"]').setValue('1.1')
    const button = view.get('button[type="submit"]')
    expect(button.text()).toBe('common.save')
    await button.trigger('click')
    await flushPromises()
    expect(mocks.save).toHaveBeenCalledWith(7, 1.1)
    expect(mocks.save).toHaveBeenCalledOnce()
  })

  it('keeps history visible but disables repricing when consumption commissions are off', async () => {
    mocks.settings.agent_reseller_enabled = false
    const { view, open } = await render()
    await open('ledger')
    expect(mocks.ledger).toHaveBeenCalledOnce()
    expect(mocks.totals).toHaveBeenCalledOnce()
    expect(mocks.rates).not.toHaveBeenCalled()
    expect(view.text()).toContain('agentReseller.total')
    expect(view.text()).toContain('$2.40')
    expect(view.text()).toContain('c***@test.invalid')

    await open('prices')
    expect(mocks.rates).toHaveBeenCalledOnce()
    const button = view.get('button[type="submit"]')
    expect(button.text()).toBe('common.save')
    expect(button.attributes('disabled')).toBeDefined()
    expect(view.get('input[type="number"]').attributes('disabled')).toBeDefined()
    await view.get('form').trigger('submit')
    expect(mocks.save).not.toHaveBeenCalled()
    await open('ledger')
    expect(mocks.ledger).toHaveBeenCalledOnce()
    expect(mocks.totals).toHaveBeenCalledOnce()
  })
})
