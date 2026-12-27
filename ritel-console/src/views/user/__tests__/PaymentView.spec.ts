import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, shallowMount } from '@vue/test-utils'
import PaymentView from '../PaymentView.vue'
import { checkoutStubs } from './checkoutStubs'
import { PAYMENT_RECOVERY_STORAGE_KEY } from '@/components/payment/paymentFlow'
import { formatPaymentAmount } from '@/components/payment/currency'
import AmountInput from '@/components/payment/AmountInput.vue'
import PaymentMethodSelector from '@/components/payment/PaymentMethodSelector.vue'
import PaymentStatusPanel from '@/components/payment/PaymentStatusPanel.vue'
import StripeSubtypeSelector from '@/components/payment/StripeSubtypeSelector.vue'
import LotteryRechargeNotice from '@/components/lottery/LotteryRechargeNotice.vue'
import RechargeCouponPicker from '@/components/payment/RechargeCouponPicker.vue'
import SubscriptionPlanCard from '@/components/payment/SubscriptionPlanCard.vue'
import en from '@/i18n/locales/en'
import zh from '@/i18n/locales/zh'
import type { CheckoutInfoResponse, MethodLimit, SubscriptionPlan } from '@/types/payment'

// Always dispose watchers even when an assertion fails before a manual unmount.
enableAutoUnmount(afterEach)

const routeState = vi.hoisted(() => ({
  path: '/purchase',
  query: {} as Record<string, unknown>,
}))

const routerReplace = vi.hoisted(() => vi.fn())
const routerPush = vi.hoisted(() => vi.fn())
const routerResolve = vi.hoisted(() => vi.fn(() => ({ href: '/payment/stripe?mock=1' })))
const createOrder = vi.hoisted(() => vi.fn())
const pollOrderStatus = vi.hoisted(() => vi.fn())
const cancelOrder = vi.hoisted(() => vi.fn())
const refreshUser = vi.hoisted(() => vi.fn())
const fetchActiveSubscriptions = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const activeSubscriptionsState = vi.hoisted(() => ({ value: [] as Array<Record<string, unknown>> }))
const showError = vi.hoisted(() => vi.fn())
const showInfo = vi.hoisted(() => vi.fn())
const showWarning = vi.hoisted(() => vi.fn())
const getCheckoutInfo = vi.hoisted(() => vi.fn())
const bridgeInvoke = vi.hoisted(() => vi.fn())
const translate = vi.hoisted(() => vi.fn((key: string) => key))
// Public settings live in a reactive holder so tests can flip feature flags after mount
// and exercise the watchers that react to them.
const appStoreState = vi.hoisted(() => ({
  setPublicSettings: (_value: Record<string, unknown> | undefined) => {},
}))

vi.mock('vue-router', async () => {
  const actual = await vi.importActual<typeof import('vue-router')>('vue-router')
  return {
    ...actual,
    useRoute: () => routeState,
    useRouter: () => ({
      replace: routerReplace,
      push: routerPush,
      resolve: routerResolve,
    }),
  }
})

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: translate,
    }),
  }
})

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    user: {
      id: 7,
      username: 'demo-user',
      balance: 0,
    },
    refreshUser,
  }),
}))

vi.mock('@/stores/payment', () => ({
  usePaymentStore: () => ({
    createOrder, pollOrderStatus,
  }),
}))

vi.mock('@/stores/subscriptions', () => ({
  useSubscriptionStore: () => ({
    activeSubscriptions: activeSubscriptionsState.value,
    ownerUserId: 7,
    clear: vi.fn(),
    fetchActiveSubscriptionsIfCurrent: fetchActiveSubscriptions,
    fetchActiveSubscriptions,
  }),
}))

vi.mock('@/stores', async () => {
  const { reactive } = await import('vue')
  const state = reactive({ cachedPublicSettings: undefined as Record<string, unknown> | undefined })
  appStoreState.setPublicSettings = (value) => {
    state.cachedPublicSettings = value
  }
  return {
    useAppStore: () => ({
      showError,
      showInfo,
      showWarning,
      get cachedPublicSettings() {
        return state.cachedPublicSettings
      },
    }),
  }
})

vi.mock('@/api/payment', () => ({
  paymentAPI: {
    cancelOrder,
    getCheckoutInfo,
  },
}))

vi.mock('@/utils/device', () => ({
  isMobileDevice: () => true,
}))

function checkoutInfoFixture(overrides: Partial<CheckoutInfoResponse> = {}) {
  const wxpayMethod: MethodLimit = {
    daily_limit: 0,
    daily_used: 0,
    daily_remaining: 0,
    single_min: 0,
    single_max: 0,
    fee_rate: 0,
    available: true,
  }
  const data: CheckoutInfoResponse = {
    methods: {
      wxpay: wxpayMethod,
    },
    global_min: 0,
    global_max: 0,
    plans: [],
    balance_disabled: false,
    balance_recharge_multiplier: 1,
    subscription_usd_to_cny_rate: 0,
    recharge_fee_rate: 0,
    recharge_fee_waiver_min: 0,
    usdt_recharge_fee_waiver_min: 0,
    help_text: '',
    help_image_url: '',
    stripe_publishable_key: '',
  }

  return {
    data: { ...data, ...overrides },
  }
}

function checkoutInfoWithPlansFixture(options: {
  checkout?: Partial<CheckoutInfoResponse>
  method?: Partial<MethodLimit>
  plan?: Partial<SubscriptionPlan>
} = {}) {
  const base = checkoutInfoFixture(options.checkout).data
  const plan: SubscriptionPlan = {
    id: 7,
    group_id: 3,
    name: 'Starter',
    description: '',
    price: 128,
    original_price: 0,
    validity_days: 30,
    validity_unit: 'day',
    rate_multiplier: 1,
    daily_limit_usd: null,
    weekly_limit_usd: null,
    monthly_limit_usd: null,
    features: [],
    group_platform: 'openai',
    sort_order: 1,
    for_sale: true,
    group_name: 'OpenAI',
    ...options.plan,
  }

  return {
    data: {
      ...base,
      methods: {
        ...base.methods,
        wxpay: {
          ...base.methods.wxpay,
          ...options.method,
        },
      },
      plans: [plan],
    },
  }
}

function jsapiOrderFixture(resumeToken: string) {
  return {
    order_id: 123,
    amount: 88,
    pay_amount: 88,
    fee_rate: 0,
    expires_at: '2099-01-01T00:10:00.000Z',
    payment_type: 'wxpay',
    out_trade_no: 'sub2_jsapi_123',
    result_type: 'jsapi_ready' as const,
    resume_token: resumeToken,
    jsapi: {
      appId: 'wx123',
      timeStamp: '1712345678',
      nonceStr: 'nonce',
      package: 'prepay_id=wx123',
      signType: 'RSA',
      paySign: 'signed',
    },
  }
}

