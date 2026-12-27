import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

enableAutoUnmount(afterEach)

const pollOrderStatus = vi.hoisted(() => vi.fn())
const cancelOrder = vi.hoisted(() => vi.fn())
const verifyOrder = vi.hoisted(() => vi.fn())
const showError = vi.hoisted(() => vi.fn())
const toCanvas = vi.hoisted(() => vi.fn())

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
    }),
  }
})

vi.mock('@/stores/payment', () => ({
  usePaymentStore: () => ({
    pollOrderStatus,
  }),
}))

vi.mock('@/stores', () => ({
  useAppStore: () => ({
    showError,
  }),
}))

vi.mock('@/api/payment', () => ({
  paymentAPI: {
    cancelOrder,
    verifyOrder,
  },
}))

vi.mock('qrcode', () => ({
  default: {
    toCanvas,
  },
}))

import PaymentStatusPanel from '../PaymentStatusPanel.vue'
import SquarespaceReceiptClaim from '../SquarespaceReceiptClaim.vue'
import { PAYMENT_RECOVERY_STORAGE_KEY, readPaymentRecoverySnapshot } from '../paymentFlow'

function recovery(orderId = 42, confirmation?: 'checking' | 'paid') {
  return JSON.stringify({
    orderId, confirmation, amount: 88, payAmount: 88, createdAt: 1,
    expiresAt: '2099-01-01T00:00:00Z', paymentType: 'alipay', paymentMode: 'popup',
    qrCode: 'original-qr', payUrl: '', clientSecret: '', resumeToken: '',
  })
}

