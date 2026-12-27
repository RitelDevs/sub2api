import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import AffiliateView from '../AffiliateView.vue'
import DataTable from '@/components/common/DataTable.vue'
import ColumnSettings from '@/components/common/ColumnSettings.vue'

const { settlements, rates, updateRate, transfer, refreshUser, settings } = vi.hoisted(() => ({
  settlements: vi.fn(), rates: vi.fn(), updateRate: vi.fn(), transfer: vi.fn(), refreshUser: vi.fn(),
  settings: { agent_reseller_enabled: true, affiliate_enabled: true },
}))
const { copyToClipboard, getAffiliateDetail } = vi.hoisted(() => ({
  copyToClipboard: vi.fn(),
  getAffiliateDetail: vi.fn(),
}))

vi.mock('@/api/user', () => ({
  default: {
    getAffiliateDetail,
    transferAffiliateQuota: transfer,
    getMyAgentGroupRates: rates,
    updateMyAgentSellMultiplier: updateRate,
    getMyAgentSettlements: settlements,
    getMyAgentTotals: vi.fn().mockResolvedValue({ commission: 0, pending: 0, settled: 0 }),
  },
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    cachedPublicSettings: settings,
    showError: vi.fn(),
    showSuccess: vi.fn(),
  }),
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    refreshUser,
  }),
}))

vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard }),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, unknown>) => `${key}${values ? ' ' + Object.values(values).join(' ') : ''}`,
    }),
  }
})

function mountView(stubs: Record<string, unknown> = {}) {
  return mount(AffiliateView, { global: { stubs: { AppLayout: { template: '<main><slot name="actions" /><slot /></main>' }, Icon: true, teleport: true, ...stubs } } })
}