function oauthOrderFixture() {
  return {
    order_id: 456,
    amount: 128,
    pay_amount: 128,
    fee_rate: 0,
    expires_at: '2099-01-01T00:10:00.000Z',
    payment_type: 'wxpay',
    result_type: 'oauth_required' as const,
    oauth: {
      authorize_url: '/api/v1/auth/oauth/wechat/payment/start?payment_type=wxpay&redirect=%2Fpurchase%3Ffrom%3Dwechat',
      appid: 'wx123',
      scope: 'snsapi_base',
      redirect_url: '/auth/wechat/payment/callback',
    },
  }
}

async function mountPage(stubs: Record<string, unknown> = checkoutStubs) {
  const wrapper = shallowMount(PaymentView, {
    global: {
      stubs: {
        RouterLink: true,
        AppHeading: false,
        EmptyState: { props: ['title'], template: '<p>{{ title }}</p>' },
        Teleport: true,
        Transition: false,
        ...stubs,
      },
    },
  })
  await flushPromises()
  await flushPromises()
  return wrapper
}

async function mountSubscriptionConfirm(
  options: Parameters<typeof checkoutInfoWithPlansFixture>[0] = {},
  subscriptions: Array<Record<string, unknown>> = [],
) {
  routeState.query = { tab: 'subscription', group: '3' }
  activeSubscriptionsState.value = subscriptions
  getCheckoutInfo.mockResolvedValue(checkoutInfoWithPlansFixture(options))
  return mountPage()
}

async function mountSubscriptionPlanList(planCount: number) {
  routeState.query = { tab: 'subscription' }
  const basePlan = checkoutInfoWithPlansFixture().data.plans[0]
  const plans = Array.from({ length: planCount }, (_, index) => ({
    ...basePlan,
    id: index + 1,
    name: `Plan ${index + 1}`,
  }))
  getCheckoutInfo.mockResolvedValue(checkoutInfoFixture({ plans }))
  return mountPage()
}

function setWeixinBridge(bridge?: { invoke: typeof bridgeInvoke }) {
  (window as Window & { WeixinJSBridge?: { invoke: typeof bridgeInvoke } }).WeixinJSBridge = bridge
}

const snapshot = {
  orderId: 42, amount: 10, payAmount: 10, qrCode: '', payUrl: 'https://pay.example.com/42', clientSecret: '',
  expiresAt: '2099-01-01T00:10:00Z', paymentType: 'custom', orderType: 'subscription',
  outTradeNo: 'sub2_42', paymentMode: 'popup', resumeToken: '', createdAt: Date.now(),
}
const savedOrder = () => JSON.parse(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY) || 'null')

beforeEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  for (const mock of [routerReplace, routerPush, createOrder, refreshUser, fetchActiveSubscriptions, showError, showInfo, showWarning, getCheckoutInfo, bridgeInvoke]) mock.mockReset()
  routerReplace.mockResolvedValue(undefined)
  routerPush.mockResolvedValue(undefined)
  refreshUser.mockResolvedValue(undefined)
  cancelOrder.mockReset()
  pollOrderStatus.mockReset().mockResolvedValue({ id: 42, status: 'PENDING', expires_at: snapshot.expiresAt, out_trade_no: snapshot.outTradeNo })
  fetchActiveSubscriptions.mockResolvedValue(undefined)
  routeState.path = '/purchase'
  routeState.query = {}
  activeSubscriptionsState.value = []
  appStoreState.setPublicSettings(undefined)
  window.localStorage.clear()
  setWeixinBridge(undefined)
})

describe('PaymentView help text', () => {
  async function mountHelp(help_text: string, help_image_url = '') {
    getCheckoutInfo.mockResolvedValue(checkoutInfoFixture({ help_text, help_image_url }))
    return mountPage({ ...checkoutStubs, BaseDialog: false })
  }

  it('renders headings, emphasis, links, and lists in payment help without starting checkout', async () => {
    const wrapper = await mountHelp('## Recharge help\n\n**Read first**\n\n- [Contact support](https://example.com/help)')
    const help = wrapper.get('.markdown-body')
    expect(help.get('h2').text()).toBe('Recharge help')
    expect(help.get('strong').text()).toBe('Read first')
    expect(help.get('li a').attributes('href')).toBe('https://example.com/help')
    expect(createOrder).not.toHaveBeenCalled()
  })

  it('removes scripts, event handlers, and unsafe URLs from rendered help', async () => {
    const wrapper = await mountHelp([
      '<script>alert(1)</script>',
      '<img src="https://example.com/help.png" onerror="alert(1)">',
      '[Unsafe](javascript:alert%281%29)',
      '[Support](https://example.com/help)',
    ].join('\n\n'))
    const help = wrapper.get('.markdown-body')
    expect(help.find('script').exists()).toBe(false)
    expect(help.get('img').attributes('onerror')).toBeUndefined()
    expect(help.findAll('a').map(link => link.attributes('href'))).toEqual([undefined, 'https://example.com/help'])
  })

  it('keeps plain-text soft line breaks and the separate help image preview', async () => {
    const wrapper = await mountHelp('First line\nSecond line', 'https://example.com/help.png')
    const help = wrapper.get('.markdown-body')
    expect(help.get('p').text()).toBe('First line\nSecond line')
    expect(help.find('br').exists()).toBe(false)
    await wrapper.get('img').trigger('click')
    expect(wrapper.findAll('img')).toHaveLength(2)
    expect(wrapper.findAll('img')[1].attributes('src')).toBe('https://example.com/help.png')
  })

  it('keeps image-only help without an empty Markdown container', async () => {
    const wrapper = await mountHelp('', 'https://example.com/help.png')
    expect(wrapper.find('.markdown-body').exists()).toBe(false)
    expect(wrapper.get('img').attributes('src')).toBe('https://example.com/help.png')
  })
})

describe('PaymentView subscription plan list', () => {
  it.each([3, 4, 6])('keeps all %i plans in server order and permits selecting the final plan', async (planCount) => {
    const wrapper = await mountSubscriptionPlanList(planCount)
    const cards = wrapper.findAllComponents(SubscriptionPlanCard)

    expect(cards).toHaveLength(planCount)
    expect(cards.map(card => card.props('plan').id)).toEqual(Array.from({ length: planCount }, (_, index) => index + 1))
    cards[planCount - 1].vm.$emit('select', cards[planCount - 1].props('plan'))
    await flushPromises()
    expect(wrapper.get('[data-test="confirm-subscription"]').exists()).toBe(true)
    expect(wrapper.text()).toContain(`Plan ${planCount}`)
  })
})