function button(panel: ReturnType<typeof mountPanel>, label: string) {
  return panel.findAll('button').find(item => item.text() === label)!
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

const orderFactory = (status: string) => ({
  id: 42,
  user_id: 9,
  amount: 88,
  pay_amount: 88,
  fee_rate: 0,
  payment_type: 'alipay',
  out_trade_no: 'sub2_20260420abcd1234',
  status,
  order_type: 'balance',
  created_at: '2026-04-20T12:00:00Z',
  expires_at: '2099-01-01T12:30:00Z',
  refund_amount: 0,
})

function mountPanel(props: Partial<InstanceType<typeof PaymentStatusPanel>['$props']> = {}) {
  return mount(PaymentStatusPanel, {
    props: {
      orderId: 42,
      qrCode: 'https://pay.example.com/qr/42',
      expiresAt: '2099-01-01T12:30:00Z',
      paymentType: 'alipay',
      orderType: 'balance',
      ...props,
    },
    global: { stubs: { Icon: true } },
  })
}

const mobileAlipay = {
  amount: 88,
  payAmount: 88,
  qrCode: 'https://qr.alipay.com/dynamic-order-42',
  outTradeNo: 'sub2_20260420abcd1234',
  mobileAlipayDeepLink: true,
}

describe('PaymentStatusPanel', () => {
  let restorePage: (() => void) | undefined

  function stubMobilePage(hidden = () => false) {
    const originalLocation = window.location
    const originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden')
    const assign = vi.fn()
    Object.defineProperty(window, 'location', { configurable: true, value: { assign } })
    Object.defineProperty(document, 'hidden', { configurable: true, get: hidden })
    restorePage = () => {
      Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
      if (originalHidden) Object.defineProperty(document, 'hidden', originalHidden)
      else Reflect.deleteProperty(document, 'hidden')
    }
    return assign
  }

  beforeEach(() => {
    vi.useFakeTimers()
    pollOrderStatus.mockReset()
    cancelOrder.mockReset()
    verifyOrder.mockReset()
    showError.mockReset()
    toCanvas.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    localStorage.removeItem(PAYMENT_RECOVERY_STORAGE_KEY)
    vi.restoreAllMocks()
    vi.useRealTimers()
    restorePage?.()
    restorePage = undefined
  })

  it('allows an expired owned receipt order to be claimed without reopening the expired payment link', async () => {
    const wrapper = mountPanel({ qrCode: '', expiresAt: '2020-01-01T00:00:00Z', paymentType: 'squarespace', paymentClaimMode: 'receipt_otp', accountEmail: 'mine@example.com' })
    await flushPromises()
    expect(wrapper.findComponent(SquarespaceReceiptClaim).exists()).toBe(true)
    expect(wrapper.find('[data-test="open-squarespace-checkout"]').exists()).toBe(false)
    expect(wrapper.emitted('success')).toBeUndefined()
    wrapper.findComponent(SquarespaceReceiptClaim).vm.$emit('updated', { ...orderFactory('COMPLETED'), payment_type: 'squarespace' })
    await flushPromises()
    expect(wrapper.emitted('success')).toHaveLength(1)
    wrapper.unmount()
  })

  it('does not offer receipt OTP after the server reports cancellation and asks for manual support', async () => {
    pollOrderStatus.mockResolvedValue({ ...orderFactory('CANCELLED'), payment_type: 'squarespace' })
    const wrapper = mountPanel({ qrCode: '', expiresAt: '2099-01-01T00:00:00Z', paymentType: 'squarespace', paymentClaimMode: 'receipt_otp' })
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()
    expect(wrapper.findComponent(SquarespaceReceiptClaim).exists()).toBe(false)
    expect(wrapper.text()).toContain('paymentRetail.claim.cancelledManual')
    expect(wrapper.emitted('success')).toBeUndefined()
    wrapper.unmount()
  })

  it('keeps retail PAID and RECHARGING pending until the balance is COMPLETED', async () => {
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('PAID'), payment_type: 'squarespace' })
      .mockResolvedValueOnce({ ...orderFactory('RECHARGING'), payment_type: 'squarespace' })
      .mockResolvedValueOnce({ ...orderFactory('COMPLETED'), payment_type: 'squarespace' })
    const wrapper = mountPanel({ qrCode: '', paymentType: 'squarespace' })
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()
    expect(wrapper.text()).toContain('paymentRetail.creditProcessing')
    expect(wrapper.emitted('success')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.emitted('success')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()
    expect(wrapper.emitted('success')).toHaveLength(1)
    wrapper.unmount()
  })

  it('withholds checkout and success through payment, review and the local deadline until fulfillment', async () => {
    localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, recovery())
    pollOrderStatus.mockResolvedValueOnce(orderFactory('RECHARGING'))
      .mockResolvedValueOnce({ ...orderFactory('FAILED'), paid_at: '2026-04-20T12:01:00Z' })
      .mockResolvedValueOnce(orderFactory('COMPLETED'))
    const wrapper = mountPanel({ orderType: 'subscription', expiresAt: new Date(Date.now() + 4000).toISOString() })
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.text()).toContain('payment.status.paid')
    expect(wrapper.find('canvas').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('payment.qr.cancelOrder')
    expect(readPaymentRecoverySnapshot(localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY))?.confirmation).toBe('paid')
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.text()).toContain('payment.result.paidReview')
    expect(wrapper.emitted('settled')).toBeUndefined()
    expect(wrapper.emitted('success')).toBeUndefined()
    await button(wrapper, 'payment.result.viewOrders').trigger('click')
    expect(wrapper.emitted('viewOrder')).toEqual([['paid']])
    await vi.advanceTimersByTimeAsync(6000)
    expect(wrapper.text()).toContain('payment.result.subscriptionSuccess')
    expect(wrapper.emitted('settled')).toEqual([['success']])
    expect(wrapper.emitted('success')).toHaveLength(1)
  })

  it.each(['cancelled', 'already_paid', 'unexpected', 'timeout'])('reconciles cancellation %s without letting a slow read settle the order', async result => {
    localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, recovery())
    const slow = deferred<ReturnType<typeof orderFactory>>()
    pollOrderStatus.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(null).mockResolvedValueOnce(orderFactory('COMPLETED'))
    if (result === 'timeout') cancelOrder.mockRejectedValueOnce(new Error('timeout'))
    else cancelOrder.mockResolvedValueOnce({ data: { message: result } })
    const wrapper = mountPanel({ expiresAt: new Date(Date.now() + 4000).toISOString() })
    await vi.advanceTimersByTimeAsync(3000)
    await button(wrapper, 'payment.qr.cancelOrder').trigger('click')
    await flushPromises()
    expect(cancelOrder.mock.calls).toEqual([[42]])
    if (result !== 'cancelled') {
      expect(pollOrderStatus.mock.calls).toEqual([[42], [42]])
      expect(wrapper.emitted('settled')).toBeUndefined()
      expect(wrapper.text()).toContain(result === 'already_paid' ? 'payment.status.paid' : 'payment.result.processingHint')
      expect(wrapper.text()).not.toContain('payment.qr.cancelOrder')
      expect(showError).toHaveBeenCalledTimes(result === 'timeout' ? 1 : 0)
    }
    slow.resolve(orderFactory('CANCELLED'))
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.emitted('settled')).toEqual([[result === 'cancelled' ? 'cancelled' : 'success']])
    expect(verifyOrder).not.toHaveBeenCalled()
  })

  it('persists the check before a slow cancellation and keeps an earlier fulfillment', async () => {
    localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, recovery())
    const cancel = deferred<{ data: { message: string } }>()
    cancelOrder.mockReturnValueOnce(cancel.promise)
    pollOrderStatus.mockResolvedValueOnce(orderFactory('COMPLETED'))
    const wrapper = mountPanel()
    await button(wrapper, 'payment.qr.cancelOrder').trigger('click')
    expect(readPaymentRecoverySnapshot(localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY))?.confirmation).toBe('checking')
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.emitted('success')).toHaveLength(1)
    cancel.resolve({ data: { message: 'cancelled' } })
    await flushPromises()
    expect(wrapper.emitted('settled')).toEqual([['success']])
    expect(pollOrderStatus).toHaveBeenCalledOnce()
  })

  it('requires a fresh order even when a saved confirmation says paid past the deadline', async () => {
    pollOrderStatus.mockResolvedValueOnce(null).mockResolvedValueOnce(orderFactory('CANCELLED'))
    const wrapper = mountPanel({ confirmation: 'paid', expiresAt: '2020-01-01T00:00:00Z' })
    await flushPromises()
    expect(wrapper.text()).toContain('payment.result.processingHint')
    expect(wrapper.text()).not.toContain('payment.status.paid')
    expect(wrapper.emitted('settled')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.emitted('settled')).toEqual([['cancelled']])
  })

  it('shows a restored mobile QR only after a matching unpaid read and never auto-launches it', async () => {
    const assign = stubMobilePage()
    const pending = orderFactory('PENDING')
    pollOrderStatus.mockResolvedValueOnce({ ...pending, out_trade_no: 'other' })
      .mockResolvedValueOnce({ ...pending, expires_at: '2020-01-01T00:00:00Z' })
      .mockResolvedValueOnce(pending)
    verifyOrder.mockResolvedValue({ data: pending })
    const wrapper = mountPanel({ ...mobileAlipay, restored: true })
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.text()).toContain('payment.result.processingHint')
    expect(verifyOrder).not.toHaveBeenCalled()
    expect(toCanvas).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.find('canvas').exists()).toBe(true)
    expect(toCanvas).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), mobileAlipay.qrCode, expect.any(Object))
    expect(assign).not.toHaveBeenCalled()
    pollOrderStatus.mockResolvedValueOnce(orderFactory('PAID'))
    await wrapper.get('[data-test="reopen-alipay"]').trigger('click')
    await flushPromises()
    expect(assign).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('payment.status.paid')
    expect(wrapper.find('canvas').exists()).toBe(false)
  })

  it('checks the same order across tabs, superseding a slow verification without changing a newer checkout', async () => {
    const newer = recovery(43)
    localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, newer)
    const slow = deferred<{ data: ReturnType<typeof orderFactory> }>()
    pollOrderStatus.mockResolvedValueOnce(orderFactory('PENDING')).mockResolvedValueOnce(null)
      .mockResolvedValueOnce(orderFactory('COMPLETED'))
    verifyOrder.mockReturnValueOnce(slow.promise)
    const wrapper = mountPanel()
    await vi.advanceTimersByTimeAsync(3000)
    expect(verifyOrder).toHaveBeenCalledOnce()
    const notify = (id: number) => window.dispatchEvent(new StorageEvent('storage', {
      key: PAYMENT_RECOVERY_STORAGE_KEY, newValue: recovery(id, 'paid'),
    }))
    notify(43)
    expect(pollOrderStatus).toHaveBeenCalledOnce()
    notify(42)
    slow.resolve({ data: orderFactory('CANCELLED') })
    await flushPromises()
    expect(wrapper.text()).toContain('payment.result.processingHint')
    expect(wrapper.find('canvas').exists()).toBe(false)
    expect(wrapper.emitted('settled')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.emitted('settled')).toEqual([['success']])
    expect(localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBe(newer)
    expect(cancelOrder).not.toHaveBeenCalled()
  })

  it('supersedes a slow timer when reopening and only opens the fresh payment URL once', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({ closed: false } as Window)
    const slow = deferred<ReturnType<typeof orderFactory>>()
    const current = deferred<ReturnType<typeof orderFactory> & { pay_url: string }>()
    pollOrderStatus.mockReturnValueOnce(slow.promise).mockReturnValueOnce(current.promise)
    const wrapper = mountPanel({ paymentType: 'custom', payUrl: 'https://pay.example.com/old' })
    await vi.advanceTimersByTimeAsync(3000)
    const reopen = button(wrapper, 'payment.qr.openPayWindow')
    await reopen.trigger('click')
    await reopen.trigger('click')
    expect(pollOrderStatus.mock.calls).toEqual([[42], [42]])
    expect(openSpy).not.toHaveBeenCalled()
    current.resolve({ ...orderFactory('PENDING'), pay_url: 'https://pay.example.com/session/42' })
    await flushPromises()
    slow.resolve(orderFactory('CANCELLED'))
    await flushPromises()
    expect(wrapper.emitted('settled')).toBeUndefined()
    expect(openSpy).toHaveBeenCalledOnce()
    expect(openSpy).toHaveBeenCalledWith(
      'https://pay.example.com/session/42',
      'paymentPopup',
      expect.any(String),
    )
  })

  it('rejects a different order from both lookup and provider verification before reopening', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue({ closed: false } as Window)
    const wrapper = mountPanel({ payUrl: 'https://pay.example.com/old' })
    const wrong = { ...orderFactory('COMPLETED'), id: 43 }
    pollOrderStatus.mockResolvedValueOnce(wrong).mockResolvedValueOnce(orderFactory('PENDING'))
    verifyOrder.mockResolvedValueOnce({ data: wrong })
    for (let i = 0; i < 2; i++) {
      await button(wrapper, 'payment.qr.openPayWindow').trigger('click')
      await flushPromises()
    }
    expect(verifyOrder).toHaveBeenCalledOnce()
    expect(wrapper.emitted('settled')).toBeUndefined()
    expect(open).not.toHaveBeenCalled()
  })

  it('withholds a pending checkout under review, even when the server returns a payment URL', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue({ closed: false } as Window)
    const payUrl = 'https://pay.example.com/session/42'
    const wrapper = mountPanel({ payUrl })
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('PENDING'), pay_url: payUrl, payment_review_required: true })
    await button(wrapper, 'payment.qr.openPayWindow').trigger('click')
    await flushPromises()
    expect(open).not.toHaveBeenCalled()
    expect(verifyOrder).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('payment.result.processingHint')
    expect(wrapper.find('canvas').exists()).toBe(false)
    expect(wrapper.emitted('settled')).toBeUndefined()
  })

  it('does not reopen or cancel checkout once the click discovers a completed order', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const wrapper = mountPanel({ payUrl: 'https://pay.example.com/old' })
    pollOrderStatus.mockResolvedValueOnce(orderFactory('COMPLETED'))
    await button(wrapper, 'payment.qr.openPayWindow').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('settled')).toEqual([['success']])
    expect(wrapper.find('canvas').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('payment.qr.openPayWindow')
    expect(wrapper.text()).not.toContain('payment.qr.cancelOrder')
    expect(open).not.toHaveBeenCalled()
    expect(verifyOrder).not.toHaveBeenCalled()
  })

  it('restricts local checkout fallback to the same origin and order when the server omits its URL', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue({ closed: false } as Window)
    const wrapper = mountPanel({ paymentType: 'stripe', payUrl: 'https://pay.example.com/payment/stripe?order_id=42' })
    pollOrderStatus.mockResolvedValue(orderFactory('PENDING'))
    const reopen = async () => {
      await button(wrapper, 'payment.qr.openPayWindow').trigger('click')
      await flushPromises()
    }
    await reopen()
    await wrapper.setProps({ payUrl: '/payment/stripe?order_id=43' })
    await reopen()
    expect(open).not.toHaveBeenCalled()
    expect(wrapper.emitted('viewOrder')).toHaveLength(2)
    await wrapper.setProps({ payUrl: '/payment/stripe?order_id=42' })
    await reopen()
    expect(open).toHaveBeenCalledWith(`${location.origin}/payment/stripe?order_id=42`, 'paymentPopup', expect.any(String))
  })

  it('uses generic QR copy for custom methods that contain built-in names', async () => {
    const wrapper = mountPanel({ paymentType: 'card_alipay' })

    await flushPromises()

    expect(wrapper.text()).toContain('payment.qr.scanToPay')
    expect(wrapper.text()).not.toContain('payment.qr.scanAlipay')
  })

  it.each([
    ['stuck WeChat', { paymentType: 'wxpay' }],
    ['desktop Alipay', { amount: 88, payAmount: 88, qrCode: 'https://qr.alipay.com/desktop-order-42', outTradeNo: 'sub2_20260420abcd1234' }],
    ['mobile Alipay precreate', mobileAlipay],
  ])('actively verifies a pending %s order and settles it when upstream confirms payment', async (_name, props) => {
    if ('mobileAlipayDeepLink' in props) stubMobilePage()
    pollOrderStatus.mockResolvedValue(orderFactory('PENDING'))
    verifyOrder.mockResolvedValue({ data: orderFactory('COMPLETED') })

    const wrapper = mountPanel(props)

    await flushPromises()
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()

    expect(pollOrderStatus).toHaveBeenCalledWith(42)
    expect(verifyOrder).toHaveBeenCalledWith('sub2_20260420abcd1234')
    expect(wrapper.text()).toContain('payment.result.success')
    expect(wrapper.emitted('success')).toHaveLength(1)
  })

  it('keeps the QR fallback hidden until the Alipay app launch times out', async () => {
    const assign = stubMobilePage()

    const wrapper = mountPanel(mobileAlipay)

    await flushPromises()
    expect(assign).toHaveBeenCalledWith(expect.stringContaining('alipays://platformapi/startapp?saId=10000007&qrcode='))
    expect(wrapper.find('[data-test="alipay-qr-fallback"]').exists()).toBe(false)

    await vi.advanceTimersByTimeAsync(2200)
    await flushPromises()

    expect(wrapper.find('[data-test="alipay-qr-fallback"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('payment.qr.saveQRCode')
    expect(toCanvas).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), mobileAlipay.qrCode, expect.any(Object))
  })

  it('does not show the QR fallback after the page enters the background', async () => {
    let hidden = false
    stubMobilePage(() => hidden)

    const wrapper = mountPanel(mobileAlipay)

    await flushPromises()
    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(2200)
    await flushPromises()

    expect(wrapper.find('[data-test="alipay-qr-fallback"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('payment.qr.alipayContinueInApp')
  })
})


