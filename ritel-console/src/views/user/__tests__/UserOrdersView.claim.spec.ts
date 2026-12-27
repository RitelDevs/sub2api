import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { PAYMENT_RECOVERY_STORAGE_KEY } from '@/components/payment/paymentFlow'
import UserOrdersView from '../UserOrdersView.vue'
const api = vi.hoisted(() => ({ getMyOrders: vi.fn(), getRefundEligibleProviders: vi.fn(), cancelOrder: vi.fn(), requestRefund: vi.fn() }))
const push = vi.hoisted(() => vi.fn())
const showSuccess = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
vi.mock('@/api/payment', () => ({ paymentAPI: api }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { role: 'user' }, isSimpleMode: false }) }))
vi.mock('@/composables/useMerchantTestPaymentAccess', () => ({ useMerchantTestPaymentAccess: () => ({ merchantTestPaymentAccess: { value: false } }) }))
vi.mock('@/stores', () => ({ useAppStore: () => ({ showError: vi.fn(), showSuccess }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('vue-i18n', async original => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => {
  localStorage.clear()
  push.mockReset()
  showSuccess.mockReset()
  api.cancelOrder.mockReset()
  api.requestRefund.mockReset()
  api.getRefundEligibleProviders.mockResolvedValue({ data: { provider_instance_ids: ['provider-1'] } })
})
async function page(status: string, type = 'squarespace', orderType = 'balance') {
  api.getMyOrders.mockResolvedValue({ data: { items: [{ id: 42, amount: 10, pay_amount: 72, currency: 'CNY', order_type: orderType, status, payment_type: type, payment_claim_mode: 'receipt_otp', provider_instance_id: 'provider-1' }], total: 1 } })
  const wrapper = mount(UserOrdersView, { global: { stubs: { AppLayout: { template: '<div><slot /></div>' },
        MoreActions: { template: '<div><slot /></div>' },
    BillingNavigation: true, RouterLink: { props: ['to'], template: '<a><slot /></a>' }, BaseDialog: { props: ['show'], template: '<div v-if="show" data-test="refund-form"><slot /><slot name="footer" /></div>' },
    ConfirmDialog: { name: 'ConfirmDialog', props: ['show', 'busy'], emits: ['confirm', 'cancel'], template: '<div v-if="show" data-test="cancel-confirm" />' }, Icon: true, Pagination: true, Select: true,
  } } })
  await flushPromises()
  return wrapper
}
describe('receipt claim order entry', () => {
  it('prioritizes pending orders and distinguishes the amount due from site credit spent', async () => {
    api.getMyOrders.mockResolvedValueOnce({ data: { total: 2, items: [
      { id: 41, order_type: 'subscription', payment_type: 'balance', amount: 99, pay_amount: 0, status: 'COMPLETED' },
      { id: 42, order_type: 'balance', payment_type: 'alipay', amount: 100, pay_amount: 72, status: 'PENDING' },
    ] } })
    const wrapper = await page('PENDING')
    const text = wrapper.text()
    expect(text.indexOf('#42')).toBeLessThan(text.indexOf('#41'))
    expect(wrapper.get('[data-pending]').text()).toContain('¥72.00')
    expect(wrapper.get('[data-pending]').text()).toContain('billing.payable')
    expect(wrapper.get('[data-pending]').text()).not.toContain('actualCredited')
    expect(text).toContain('$99.00')
    expect(text).toContain('deducted')
  })

  it('leaves a held payment for review without presenting cancellation or payment actions', async () => {
    api.getMyOrders.mockResolvedValueOnce({ data: { total: 1, items: [
      { id: 42, order_type: 'balance', payment_type: 'gelv_alipay', amount: 50, pay_amount: 50, status: 'PENDING', refund_reconciliation_pending: true },
    ] } })
    const wrapper = await page('PENDING')
    expect(wrapper.text()).not.toContain('payment.orders.cancel')
    expect(wrapper.text()).not.toContain('billing.payable')
    expect(wrapper.get('[data-test=view-original-order]').text()).toBe('resolve')
  })

  it('marks a late payment on an expired order for review instead of offering payment again', async () => {
    api.getMyOrders.mockResolvedValueOnce({ data: { total: 1, items: [
      { id: 42, status: 'EXPIRED', paid_at: '2026-12-01T00:00:00Z', payment_type: 'alipay',
        amount: 10, pay_amount: 72, currency: 'CNY', order_type: 'subscription' },
    ] } })
    const wrapper = await page('EXPIRED')
    expect(wrapper.text()).toContain('payment.status.paid')
    expect(wrapper.text()).not.toContain('payment.orders.cancel')
    expect(wrapper.get('[data-test=view-original-order]').text()).toBe('resolve')
  })

  it.each(['EXPIRED'])('lets the owner return to a %s order for official paid-time verification', async status => {
    const wrapper = await page(status)
    expect(wrapper.text()).toContain('paymentRetail.claim.openOrder')
    await wrapper.get('[data-test="open-square-order"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/payment/result', query: { order_id: '42' } })
  })
  it('offers only an order result for cancelled orders without promising receipt claim', async () => {
    const wrapper = await page('CANCELLED')
    expect(wrapper.text()).toContain('paymentRetail.claim.viewResult')
    expect(wrapper.text()).not.toContain('paymentRetail.claim.openOrder')
    await wrapper.get('[data-test="open-square-order"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/payment/result', query: { order_id: '42' } })
  })

  it('offers only the completed result and hides unsupported Squarespace self-service refund', async () => {
    const wrapper = await page('COMPLETED')
    expect(wrapper.text()).toContain('paymentRetail.claim.viewResult')
    expect(wrapper.text()).not.toContain('payment.orders.requestRefund')
  })
  it('does not offer balance-only refunds on subscription orders', async () => {
    const wrapper = await page('COMPLETED', 'alipay', 'subscription')
    expect(wrapper.text()).not.toContain('payment.orders.requestRefund')
  })
  it('keeps existing refund eligibility for other gateways', async () => {
    const wrapper = await page('COMPLETED', 'alipay')
    expect(wrapper.find('[data-test="open-square-order"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('payment.orders.requestRefund')
  })
  it.each(['already_paid', 'timeout'])('routes back to the exact order on %s', async result => {
    const wrapper = await page('PENDING', 'alipay')
    if (result === 'timeout') api.cancelOrder.mockRejectedValueOnce(new Error('timeout'))
    else api.cancelOrder.mockResolvedValueOnce({ data: { message: result } })
    await wrapper.findAll('button').find(b => b.text() === 'payment.orders.cancel')!.trigger('click')
    wrapper.findComponent({ name: 'ConfirmDialog' }).vm.$emit('confirm')
    await flushPromises()
    expect(api.cancelOrder.mock.calls).toEqual([[42]])
    expect(showSuccess).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith({ path: '/payment/result', query: { order_id: '42' },
      state: { paymentCheckId: 42, paymentCheck: result === 'already_paid' ? 'paid' : 'checking' } })
  })

  it('keeps a receipt another tab recorded during a cancellation instead of clearing it', async () => {
    const wrapper = await page('PENDING', 'alipay')
    const receipt = JSON.stringify({ orderId: 42, confirmation: 'paid', amount: 10, payAmount: 72, createdAt: 1,
      paymentType: 'alipay', paymentMode: 'popup', expiresAt: '2099-01-01', qrCode: '', payUrl: '', clientSecret: '', resumeToken: '' })
    api.cancelOrder.mockImplementationOnce(async () => {
      localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, receipt)
      return { data: { message: 'cancelled' } }
    })
    await wrapper.findAll('button').find(b => b.text() === 'payment.orders.cancel')!.trigger('click')
    wrapper.findComponent({ name: 'ConfirmDialog' }).vm.$emit('confirm')
    await flushPromises()
    expect(localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBe(receipt)
    expect(showSuccess).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith({ path: '/payment/result', query: { order_id: '42' } })
  })

  it('submits cancellation once and refuses cancel while its request is pending', async () => {
    let finish!: () => void
    api.cancelOrder.mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ data: { message: 'cancelled' } })
    }))
    const wrapper = await page('PENDING', 'alipay')
    await wrapper.findAll('button').find(button => button.text() === 'payment.orders.cancel')!.trigger('click')
    const dialog = wrapper.findComponent({ name: 'ConfirmDialog' })
    dialog.vm.$emit('confirm')
    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(api.cancelOrder.mock.calls).toEqual([[42]])
    dialog.vm.$emit('cancel')
    await flushPromises()
    expect(dialog.props('show')).toBe(true)
    finish()
    await flushPromises()
    expect(dialog.props('show')).toBe(false)
    expect(showSuccess).toHaveBeenCalledWith('payment.qr.cancelled')
    expect(push).not.toHaveBeenCalled()
  })

  it('captures the refund reason, prevents duplicates, and ignores the result after unmount', async () => {
    let finish!: () => void
    api.requestRefund.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
    const wrapper = await page('COMPLETED', 'alipay')
    await wrapper.findAll('button').find(button => button.text() === 'payment.orders.requestRefund')!.trigger('click')
    expect(wrapper.get('[data-test=refund-summary]').text()).toContain('¥72.00')
    expect(wrapper.get('[data-test=refund-summary]').text()).not.toContain('$10.00')
    await wrapper.get('textarea').setValue('  original reason  ')
    const confirm = wrapper.get('[data-test="refund-form"] .btn-primary')
    const first = confirm.trigger('click')
    const second = confirm.trigger('click')
    await Promise.all([first, second])
    expect(api.requestRefund.mock.calls).toEqual([[42, { reason: 'original reason' }]])
    expect(wrapper.get('textarea').attributes('disabled')).toBeDefined()
    wrapper.unmount()
    finish()
    await flushPromises()
    expect(showSuccess).not.toHaveBeenCalled()
  })

})