describe('PaymentView subscription renewal mode', () => {
  it('shows one inline list for a renewal group and can return to all plans', async () => {
    routeState.query = { tab: 'subscription', group: '3' }
    const plan = checkoutInfoWithPlansFixture().data.plans[0]
    getCheckoutInfo.mockResolvedValue(checkoutInfoFixture({ plans: [plan, { ...plan, id: 8 }, { ...plan, id: 9, group_id: 4 }] }))
    const wrapper = await mountPage()
    const ids = () => wrapper.findAllComponents(SubscriptionPlanCard).map(card => card.props('plan').id)
    expect(ids()).toEqual([7, 8])
    await wrapper.findAll('button').find(button => button.text() === 'billing.allPlans')!.trigger('click')
    expect(ids()).toEqual([7, 8, 9])
    expect(routerReplace).toHaveBeenCalledWith(expect.objectContaining({ query: { tab: 'subscription' } }))
    expect(createOrder).not.toHaveBeenCalled()
  })

  it('does not open a checkout for an unavailable single-plan renewal link', async () => {
    const wrapper = await mountSubscriptionConfirm({ plan: { group_status: 'inactive' } })
    expect(wrapper.find('[data-test="confirm-subscription"]').exists()).toBe(false)
    expect(wrapper.getComponent(SubscriptionPlanCard).props('plan').group_status).toBe('inactive')
    expect(createOrder).not.toHaveBeenCalled()
  })

  function activeSubscription() {
    return {
      id: 11,
      user_id: 7,
      group_id: 3,
      starts_at: '2026-09-01T00:00:00Z',
      expires_at: '2026-10-01T00:00:00Z',
      status: 'active',
      daily_usage_usd: 5,
      weekly_usage_usd: 10,
      monthly_usage_usd: 20,
    }
  }

  async function submitSubscription(wrapper: Awaited<ReturnType<typeof mountSubscriptionConfirm>>) {
    const submit = wrapper.findAll('button').find(button => button.text().includes('payment.createOrder'))
    expect(submit).toBeDefined()
    await submit!.trigger('click')
    await flushPromises()
  }

  it('defaults active subscription renewal to restart and submits it', async () => {
    const wrapper = await mountSubscriptionConfirm({}, [activeSubscription()])
    createOrder.mockResolvedValue({})

    const selector = wrapper.get('[data-test="renewal-mode-selector"]')
    expect(selector.findAll('[role="radio"]')[0].attributes('aria-checked')).toBe('true')
    expect(selector.text()).toContain('billing.renewal.restartQuota')
    expect(selector.text()).toContain('billing.renewal.restartTerm')

    await submitSubscription(wrapper)
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({ renewal_mode: 'restart' }))
  })

  it('allows extending the current term without restarting quota', async () => {
    const wrapper = await mountSubscriptionConfirm({}, [activeSubscription()])
    createOrder.mockResolvedValue({})

    const selector = wrapper.get('[data-test="renewal-mode-selector"]')
    const radios = selector.findAll('[role="radio"]')
    await radios[1].trigger('click')
    expect(selector.text()).toContain('billing.renewal.extendQuota')
    expect(selector.text()).toContain('billing.renewal.extendTerm')
    expect(selector.text()).not.toContain('billing.renewal.restart')
    await submitSubscription(wrapper)

    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({ renewal_mode: 'extend' }))
  })

  it('does not show renewal choices for a first subscription purchase', async () => {
    const wrapper = await mountSubscriptionConfirm()
    expect(wrapper.find('[data-test="renewal-mode-selector"]').exists()).toBe(false)
    createOrder.mockResolvedValue({})
    await submitSubscription(wrapper)
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({ plan_id: 7, renewal_mode: 'extend' }))
  })
})

describe('PaymentView recharge rate preview', () => {
  it('uses the selected payment method currency in both locale templates', async () => {
    getCheckoutInfo.mockResolvedValue(checkoutInfoFixture({
      balance_recharge_multiplier: 0.5,
      methods: {
        stripe: {
          ...checkoutInfoFixture().data.methods.wxpay,
          currency: 'USD',
        },
      },
    }))

    const wrapper = await mountPage()
    wrapper.getComponent(AmountInput).vm.$emit('update:modelValue', 10)
    await flushPromises()

    expect(translate).toHaveBeenCalledWith('payment.rechargeRatePreview', {
      currency: 'USD',
      usd: '0.50',
    })
    for (const locale of [en, zh]) expect(locale.payment.rechargeRatePreview).toContain('1 {currency} = {usd} USD')
  })
})

describe('PaymentView subscription confirmation amounts', () => {
  it('shows converted CNY pay amount using the subscription rate, not the balance multiplier', async () => {
    const wrapper = await mountSubscriptionConfirm({
      checkout: {
        balance_recharge_multiplier: 0.14,
        subscription_usd_to_cny_rate: 7.15,
      },
      method: {
        currency: 'CNY',
      },
      plan: {
        price: 9.99,
        original_price: 12.99,
      },
    })

    const text = wrapper.text()
    const convertedPrice = formatPaymentAmount(71.43, 'CNY')
    const convertedOriginalPrice = formatPaymentAmount(92.88, 'CNY')

    expect(text).toContain(convertedPrice)
    expect(text).toContain(convertedOriginalPrice)
    expect(text).not.toContain(formatPaymentAmount(9.99, 'CNY'))
    // 换算必须使用订阅汇率（×7.15），而不是余额倍率（÷0.14 = 71.36）
    expect(text).not.toContain(formatPaymentAmount(71.36, 'CNY'))
    expect(wrapper.findAll('button').some(button => button.text().includes(convertedPrice))).toBe(true)
  })

  it('keeps plan price when the subscription rate is not configured or payment currency is not CNY', async () => {
    // opt-in 回归锁：即使余额倍率已配置，未配置订阅汇率时 CNY 订阅仍按 price 直付
    const cnyWrapper = await mountSubscriptionConfirm({
      checkout: {
        balance_recharge_multiplier: 0.14,
        subscription_usd_to_cny_rate: 0,
      },
      method: {
        currency: 'CNY',
      },
      plan: {
        price: 7.99,
      },
    })

    expect(cnyWrapper.text()).toContain(formatPaymentAmount(7.99, 'CNY'))
    expect(cnyWrapper.text()).not.toContain(formatPaymentAmount(57.07, 'CNY'))
    expect(cnyWrapper.text()).not.toContain(formatPaymentAmount(57.13, 'CNY'))

    const usdWrapper = await mountSubscriptionConfirm({
      checkout: {
        subscription_usd_to_cny_rate: 7.15,
      },
      method: {
        currency: 'USD',
      },
      plan: {
        price: 7.99,
        original_price: 9.99,
      },
    })

    expect(usdWrapper.text()).toContain(formatPaymentAmount(7.99, 'USD'))
    expect(usdWrapper.text()).toContain(formatPaymentAmount(9.99, 'USD'))
  })

  it('adds fee rate after CNY rate conversion to match backend pay_amount', async () => {
    const wrapper = await mountSubscriptionConfirm({
      checkout: {
        subscription_usd_to_cny_rate: 7.15,
        recharge_fee_rate: 2.5,
      },
      method: {
        currency: 'CNY',
      },
      plan: {
        price: 9.99,
      },
    })

    const text = wrapper.text()
    const convertedPrice = formatPaymentAmount(71.43, 'CNY')
    const fee = formatPaymentAmount(1.79, 'CNY')
    const total = formatPaymentAmount(73.22, 'CNY')

    expect(text).toContain(convertedPrice)
    expect(text).toContain(fee)
    expect(text).toContain(total)
    expect(wrapper.findAll('button').some(button => button.text().includes(total))).toBe(true)
  })
})