describe('AffiliateView', () => {
  const affiliateCode = 'affiliate-code-that-is-long-enough-to-overflow-a-mobile-viewport'

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    settings.agent_reseller_enabled = settings.affiliate_enabled = true
    refreshUser.mockResolvedValue(undefined)
    rates.mockResolvedValue([])
    copyToClipboard.mockResolvedValue(true)
    getAffiliateDetail.mockResolvedValue({
      user_id: 1,
      aff_code: affiliateCode,
      inviter_id: null,
      aff_count: 0,
      aff_quota: 0,
      aff_frozen_quota: 0,
      aff_history_quota: 0,
      effective_rebate_rate_percent: 10,
      invitees: [],
    })
  })

  it('confirms the full available amount once and never offers a stale transfer after a failed refresh', async () => {
    const detail = await getAffiliateDetail()
    getAffiliateDetail.mockResolvedValueOnce({ ...detail, aff_quota: 12, aff_frozen_quota: 4 }).mockRejectedValueOnce(new Error('offline'))
    let finish!: (result: { transferred_quota: number }) => void
    transfer.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const wrapper = mountView({ ConfirmDialog: true })
    await flushPromises()
    expect(wrapper.find('[data-testid=affiliate-prices]').exists()).toBe(false)
    await wrapper.get('[data-testid=affiliate-transfer]').trigger('click')
    const dialog = wrapper.getComponent({ name: 'ConfirmDialog' })
    expect(dialog.props('message')).toContain('$12.00')
    dialog.vm.$emit('cancel')
    await flushPromises()
    expect(transfer).not.toHaveBeenCalled()
    await wrapper.get('[data-testid=affiliate-transfer]').trigger('click')
    dialog.vm.$emit('confirm')
    dialog.vm.$emit('confirm')
    expect(transfer).toHaveBeenCalledOnce()
    finish({ transferred_quota: 12 })
    await flushPromises()
    expect(refreshUser).toHaveBeenCalledOnce()
    expect(wrapper.find('[data-testid=affiliate-transfer]').exists()).toBe(false)
    expect(wrapper.text()).toContain('$4.00')
    wrapper.unmount()
  })

  it('keeps other price drafts through failure, save, tab changes and refresh without loading the ledger', async () => {
    getAffiliateDetail.mockResolvedValueOnce({ ...await getAffiliateDetail(), is_agent: true })
    rates.mockImplementation(async () => [1, 2, 3].map(group_id => ({
      group_id, group_name: `Group ${group_id}`, purchase_multiplier: 0.6, sell_multiplier: 1, enabled: group_id !== 3,
    })))
    updateRate.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('[data-testid=affiliate-prices]').trigger('click')
    await flushPromises()
    const inputs = () => wrapper.findAll<HTMLInputElement>('input[type=number]')
    const submit = () => wrapper.get('.agent-rate').trigger('submit')
    expect(inputs()[2].element.disabled).toBe(true)
    await inputs()[0].setValue('0.5')
    await submit()
    expect(updateRate).not.toHaveBeenCalled()
    await inputs()[0].setValue('0.9')
    await inputs()[1].setValue('0.8')
    await submit()
    await flushPromises()
    expect(inputs()[0].element.value).toBe('0.9')
    await submit()
    await flushPromises()
    expect(updateRate).toHaveBeenLastCalledWith(1, 0.9)
    expect(wrapper.get('.agent-rate button').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid=affiliate-invites]').trigger('click')
    await wrapper.get('[data-testid=affiliate-prices]').trigger('click')
    await wrapper.get('.refresh-button').trigger('click')
    await flushPromises()
    expect(rates).toHaveBeenCalledTimes(2)
    expect(inputs()[1].element.value).toBe('0.8')
    expect(settlements).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([true, false])('shows outstanding refunds without a transfer action when rebates are %s', async enabled => {
    settings.affiliate_enabled = enabled
    getAffiliateDetail.mockResolvedValueOnce({ ...await getAffiliateDetail(), aff_quota: -12.345 })
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).toContain('-$12.345')
    expect(wrapper.text()).toContain('affiliate.transfer.debt $12.345')
    expect(wrapper.text()).not.toContain('affiliate.transfer.empty')
    expect(wrapper.find('[data-testid=affiliate-transfer]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('retains frozen and transferable earnings when rebates and price editing are off', async () => {
    settings.affiliate_enabled = settings.agent_reseller_enabled = false
    getAffiliateDetail.mockResolvedValueOnce({ ...await getAffiliateDetail(), is_agent: true, aff_quota: 12, aff_frozen_quota: 4, first_recharge_bonus: 5 })
    rates.mockResolvedValue([{ group_id: 1, group_name: 'Group', purchase_multiplier: 0.5, sell_multiplier: 0.8, enabled: true }])
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).not.toContain('10%')
    expect(wrapper.find('[data-testid=first-recharge-bonus]').exists()).toBe(false)
    expect(wrapper.text()).toContain('$4.00')
    expect(wrapper.find('[data-testid=affiliate-transfer]').exists()).toBe(true)
    await wrapper.get('[data-testid=affiliate-prices]').trigger('click')
    await flushPromises()
    expect(wrapper.get('input[type=number]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    expect(updateRate).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('stops offering older settlements after reaching the last page', async () => {
    getAffiliateDetail.mockResolvedValueOnce({ ...await getAffiliateDetail(), is_agent: true })
    settlements.mockResolvedValueOnce(Array.from({ length: 100 }, (_, i) => ({ id: 101 - i }))).mockResolvedValueOnce([{ id: 1 }])
    const wrapper = mountView({ DataTable: true })
    await flushPromises()
    expect(settlements).not.toHaveBeenCalled()
    expect(rates).not.toHaveBeenCalled()
    await wrapper.get('[data-testid=affiliate-ledger]').trigger('click')
    await flushPromises()
    expect(rates).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(b => b.text() === 'agentReseller.loadMore')!.trigger('click')
    await flushPromises()
    expect(settlements).toHaveBeenLastCalledWith(100, 2)
    expect(wrapper.text()).not.toContain('agentReseller.loadMore')
    wrapper.unmount()
  })

  it.each([10, 0])('shows the configured extra gift alongside regular rebates for minimum %s', async (minimum) => {
    const current = await getAffiliateDetail();
    getAffiliateDetail.mockResolvedValueOnce({ ...current, first_recharge_bonus: 5, first_recharge_min_amount: minimum });
    const wrapper = mountView();
    await flushPromises();
    const gift = wrapper.find('[data-testid="first-recharge-bonus"]');
    expect(gift.exists()).toBe(true);
    expect(gift.text()).toContain('$5.00');
    expect(gift.text()).toContain('10%');
    expect(gift.text()).toContain(minimum > 0 ? 'affiliate.firstRecharge.withMinimum' : 'affiliate.firstRecharge.withoutMinimum');
    if (minimum > 0) expect(gift.text()).toContain('$10.00');
    expect(gift.text()).toContain('affiliate.firstRecharge.eligibility');
  });

  it('does not advertise a first-recharge gift when disabled or unavailable', async () => {
    const wrapper = mountView();
    await flushPromises();
    expect(wrapper.find('[data-testid="first-recharge-bonus"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('10');
    expect(wrapper.text()).toContain('affiliate.transfer.empty')
    expect(wrapper.text()).not.toContain('affiliate.transfer.debt')
  });

  it('copies the full affiliate code and invitation link', async () => {
    const wrapper = mountView()
    await flushPromises()

    for (const label of ['affiliate.copyCode', 'affiliate.copyLink']) {
      await wrapper.findAll('button').find((button) => button.text() === label)!.trigger('click')
    }
    await flushPromises()

    expect(copyToClipboard).toHaveBeenNthCalledWith(1, affiliateCode, 'affiliate.codeCopied')
    expect(copyToClipboard).toHaveBeenNthCalledWith(
      2,
      `${window.location.origin}/register?aff=${encodeURIComponent(affiliateCode)}`,
      'affiliate.linkCopied',
    )
  })
})

describe('affiliate invitee records', () => {
  it('persists main-row preferences without losing username, zero rebate or invitee identity', async () => {
    localStorage.clear()
    const data = await getAffiliateDetail()
    getAffiliateDetail.mockResolvedValue({ ...data, invitees: [{ user_id: 17, email: 'invited@example.test', username: 'Original invited name', total_rebate: 0, created_at: '2026-10-24T00:00:00Z' }] })
    let view = mountView(); await flushPromises()
    let table = view.findComponent(DataTable)
    expect(table.props('rowKey')).toBe('user_id')
    expect(table.props('data')[0].user_id).toBe(17)
    expect(table.text()).toContain('$0.00')
    table.findComponent(ColumnSettings).vm.$emit('toggle', 'username')
    await flushPromises()
    view.unmount()
    view = mountView(); await flushPromises(); table = view.findComponent(DataTable)
    expect(table.findComponent(ColumnSettings).props('hiddenColumns')).toContain('username')
    await table.get('[data-test="toggle-details"]').trigger('click')
    expect(table.text()).toContain('Original invited name')
    expect(table.text()).toContain('invited@example.test')
    expect(table.text()).toContain('$0.00')
    view.unmount()
  })
})