describe('Alipay hosted waiting and refund reconciliation', () => {
  const payUrl = 'https://alar1c.cn/partner-pay/#id=' + 'a'.repeat(24) + '&token=' + 'b'.repeat(64)
  const props = { orderId: 42, amount: 9.37, payAmount: 10, qrCode: '', expiresAt: '2099-01-01T12:30:00Z', paymentType: 'gelv_alipay', orderType: 'balance', payUrl, currency: 'CNY' }
  beforeEach(() => { vi.useFakeTimers(); pollOrderStatus.mockReset() })
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })
  it('requires a fresh read before opening a recovered token, and opens only on click', async () => {
    let resolveOrder!: (value: unknown) => void
    pollOrderStatus.mockReturnValue(new Promise(resolve => { resolveOrder = resolve }))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const open = vi.spyOn(window, 'open')
    const wrapper = mountPanel(props)
    expect(pollOrderStatus).toHaveBeenCalledWith(42)
    expect(wrapper.findAll('button').some(button => button.text() === 'gelv.openAlipay')).toBe(false)
    resolveOrder({ ...orderFactory('PENDING'), payment_type: 'gelv_alipay', pay_url: payUrl, refund_reconciliation_pending: false })
    await flushPromises()
    expect(click).not.toHaveBeenCalled()
    const launch = wrapper.findAll('button').find(button => button.text() === 'gelv.openAlipay')!
    expect(launch).toBeDefined()
    await launch.trigger('click')
    await flushPromises()
    expect(click).toHaveBeenCalledTimes(1)
    expect(open).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(3)
    wrapper.unmount()
  })
  it('suppresses held tokens, emits local recovery invalidation, and keeps polling', async () => {
    pollOrderStatus.mockResolvedValue({ ...orderFactory('PENDING'), payment_type: 'gelv_alipay', pay_url: payUrl, refund_reconciliation_pending: true })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const wrapper = mountPanel(props)
    await flushPromises()
    expect(wrapper.emitted('checkoutUnavailable')).toHaveLength(1)
    expect(wrapper.text()).toContain('gelv.alipayHoldHint')
    expect(wrapper.findAll('button').some(button => button.text() === 'gelv.openAlipay')).toBe(false)
    expect(wrapper.html()).not.toContain(payUrl)
    expect(click).not.toHaveBeenCalled()
    expect(wrapper.emitted('success')).toBeUndefined()
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(pollOrderStatus).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('gelv.alipayHoldHint')
    expect(click).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(3)
    wrapper.unmount()
  })
  it('clears locally stored links when the fresh order omits its checkout URL', async () => {
    pollOrderStatus.mockResolvedValue({ ...orderFactory('PENDING'), payment_type: 'gelv_alipay' })
    const wrapper = mountPanel(props)
    await flushPromises()
    expect(wrapper.emitted('checkoutUnavailable')).toHaveLength(1)
    expect(wrapper.findAll('button').some(button => button.text() === 'gelv.openAlipay')).toBe(false)
    wrapper.unmount()
  })
  it('releases a hold only after explicit fresh false and opens the newly returned URL', async () => {
    const freshUrl = payUrl.replace('token=' + 'b'.repeat(64), 'token=' + 'c'.repeat(64))
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('PENDING'), payment_type: 'gelv_alipay', refund_reconciliation_pending: true })
      .mockResolvedValueOnce({ ...orderFactory('CANCELLED'), payment_type: 'gelv_alipay', pay_url: freshUrl })
      .mockResolvedValueOnce({ ...orderFactory('PENDING'), payment_type: 'gelv_alipay', pay_url: freshUrl, refund_reconciliation_pending: false })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const wrapper = mountPanel(props)
    await flushPromises()
    expect(wrapper.text()).toContain('gelv.alipayHoldWaiting')
    expect(wrapper.text()).not.toContain('payment.qr.cancelOrder')
    expect(wrapper.text()).not.toContain('payment.qr.waitingPayment')
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.emitted('settled')).toBeUndefined()
    expect(wrapper.findAll('button').some(button => button.text() === 'gelv.openAlipay')).toBe(false)
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.emitted('checkoutAvailable')).toEqual([[freshUrl]])
    const button = wrapper.findAll('button').find(button => button.text() === 'gelv.openAlipay')!
    expect(button).toBeDefined()
    expect(wrapper.text()).toContain('payment.qr.cancelOrder')
    expect(click).not.toHaveBeenCalled()
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('PENDING'), payment_type: 'gelv_alipay', pay_url: freshUrl, refund_reconciliation_pending: false })
    await button.trigger('click')
    await flushPromises()
    expect(click).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

})