describe('PaymentView payment recovery', () => {
  const recover = () => mountPage({ ...checkoutStubs, PaymentStatusPanel: false, PaymentState: false })
  const resultRoute = { path: '/payment/result', query: { order_id: '42', out_trade_no: 'sub2_42' } }

  beforeEach(() => {
    getCheckoutInfo.mockResolvedValue(checkoutInfoFixture())
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(snapshot))
  })

  it('withholds stale checkout links and opens the original order for a paid review', async () => {
    let resolve!: (order: unknown) => void
    pollOrderStatus.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    const wrapper = await recover()
    expect(pollOrderStatus).toHaveBeenCalledWith(42)
    expect(wrapper.text()).not.toContain('payment.qr.openPayWindow')
    resolve({ id: 42, status: 'FAILED', paid_at: '2026-12-26T12:00:00Z' })
    await flushPromises()
    expect(wrapper.text()).toContain('payment.result.paidReview')
    expect(wrapper.text()).not.toContain('payment.qr.cancelOrder')
    await wrapper.findAll('button').find(b => b.text() === 'payment.result.viewOrders')!.trigger('click')
    expect(routerPush).toHaveBeenCalledWith(resultRoute)
    expect(savedOrder()).toMatchObject({ orderId: 42, confirmation: 'paid' })
    expect(fetchActiveSubscriptions).not.toHaveBeenCalledWith(true, { afterWrite: true })
    expect(createOrder).not.toHaveBeenCalled()
  })

  it('does not delete another tab’s checkout when the old cancellation completes', async () => {
    const wrapper = await recover()
    let finish!: (response: unknown) => void
    cancelOrder.mockImplementationOnce(() => new Promise(done => { finish = done }))
    await wrapper.findAll('button').find(b => b.text() === 'payment.qr.cancelOrder')!.trigger('click')
    const newer = JSON.stringify({ ...snapshot, orderId: 43, outTradeNo: 'sub2_43' })
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, newer)
    finish({ data: { message: 'cancelled' } })
    await flushPromises()
    expect(wrapper.text()).toContain('payment.qr.cancelled')
    await wrapper.findAll('button').find(b => b.text() === 'payment.result.backToRecharge')!.trigger('click')
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBe(newer)
  })

  it('resumes an interrupted cancellation past expiry and refreshes the subscription on completion', async () => {
    vi.useFakeTimers()
    try {
      const expiresAt = new Date(Date.now() + 2000).toISOString()
      window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({ ...snapshot, expiresAt }))
      let finish!: (response: unknown) => void
      cancelOrder.mockImplementationOnce(() => new Promise(done => { finish = done }))
      const first = await recover()
      await first.findAll('button').find(b => b.text() === 'payment.qr.cancelOrder')!.trigger('click')
      expect(savedOrder()).toMatchObject({ orderId: 42, confirmation: 'checking' })
      first.unmount()
      finish({ data: { message: 'already_paid' } })
      await vi.advanceTimersByTimeAsync(4000)
      pollOrderStatus.mockReset().mockResolvedValueOnce({ id: 42, status: 'RECHARGING' })
        .mockResolvedValueOnce({ id: 42, status: 'COMPLETED', amount: 10, pay_amount: 10 })
      const second = await recover()
      expect(second.getComponent(PaymentStatusPanel).props()).toMatchObject({ restored: true, confirmation: 'checking', payUrl: '' })
      expect(second.text()).toContain('payment.status.paid')
      expect(second.text()).not.toContain('payment.qr.cancelOrder')
      expect(routerPush).not.toHaveBeenCalled()
      expect(fetchActiveSubscriptions).not.toHaveBeenCalledWith(true, { afterWrite: true })
      await vi.advanceTimersByTimeAsync(3000)
      expect(pollOrderStatus.mock.calls).toEqual([[42], [42]])
      expect(routerPush).toHaveBeenCalledWith(resultRoute)
      expect(fetchActiveSubscriptions).toHaveBeenCalledWith(true, { afterWrite: true })
      expect(refreshUser).toHaveBeenCalledTimes(1)
      expect(savedOrder()).toBeNull()
      expect(createOrder).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves an unrelated resume token untouched', async () => {
    routeState.query = { resume_token: 'another-order' }
    const wrapper = await recover()
    expect(wrapper.findComponent(PaymentStatusPanel).exists()).toBe(false)
    expect(pollOrderStatus).not.toHaveBeenCalled()
    expect(savedOrder()).toEqual(snapshot)
  })

  it('keeps the lookup on expiry and clears only an acknowledged cancellation', async () => {
    const wrapper = await mountPage()
    const panel = wrapper.getComponent(PaymentStatusPanel)
    panel.vm.$emit('settled', 'expired')
    expect(savedOrder()).toEqual(snapshot)
    panel.vm.$emit('settled', 'cancelled')
    expect(savedOrder()).toBeNull()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('does not overwrite a confirmation or another tab’s order with late hosted checkout updates', async () => {
    const held = {
      ...snapshot, paymentType: 'gelv_alipay', orderType: 'balance', currency: 'CNY',
      payUrl: '', refundReconciliationPending: true,
      retailQuote: {
        pricing_mode: 'gelv_channel_cny', pricing_basis_currency: 'CNY', currency: 'CNY',
        credited_amount_usd: 10, base_amount_cny: 10, credit_by_channel: { alipay_web: 10 }, pay_amount: 10,
        base_amount_gbp: 0, total_amount_gbp: 0, included_cost_gbp: 0, checkout_reference: 'held-42', expires_at: snapshot.expiresAt,
      },
    }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(held))
    const panel = (await mountPage()).getComponent(PaymentStatusPanel)
    const confirming = { ...held, confirmation: 'paid' }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(confirming))
    panel.vm.$emit('checkoutAvailable', `https://alar1c.cn/partner-pay/#id=${'a'.repeat(24)}&token=${'b'.repeat(64)}`)
    expect(savedOrder()).toEqual(confirming)
    const next = { ...snapshot, orderId: 43, outTradeNo: 'sub2_43' }
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(next))
    panel.vm.$emit('checkoutUnavailable')
    expect(savedOrder()).toEqual(next)
  })

  it('restores a custom EasyPay method as the selected payment method', async () => {
    getCheckoutInfo.mockResolvedValue(checkoutInfoFixture({
      methods: {
        wxpay: checkoutInfoFixture().data.methods.wxpay,
        ldc: {
          daily_limit: 0,
          daily_used: 0,
          daily_remaining: 0,
          single_min: 0,
          single_max: 0,
          fee_rate: 0,
          available: true,
          display_name: 'LDC Pay',
        },
      },
    }))
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({
      orderId: 888,
      amount: 66,
      qrCode: 'ldc-qr',
      expiresAt: '2099-01-01T00:10:00.000Z',
      paymentType: 'ldc',
      payUrl: 'https://pay.example.com/ldc',
      outTradeNo: 'sub2_ldc_888',
      clientSecret: '',
      intentId: '',
      currency: '',
      countryCode: '',
      paymentEnv: '',
      payAmount: 66,
      orderType: 'balance',
      paymentMode: 'popup',
      resumeToken: '',
      createdAt: Date.now(),
    }))

    const wrapper = await mountPage({
      ...checkoutStubs,
      PaymentStatusPanel: {
        template: '<button data-test="payment-done" @click="$emit(\'done\')" />',
      },
      PaymentMethodSelector: {
        props: ['selected'],
        template: '<div data-test="method-selector">{{ selected }}</div>',
      },
    })
    await wrapper.find('[data-test="payment-done"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-test="method-selector"]').text()).toBe('ldc')
  })
})

