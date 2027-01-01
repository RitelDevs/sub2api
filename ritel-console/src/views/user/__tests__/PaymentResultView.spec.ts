import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

enableAutoUnmount(afterEach)

const { refreshLottery } = vi.hoisted(() => ({ refreshLottery: vi.fn() }))
vi.mock('@/stores/lottery', () => ({ useLotteryStore: () => ({ enabled: true, refresh: refreshLottery }) }))

const routeState = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
}))

const routerPush = vi.hoisted(() => vi.fn())
const pollOrderStatus = vi.hoisted(() => vi.fn())
const verifyOrder = vi.hoisted(() => vi.fn())
const verifyOrderPublic = vi.hoisted(() => vi.fn())
const resolveOrderPublicByResumeToken = vi.hoisted(() => vi.fn())
const refreshUser = vi.hoisted(() => vi.fn())
const refreshSubscriptions = vi.hoisted(() => vi.fn())
vi.mock('@/stores/subscriptions', () => ({ useSubscriptionStore: () => ({ fetchActiveSubscriptionsIfCurrent: refreshSubscriptions }) }))

vi.mock('vue-router', async () => {
  const actual = await vi.importActual<typeof import('vue-router')>('vue-router')
  return {
    ...actual,
    useRoute: () => routeState,
    useRouter: () => ({ push: routerPush }),
  }
})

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

const publicSettings = vi.hoisted(() => ({ support_ticket_enabled: true, payment_enabled: true }))
const showError = vi.hoisted(() => vi.fn())
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: publicSettings, showError }) }))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    user: { id: 9, role: 'user', balance: 120 }, refreshUser,
  }),
}))

vi.mock('@/api/payment', () => ({
  paymentAPI: {
    verifyOrder,
    verifyOrderPublic,
    resolveOrderPublicByResumeToken,
  },
}))

import PaymentResultView from '../PaymentResultView.vue'
import SquarespaceReceiptClaim from '@/components/payment/SquarespaceReceiptClaim.vue'
import { PAYMENT_RECOVERY_STORAGE_KEY } from '@/components/payment/paymentFlow'
import { formatPaymentAmount } from '@/components/payment/currency'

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
  expires_at: '2026-04-20T12:30:00Z',
  refund_amount: 0,
})

const recoverySnapshotFactory = (resumeToken: string) => ({
  orderId: 42,
  amount: 88,
  qrCode: '',
  expiresAt: '2099-01-01T00:10:00.000Z',
  paymentType: 'alipay',
  payUrl: 'https://pay.example.com/session/42',
  outTradeNo: 'sub2_20260420abcd1234',
  clientSecret: '',
  intentId: '',
  currency: '',
  countryCode: '',
  paymentEnv: '',
  payAmount: 88,
  orderType: 'balance',
  paymentMode: 'popup',
  resumeToken,
  createdAt: Date.UTC(2099, 0, 1, 0, 0, 0),
})

const mountView = () => mount(PaymentResultView, { global: { stubs: { RouterLink: { name: 'RouterLink', props: ['to'], template: '<a><slot /></a>' } } } })

