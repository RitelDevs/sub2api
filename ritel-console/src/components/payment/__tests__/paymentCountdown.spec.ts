import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PaymentStatusPanel from '../PaymentStatusPanel.vue'
import PaymentQRCodeView from '@/views/user/PaymentQRCodeView.vue'
import { PAYMENT_RECOVERY_STORAGE_KEY, readPaymentRecoverySnapshot } from '../paymentFlow'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/components/layout/AppLayout.vue', () => ({
  default: { template: '<div><slot /></div>' },
}))
const { readOrder, cancelOrder, push, replace } = vi.hoisted(() => ({
  readOrder: vi.fn(), cancelOrder: vi.fn(), push: vi.fn(), replace: vi.fn(),
}))
vi.mock('@/stores/payment', () => ({ usePaymentStore: () => ({ pollOrderStatus: readOrder }) }))
vi.mock('@/stores', () => ({ useAppStore: () => ({ showError: vi.fn() }) }))
vi.mock('@/api/payment', () => ({ paymentAPI: { cancelOrder } }))
vi.mock('qrcode', () => ({ default: { toCanvas: vi.fn() } }))
const query = vi.hoisted(() => ({ order_id: '42', expires_at: '', qr: '', pay_url: '', payment_type: '' }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query }),
  useRouter: () => ({ push, replace }),
}))

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.resetAllMocks()
  window.localStorage.clear()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-09-30T12:00:00Z'))
  Object.assign(query, { order_id: '42', qr: '', pay_url: '', payment_type: 'custom' })
  query.expires_at = new Date(Date.now() + 120_000).toISOString()
  readOrder.mockResolvedValue(null)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function open(kind: 'panel' | 'page') {
  const props = { orderId: 42, qrCode: '', expiresAt: new Date(Date.now() + 120_000).toISOString(), paymentType: 'custom' }
  const global = { stubs: {
    Icon: true,
    AppLayout: { template: '<div><slot /></div>' },
  } }
  if (kind === 'page') return mount(PaymentQRCodeView, { global })
  return mount(PaymentStatusPanel, { props, global })
}

it.each(['', '-1', '1.5', 'invalid'])('rejects invalid QR order %s without a countdown', async id => {
  query.order_id = id
  const wrapper = await open('page')
  expect(wrapper.text()).toContain('billing.invalidPaymentLink')
  expect(wrapper.text()).not.toContain('payment.qr.cancelOrder')
  expect(vi.getTimerCount()).toBe(0)
})

it('does not show an invalid or expired QR countdown', async () => {
  query.expires_at = 'invalid'
  expect((await open('page')).text()).toContain('billing.invalidPaymentLink')
  query.expires_at = new Date(Date.now() - 1000).toISOString()
  const page = await open('page')
  await flushPromises()
  expect(page.text()).toContain('payment.qr.expired')
  expect(vi.getTimerCount()).toBe(0)
})

const resultRoute = { path: '/payment/result', query: { order_id: '42' } }
const pending = () => ({ id: 42, status: 'PENDING', pay_url: 'https://pay.example.com/42', expires_at: query.expires_at })

it('checks a locally expired QR once for payment without exposing its stale checkout', async () => {
  query.expires_at = '2020-01-01T00:00:00Z'
  query.qr = 'expired'
  query.pay_url = 'https://stale.example.com'
  let finish!: (value: unknown) => void
  readOrder.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const page = await open('page')
  expect(readOrder.mock.calls).toEqual([[42]])
  expect(page.find('canvas, a, button').exists()).toBe(false)
  finish({ ...pending(), status: 'PAID' })
  await flushPromises()
  expect(push).toHaveBeenCalledWith(expect.objectContaining(resultRoute))
  expect(page.text()).not.toContain('payment.qr.expired')
  expect(vi.getTimerCount()).toBe(0)
})

const recovery = () => readPaymentRecoverySnapshot(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY))
function saveCheckout(confirmation?: string) {
  window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({
    orderId: 42, confirmation, amount: 88, payAmount: 88, createdAt: Date.now(), expiresAt: query.expires_at,
    paymentType: 'custom', qrCode: 'saved', payUrl: '', clientSecret: '', resumeToken: '', paymentMode: 'popup',
  }))
}

it('only reveals a QR after the matching order is payable and never reopens it on a paid return', async () => {
  query.qr = 'checkout-code'
  query.pay_url = 'https://stale.example.com'
  readOrder.mockResolvedValueOnce({ ...pending(), id: 88 }).mockResolvedValueOnce(pending())
    .mockResolvedValueOnce({ ...pending(), status: 'EXPIRED', paid_at: '2026-09-30T12:00:00Z' })
  const page = await open('page')
  await flushPromises()
  expect(page.find('canvas').exists()).toBe(false)
  expect(page.find('a').exists()).toBe(false)
  await vi.advanceTimersByTimeAsync(3000)
  expect(page.find('canvas').exists()).toBe(true)
  window.dispatchEvent(new Event('focus'))
  await flushPromises()
  expect(page.find('canvas').exists()).toBe(false)
  expect(push).toHaveBeenCalledWith({ ...resultRoute, state: { paymentCheckId: 42, paymentCheck: 'paid' } })
  expect(page.text()).not.toContain('payment.qr.expired')
  expect(vi.getTimerCount()).toBe(0)
})