describe('PaymentView WeChat JSAPI flow', () => {
  beforeEach(() => {
    routeState.query = {
      wechat_resume: '1',
      wechat_resume_token: 'resume-token-123',
    }
    getCheckoutInfo.mockResolvedValue(checkoutInfoFixture())
    setWeixinBridge({ invoke: bridgeInvoke })
  })

  const wechatResult = { path: '/payment/result', query: {
    order_id: '123', out_trade_no: 'sub2_jsapi_123', resume_token: 'resume-token-123',
  } }

  it.each(['PAID', 'RECHARGING'])('keeps a %s resume for reconciliation without invoking WeChat again', async status => {
    createOrder.mockResolvedValueOnce({ ...jsapiOrderFixture('resume-token-123'), status })
    await mountPage({})
    expect(bridgeInvoke).not.toHaveBeenCalled()
    expect(createOrder).toHaveBeenCalledTimes(1)
    expect(routerPush).toHaveBeenCalledWith(wechatResult)
    expect(savedOrder()).toMatchObject({ orderId: 123, confirmation: 'checking' })
  })

  it.each(['ok', 'fail', 'cancel'])('checks the original order when the WeChat sheet returns %s', async outcome => {
    createOrder.mockResolvedValue(jsapiOrderFixture('resume-token-123'))
    bridgeInvoke.mockImplementation((_action, _payload, callback) => callback({ err_msg: `get_brand_wcpay_request:${outcome}` }))
    await mountPage({})
    expect(routerReplace).toHaveBeenCalledWith({ path: '/purchase', query: {} })
    expect(bridgeInvoke).toHaveBeenCalledTimes(1)
    expect(createOrder).toHaveBeenCalledTimes(1)
    expect(showInfo).not.toHaveBeenCalledWith('payment.qr.cancelled')
    expect(showError).toHaveBeenCalledTimes(outcome === 'fail' ? 1 : 0)
    expect(routerPush).toHaveBeenCalledWith(wechatResult)
    expect(savedOrder()).toMatchObject({ orderId: 123, confirmation: 'checking' })
  })

  it('records the lookup before invoking the bridge and ignores a callback after leaving', async () => {
    createOrder.mockResolvedValue(jsapiOrderFixture('resume-token-123'))
    const wrapper = await mountPage({})
    expect(savedOrder()).toMatchObject({ orderId: 123, confirmation: 'checking' })
    wrapper.unmount()
    bridgeInvoke.mock.calls[0][2]({ err_msg: 'get_brand_wcpay_request:fail' })
    await flushPromises()
    expect(routerPush).not.toHaveBeenCalled()
    expect(showError).not.toHaveBeenCalled()
  })

  it('checks the original order when JSAPI never becomes available without creating another order', async () => {
    vi.useFakeTimers()
    createOrder.mockResolvedValue(jsapiOrderFixture('resume-token-missing-bridge'))
    setWeixinBridge(undefined)

    const wrapper = await mountPage({})
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    await flushPromises()

    expect(showError).toHaveBeenCalledWith(
      'payment.errors.wechatJsapiUnavailable payment.errors.wechatOpenInWeChatHint',
    )
    expect(routerPush).toHaveBeenCalledWith({ path: '/payment/result', query: { order_id: '123', out_trade_no: 'sub2_jsapi_123', resume_token: 'resume-token-missing-bridge' } })
    expect(createOrder).toHaveBeenCalledTimes(1)
    expect(savedOrder()).toMatchObject({ orderId: 123, confirmation: 'checking' })
    expect(wrapper.html()).not.toContain('payment-status-panel-stub')
  })

  it.each(['error', 'paid'])('preserves a different checkout during WeChat resume (%s)', async outcome => {
    if (outcome === 'error') createOrder.mockRejectedValueOnce(new Error('resume failed'))
    else createOrder.mockResolvedValueOnce({ ...jsapiOrderFixture('resume-token-123'), status: 'PAID' })
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(snapshot))
    await mountPage({})
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({ wechat_resume_token: 'resume-token-123' }))
    expect(savedOrder()).toEqual(snapshot)
  })

  it('keeps subscription resume context for token-only WeChat callbacks', async () => {
    routeState.query = {
      wechat_resume: '1',
      wechat_resume_token: 'resume-subscription-7',
      payment_type: 'wxpay_direct',
      order_type: 'subscription',
      plan_id: '7',
    }
    getCheckoutInfo.mockResolvedValue(checkoutInfoWithPlansFixture())
    createOrder.mockResolvedValue(oauthOrderFixture())

    const originalLocation = window.location
    const locationState = {
      href: 'http://localhost/purchase',
      origin: 'http://localhost',
    }
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: locationState,
    })

    await mountPage({})

    expect(routerReplace).toHaveBeenCalledWith({ path: '/purchase', query: {} })
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({
      payment_type: 'wxpay',
      order_type: 'subscription',
      plan_id: 7,
      wechat_resume_token: 'resume-subscription-7',
    }))
    expect(locationState.href).toContain('/api/v1/auth/oauth/wechat/payment/start?')
    expect(new URL(locationState.href, 'http://localhost').searchParams.get('redirect')).toBe(
      '/purchase?from=wechat&payment_type=wxpay&order_type=subscription&plan_id=7&renewal_mode=restart',
    )

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    })
  })

  it('does not retry order creation after an unknown gateway outcome', async () => {
    routeState.query = { wechat_resume: '1', wechat_resume_token: 'resume-unknown', payment_type: 'wxpay_direct' }
    createOrder.mockRejectedValueOnce({ reason: 'PAYMENT_GATEWAY_ERROR', message: 'unknown outcome' })
    await mountPage({})
    expect(createOrder).toHaveBeenCalledTimes(1)
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('checks a returned order identity when checkout instructions are unavailable', async () => {
    routeState.query = { wechat_resume: '1', wechat_resume_token: 'resume-unknown', payment_type: 'wxpay_direct' }
    createOrder.mockResolvedValueOnce({ order_id: 778, amount: 88, pay_amount: 88, payment_type: 'wxpay', expires_at: '2099-01-01T00:10:00.000Z', out_trade_no: 'original-778' })
    await mountPage({})
    expect(createOrder).toHaveBeenCalledTimes(1)
    expect(routerPush).toHaveBeenCalledWith({ path: '/payment/result', query: { order_id: '778', out_trade_no: 'original-778' } })
    expect(savedOrder()).toMatchObject({ orderId: 778, confirmation: 'checking' })
  })

  it('falls back to QR flow when mobile WeChat payment is unavailable', async () => {
    routeState.query = {
      wechat_resume: '1',
      wechat_resume_token: 'resume-token-h5',
      payment_type: 'wxpay_direct',
    }
    createOrder
      .mockRejectedValueOnce({ reason: 'WECHAT_H5_NOT_AUTHORIZED' })
      .mockResolvedValueOnce({
        order_id: 778,
        amount: 88,
        pay_amount: 88,
        fee_rate: 0,
        expires_at: '2099-01-01T00:10:00.000Z',
        payment_type: 'wxpay',
        qr_code: 'weixin://wxpay/bizpayurl?pr=fallback-native',
        out_trade_no: 'sub2_qr_778',
      })

    await mountPage({})

    expect(createOrder).toHaveBeenNthCalledWith(1, expect.objectContaining({
      payment_type: 'wxpay',
      is_mobile: true,
      wechat_resume_token: 'resume-token-h5',
    }))
    expect(createOrder).toHaveBeenNthCalledWith(2, expect.objectContaining({
      payment_type: 'wxpay',
      is_mobile: false,
      payment_source: 'hosted_redirect',
    }))
    expect(showWarning).toHaveBeenCalledWith('payment.errors.mobilePaymentFallbackToQr')
    expect(showError).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toContain('weixin://wxpay/bizpayurl?pr=fallback-native')
  })
})

