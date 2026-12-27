import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import AdminOrdersView from '../AdminOrdersView.vue'

const api = vi.hoisted(() => ({ getOrders: vi.fn(), retryRecharge: vi.fn() }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }))
vi.mock('@/api/admin/payment', () => ({ adminPaymentAPI: api, default: api }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('@/components/admin/payment/AdminRefundDialog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: vi.fn(), showSuccess: vi.fn() }) }))
vi.mock('vue-i18n', async () => ({ ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'), useI18n: () => ({ t: (key: string) => key }) }))

const fixtures = ['CANCELLED', 'EXPIRED'].map((status, i) => ({
  id: i + 11, status, paid_at: '2026-11-14T12:00:00Z',
  coupon: { review_required: true },
}))

async function mountView() {
  const wrapper = mount(AdminOrdersView, { global: { stubs: {
    AppLayout: { template: '<main><slot /></main>' },
    OrderTable: { props: ['orders'], template: '<div><div v-for="row in orders" :key="row.id" :data-order="row.id"><slot name="actions" :row="row" /></div></div>' },
    Select: true, Icon: true, Pagination: true, BaseDialog: true, AdminRefundDialog: true,
  } } })
  await flushPromises()
  return wrapper
}

describe('coupon recovery manual review', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    api.retryRecharge.mockReset()
    api.getOrders.mockResolvedValue({ data: { items: [...fixtures, { id: 99, status: 'CANCELLED', paid_at: null }], total: 3 } })
    api.retryRecharge.mockResolvedValue({ data: {} })
  })

  it('does not offer cancellation while a pending payment has a receipt or requires review', async () => {
    const items = [{ id: 31, status: 'PENDING', paid_at: '2026-12-27T09:00:00Z' },
      { id: 32, status: 'PENDING', refund_reconciliation_pending: true }]
    api.getOrders.mockResolvedValueOnce({ data: { items, total: items.length } })
    const w = await mountView()
    for (const { id } of items) expect(w.get(`[data-order="${id}"]`).text()).not.toContain('payment.orders.cancel')
    w.unmount()
  })

  it('offers the existing explicit approval for paid cancellation/expiry holds only', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const w = await mountView()
    for (const order of fixtures) {
      const retry = w.get(`[data-order="${order.id}"]`).findAll('button').find(b => b.text() === 'payment.admin.retry')
      expect(retry, 'F2 manual reconciliation must expose approval for a paid recovery hold').toBeDefined()
      await retry!.trigger('click'); await flushPromises()
      expect(confirm).toHaveBeenCalledWith('coupon.honorConfirm')
      expect(api.retryRecharge).not.toHaveBeenCalled()
    }
    expect(w.get('[data-order="99"]').text()).not.toContain('payment.admin.retry')
    confirm.mockReturnValue(true)
    await w.get('[data-order="11"]').findAll('button').find(b => b.text() === 'payment.admin.retry')!.trigger('click')
    await flushPromises()
    expect(api.retryRecharge).toHaveBeenCalledTimes(1)
    expect(api.retryRecharge).toHaveBeenCalledWith(11, true)
    w.unmount()
  })

  it('requires payment reconciliation confirmation for a noncoupon failed hold', async () => {
    api.getOrders.mockResolvedValue({ data: { items: [{ id: 42, status: 'FAILED', paid_at: '2026-12-07T00:00:00Z', payment_review_required: true }], total: 1 } })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const w = await mountView()
    const retry = w.get('[data-order="42"]').findAll('button').find(b => b.text() === 'payment.admin.retry')!
    await retry.trigger('click'); await flushPromises()
    expect(confirm).toHaveBeenCalledWith('payment.admin.paymentReviewConfirm')
    expect(api.retryRecharge).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    await retry.trigger('click'); await flushPromises()
    expect(api.retryRecharge).toHaveBeenCalledTimes(1)
    expect(api.retryRecharge).toHaveBeenCalledWith(42, true)
    w.unmount()
  })

  it('only offers a new refund for a paid, unfulfilled restart hold on a supported provider', async () => {
    const hold = {
      status: 'FAILED', paid_at: '2026-12-27T00:00:00Z', payment_type: 'stripe', order_type: 'subscription',
      payment_review_required: true, subscription_restart_review: true,
    }
    const items = [
      { ...hold, id: 1 }, { ...hold, id: 2, paid_at: null }, { ...hold, id: 3, payment_type: 'balance' },
      { ...hold, id: 4, payment_type: 'squarespace' }, { ...hold, id: 5, completed_at: hold.paid_at },
      { ...hold, id: 6, status: 'PARTIALLY_REFUNDED', subscription_restart_review: false },
    ]
    api.getOrders.mockResolvedValueOnce({ data: { items, total: items.length } })
    const w = await mountView()
    for (const item of items) {
      const row = w.get(`[data-order="${item.id}"]`)
      if (item.subscription_restart_review) expect(row.text()).toContain('payment.admin.restartReview')
      expect(row.text()).not.toContain('payment.admin.retry')
      expect(row.text().includes('payment.admin.refund')).toBe(item.id === 1)
    }
    w.unmount()
  })
})