it.each(['PAID', 'PENDING'])('supersedes a slow poll with the checkout click and ignores its late response (%s)', async status => {
  let finish!: (value: unknown) => void
  readOrder.mockResolvedValueOnce(pending()).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    .mockResolvedValueOnce({ ...pending(), status, pay_url: 'https://pay.example.com/fresh' })
  const launch = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const page = await open('page')
  await flushPromises()
  await vi.advanceTimersByTimeAsync(6000)
  expect(readOrder).toHaveBeenCalledTimes(2)
  await page.findAll('button').find(b => b.text() === 'payment.qr.openPayWindow')!.trigger('click')
  await flushPromises()
  expect(readOrder).toHaveBeenCalledTimes(3)
  finish({ ...pending(), status: status === 'PAID' ? 'PENDING' : 'COMPLETED' })
  await flushPromises()
  if (status === 'PAID') {
    expect(push.mock.calls).toEqual([[{ ...resultRoute, state: { paymentCheckId: 42, paymentCheck: 'paid' } }]])
    expect(launch).not.toHaveBeenCalled()
    expect(page.text()).not.toContain('payment.qr.openPayWindow')
  } else {
    expect(push).not.toHaveBeenCalled()
    expect(launch).toHaveBeenCalledOnce()
    expect(launch.mock.instances[0]).toMatchObject({ href: 'https://pay.example.com/fresh', rel: 'noopener noreferrer' })
  }
})

it('keeps the hosted checkout locked until an explicit release and revalidates the provider URL', async () => {
  query.payment_type = 'gelv_alipay'
  query.qr = 'untrusted'
  const url = `https://alar1c.cn/partner-pay/#id=${'a'.repeat(24)}&token=${'b'.repeat(64)}`
  const order = { ...pending(), payment_type: 'gelv_alipay', pay_url: url }
  readOrder.mockResolvedValueOnce({ ...order, refund_reconciliation_pending: true }).mockResolvedValueOnce(order)
    .mockResolvedValueOnce({ ...order, refund_reconciliation_pending: false }).mockResolvedValueOnce(pending())
  const launch = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const page = await open('page')
  await vi.advanceTimersByTimeAsync(2000)
  expect(page.text()).toContain('gelv.alipayHoldHint')
  expect(page.text()).not.toContain('payment.qr.cancelOrder')
  expect(page.find('canvas').exists()).toBe(false)
  await vi.advanceTimersByTimeAsync(2000)
  await page.findAll('button').find(b => b.text() === 'payment.qr.openPayWindow')!.trigger('click')
  await flushPromises()
  expect(launch).not.toHaveBeenCalled()
})

it('returns to the original result after a tab closes during cancellation, even past expiry', async () => {
  query.expires_at = '2020-01-01T00:00:00Z'
  saveCheckout('checking')
  await vi.advanceTimersByTimeAsync(0)
  const page = await open('page')
  expect(replace).toHaveBeenCalledWith(resultRoute)
  expect(readOrder).not.toHaveBeenCalled()
  expect(page.text()).not.toContain('payment.qr.cancelOrder')
  expect(vi.getTimerCount()).toBe(0)
})

it.each(['cancelled', 'already_paid', 'unknown', 'timeout'])('only leaves for a new purchase on confirmed cancellation (%s)', async result => {
  saveCheckout()
  readOrder.mockResolvedValueOnce(pending())
  if (result === 'timeout') cancelOrder.mockRejectedValueOnce(new Error('timeout'))
  else cancelOrder.mockResolvedValueOnce({ data: { message: result } })
  const page = await open('page')
  await flushPromises()
  await page.findAll('button').find(b => b.text() === 'payment.qr.cancelOrder')!.trigger('click')
  await flushPromises()
  expect(cancelOrder).toHaveBeenCalledWith(42)
  expect(push.mock.calls).toEqual([[result === 'cancelled' ? '/purchase' : resultRoute]])
  if (result === 'cancelled') expect(recovery()).toBeNull()
  else expect(recovery()?.confirmation).toBe(result === 'already_paid' ? 'paid' : 'checking')
})

it('persists checking before dispatch and ignores a cancellation response after leaving the page', async () => {
  saveCheckout()
  readOrder.mockResolvedValueOnce(pending())
  let finish!: (value: unknown) => void
  cancelOrder.mockImplementationOnce(() => {
    expect(recovery()?.confirmation).toBe('checking')
    return new Promise(resolve => { finish = resolve })
  })
  const page = await open('page')
  await flushPromises()
  await page.findAll('button').find(b => b.text() === 'payment.qr.cancelOrder')!.trigger('click')
  expect(page.text()).not.toContain('payment.qr.openPayWindow')
  page.unmount()
  finish({ data: { message: 'cancelled' } })
  await flushPromises()
  expect(push).not.toHaveBeenCalled()
  expect(recovery()?.confirmation).toBe('checking')
})

it('carries an already-paid cancellation back to the result without taking over another checkout', async () => {
  const other = JSON.stringify({ orderId: 88 })
  window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, other)
  readOrder.mockResolvedValueOnce(pending())
  cancelOrder.mockResolvedValueOnce({ data: { message: 'already_paid' } })
  const page = await open('page')
  await flushPromises()
  await page.findAll('button').find(b => b.text() === 'payment.qr.cancelOrder')!.trigger('click')
  await flushPromises()
  expect(push).toHaveBeenCalledWith({ ...resultRoute, state: { paymentCheckId: 42, paymentCheck: 'paid' } })
  expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBe(other)
})

describe.each(['panel', 'page'] as const)('payment countdown: %s', (kind) => {
  it('catches up after timers were suspended', async () => {
    const wrapper = await open(kind)
    expect(wrapper.text()).toContain('02:00')
    vi.setSystemTime(Date.now() + 65_000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(wrapper.text()).toContain('00:54')
  })

  it('expires and stops polling on the first overdue tick', async () => {
    const wrapper = await open(kind)
    vi.setSystemTime(Date.now() + 121_000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(wrapper.text()).toContain('payment.qr.expired')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('still counts down normally', async () => {
    const wrapper = await open(kind)
    await vi.advanceTimersByTimeAsync(1000)
    expect(wrapper.text()).toContain('01:59')
  })
})
