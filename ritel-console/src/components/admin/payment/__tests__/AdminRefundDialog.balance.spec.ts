import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import type { PaymentOrder } from '@/types/payment'
import AdminRefundDialog from '../AdminRefundDialog.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)

async function openRefund(overrides: Partial<PaymentOrder> = {}) {
  const order: PaymentOrder = {
    id: 1, user_id: 10, amount: 100, pay_amount: 100, fee_rate: 0,
    payment_type: 'stripe', out_trade_no: 'order-1', status: 'COMPLETED',
    order_type: 'balance', created_at: '2026-09-01', expires_at: '2026-09-02',
    refund_amount: 0, ...overrides
  }
  const wrapper = mount(AdminRefundDialog, {
    props: { show: false, order, userBalance: 50 },
    global: { stubs: { BaseDialog: { name: 'BaseDialog', template: '<div><slot /><slot name="footer" /></div>' } } }
  })
  await wrapper.setProps({ show: true })
  return wrapper
}

const warning = 'payment.admin.insufficientBalance'

describe('admin refund approval', () => {
  it.each([
    ['CNY', 10, 70, '9.99', '69.93'],
    ['USD', 2, 2.01, '1', '1.01'],
    ['JPY', 100, 103, '50', '52'],
    ['KWD', 4, 2.01, '1', '0.503'],
  ] as const)('rounds once in %s and submits the explicit order amount', async (currency, amount, paid, requested, expected) => {
    const wrapper = await openRefund({ currency, amount, pay_amount: paid })
    await wrapper.get('input[type=number]').setValue(requested)
    expect(wrapper.text()).toContain('payment.admin.refundEstimate')
    expect(wrapper.text()).toContain(`${currency} ${expected}`)
    await wrapper.get('textarea').setValue('requested')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')).toEqual([[{ amount: Number(requested), reason: 'requested', deduct_balance: true, force: false }, 1]])
  })

  it('removes stale estimates and blocks invalid amounts even on direct form submission', async () => {
    const wrapper = await openRefund({ currency: 'KWD', amount: 10, pay_amount: 5, status: 'REFUND_REQUESTED', refund_amount: 2 })
    expect(wrapper.text()).toContain('KWD 1.000')
    await wrapper.get('textarea').setValue('requested')
    for (const value of ['', '0', '-1', '9.999', '10.01', '1e-7']) {
      await wrapper.get('input[type=number]').setValue(value)
      expect(wrapper.text()).not.toContain('payment.admin.refundEstimate')
      expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined()
      await wrapper.get('form').trigger('submit')
    }
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('rejects a positive request that rounds down to zero at the provider', async () => {
    const wrapper = await openRefund({ currency: 'JPY', amount: 100, pay_amount: 103 })
    await wrapper.get('input[type=number]').setValue('0.01')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(wrapper.text()).toContain('payment.errors.INVALID_AMOUNT')
  })

  it('never substitutes a full refund for a zero request or a failed partial attempt', async () => {
    const wrapper = await openRefund({ status: 'REFUND_REQUESTED', refund_amount: 0 })
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')).toBeUndefined()

    const order = { ...wrapper.props('order')!, id: 2, status: 'REFUND_FAILED' as const, refund_amount: 4.99,
      order_type: 'subscription' as const, paid_at: '2026-12-27T00:00:00Z', subscription_restart_review: true }
    await wrapper.setProps({ order })
    expect(wrapper.find('#deduct-balance').exists()).toBe(false)
    await wrapper.get('textarea').setValue('retry')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')).toEqual([[{ amount: 4.99, reason: 'retry', deduct_balance: false, force: false }, 2]])
  })

  it('cannot reclaim a whole subscription for a partial refund, even with force', async () => {
    const wrapper = await openRefund({ order_type: 'subscription', currency: 'CNY' })
    expect(wrapper.text()).toContain('payment.admin.deductSubscription')
    expect(wrapper.text()).not.toContain('payment.admin.userBalance')
    expect(wrapper.text()).not.toContain(warning)
    await wrapper.get('textarea').setValue('partial')
    await wrapper.get('input[type=number]').setValue('20')
    await wrapper.setProps({ requireForce: true })
    await wrapper.get('#force-refund').setValue(true)
    expect(wrapper.text()).toContain('payment.admin.partialSubscriptionReview')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')).toBeUndefined()
    await wrapper.get('#deduct-balance').setValue(false)
    expect(wrapper.text()).not.toContain('payment.admin.partialSubscriptionReview')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')).toEqual([[{ amount: 20, reason: 'partial', deduct_balance: false, force: true }, 1]])
  })

  it('compares the available balance with the edited refund amount', async () => {
    const wrapper = await openRefund()
    expect(wrapper.text()).toContain(warning)
    await wrapper.get('input[type="number"]').setValue('20')
    expect(wrapper.text()).not.toContain(warning)
    await wrapper.get('input[type="number"]').setValue('75')
    expect(wrapper.text()).toContain(warning)
    await wrapper.get('input[type="number"]').setValue('50')
    expect(wrapper.text()).not.toContain(warning)
  })

  it('shows the remainder of a partially refunded order but never approves a second refund', async () => {
    const wrapper = await openRefund({ status: 'PARTIALLY_REFUNDED', refund_amount: 80 })
    expect((wrapper.get('input[type="number"]').element as HTMLInputElement).value).toBe('20')
    expect(wrapper.text()).not.toContain(warning)
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('keeps the warning hidden when balance deduction is disabled', async () => {
    const wrapper = await openRefund()
    await wrapper.get('#deduct-balance').setValue(false)
    expect(wrapper.text()).not.toContain(warning)
  })
  it('blocks duplicate same-turn submit and all busy close paths, then allows retry', async () => {
    const wrapper = await openRefund()
    await wrapper.get('textarea').setValue('requested')
    const form = wrapper.get('form')
    const first = form.trigger('submit')
    const second = form.trigger('submit')
    await Promise.all([first, second])
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('confirm')![0][1]).toBe(1)
    await wrapper.setProps({ submitting: true })
    await form.trigger('submit')
    wrapper.findComponent({ name: 'BaseDialog' }).vm.$emit('close')
    expect(wrapper.emitted('cancel')).toBeUndefined()
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined()
    await wrapper.setProps({ submitting: false })
    await form.trigger('submit')
    expect(wrapper.emitted('confirm')).toHaveLength(2)
  })

  it('resets reason, amount and force when an open form switches orders', async () => {
    const wrapper = await openRefund()
    await wrapper.get('textarea').setValue('reason A')
    await wrapper.get('input[type="number"]').setValue(25)
    const previous = wrapper.props('order')!
    await wrapper.setProps({ order: { ...previous, id: 2, amount: 40, refund_request_reason: 'reason B' } })
    expect((wrapper.get('input[type="number"]').element as HTMLInputElement).value).toBe('40')
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('reason B')
  })

})