describe('PaymentView subscription feature flag', () => {
  function taskActions(wrapper: Awaited<ReturnType<typeof mountSubscriptionPlanList>>) {
    return wrapper.findAll('[data-test="change-task"]').map(button => button.text())
  }

  it('shows the lottery notice only on the top-up tab before checkout', async () => {
    const wrapper = await mountSubscriptionPlanList(2)
    expect(wrapper.findComponent(LotteryRechargeNotice).exists()).toBe(false)
    await wrapper.get('[data-test="change-task"]').trigger('click')
    expect(taskActions(wrapper)).toEqual(['billing.buySubscription'])
    expect(routerReplace).toHaveBeenCalledWith(expect.objectContaining({ query: { tab: 'recharge' } }))
    expect(wrapper.getComponent(LotteryRechargeNotice).props('source')).toBe('recharge')
    await wrapper.get('[data-test="change-task"]').trigger('click')
    expect(routerReplace).toHaveBeenCalledWith(expect.objectContaining({ query: { tab: 'subscription' } }))
    expect(wrapper.findComponent(LotteryRechargeNotice).exists()).toBe(false)
  })

  it('only offers confirmation after choosing an amount and retains it across task changes', async () => {
    getCheckoutInfo.mockResolvedValue(checkoutInfoWithPlansFixture())
    const wrapper = await mountPage({ ...checkoutStubs, AmountInput: false })
    expect(wrapper.get('[data-testid="billing-balance"]').text()).toBe('$0.00')
    expect(wrapper.find('[data-test="create-recharge-order"]').exists()).toBe(false)
    await wrapper.get('[data-testid="quick-amount-50"]').trigger('click')
    expect(wrapper.get('[data-test="create-recharge-order"]').text()).toContain('¥50.00')
    wrapper.getComponent(RechargeCouponPicker).vm.$emit('change', 7, { pay_base: 40, credited: 50 }, false)
    await flushPromises()
    expect(wrapper.get('[data-test="create-recharge-order"]').text()).toContain('¥40.00')
    await wrapper.get('[data-test="change-task"]').trigger('click')
    expect(wrapper.find('[data-test="create-recharge-order"]').exists()).toBe(false)
    await wrapper.get('[data-test="change-task"]').trigger('click')
    expect(wrapper.get('[data-testid="quick-amount-50"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.getComponent(RechargeCouponPicker).props('initialId')).toBe(7)
    await wrapper.get('input[inputmode="decimal"]').setValue('')
    expect(wrapper.find('[data-test="create-recharge-order"]').exists()).toBe(false)
    expect(createOrder).not.toHaveBeenCalled()
  })

  it('offers a safe checkout retry if payment methods fail to load', async () => {
    getCheckoutInfo.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(checkoutInfoFixture())
    const wrapper = await mountPage({
      ...checkoutStubs,
      EmptyState: { props: ['title'], template: `<button @click="$emit('action')">{{ title }}</button>` },
    })
    expect(wrapper.text()).toContain('billing.checkoutError')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(AmountInput).exists()).toBe(true)
    expect(createOrder).not.toHaveBeenCalled()
  })

  it('keeps the notice visible with no online payment methods without enabling checkout', async () => {
    getCheckoutInfo.mockResolvedValue(checkoutInfoFixture({ methods: {} }))
    const wrapper = await mountPage()
    expect(wrapper.getComponent(LotteryRechargeNotice).props('source')).toBe('recharge')
    expect(wrapper.text()).toContain('payment.notAvailable')
    expect(wrapper.findComponent(AmountInput).exists()).toBe(false)
  })

  it('offers only the other task when subscription_enabled is absent (opt-out default)', async () => {
    const wrapper = await mountSubscriptionPlanList(2)

    expect(taskActions(wrapper)).toEqual(['billing.recharge'])
    expect(wrapper.find('[role=radiogroup]').exists()).toBe(false)
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(2)
  })

  it('drops the subscribe tab, hides the switcher and ignores ?tab=subscription when subscriptions are disabled', async () => {
    appStoreState.setPublicSettings({ subscription_enabled: false })
    const wrapper = await mountSubscriptionPlanList(2)

    expect(taskActions(wrapper)).toEqual([])
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
    expect(wrapper.text()).toContain('payment.currentBalance')
  })

  it('shows an unavailable notice instead of a doomed top-up form when balance recharge is disabled too', async () => {
    appStoreState.setPublicSettings({ subscription_enabled: false })
    const wrapper = await mountSubscriptionConfirm({ checkout: { balance_disabled: true } })

    expect(taskActions(wrapper)).toEqual([])
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
    expect(wrapper.text()).not.toContain('payment.confirmSubscription')
    expect(wrapper.text()).not.toContain('payment.currentBalance')
    expect(wrapper.text()).toContain('payment.billingUnavailable')
  })

  it('falls back from the subscribe tab to top-up when the flag flips off after mount', async () => {
    const wrapper = await mountSubscriptionPlanList(2)
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(2)

    appStoreState.setPublicSettings({ subscription_enabled: false })
    await flushPromises()

    expect(taskActions(wrapper)).toEqual([])
    expect(wrapper.findAllComponents(SubscriptionPlanCard)).toHaveLength(0)
    expect(wrapper.text()).toContain('payment.currentBalance')
  })

  it('enters the subscribe tab when a subscription-only site turns subscriptions back on', async () => {
    appStoreState.setPublicSettings({ subscription_enabled: false })
    const wrapper = await mountSubscriptionConfirm({ checkout: { balance_disabled: true } })
    expect(wrapper.text()).toContain('payment.billingUnavailable')

    appStoreState.setPublicSettings({ subscription_enabled: true })
    await flushPromises()

    expect(wrapper.text()).not.toContain('payment.billingUnavailable')
    expect(wrapper.text()).not.toContain('payment.currentBalance')
    expect(wrapper.findAllComponents(SubscriptionPlanCard).length).toBeGreaterThan(0)
  })
})

describe('PaymentView provider and method fees', () => {
  const baseMethod = checkoutInfoFixture().data.methods.wxpay

  async function mountRecharge(methods: CheckoutInfoResponse['methods'], extra: Partial<CheckoutInfoResponse> = {}) {
    getCheckoutInfo.mockResolvedValue(checkoutInfoFixture({ methods, recharge_fee_rate: 2, ...extra }))
    createOrder.mockResolvedValue({})
    const wrapper = await mountPage({ ...checkoutStubs, StripeSubtypeSelector: false })
    wrapper.findComponent(AmountInput).vm.$emit('update:modelValue', 100)
    await flushPromises()
    return wrapper
  }

  it('tracks a delayed QR response locally without replacing a checkout started in another tab', async () => {
    const wrapper = await mountRecharge({ wxpay: baseMethod })
    let finish!: (order: unknown) => void
    createOrder.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    window.localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(snapshot))
    finish({ order_id: 41, amount: 100, pay_amount: 102, payment_type: 'wxpay', expires_at: snapshot.expiresAt, qr_code: 'qr-41' })
    await flushPromises()
    expect(wrapper.getComponent(PaymentStatusPanel).props()).toMatchObject({ orderId: 41, restored: false, qrCode: 'qr-41' })
    expect(savedOrder()).toEqual(snapshot)
  })

  it('waits for the coupon quote and preserves the coupon on mobile QR fallback', async () => {
    const wrapper = await mountRecharge({ wxpay: { ...baseMethod, currency: 'CNY', fee_rate: 0, fee_rate_min: 0, fee_rate_max: 0 } })
    const picker = wrapper.findComponent(RechargeCouponPicker)
    picker.vm.$emit('change', 71, null, true)
    await flushPromises()
    const submit = wrapper.get('[data-test="create-recharge-order"]')
    expect(submit.attributes('disabled')).toBeDefined()
    expect(createOrder).not.toHaveBeenCalled()

    picker.vm.$emit('change', 71, { pay_base: 90, credited: 100 }, false)
    await flushPromises()
    expect(submit.attributes('disabled')).toBeUndefined()
    expect(submit.text()).toContain(formatPaymentAmount(90, 'CNY'))
    createOrder.mockRejectedValueOnce({ reason: 'WECHAT_H5_NOT_AUTHORIZED' }).mockResolvedValueOnce({
      order_id: 779, amount: 100, pay_amount: 90, currency: 'CNY', fee_rate: 0,
      expires_at: '2099-01-01T00:10:00.000Z', payment_type: 'wxpay',
      qr_code: 'weixin://wxpay/bizpayurl?pr=coupon-fallback', out_trade_no: 'sub2_qr_779',
    })
    await submit.trigger('click')
    await flushPromises()
    expect(createOrder).toHaveBeenNthCalledWith(1, expect.objectContaining({ amount: 100, coupon_id: 71, is_mobile: true }))
    expect(createOrder).toHaveBeenNthCalledWith(2, expect.objectContaining({ amount: 100, coupon_id: 71, is_mobile: false }))
    expect(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toContain('coupon-fallback')
  })

  it('waives the full method fee at each threshold and restores the range below it', async () => {
    const rates = { ...baseMethod, fee_rate: 3, fee_rate_min: 3, fee_rate_max: 4 }
    const wrapper = await mountRecharge({ alipay: rates, 'usdt.trc20': rates, binance_pay: rates, okx_pay: rates, 'usdc.trc20': rates }, {
      recharge_fee_waiver_min: 100, usdt_recharge_fee_waiver_min: 200,
    })
    const banner = () => wrapper.get('[data-testid="waiver-threshold"]').text()
    const selector = wrapper.getComponent(PaymentMethodSelector)
    const maxRates = () => Object.fromEntries(selector.props('methods').map(m => [m.type, m.fee_rate_max]))
    expect(banner()).toContain('payment.waiverApplied')
    expect(wrapper.find('[data-testid="fee-range-hint"]').exists()).toBe(false)
    expect(maxRates()).toEqual({ alipay: 0, 'usdt.trc20': 4, binance_pay: 4, okx_pay: 4, 'usdc.trc20': 0 })
    const input = wrapper.getComponent(AmountInput)
    input.vm.$emit('update:modelValue', 99.99)
    await flushPromises()
    expect(banner()).toContain('payment.waiverFrom')
    expect(wrapper.find('[data-testid="fee-range-hint"]').exists()).toBe(true)
    selector.vm.$emit('select', 'usdt.trc20')
    input.vm.$emit('update:modelValue', 100)
    await flushPromises()
    expect(banner()).toContain('payment.waiverFrom')
    expect(translate).toHaveBeenCalledWith('payment.waiverFrom', { amount: formatPaymentAmount(200, 'CNY') })
    input.vm.$emit('update:modelValue', 200)
    await flushPromises()
    expect(banner()).toContain('payment.waiverApplied')
    expect(maxRates()).toMatchObject({ 'usdt.trc20': 0, binance_pay: 0, okx_pay: 0 })
  })

  it('uses the entered amount before coupon discounts to waive even inherited fees', async () => {
    const wrapper = await mountRecharge({ wxpay: baseMethod }, { recharge_fee_waiver_min: 100 })
    wrapper.getComponent(RechargeCouponPicker).vm.$emit('change', 71, { pay_base: 90, credited: 100 }, false)
    await flushPromises()
    expect(wrapper.get('[data-test="create-recharge-order"]').text()).toContain(formatPaymentAmount(90, 'CNY'))
    expect(wrapper.get('[data-testid="recharge-discount-row"]').text()).toContain(formatPaymentAmount(10, 'CNY'))
  })

  it('applies the waiver to every Stripe subtype, its limit check and the payable total', async () => {
    const stripe = { ...baseMethod, currency: 'USD', single_max: 100, sub_methods: {
      card: { fee_rate: 5 }, wxpay: { fee_rate: 3 },
    } }
    const wrapper = await mountRecharge({ stripe }, { recharge_fee_waiver_min: 100 })
    const submit = wrapper.get('[data-test="create-recharge-order"]')
    const options = () => wrapper.findAll('[data-testid="stripe-subtype"] option').map(option => option.text())
    expect(options()).toEqual(['payment.methods.card · payment.fee 0%', 'payment.methods.wxpay · payment.fee 0%'])
    expect(wrapper.getComponent(PaymentMethodSelector).props('methods')[0].available).toBe(true)
    expect(submit.attributes('disabled')).toBeUndefined()
    expect(submit.text()).toContain(formatPaymentAmount(100, 'USD'))
    await wrapper.get('[data-testid="stripe-subtype"]').setValue('wxpay')
    wrapper.getComponent(AmountInput).vm.$emit('update:modelValue', 99)
    await flushPromises()
    expect(options()).toEqual(['payment.methods.card · payment.fee 5%', 'payment.methods.wxpay · payment.fee 3%'])
    expect(submit.attributes('disabled')).toBeDefined()
    expect(submit.text()).toContain(formatPaymentAmount(101.97, 'USD'))
  })

  it('changes the fee with the selected method and keeps explicit zero free', async () => {
    const wrapper = await mountRecharge({
      alipay: { ...baseMethod, fee_rate: 0.6, fee_rate_min: 0.6, fee_rate_max: 0.6 },
      wxpay: { ...baseMethod, fee_rate: 0, fee_rate_min: 0, fee_rate_max: 0 },
    })
    expect(wrapper.find('[data-testid="waiver-threshold"]').exists()).toBe(false)
    expect(wrapper.text()).toContain(formatPaymentAmount(100.6, 'CNY'))
    wrapper.findComponent(PaymentMethodSelector).vm.$emit('select', 'wxpay')
    await flushPromises()
    expect(wrapper.text()).not.toContain(formatPaymentAmount(102, 'CNY'))
    expect(wrapper.text()).not.toContain(formatPaymentAmount(100.6, 'CNY'))
    const submit = wrapper.findAll('button').find(b => b.text().includes('payment.createOrder'))!
    expect(submit.text()).toContain(formatPaymentAmount(100, 'CNY'))
  })

  it('shows a payable range instead of quoting the cheapest provider as a fixed price', async () => {
    const wrapper = await mountRecharge({ alipay: { ...baseMethod, fee_rate: 0.6, fee_rate_min: 0.6, fee_rate_max: 3 } })
    expect(wrapper.text()).toContain(`${formatPaymentAmount(100.6, 'CNY')} – ${formatPaymentAmount(103, 'CNY')}`)
    expect(wrapper.find('[data-testid="fee-range-hint"]').exists()).toBe(true)
  })

  it('selects a Stripe subtype before creating an order without changing its provider route', async () => {
    const wrapper = await mountRecharge({ stripe: { ...baseMethod, currency: 'USD', fee_rate: 1, fee_rate_min: 1, fee_rate_max: 3,
      sub_methods: {
        card: { fee_rate: 3, fee_rate_min: 3, fee_rate_max: 3 },
        wxpay: { fee_rate: 1, fee_rate_min: 1, fee_rate_max: 1 },
      },
    } })
    expect(wrapper.text()).toContain(formatPaymentAmount(103, 'USD'))
    wrapper.findComponent(StripeSubtypeSelector).vm.$emit('update:modelValue', 'wxpay')
    await flushPromises()
    expect(wrapper.text()).toContain(formatPaymentAmount(101, 'USD'))
    const submit = wrapper.findAll('button').find(b => b.text().includes('payment.createOrder'))!
    await submit.trigger('click')
    await flushPromises()
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({ payment_type: 'stripe', payment_subtype: 'wxpay', amount: 100 }))
  })

  it.each([false, true])('uses subscription method fees with retail recharge enabled=%s', async (retailEnabled) => {
    const wrapper = await mountSubscriptionConfirm({
      checkout: { balance_retail_pricing_enabled: retailEnabled, recharge_fee_rate: 2, recharge_fee_waiver_min: 1, methods: {
        alipay: { ...baseMethod, single_max: 101, fee_rate: 3, fee_rate_min: 3, fee_rate_max: 3 },
        wxpay: { ...baseMethod, single_max: 101, fee_rate: 0, fee_rate_min: 0, fee_rate_max: 0 },
      } },
      plan: { price: 100, currency: 'USD' },
    })
    expect(wrapper.find('[data-testid="waiver-threshold"]').exists()).toBe(false)
    const methods = wrapper.findComponent(PaymentMethodSelector).props('methods')
    expect(methods.find(m => m.type === 'alipay')?.available).toBe(false)
    expect(methods.find(m => m.type === 'wxpay')?.available).toBe(true)
  })

  it('blocks an amount with excess decimals after switching the payment currency', async () => {
    const wrapper = await mountRecharge({
      alipay: { ...baseMethod, currency: 'CNY' },
      wxpay: { ...baseMethod, currency: 'JPY' },
    })
    wrapper.findComponent(AmountInput).vm.$emit('update:modelValue', 100.5)
    await flushPromises()
    wrapper.findComponent(PaymentMethodSelector).vm.$emit('select', 'wxpay')
    await flushPromises()
    expect(wrapper.text()).toContain('payment.amountPrecision')
    const submit = wrapper.findAll('button').find(b => b.text().includes('payment.createOrder'))!
    expect(submit.attributes('disabled')).toBeDefined()
    await submit.trigger('click')
    await flushPromises()
    expect(createOrder).not.toHaveBeenCalled()
  })

  it('keeps Stripe selected when another subtype fits the limit so the user can choose it', async () => {
    const wrapper = await mountRecharge({
      alipay: { ...baseMethod, single_max: 100, fee_rate: 0, fee_rate_min: 0, fee_rate_max: 0 },
      stripe: { ...baseMethod, single_max: 100, fee_rate: 0, fee_rate_min: 0, fee_rate_max: 10,
        sub_methods: {
          card: { fee_rate: 10, fee_rate_min: 10, fee_rate_max: 10 },
          alipay: { fee_rate: 0, fee_rate_min: 0, fee_rate_max: 0 },
        },
      },
    })
    const selector = wrapper.findComponent(PaymentMethodSelector)
    expect(selector.props('methods').find(m => m.type === 'stripe')?.available).toBe(true)
    selector.vm.$emit('select', 'stripe')
    await flushPromises()
    expect(selector.props('selected')).toBe('stripe')
    const submit = wrapper.findAll('button').find(b => b.text().includes('payment.createOrder'))!
    expect(submit.attributes('disabled')).toBeDefined()
    wrapper.findComponent(StripeSubtypeSelector).vm.$emit('update:modelValue', 'alipay')
    await flushPromises()
    expect(submit.attributes('disabled')).toBeUndefined()
    await submit.trigger('click')
    await flushPromises()
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({ payment_type: 'stripe', payment_subtype: 'alipay' }))
  })
})