async function mountResult() {
  const wrapper = mountView()
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.resetAllMocks()
  routeState.query = {}
  publicSettings.payment_enabled = true
  refreshUser.mockResolvedValue({ balance: 120 })
  refreshSubscriptions.mockResolvedValue([])
  window.localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('PaymentResultView', () => {
  it('DFY checkout only reads the owned order, including a held payment after credit', async () => {
    routeState.query = { order_id: '42' }
    const dfy = { ...orderFactory('COMPLETED'), payment_type: 'dfy_checkout', refund_reconciliation_pending: true }
    pollOrderStatus.mockResolvedValueOnce(dfy)
    const wrapper = await mountResult()
    expect(pollOrderStatus).toHaveBeenCalledWith(42)
    expect(wrapper.get('h1').text()).toBe('review')
    expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
    expect(verifyOrder).not.toHaveBeenCalled()
    expect(verifyOrderPublic).not.toHaveBeenCalled()
  })


  it('offers support for a charged failure without prompting payment or claiming credit', async () => {
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('FAILED'), paid_at: '2026-04-20T12:01:00Z', pay_url: 'https://pay.example.com/42' })
    const wrapper = await mountResult()
    expect(wrapper.get('h1').text()).toBe('paidFailure')
    expect(wrapper.text()).toContain('paidHint')
    expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('payment.orders.creditedAmount')
    expect(wrapper.getComponent({ name: 'RouterLink' }).props('to')).toEqual({ path: '/support-tickets', query: { order_id: '42' } })
  })

  it.each([['okx_pay', '/payment/okx'], ['binance_pay', '/payment/binance']])('shows the exact %s transfer and opens it only on explicit action', async (type, path) => {
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValue({ ...orderFactory('PENDING'), expires_at: '2099-01-01T00:10:00Z', payment_type: type,
      currency: 'USDT', [type]: { exact_amount: '88.13', receiver_id: '12345' } })
    const wrapper = await mountResult()
    expect(wrapper.text()).toContain('88.13 USDT')
    expect(wrapper.text()).not.toContain('88.00 USDT')
    expect(routerPush).not.toHaveBeenCalled()
    await wrapper.get('[data-test=continue-payment]').trigger('click')
    await flushPromises()
    expect(pollOrderStatus.mock.calls).toEqual([[42], [42]])
    expect(routerPush).toHaveBeenCalledWith({ path, query: { order_id: '42' } })
  })

  it('rechecks the current QR order before returning to its checkout', async () => {
    routeState.query = { order_id: '42' }
    const saved = { ...recoverySnapshotFactory('qr'), qrCode: 'qr' }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(saved))
    pollOrderStatus.mockResolvedValue({ ...orderFactory('PENDING'), expires_at: saved.expiresAt })
    const wrapper = await mountResult()
    await wrapper.get('[data-test=continue-payment]').trigger('click')
    await flushPromises()
    expect(routerPush).toHaveBeenCalledWith('/purchase')
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({ ...saved, orderId: 43 }))
    await wrapper.get('[data-test=continue-payment]').trigger('click')
    await flushPromises()
    expect(routerPush).toHaveBeenCalledTimes(1)
  })

  it('rechecks a hosted order on click and keeps a late background read from reopening it', async () => {
    vi.useFakeTimers()
    routeState.query = { order_id: '42' }
    const pending = { ...orderFactory('PENDING'), expires_at: '2099-01-01T00:10:00Z', pay_url: 'https://pay.example.com/42' }
    let finish!: (value: unknown) => void
    pollOrderStatus.mockResolvedValueOnce(pending).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce(orderFactory('PAID'))
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const wrapper = await mountResult()
    await vi.advanceTimersByTimeAsync(2000)
    await wrapper.get('[data-test=continue-payment]').trigger('click')
    await flushPromises()
    expect(pollOrderStatus).toHaveBeenCalledTimes(3)
    finish(pending)
    await flushPromises()
    expect(open).not.toHaveBeenCalled()
    expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
    expect(wrapper.text()).toContain('billing.fulfilling')
  })

  it('keeps checking the original order after an uncertain cancel, through missing and pending reads', async () => {
    vi.useFakeTimers()
    routeState.query = { order_id: '42', status: 'success' }
    const saved = { ...recoverySnapshotFactory('checking'), confirmation: 'checking' }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(saved))
    pollOrderStatus.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...orderFactory('PENDING'),
      expires_at: saved.expiresAt, pay_url: saved.payUrl }).mockResolvedValueOnce(orderFactory('PAID'))
      .mockResolvedValueOnce(orderFactory('RECHARGING')).mockResolvedValueOnce(orderFactory('COMPLETED'))
    const wrapper = await mountResult()
    for (let read = 0; read < 4; read++) {
      expect(wrapper.text()).not.toContain('payment.result.failed')
      expect(wrapper.text()).not.toContain('payment.result.success')
      expect(wrapper.text()).not.toContain('pendingHint')
      expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
      expect(refreshUser).not.toHaveBeenCalled()
      expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).not.toBeNull()
      await vi.advanceTimersByTimeAsync(2000)
    }
    expect(pollOrderStatus.mock.calls).toEqual([[42], [42], [42], [42], [42]])
    expect(wrapper.text()).toContain('payment.result.success')
    expect(refreshUser).toHaveBeenCalledOnce()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it('keeps checking in this tab when another checkout replaces its recovery, and preserves the newer record', async () => {
    vi.useFakeTimers()
    routeState.query = { order_id: '42' }
    const saved = recoverySnapshotFactory('original')
    const pending = { ...orderFactory('PENDING'), expires_at: saved.expiresAt, pay_url: saved.payUrl }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({ ...saved, confirmation: 'checking' }))
    pollOrderStatus.mockResolvedValueOnce(pending).mockResolvedValueOnce(pending).mockResolvedValueOnce(orderFactory('CANCELLED'))
    const wrapper = await mountResult()
    const other = JSON.stringify({ ...saved, orderId: 88, outTradeNo: 'new' })
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, other)
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
    expect(wrapper.get('h1').text()).toBe('payment.result.processing')
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.text()).toContain('payment.status.cancelled')
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBe(other)
  })

  it('does not grant checkout access to a signed result on an unrelated owned read', async () => {
    vi.useFakeTimers()
    routeState.query = { resume_token: 'signed' }
    const pending = { ...orderFactory('PENDING'), expires_at: '2099-01-01T00:10:00Z', pay_url: 'https://pay.example.com/42' }
    resolveOrderPublicByResumeToken.mockResolvedValueOnce({ data: pending }).mockRejectedValueOnce(new Error('offline'))
    pollOrderStatus.mockResolvedValueOnce({ ...pending, out_trade_no: 'other' })
    const wrapper = await mountResult()
    await vi.advanceTimersByTimeAsync(2000)
    expect(pollOrderStatus).toHaveBeenCalledWith(42)
    expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
  })

  it('keeps the earlier order visible but never opens its checkout when the fresh read fails', async () => {
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('PENDING'), expires_at: '2099-01-01T00:10:00Z',
      pay_url: 'https://pay.example.com/42' }).mockResolvedValueOnce(null)
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const wrapper = await mountResult()
    await wrapper.get('[data-test=continue-payment]').trigger('click')
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('billing.orderUnavailable')
    expect(open).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('#42')
  })

  it('never downgrades confirmed payment to a stale payable or unpaid terminal order', async () => {
    vi.useFakeTimers()
    routeState.query = { order_id: '42' }
    const saved = recoverySnapshotFactory('original')
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(saved))
    pollOrderStatus.mockResolvedValueOnce(orderFactory('PAID'))
      .mockResolvedValueOnce({ ...orderFactory('PENDING'), expires_at: saved.expiresAt, pay_url: saved.payUrl })
      .mockResolvedValueOnce(orderFactory('CANCELLED')).mockResolvedValueOnce(orderFactory('FAILED'))
      .mockResolvedValueOnce(orderFactory('COMPLETED'))
    const wrapper = await mountResult()
    for (let index = 0; index < 3; index++) {
      await vi.advanceTimersByTimeAsync(2000)
      expect(wrapper.text()).toContain('billing.fulfilling')
      expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
      expect(refreshUser).not.toHaveBeenCalled()
      expect(JSON.parse(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)!).confirmation).toBe('paid')
    }
    await vi.advanceTimersByTimeAsync(2000)
    expect(refreshUser).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('payment.result.success')
  })

  it('keeps paid evidence in a minimal public cancellation and clears only after fulfillment', async () => {
    vi.useFakeTimers()
    const saved = recoverySnapshotFactory('public')
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(saved))
    routeState.query = { out_trade_no: saved.outTradeNo, trade_status: 'TRADE_SUCCESS' }
    verifyOrder.mockRejectedValue(new Error('unauthenticated'))
    verifyOrderPublic.mockResolvedValueOnce({ data: {
      out_trade_no: saved.outTradeNo, status: 'CANCELLED', paid: false, paid_at: '2026-04-20T12:01:00Z',
    } }).mockResolvedValueOnce({ data: { out_trade_no: saved.outTradeNo, status: 'COMPLETED', paid: true } })
    pollOrderStatus.mockResolvedValue(null)
    const wrapper = await mountResult()
    expect(wrapper.text()).toContain('payment.result.paidReview')
    expect(wrapper.text()).not.toContain('payment.status.cancelled')
    expect(refreshUser).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).not.toBeNull()
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.text()).toContain('payment.result.success')
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it('uses a fresh public return even if the original saved payment is already locked', async () => {
    const saved = { ...recoverySnapshotFactory('public'), confirmation: 'paid' }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(saved))
    routeState.query = { out_trade_no: saved.outTradeNo, trade_status: 'TRADE_SUCCESS' }
    pollOrderStatus.mockResolvedValueOnce(null)
    verifyOrder.mockRejectedValueOnce(new Error('unauthenticated'))
    verifyOrderPublic.mockResolvedValueOnce({ data: { out_trade_no: saved.outTradeNo, status: 'FAILED', paid: true } })
    const wrapper = await mountResult()
    expect(verifyOrderPublic).toHaveBeenCalledWith(saved.outTradeNo)
    expect(wrapper.text()).toContain('payment.result.paidReview')
    expect(wrapper.text()).not.toContain('payment.result.failed')
    expect(refreshUser).not.toHaveBeenCalled()
  })

  it('recovers a checking order by its matching public number when the owned read fails', async () => {
    vi.useFakeTimers()
    const saved = { ...recoverySnapshotFactory('private-token'), confirmation: 'checking' }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(saved))
    routeState.query = { order_id: '42', out_trade_no: saved.outTradeNo }
    pollOrderStatus.mockResolvedValue(null)
    verifyOrderPublic.mockResolvedValueOnce({ data: { out_trade_no: saved.outTradeNo, status: 'PENDING', paid: false } })
      .mockResolvedValueOnce({ data: { out_trade_no: saved.outTradeNo, status: 'COMPLETED', paid: true } })
    const wrapper = await mountResult()
    expect(verifyOrderPublic.mock.calls).toEqual([[saved.outTradeNo]])
    expect(verifyOrder).not.toHaveBeenCalled()
    expect(resolveOrderPublicByResumeToken).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('private-token')
    expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
    expect(wrapper.text()).toContain('payment.result.processing')
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.text()).toContain('payment.result.success')
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it('never falls back to a different trade number supplied alongside a checking order ID', async () => {
    vi.useFakeTimers()
    const saved = { ...recoverySnapshotFactory('private-token'), confirmation: 'checking' }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(saved))
    routeState.query = { order_id: '42', out_trade_no: 'another-order' }
    pollOrderStatus.mockResolvedValue(null)
    const wrapper = await mountResult()
    await vi.advanceTimersByTimeAsync(2000)
    expect(pollOrderStatus.mock.calls).toEqual([[42], [42]])
    expect(verifyOrderPublic).not.toHaveBeenCalled()
    expect(verifyOrder).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('another-order')
    expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
  })

  it('rejects a mismatched public response when the owned session becomes unavailable', async () => {
    vi.useFakeTimers()
    const saved = { ...recoverySnapshotFactory('private-token'), confirmation: 'checking' }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(saved))
    routeState.query = { order_id: '42', out_trade_no: saved.outTradeNo }
    pollOrderStatus.mockResolvedValueOnce(orderFactory('PENDING')).mockResolvedValueOnce(null)
    verifyOrderPublic.mockResolvedValueOnce({ data: { out_trade_no: 'unrelated', status: 'COMPLETED', paid: true } })
    const wrapper = await mountResult()
    await vi.advanceTimersByTimeAsync(2000)
    expect(verifyOrderPublic.mock.calls).toEqual([[saved.outTradeNo]])
    expect(wrapper.text()).not.toContain('unrelated')
    expect(wrapper.text()).toContain('payment.result.processing')
    expect(refreshUser).not.toHaveBeenCalled()
  })

  it('treats a saved paid flag as a reason to check, never proof of fulfillment or a new payment opportunity', async () => {
    vi.useFakeTimers()
    routeState.query = { order_id: '42' }
    const saved = { ...recoverySnapshotFactory('paid'), confirmation: 'paid' }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(saved))
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('PENDING'), expires_at: saved.expiresAt, pay_url: saved.payUrl })
      .mockResolvedValueOnce(orderFactory('COMPLETED'))
    const wrapper = await mountResult()
    expect(wrapper.text()).toContain('payment.result.processingHint')
    expect(wrapper.text()).not.toContain('billing.payable')
    expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
    expect(refreshUser).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(refreshUser).toHaveBeenCalledOnce()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it.each([42, 88])('applies a QR return lock only to its matching order (%i)', async paymentCheckId => {
    routeState.query = { order_id: '42' }
    const original = window.history.state
    window.history.replaceState({ paymentCheckId, paymentCheck: 'paid' }, '')
    try {
      pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('PENDING'), expires_at: '2099-01-01T00:10:00Z',
        pay_url: 'https://pay.example.com/42' })
      const wrapper = await mountResult()
      expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(paymentCheckId !== 42)
      expect(wrapper.text()).not.toContain('payment.result.success')
      expect(refreshUser).not.toHaveBeenCalled()
    } finally { window.history.replaceState(original, '') }
  })

  it('does not offer a paid expired receipt for a second claim', async () => {
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('EXPIRED'), payment_type: 'squarespace',
      payment_claim_mode: 'receipt_otp', paid_at: '2026-04-20T12:01:00Z' })
    const wrapper = await mountResult()
    expect(wrapper.text()).toContain('payment.result.paidReview')
    expect(wrapper.findComponent(SquarespaceReceiptClaim).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('payment.orders.creditedAmount')
  })

  it('keeps a paid subscription restart under review without claiming subscription success', async () => {
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('FAILED'), order_type: 'subscription',
      subscription_restart_review: true, paid_at: '2026-04-20T12:01:00Z' })
    const wrapper = await mountResult()
    expect(wrapper.text()).toContain('payment.result.paidReview')
    expect(wrapper.text()).not.toContain('payment.result.failed')
    expect(wrapper.text()).not.toContain('payment.result.subscriptionSuccess')
    expect(refreshSubscriptions).not.toHaveBeenCalled()
    expect(wrapper.getComponent({ name: 'RouterLink' }).props('to')).toEqual({ path: '/support-tickets', query: { order_id: '42' } })
  })

  it('keeps lookup available without offering a hosted checkout when payments are disabled', async () => {
    publicSettings.payment_enabled = false
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('PENDING'), expires_at: '2099-01-01T00:10:00Z', pay_url: 'https://pay.example.com/42' })
    const wrapper = await mountResult()
    expect(wrapper.text()).toContain('#42')
    expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('pendingHint')
  })

  it('keeps a coupon conflict out of the payment flow even when a checkout URL is present', async () => {
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('PENDING'), expires_at: '2099-01-01T00:10:00Z',
      pay_url: 'https://pay.example.com/42', coupon: { name: 'Coupon', review_required: true } })
    const wrapper = await mountResult()
    expect(wrapper.text()).toContain('coupon.reviewRequired')
    expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
  })

  it('does not reuse an unrelated QR checkout or a URL from the query string', async () => {
    routeState.query = { order_id: '42', pay_url: 'https://pay.example.com/42' }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({ ...recoverySnapshotFactory('other'), qrCode: 'qr', outTradeNo: 'unrelated' }))
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('PENDING'), expires_at: '2099-01-01T00:10:00Z' })
    const wrapper = await mountResult()
    expect(wrapper.find('[data-test=continue-payment]').exists()).toBe(false)
    expect(wrapper.text()).toContain('pendingHint')
  })

  it('offers receipt claim for an authenticated owned order even after its quote expired, then trusts only completed status', async () => {
    routeState.query = { order_id: '42' }
    const owned = { ...orderFactory('EXPIRED'), payment_type: 'squarespace', payment_claim_mode: 'receipt_otp', expires_at: '2020-01-01T00:00:00Z' }
    pollOrderStatus.mockResolvedValue(owned)
    const wrapper = await mountResult()
    const claimForm = wrapper.findComponent(SquarespaceReceiptClaim)
    expect(claimForm.exists()).toBe(true)
    expect(claimForm.props('orderId')).toBe(42)
    expect(refreshUser).not.toHaveBeenCalled()
    claimForm.vm.$emit('updated', { ...owned, status: 'COMPLETED' })
    await flushPromises()
    expect(wrapper.text()).toContain('payment.result.success')
    expect(refreshUser).toHaveBeenCalledTimes(1)
  })

  it('requires support for a cancelled owned order and never exposes an OTP claim form', async () => {
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValue({ ...orderFactory('CANCELLED'), payment_type: 'squarespace', payment_claim_mode: 'receipt_otp' })
    const wrapper = await mountResult()
    expect(wrapper.findComponent(SquarespaceReceiptClaim).exists()).toBe(false)
    expect(wrapper.text()).toContain('paymentRetail.claim.cancelledManual')
    expect(refreshUser).not.toHaveBeenCalled()
  })

  it('never shows a receipt claim form from an anonymous result without an authenticated owned-order read', async () => {
    routeState.query = { resume_token: 'public-square' }
    resolveOrderPublicByResumeToken.mockResolvedValue({ data: { ...orderFactory('EXPIRED'), payment_type: 'squarespace', payment_claim_mode: 'receipt_otp' } })
    pollOrderStatus.mockResolvedValue(null)
    const wrapper = await mountResult()
    expect(wrapper.findComponent(SquarespaceReceiptClaim).exists()).toBe(false)
    expect(refreshUser).not.toHaveBeenCalled()
  })

  it('keeps an anonymous retail PAID or RECHARGING result pending until credit completes', async () => {
    vi.useFakeTimers()
    routeState.query = { resume_token: 'retail-resume', status: 'success' }
    const publicOrder = { out_trade_no: 'retail-42', paid: true, created_at: '2026-09-29T12:00:00Z', expires_at: '2099-01-01T00:00:00Z', retail_pricing: true }
    resolveOrderPublicByResumeToken.mockResolvedValueOnce({ data: { ...publicOrder, status: 'PAID' } })
      .mockResolvedValueOnce({ data: { ...publicOrder, status: 'RECHARGING' } })
      .mockResolvedValueOnce({ data: { ...publicOrder, status: 'COMPLETED' } })
    const wrapper = await mountResult()
    expect(wrapper.text()).toContain('paymentRetail.creditProcessing')
    expect(wrapper.text()).not.toContain('payment.result.success')
    expect(refreshUser).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.text()).not.toContain('payment.result.success')
    await vi.advanceTimersByTimeAsync(2000)
    await flushPromises()
    expect(wrapper.text()).toContain('payment.result.success')
    expect(refreshUser).toHaveBeenCalledTimes(1)
  })

  it('renders retail GBP product costs from the stored quote without reversing a gateway fee', async () => {
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValue({ ...orderFactory('COMPLETED'), amount: 10, pay_amount: 8.42, currency: 'GBP', fee_rate: 99, payment_type: 'squarespace',
      retail_quote: { credited_amount_usd: 10, base_amount_gbp: 8, included_cost_gbp: 0.42, total_amount_gbp: 8.42, pay_amount: 8.42, currency: 'GBP' } })
    const wrapper = await mountResult()
    expect(wrapper.text()).toContain('£8.42 GBP')
    expect(wrapper.text()).toContain('£0.42 GBP')
    expect(wrapper.text()).toContain('$10.00 USD')
    expect(wrapper.text()).not.toContain('99%')
    expect(wrapper.text()).not.toContain('payment.orders.baseAmount')
  })

  it('resolves a Qufu browser return using the merchant order reference and persisted state', async () => {
    routeState.query = {
      orderNo: 'fixture-5fbao-42', orderAmount: '9999.00', channelType: '11', orderStatus: '3',
    }
    verifyOrder.mockResolvedValue({ data: orderFactory('COMPLETED') })
    const wrapper = await mountResult()
    expect(verifyOrder).toHaveBeenCalledWith('fixture-5fbao-42')
    expect(wrapper.text()).toContain('payment.result.success')
    expect(wrapper.text()).toContain('88.00')
    expect(wrapper.text()).not.toContain('9999.00')
    expect(refreshUser).toHaveBeenCalledTimes(1)
  })

  it('does not accept a forged Qufu success return when the stored order is pending', async () => {
    routeState.query = { orderNo: 'fixture-5fbao-pending', orderStatus: '2', orderAmount: '1.00', channelType: '10' }
    verifyOrder.mockResolvedValue({ data: orderFactory('PENDING') })
    const wrapper = await mountResult()
    expect(verifyOrder).toHaveBeenCalledWith('fixture-5fbao-pending')
    expect(wrapper.text()).toContain('payment.result.processing')
    expect(wrapper.text()).not.toContain('payment.result.success')
    expect(refreshUser).not.toHaveBeenCalled()
  })

  it('keeps an unverifiable Qufu return unsuccessful without displaying its claimed amount', async () => {
    routeState.query = {
      orderNo: 'fixture-5fbao-unknown', orderStatus: '2', orderAmount: '9999.00', channelType: '10',
      money: '8888.00', type: 'wxpay',
    }
    verifyOrder.mockRejectedValue(new Error('unauthorized'))
    verifyOrderPublic.mockRejectedValue(new Error('not found'))
    const wrapper = await mountResult()
    expect(verifyOrderPublic).toHaveBeenCalledWith('fixture-5fbao-unknown')
    expect(wrapper.text()).toContain('billing.orderUnavailable')
    expect(wrapper.text()).toContain('fixture-5fbao-unknown')
    expect(wrapper.text()).not.toContain('8888.00')
    expect(wrapper.text()).not.toContain('payment.methods.wxpay')
    expect(wrapper.text()).not.toContain('9999.00')
    expect(wrapper.text()).not.toContain('payment.result.success')
    expect(refreshUser).not.toHaveBeenCalled()

    verifyOrder.mockResolvedValueOnce({ data: orderFactory('COMPLETED') })
    await wrapper.findAll('button').find(b => b.text() === 'common.retry')!.trigger('click')
    await flushPromises()
    expect(verifyOrder).toHaveBeenLastCalledWith('fixture-5fbao-unknown')
    expect(wrapper.text()).toContain('payment.result.success')
    expect(refreshUser).toHaveBeenCalledTimes(1)
  })

  it('renders a pending state instead of a failure state when the restored order is still pending', async () => {
    routeState.query = {
      resume_token: 'resume-42',
      order_id: '999',
      status: 'success',
    }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({ ...recoverySnapshotFactory('resume-42'), paymentMode: 'redirect' }))
    resolveOrderPublicByResumeToken.mockResolvedValue({
      data: orderFactory('PENDING'),
    })

    const wrapper = await mountResult()

    expect(resolveOrderPublicByResumeToken).toHaveBeenCalledWith('resume-42')
    expect(pollOrderStatus).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('payment.result.processing')
    expect(wrapper.text()).not.toContain('payment.result.success')
    expect(wrapper.text()).not.toContain('payment.result.failed')
  })

  it('prefers the public resume-token result over a stale restored DB snapshot', async () => {
    routeState.query = {
      resume_token: 'resume-authoritative',
      order_id: '42',
      status: 'success',
    }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(recoverySnapshotFactory('resume-authoritative')))
    resolveOrderPublicByResumeToken.mockResolvedValue({
      data: {
        ...orderFactory('COMPLETED'),
        amount: 100,
        pay_amount: 103,
        fee_rate: 3,
      },
    })

    const wrapper = await mountResult()

    expect(pollOrderStatus).not.toHaveBeenCalled()
    expect(resolveOrderPublicByResumeToken).toHaveBeenCalledWith('resume-authoritative')
    expect(refreshUser).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('payment.result.success')
    expect(wrapper.text()).toContain('103.00')
    expect(wrapper.text()).toContain('100.00')
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it('waits for completed fulfillment before refreshing the user balance', async () => {
    vi.useFakeTimers()
    routeState.query = {
      resume_token: 'resume-77',
    }
    window.localStorage.setItem(
      PAYMENT_RECOVERY_STORAGE_KEY,
      JSON.stringify(recoverySnapshotFactory('resume-77')),
    )
    resolveOrderPublicByResumeToken
      .mockResolvedValueOnce({
        data: orderFactory('PENDING'),
      })
      .mockResolvedValueOnce({
        data: orderFactory('COMPLETED'),
      })

    const wrapper = await mountResult()

    expect(resolveOrderPublicByResumeToken).toHaveBeenCalledTimes(1)
    expect(refreshUser).not.toHaveBeenCalled()
    expect(refreshLottery).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('payment.result.processing')
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).not.toBeNull()

    await vi.advanceTimersByTimeAsync(2000)
    await flushPromises()

    expect(resolveOrderPublicByResumeToken).toHaveBeenCalledTimes(2)
    expect(refreshUser).toHaveBeenCalledTimes(1)
    expect(refreshLottery).toHaveBeenCalledWith(true)
    expect(wrapper.text()).toContain('payment.result.success')
    expect(wrapper.text()).not.toContain('payment.result.failed')
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
  })

  it('keeps polling a paid gateway until credit, then refreshes once even after focus', async () => {
    vi.useFakeTimers()
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValueOnce(orderFactory('PAID')).mockResolvedValueOnce(orderFactory('RECHARGING')).mockResolvedValueOnce(orderFactory('COMPLETED'))
    const wrapper = await mountResult()
    expect(wrapper.text()).toContain('billing.fulfilling')
    expect(wrapper.text()).not.toContain('payment.orders.creditedAmount')
    await vi.advanceTimersByTimeAsync(2000)
    expect(refreshUser).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(wrapper.get('[data-testid=payment-current-balance]').text()).toBe('$120.00')
    await vi.advanceTimersByTimeAsync(6000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(3)
    expect(refreshUser).toHaveBeenCalledOnce()
    expect(refreshLottery).toHaveBeenCalledOnce()
  })

  it('does not erase another pending checkout when an old order finishes', async () => {
    routeState.query = { order_id: '77' }
    const saved = JSON.stringify(recoverySnapshotFactory('other-order'))
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, saved)
    pollOrderStatus.mockResolvedValueOnce({ ...orderFactory('COMPLETED'), id: 77 })
    await mountResult()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBe(saved)
  })

  it('retries an unavailable order without treating a lookup failure as a failed payment', async () => {
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...orderFactory('COMPLETED'), order_type: 'subscription' })
    const wrapper = await mountResult()
    expect(wrapper.text()).toContain('billing.orderUnavailable')
    expect(wrapper.text()).not.toContain('payment.result.failed')
    await wrapper.findAll('button').find(b => b.text() === 'common.retry')!.trigger('click')
    await flushPromises()
    expect(refreshSubscriptions).toHaveBeenCalledWith(9)
    expect(refreshUser).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('payment.result.subscriptionSuccess')
  })

  it('keeps the successful result when refreshing the user balance fails', async () => {
    routeState.query = {
      resume_token: 'resume-refresh-failure',
    }
    resolveOrderPublicByResumeToken.mockResolvedValue({
      data: orderFactory('COMPLETED'),
    })
    refreshUser.mockRejectedValueOnce(new Error('profile refresh failed'))

    const wrapper = await mountResult()

    expect(refreshUser).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('payment.result.success')
    expect(wrapper.text()).not.toContain('payment.result.failed')
    expect(wrapper.text()).toContain('billing.balanceMissing')
    await wrapper.findAll('button').find(b => b.text() === 'common.retry')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid=payment-current-balance]').text()).toBe('$120.00')
    expect(resolveOrderPublicByResumeToken).toHaveBeenCalledOnce()
  })

  it('falls back to order_id polling when resume-token recovery fails', async () => {
    routeState.query = {
      resume_token: 'resume-fail',
      order_id: '77',
    }
    window.localStorage.setItem(
      PAYMENT_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        ...recoverySnapshotFactory('resume-fail'),
        orderId: 42,
      }),
    )
    resolveOrderPublicByResumeToken.mockRejectedValueOnce(new Error('resume failed'))
    pollOrderStatus.mockResolvedValueOnce({
      ...orderFactory('PAID'),
      id: 77,
    })

    const wrapper = await mountResult()

    expect(resolveOrderPublicByResumeToken).toHaveBeenCalledWith('resume-fail')
    expect(pollOrderStatus).toHaveBeenCalledWith(77)
    expect(verifyOrderPublic).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('payment.result.processing')
    expect(refreshUser).not.toHaveBeenCalled()
    expect(JSON.parse(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)!).orderId).toBe(42)
  })

  it('falls back to public out_trade_no verification when resume_token recovery fails in legacy return flows', async () => {
    routeState.query = {
      resume_token: 'resume-fail',
      out_trade_no: 'legacy-should-not-run',
      trade_status: 'TRADE_SUCCESS',
    }
    resolveOrderPublicByResumeToken.mockRejectedValueOnce(new Error('resume failed'))
    verifyOrderPublic.mockResolvedValueOnce({
      data: {
        ...orderFactory('PAID'),
        out_trade_no: 'legacy-should-not-run',
      },
    })

    const wrapper = await mountResult()

    expect(resolveOrderPublicByResumeToken).toHaveBeenCalledWith('resume-fail')
    expect(verifyOrderPublic).toHaveBeenCalledWith('legacy-should-not-run')
    expect(pollOrderStatus).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('payment.result.processing')
    expect(refreshUser).not.toHaveBeenCalled()
  })

  it('ignores a stale global recovery snapshot when legacy return markers do not identify the order', async () => {
    routeState.query = {
      trade_status: 'TRADE_SUCCESS',
    }
    window.localStorage.setItem(
      PAYMENT_RECOVERY_STORAGE_KEY,
      JSON.stringify(recoverySnapshotFactory('resume-stale')),
    )

    const wrapper = await mountResult()

    expect(resolveOrderPublicByResumeToken).not.toHaveBeenCalled()
    expect(verifyOrderPublic).not.toHaveBeenCalled()
    expect(pollOrderStatus).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('payment.result.failed')
    expect(wrapper.text()).not.toContain('sub2_20260420abcd1234')
  })

  it('uses public out_trade_no verification when no signed resume context is available', async () => {
    routeState.query = {
      out_trade_no: 'legacy-123',
      trade_status: 'TRADE_SUCCESS',
    }
    verifyOrder.mockRejectedValue(new Error('auth required'))
    verifyOrderPublic.mockResolvedValue({
      data: orderFactory('PAID'),
    })

    const wrapper = await mountResult()

    expect(verifyOrder).toHaveBeenCalledWith('legacy-123')
    expect(verifyOrderPublic).toHaveBeenCalledWith('legacy-123')
    expect(pollOrderStatus).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('payment.result.processing')
    expect(refreshUser).not.toHaveBeenCalled()
  })

  it('renders the minimal public out_trade_no verification result without payment_type', async () => {
    routeState.query = {
      out_trade_no: 'legacy-minimal',
      trade_status: 'TRADE_SUCCESS',
    }
    verifyOrder.mockRejectedValue(new Error('auth required'))
    verifyOrderPublic.mockResolvedValue({
      data: {
        out_trade_no: 'legacy-minimal',
        status: 'PAID',
        paid: true,
        created_at: '2026-04-20T12:00:00Z',
        expires_at: '2026-04-20T12:30:00Z',
      },
    })

    const wrapper = await mountResult()

    expect(wrapper.text()).toContain('payment.result.processing')
    expect(refreshUser).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('legacy-minimal')
    expect(wrapper.text()).not.toContain('payment.orders.paymentMethod')
  })

  it('prefers authenticated order verification before falling back to public lookup', async () => {
    routeState.query = {
      out_trade_no: 'auth-verify-123',
      trade_status: 'TRADE_SUCCESS',
    }
    verifyOrder.mockResolvedValue({
      data: orderFactory('COMPLETED'),
    })

    const wrapper = await mountResult()

    expect(verifyOrder).toHaveBeenCalledWith('auth-verify-123')
    expect(verifyOrderPublic).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('payment.result.success')
  })

  it('does not use public out_trade_no verification for bare order numbers without legacy return markers', async () => {
    routeState.query = {
      out_trade_no: 'legacy-bare',
    }

    await mountResult()

    expect(verifyOrderPublic).not.toHaveBeenCalled()
  })

  it('uses the currency returned by the order API when rendering amounts', async () => {
    routeState.query = {
      resume_token: 'resume-hkd',
    }
    resolveOrderPublicByResumeToken.mockResolvedValue({
      data: {
        ...orderFactory('PAID'),
        currency: 'HKD',
        amount: 100,
        pay_amount: 103,
        fee_rate: 3,
      },
    })

    const wrapper = await mountResult()

    expect(wrapper.text()).toContain(formatPaymentAmount(103, 'HKD'))
  })

  it('normalizes aliased payment methods before rendering the label', async () => {
    routeState.query = {
      resume_token: 'resume-88',
    }
    resolveOrderPublicByResumeToken.mockResolvedValueOnce({
      data: {
        ...orderFactory('PAID'),
        payment_type: 'alipay_direct',
      },
    })

    const wrapper = await mountResult()

    expect(resolveOrderPublicByResumeToken).toHaveBeenCalledWith('resume-88')
    expect(wrapper.text()).toContain('payment.result.processing')
    expect(refreshUser).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('payment.methods.alipay')
    expect(wrapper.text()).not.toContain('payment.methods.alipay_direct')
  })
})

