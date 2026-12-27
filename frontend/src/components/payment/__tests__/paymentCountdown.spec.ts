import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PaymentQRDialog from '../PaymentQRDialog.vue'
import PaymentStatusPanel from '../PaymentStatusPanel.vue'
import PaymentQRCodeView from '@/views/user/PaymentQRCodeView.vue'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/components/layout/AppLayout.vue', () => ({
  default: { template: '<div><slot /></div>' },
}))
const readOrder = vi.hoisted(() => vi.fn().mockResolvedValue(null))
vi.mock('@/stores/payment', () => ({
  usePaymentStore: () => ({ pollOrderStatus: readOrder }),
}))
vi.mock('@/stores', () => ({ useAppStore: () => ({ showError: vi.fn() }) }))
const cancelOrder = vi.hoisted(() => vi.fn())
const push = vi.hoisted(() => vi.fn())
const replace = vi.hoisted(() => vi.fn())
vi.mock('@/api/payment', () => ({ paymentAPI: { cancelOrder } }))
vi.mock('qrcode', () => ({ default: { toCanvas: vi.fn() } }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: { order_id: '42', expires_at: new Date(Date.now() + 120_000).toISOString() } }),
  useRouter: () => ({ push, replace }),
}))

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-09-30T12:00:00Z'))
})
afterEach(() => vi.useRealTimers())

async function open(kind: 'dialog' | 'panel' | 'page') {
  const props = { orderId: 42, qrCode: '', expiresAt: new Date(Date.now() + 120_000).toISOString(), paymentType: 'custom' }
  const global = { stubs: {
    Icon: true,
    AppLayout: { template: '<div><slot /></div>' },
    BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
  } }
  if (kind === 'page') return mount(PaymentQRCodeView, { global })
  if (kind === 'panel') return mount(PaymentStatusPanel, { props, global })
  const wrapper = mount(PaymentQRDialog, { props: { ...props, show: false }, global })
  await wrapper.setProps({ show: true })
  return wrapper
}

it('checks the owned order again before opening a QR page link', async () => {
  push.mockClear()
  const paid = { id: 42, status: 'PAID', pay_url: 'https://pay.example.com/42' }
  readOrder.mockResolvedValueOnce({ ...paid, status: 'PENDING', expires_at: '2099-01-01T00:00:00Z' }).mockResolvedValueOnce(paid)
  const launch = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  try {
    const page = await open('page')
    await flushPromises()
    await page.findAll('button').find(b => b.text() === 'payment.qr.openPayWindow')!.trigger('click')
    await flushPromises()
    expect(push).toHaveBeenCalledWith({ path: '/payment/result', query: { order_id: '42' } })
    expect(launch).not.toHaveBeenCalled()
  } finally { launch.mockRestore() }
})

it('supersedes an in-flight background poll when opening a QR page link', async () => {
  const pending = { id: 42, status: 'PENDING', pay_url: 'https://pay.example.com/42', expires_at: '2099-01-01T00:00:00Z' }
  let resolveSlowPoll: ((v: unknown) => void) | undefined
  const slowPoll = new Promise(resolve => { resolveSlowPoll = resolve })
  readOrder.mockReset()
  readOrder.mockResolvedValueOnce(pending).mockReturnValueOnce(slowPoll).mockResolvedValueOnce(pending)
  const launch = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  try {
    const page = await open('page')
    await flushPromises()
    // Trigger the 3s background poll so it is hanging in-flight when the user clicks.
    await vi.advanceTimersByTimeAsync(3000)
    await page.findAll('button').find(b => b.text() === 'payment.qr.openPayWindow')!.trigger('click')
    await flushPromises()
    expect(launch).toHaveBeenCalledTimes(1)
    resolveSlowPoll?.(pending)
    await flushPromises()
  } finally { launch.mockRestore() }
})

it('reopens the status for a QR order closed mid-cancellation', async () => {
  const key = 'payment.recovery.current'
  window.localStorage.setItem(key, JSON.stringify({
    orderId: 42, confirmation: 'checking', amount: 88, payAmount: 88, createdAt: 1, expiresAt: '2020-01-01T00:00:00Z',
    paymentType: 'custom', qrCode: 'expired', payUrl: '', clientSecret: '', resumeToken: '', paymentMode: 'popup',
  }))
  try {
    await vi.advanceTimersByTimeAsync(0) // Flush jsdom's storage event before measuring payment timers.
    const page = await open('page')
    expect(page.text()).not.toContain('payment.qr.cancelOrder')
    expect(replace).toHaveBeenCalledWith({ path: '/payment/result', query: { order_id: '42' } })
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    window.localStorage.removeItem(key)
  }
})

it.each(['already_paid', 'cancelled', 'timeout'])('reopens the original QR order unless cancellation is confirmed: %s', async result => {
  push.mockClear()
  if (result === 'timeout') cancelOrder.mockRejectedValueOnce(new Error('timeout'))
  else cancelOrder.mockResolvedValueOnce({ data: { message: result } })
  const page = await open('page')
  await page.findAll('button').find(b => b.text() === 'payment.qr.cancelOrder')!.trigger('click')
  await flushPromises()
  expect(push).toHaveBeenCalledTimes(1)
  expect(push).toHaveBeenCalledWith(result === 'cancelled' ? '/purchase' : {
    path: '/payment/result', query: { order_id: '42' },
  })
})

describe.each(['dialog', 'panel', 'page'] as const)('payment countdown: %s', (kind) => {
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