describe.each(['gelv', 'gelv_alipay'])('%s persisted-order polling', (paymentType) => {
  const props = { orderId: 42, qrCode: '', expiresAt: '2099-01-01T12:30:00Z', paymentType, orderType: 'balance' }
  const owned = (status: string) => ({ ...orderFactory(status), payment_type: paymentType })
  beforeEach(() => {
    vi.useFakeTimers()
    pollOrderStatus.mockReset().mockResolvedValue(owned('PENDING'))
    verifyOrder.mockReset()
  })
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

  it('reads every two seconds, and waits through PAID and RECHARGING for COMPLETED', async () => {
    const wrapper = mountPanel(props)
    await flushPromises()
    const initialReads = pollOrderStatus.mock.calls.length
    pollOrderStatus.mockResolvedValueOnce(owned('PAID')).mockResolvedValueOnce(owned('RECHARGING')).mockResolvedValueOnce(owned('COMPLETED'))
    await vi.advanceTimersByTimeAsync(1999)
    expect(pollOrderStatus).toHaveBeenCalledTimes(initialReads)
    await vi.advanceTimersByTimeAsync(1)
    expect(pollOrderStatus).toHaveBeenCalledTimes(initialReads + 1)
    expect(wrapper.emitted('success')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.emitted('success')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.emitted('success')).toHaveLength(1)
    expect(verifyOrder).not.toHaveBeenCalled()
    const terminalReads = pollOrderStatus.mock.calls.length
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(4000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(terminalReads)
    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('coalesces focus, visibility and timer reads without relaunching payment, and ignores late unmounted responses', async () => {
    const wrapper = mountPanel(props)
    await flushPromises()
    const initialReads = pollOrderStatus.mock.calls.length
    let resolveRead!: (value: ReturnType<typeof owned>) => void
    pollOrderStatus.mockReturnValue(new Promise(resolve => { resolveRead = resolve }))
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(pollOrderStatus).toHaveBeenCalledTimes(initialReads)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
    expect(pollOrderStatus).toHaveBeenCalledTimes(initialReads + 1)
    await vi.advanceTimersByTimeAsync(6000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(initialReads + 1)
    expect(open).not.toHaveBeenCalled()
    expect(click).not.toHaveBeenCalled()
    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
    resolveRead(owned('COMPLETED'))
    await flushPromises()
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(6000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(initialReads + 1)
    expect(wrapper.emitted('success')).toBeUndefined()
    expect(wrapper.emitted('checkoutAvailable')).toBeUndefined()
    expect(verifyOrder).not.toHaveBeenCalled()
  })
})

describe('non-Gelv polling compatibility', () => {
  it('keeps the three-second timer and does not add focus reads', async () => {
    vi.useFakeTimers()
    pollOrderStatus.mockReset().mockResolvedValue({ ...orderFactory('PENDING'), payment_type: 'custom' })
    const wrapper = mountPanel({ qrCode: '', paymentType: 'custom' })
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(pollOrderStatus).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    vi.useRealTimers()
  })
})