describe.each(['gelv', 'gelv_alipay'])('%s persisted result polling', (paymentType) => {
  const owned = (status: string) => ({ ...orderFactory(status), payment_type: paymentType, refund_reconciliation_pending: true })
  beforeEach(() => {
    vi.useFakeTimers()
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValue(owned('PENDING'))
  })
  afterEach(() => { vi.restoreAllMocks() })

  it('keeps held orders polling at two seconds beyond the old attempt limit, and credits only COMPLETED', async () => {
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({ ...recoverySnapshotFactory('held'), paymentType }))
    const wrapper = await mountResult()
    expect(pollOrderStatus).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1999)
    expect(pollOrderStatus).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(pollOrderStatus).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(32000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(18)
    expect(wrapper.text()).not.toContain('payment.result.success')
    expect(refreshUser).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).not.toBeNull()
    pollOrderStatus.mockResolvedValueOnce(owned('PAID')).mockResolvedValueOnce(owned('RECHARGING')).mockResolvedValueOnce(owned('COMPLETED'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.text()).not.toContain('payment.result.success')
    expect(refreshUser).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.text()).not.toContain('payment.result.success')
    expect(refreshUser).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).not.toBeNull()
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.text()).toContain('payment.result.success')
    expect(refreshUser).toHaveBeenCalledTimes(1)
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()
    expect(verifyOrder).not.toHaveBeenCalled()
    expect(verifyOrderPublic).not.toHaveBeenCalled()
    expect(resolveOrderPublicByResumeToken).not.toHaveBeenCalled()
    const completedReads = pollOrderStatus.mock.calls.length
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(6000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(completedReads)
    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('refreshes only the owned order on return, serializes slow reads, and never opens checkout', async () => {
    const wrapper = await mountResult()
    let resolveRead!: (value: ReturnType<typeof owned>) => void
    pollOrderStatus.mockReturnValueOnce(new Promise(resolve => { resolveRead = resolve }))
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(pollOrderStatus).toHaveBeenCalledTimes(1)
    hidden.mockReturnValue(false)
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(pollOrderStatus).toHaveBeenCalledTimes(2)
    expect(pollOrderStatus).toHaveBeenLastCalledWith(42)
    await vi.advanceTimersByTimeAsync(6000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(2)
    resolveRead(owned('PENDING'))
    await flushPromises()
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1999)
    expect(pollOrderStatus).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(pollOrderStatus).toHaveBeenCalledTimes(3)
    expect(open).not.toHaveBeenCalled()
    expect(click).not.toHaveBeenCalled()
    expect(verifyOrder).not.toHaveBeenCalled()
    expect(verifyOrderPublic).not.toHaveBeenCalled()
    expect(resolveOrderPublicByResumeToken).not.toHaveBeenCalled()
    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not apply a late response, clear recovery, refresh credit, or restart polling after unmount', async () => {
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({ ...recoverySnapshotFactory('late'), paymentType }))
    const wrapper = await mountResult()
    let resolveRead!: (value: ReturnType<typeof owned>) => void
    pollOrderStatus.mockReturnValueOnce(new Promise(resolve => { resolveRead = resolve }))
    await vi.advanceTimersByTimeAsync(2000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(2)
    window.dispatchEvent(new Event('focus'))
    expect(pollOrderStatus).toHaveBeenCalledTimes(2)
    wrapper.unmount()
    resolveRead(owned('COMPLETED'))
    await flushPromises()
    expect(vi.getTimerCount()).toBe(0)
    expect(refreshUser).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).not.toBeNull()
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(10000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(2)
  })

  it('does not add a focus read while the initial owned lookup is pending', async () => {
    let resolveRead!: (value: ReturnType<typeof owned>) => void
    pollOrderStatus.mockReturnValueOnce(new Promise(resolve => { resolveRead = resolve }))
    const wrapper = mountView()
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(pollOrderStatus).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    resolveRead(owned('COMPLETED'))
    await flushPromises()
    await vi.advanceTimersByTimeAsync(6000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(1)
    expect(refreshUser).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('non-Gelv result polling compatibility', () => {
  it('keeps the existing two-second cadence and fifteen-attempt limit without focus reads', async () => {
    vi.useFakeTimers()
    routeState.query = { order_id: '42' }
    pollOrderStatus.mockResolvedValue(orderFactory('PENDING'))
    await mountResult()
    window.dispatchEvent(new Event('focus'))
    expect(pollOrderStatus).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1999)
    expect(pollOrderStatus).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(pollOrderStatus).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(40000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(16)
  })
})
