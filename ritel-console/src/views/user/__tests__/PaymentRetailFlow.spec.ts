import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import PaymentView from '../PaymentView.vue'
import { checkoutStubs } from './checkoutStubs'
import AmountInput from '@/components/payment/AmountInput.vue'
import PaymentMethodSelector from '@/components/payment/PaymentMethodSelector.vue'
import PaymentStatusPanel from '@/components/payment/PaymentStatusPanel.vue'
import RechargeCouponPicker from '@/components/payment/RechargeCouponPicker.vue'
import type { PaymentQuoteResponse, RetailQuote } from '@/types/payment'

const api = vi.hoisted(() => ({ replace: vi.fn(), mobile: true, quote: vi.fn(), checkout: vi.fn(), createOrder: vi.fn(), showError: vi.fn(), showWarning: vi.fn() }))
vi.mock('vue-i18n', async () => ({ ...(await vi.importActual<typeof import('vue-i18n')>('vue-i18n')), useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }) }))
const routeState = vi.hoisted(() => ({ path: '/purchase', query: {} as Record<string, string> }))
vi.mock('vue-router', () => ({ useRoute: () => routeState, useRouter: () => ({ resolve: () => ({ href: '/payment/result' }), replace: api.replace, push: vi.fn() }) }))
vi.mock('@/api/payment', () => ({ paymentAPI: { createOrder: async (params: unknown) => ({ data: await api.createOrder(params) }), quote: api.quote, getCheckoutInfo: api.checkout } }))
vi.mock('@/stores/payment', () => ({ usePaymentStore: () => ({ createOrder: api.createOrder }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 7, username: 'tester', balance: 0 }, refreshUser: vi.fn() }) }))
vi.mock('@/stores/subscriptions', () => ({ useSubscriptionStore: () => ({ activeSubscriptions: [], clear: vi.fn(), fetchActiveSubscriptionsIfCurrent: vi.fn().mockResolvedValue(undefined), fetchActiveSubscriptions: vi.fn().mockResolvedValue(undefined) }) }))
vi.mock('@/stores', () => ({ useAppStore: () => ({ cachedPublicSettings: { subscription_enabled: false }, showError: api.showError, showWarning: api.showWarning, showInfo: vi.fn() }) }))
vi.mock('@/utils/device', () => ({ isMobileDevice: () => api.mobile }))

function quote(amount = 10, currency = 'GBP', ttl = 60000): RetailQuote {
  return { pricing_basis_currency: 'CNY', base_amount_cny: amount, credited_amount_usd: amount, base_amount_gbp: 1.09, included_cost_gbp: 0.31, total_amount_gbp: 1.40,
    pay_amount: currency === 'GBP' ? 1.40 : currency === 'USD' ? 1.77 : 12.88, currency, fx: { GBP: 1, USD: 1.26, CNY: 9.2 },
    fx_source: 'manual', fx_asof: new Date().toISOString(), issued_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + ttl).toISOString(), checkout_reference: 'RYNEX-topup-test', product_id: '0123456789abcdef01234567', payment_claim_mode: 'receipt_otp' as const }
}
function response(value = quote(), token = 'quote-1'): { data: PaymentQuoteResponse } { return { data: { quote_token: token, retail_quote: value } } }
function order(value = quote()) {
  return { order_id: 42, amount: value.credited_amount_usd, pay_amount: value.pay_amount, currency: value.currency,
    fee_rate: 0, expires_at: new Date(Date.now() + 600000).toISOString(), payment_type: 'squarespace',
    payment_mode: 'redirect', pay_url: 'https://example.squarespace.com/pay-link/test', out_trade_no: 'order-42', retail_quote: value }
}
async function mountPage() {
  const wrapper = shallowMount(PaymentView, { global: { stubs: {
    ...checkoutStubs, AmountInput: false, PaymentMethodSelector: false,
    RetailQuoteSummary: false, Teleport: true, Transition: false,
  } } })
  await flushPromises()
  return wrapper
}
async function setAmount(wrapper: ReturnType<typeof shallowMount>, value: number) {
  wrapper.findComponent(AmountInput).vm.$emit('update:modelValue', value)
  await vi.advanceTimersByTimeAsync(300)
  await flushPromises()
}

describe('server-priced retail checkout', () => {
  beforeEach(() => {
    routeState.query = {}
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-29T12:00:00Z'))
    api.quote.mockReset().mockResolvedValue(response())
    api.createOrder.mockReset().mockResolvedValue(order())
    api.showError.mockReset(); api.showWarning.mockReset()
    const limit = { currency: 'GBP', fee_rate: 99, single_min: 0, single_max: 0, available: true, daily_limit: 0, daily_used: 0, daily_remaining: 0 }
    api.checkout.mockResolvedValue({ data: { methods: { squarespace: { ...limit, display_name: 'Card / Squarespace' }, stripe: { ...limit, currency: 'USD' } },
      global_min: 1, global_max: 100, plans: [], balance_disabled: false, balance_retail_pricing_enabled: true,
      balance_recharge_multiplier: 999, subscription_usd_to_cny_rate: 0, recharge_fee_rate: 99,
      help_text: '', help_image_url: '', stripe_publishable_key: '' } })
    window.localStorage.clear()
    vi.spyOn(window, 'open').mockReturnValue(null)
  })
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

  it('shows the merchant test notice only for the effective test account', async () => {
    const checkout = await api.checkout()
    api.checkout.mockResolvedValueOnce({ data: { ...checkout.data, merchant_test_access: true } })
    const wrapper = await mountPage()
    expect(wrapper.find('[data-test="merchant-test-access"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('paymentRetail.merchantTest')
    wrapper.unmount()
  })

  it('shows the GBP notice for Squarespace and offers administrator payment without inventing a contact', async () => {
    const wrapper = await mountPage()
    wrapper.findComponent(PaymentMethodSelector).vm.$emit('select', 'squarespace')
    await flushPromises()
    expect(wrapper.get('[data-test="gbp-payment-notice"]').text()).toBe('paymentRetail.gbpPaymentNotice')
    const adminHint = wrapper.get('[data-test="admin-payment-hint"]')
    expect(adminHint.text()).toBe('paymentRetail.adminPaymentHint')
    expect(adminHint.find('a').exists()).toBe(false)
    wrapper.findComponent(PaymentMethodSelector).vm.$emit('select', 'stripe')
    await flushPromises()
    expect(wrapper.find('[data-test="gbp-payment-notice"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('uses server GBP totals and included cost, confirms before creation, and never auto-opens PayLink', async () => {
    routeState.query = { coupon: '71' }
    const wrapper = await mountPage()
    expect(wrapper.findComponent(RechargeCouponPicker).exists()).toBe(false)
    wrapper.findComponent(PaymentMethodSelector).vm.$emit('select', 'squarespace')
    await setAmount(wrapper, 10)
    expect(api.quote).toHaveBeenLastCalledWith({ amount: 10, payment_type: 'squarespace', order_type: 'balance' })
    expect(wrapper.text()).toContain('£1.40 GBP')
    expect(wrapper.text()).toContain('£0.31 GBP')
    expect(wrapper.text()).not.toContain('99%')
    expect(wrapper.text()).not.toContain('9990')
    expect(wrapper.get('[data-test="create-recharge-order"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(api.createOrder).toHaveBeenCalledWith(expect.objectContaining({ amount: 10, payment_type: 'squarespace', quote_token: 'quote-1', order_type: 'balance' }))
    expect(api.createOrder.mock.calls[0]![0]).not.toHaveProperty('coupon_id')
    expect(window.open).not.toHaveBeenCalled()
    expect(wrapper.findComponent(PaymentStatusPanel).props('retailQuote')).toEqual(expect.objectContaining({ credited_amount_usd: 10, pay_amount: 1.40, currency: 'GBP', checkout_reference: 'RYNEX-topup-test' }))
    wrapper.unmount()
  })

  describe('DFY checkout', () => {
    const type = 'dfy_checkout'
    // Real MethodLimits JSON tags. The API lists an eligible method without an available flag.
    const limit = { payment_type: type, display_name: '微信扫码（需另一台设备）', currency: 'CNY',
      fee_rate: 0, daily_limit: 0, single_min: 0, single_max: 0, fee_rate_min: 0, fee_rate_max: 0 }
    const ordinary = { payment_enabled: true, methods: { [type]: limit }, balance_retail_pricing_enabled: false, balance_disabled: false }
    const button = '[data-test="create-recharge-order"]'
    const radio = 'input[value="dfy_checkout"]'
    const receipt = {
      order_id: 42, payment_type: type, payment_mode: 'redirect', currency: 'CNY', status: 'PENDING',
      expires_at: '2099-01-01T00:00:00Z', amount: 10, pay_amount: 10, out_trade_no: 'sub2_20270101abcd1234',
    }
    const prefix = 'https://dafeiyuchat.cn/partner-pay/#'
    const fragment = 'x'.repeat(42) + '-'
    function blankTab() {
      const sent = vi.fn()
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        sent(this.href === prefix + fragment + '!pay' && !this.isConnected && this.referrerPolicy === 'no-referrer')
      })
      const tab = { sent, document: document.implementation.createHTMLDocument(), closed: false, opener: window as Window | null,
        location: { href: 'about:blank' }, close: vi.fn() }
      vi.mocked(window.open).mockReturnValue(tab as unknown as Window)
      return tab
    }
    beforeEach(() => {
      vi.stubEnv('MODE', 'dfy-preview')
      api.mobile = false
      vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130' })
      api.replace.mockReset()
      api.checkout.mockResolvedValue({ data: ordinary })
      window.sessionStorage.clear()
    })
    afterEach(() => { api.mobile = true; vi.unstubAllGlobals(); vi.unstubAllEnvs() })

    it('hides unsolicited hosted methods in a normal production build', async () => {
      vi.stubEnv('MODE', 'production')
      const wrapper = await mountPage()
      expect(wrapper.find(radio).exists()).toBe(false)
      expect(api.createOrder).not.toHaveBeenCalled()
      wrapper.unmount()
    })

    it('requires explicit choice even as only method, sends once, redirects only the isolated tab and tracks only the local id', async () => {
      const tab = blankTab()
      api.createOrder.mockResolvedValue({ ...receipt, pay_url: prefix + fragment })
      const wrapper = await mountPage()
      await setAmount(wrapper, 10)
      const option = wrapper.get<HTMLInputElement>(radio)
      expect(option.element.checked).toBe(false)
      expect(wrapper.get(button).attributes('disabled')).toBeDefined()
      expect(wrapper.text()).toContain('payment.methods.dfy_checkout')
      await option.setValue()
      expect(wrapper.text()).not.toContain('payment.dfy.hint')
      expect(wrapper.findComponent(RechargeCouponPicker).exists()).toBe(false)
      const pay = wrapper.get(button)
      expect(pay.text()).toBe('payment.dfy.action')
      expect(api.createOrder).not.toHaveBeenCalled()
      await Promise.all([pay.trigger('click'), pay.trigger('click')])
      await flushPromises()
      expect(api.createOrder).toHaveBeenCalledTimes(1)
      expect(api.createOrder).toHaveBeenCalledWith({ payment_type: type, amount: 10, order_type: 'balance', is_mobile: false, payment_source: 'hosted_redirect' })
      expect(tab.opener === null).toBe(true)
      expect(tab.sent.mock.calls).toEqual([[true]])
      expect(api.replace).toHaveBeenCalledWith({ path: '/payment/result', query: { order_id: '42' } })
      expect([JSON.stringify(localStorage), JSON.stringify(sessionStorage), wrapper.html(), JSON.stringify(history.state),
        JSON.stringify(api.replace.mock.calls), JSON.stringify(vi.mocked(window.open).mock.calls)].some(value => value?.includes(fragment) || value?.includes('!pay'))).toBe(false)
      expect(wrapper.findComponent(PaymentStatusPanel).exists()).toBe(false)
      wrapper.unmount()
    })

    it('never auto-selects as fallback or offers DFY on coupon checkout', async () => {
      api.checkout.mockResolvedValue({ data: { ...ordinary, methods: { ...ordinary.methods, wxpay: { ...limit, single_min: 40 } } } })
      const wrapper = await mountPage()
      await setAmount(wrapper, 10)
      expect(wrapper.get<HTMLInputElement>(radio).element.checked).toBe(false)
      wrapper.getComponent(RechargeCouponPicker).vm.$emit('change', 8, null, true)
      await flushPromises()
      expect(wrapper.find(radio).exists()).toBe(false)
      wrapper.unmount()
    })

    it.each(['mobile', 'wechat', 'off', 'unavailable', 'null', 'currency', 'missing', 'mismatch'])('hides on %s', async reason => {
      if (reason === 'mobile') api.mobile = true
      if (reason === 'wechat') vi.stubGlobal('navigator', { userAgent: 'Windows NT 10.0 MicroMessenger/8' })
      const method = { ...limit, available: reason === 'null' ? null : reason !== 'unavailable',
        payment_type: reason === 'mismatch' ? 'wxpay' : type, currency: reason === 'currency' ? 'USD' : 'CNY' }
      api.checkout.mockResolvedValue({ data: { ...ordinary, payment_enabled: reason !== 'off',
        methods: { wxpay: limit, ...(reason === 'missing' ? {} : { [type]: method }) } } })
      const wrapper = await mountPage()
      expect(wrapper.find(radio).exists()).toBe(false)
      expect(wrapper.find('input[value="wxpay"]').exists()).toBe(true)
      wrapper.unmount()
    })

    it('submits the displayed retail CNY quote on the single payment click', async () => {
      const tab = blankTab()
      api.checkout.mockResolvedValue({ data: { ...ordinary, balance_retail_pricing_enabled: true } })
      const value = quote(10, 'CNY')
      api.quote.mockResolvedValue(response(value))
      api.createOrder.mockResolvedValue({ ...order(value), ...receipt, out_trade_no: 'sub2_' + 'b'.repeat(32), pay_amount: value.pay_amount, pay_url: prefix + fragment })
      const wrapper = await mountPage()
      await wrapper.get(radio).setValue()
      await setAmount(wrapper, 10)
      expect(wrapper.find('[data-test="confirm-retail-quote"]').exists()).toBe(false)
      expect(wrapper.text()).toContain('¥12.88 CNY')
      expect(wrapper.get(button).text()).toBe('payment.dfy.action')
      expect(wrapper.get(button).attributes('disabled')).toBeUndefined()
      expect(api.createOrder).not.toHaveBeenCalled()
      await wrapper.get(button).trigger('click')
      await flushPromises()
      expect(api.createOrder).toHaveBeenCalledTimes(1)
      expect(api.createOrder).toHaveBeenCalledWith(expect.objectContaining({ payment_type: type, quote_token: 'quote-1' }))
      expect(tab.sent.mock.calls).toEqual([[true]])
      wrapper.unmount()
    })

    it('does not submit a displayed retail quote after it expires between clock updates', async () => {
      api.checkout.mockResolvedValue({ data: { ...ordinary, balance_retail_pricing_enabled: true } })
      api.quote.mockResolvedValueOnce(response(quote(10, 'CNY', 500)))
      const wrapper = await mountPage()
      await wrapper.get(radio).setValue()
      await setAmount(wrapper, 10)
      expect(wrapper.get(button).attributes('disabled')).toBeUndefined()
      await vi.advanceTimersByTimeAsync(201)
      api.quote.mockResolvedValueOnce(response(quote(10, 'CNY'), 'fresh-quote'))
      await wrapper.get(button).trigger('click')
      await flushPromises()
      expect(api.createOrder).not.toHaveBeenCalled()
      expect(window.open).not.toHaveBeenCalled()
      expect(api.quote).toHaveBeenCalledTimes(2)
      wrapper.unmount()
    })

    it.each(['wrong-path', 'wallet-ticket', 'marked-receipt', 'wrong-method', 'wrong-cash', 'unknown', 'expired'])('closes the empty tab and blocks another submission for %s', async reason => {
      const tab = blankTab()
      if (reason === 'unknown') api.createOrder.mockRejectedValue({ message: prefix + fragment })
      else api.createOrder.mockResolvedValue({ ...receipt,
        payment_type: reason === 'wrong-method' ? 'wxpay' : type, pay_amount: reason === 'wrong-cash' ? 12 : 10,
        status: reason === 'expired' ? 'EXPIRED' : 'PENDING',
        pay_url: reason === 'wallet-ticket' ? prefix + 'y'.repeat(43)
          : (reason === 'wrong-path' ? prefix.replace('partner-pay/', 'other/') : prefix) + fragment + (reason === 'marked-receipt' ? '!pay' : '') })
      const wrapper = await mountPage()
      await wrapper.get(radio).setValue()
      await setAmount(wrapper, 10)
      await wrapper.get(button).trigger('click')
      await flushPromises()
      expect(api.createOrder).toHaveBeenCalledTimes(1)
      expect(tab.sent).not.toHaveBeenCalled()
      expect(tab.close).toHaveBeenCalledTimes(1)
      expect(wrapper.find(button).exists()).toBe(false)
      expect(wrapper.text()).toContain('payment.dfy.unknown')
      expect(JSON.stringify([wrapper.html(), localStorage, sessionStorage, api.showError.mock.calls]).includes(fragment)).toBe(false)
      wrapper.unmount()
    })

    it('does not submit when the isolated tab is blocked', async () => {
      const wrapper = await mountPage()
      await wrapper.get(radio).setValue()
      await setAmount(wrapper, 10)
      await wrapper.get(button).trigger('click')
      await flushPromises()
      expect(api.createOrder).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain('payment.dfy.popup')
      wrapper.unmount()
    })
  })

  it('keeps promotional fields out of frozen retail quotes and credit promises', async () => {
    const checkout = await api.checkout()
    api.checkout.mockResolvedValueOnce({ data: { ...checkout.data,
      recharge_bonus_tiers: [{ min_amount: 0, bonus_percent: 50 }],
      recharge_bonus_mode: 'discount', recharge_bonus_notice: '**Limited promotion**',
    } })
    const wrapper = await mountPage()
    wrapper.findComponent(PaymentMethodSelector).vm.$emit('select', 'squarespace')
    await setAmount(wrapper, 10)
    expect(wrapper.find('[data-testid="recharge-bonus-notice"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="recharge-discount-row"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="recharge-bonus-row"]').exists()).toBe(false)
    expect(wrapper.findComponent(AmountInput).props('bonusTiers')).toEqual([])
    expect(api.quote).toHaveBeenLastCalledWith({ amount: 10, payment_type: 'squarespace', order_type: 'balance' })
    expect(wrapper.text()).toContain('£1.40 GBP')
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(api.createOrder).toHaveBeenCalledWith(expect.objectContaining({ amount: 10, quote_token: 'quote-1' }))
    expect(wrapper.findComponent(PaymentStatusPanel).props('retailQuote')).toEqual(expect.objectContaining({ credited_amount_usd: 10, pay_amount: 1.40 }))
    wrapper.unmount()
  })

  it('checks a channel minimum against quoted cash rather than site-credit units', async () => {
    const checkout = await api.checkout()
    api.checkout.mockResolvedValue({ data: { ...checkout.data, methods: {
      squarespace: { ...checkout.data.methods.squarespace, single_min: .50 },
    } } })
    const small = { ...quote(1), fx: { GBP: 1, USD: 1.32, CNY: 8.90 }, base_amount_gbp: .12, included_cost_gbp: .27, total_amount_gbp: .39, pay_amount: .39 }
    const boundary = { ...quote(2), fx: small.fx, base_amount_gbp: .23, included_cost_gbp: .27, total_amount_gbp: .50, pay_amount: .50 }
    api.quote.mockResolvedValueOnce(response(small)).mockResolvedValueOnce(response(boundary, 'quote-boundary'))
    const wrapper = await mountPage()
    await setAmount(wrapper, 1)
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    expect(wrapper.text()).toContain('paymentRetail.cashAmountTooLow')
    expect(wrapper.get('[data-test="create-recharge-order"]').attributes('disabled')).toBeDefined()
    expect(api.createOrder).not.toHaveBeenCalled()
    await setAmount(wrapper, 2)
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    expect(wrapper.text()).not.toContain('paymentRetail.cashAmountTooLow')
    expect(wrapper.get('[data-test="create-recharge-order"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('rejects a fresh response using the historical USD policy and never enables creation', async () => {
    const historical = quote()
    delete historical.pricing_basis_currency
    delete historical.base_amount_cny
    api.quote.mockResolvedValue(response(historical))
    const wrapper = await mountPage()
    await setAmount(wrapper, 10)
    expect(wrapper.text()).toContain('paymentRetail.unavailable')
    expect(wrapper.find('[data-test="confirm-retail-quote"]').exists()).toBe(false)
    expect(wrapper.get('[data-test="create-recharge-order"]').attributes('disabled')).toBeDefined()
    expect(api.createOrder).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('rejects a CNY principal that differs from the requested site credit', async () => {
    api.quote.mockResolvedValue(response({ ...quote(), base_amount_cny: 11 }))
    const wrapper = await mountPage()
    await setAmount(wrapper, 10)
    expect(wrapper.text()).toContain('paymentRetail.unavailable')
    expect(wrapper.get('[data-test="create-recharge-order"]').attributes('disabled')).toBeDefined()
    expect(api.createOrder).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('rejects an order snapshot that changes the confirmed pricing basis', async () => {
    const wrapper = await mountPage()
    await setAmount(wrapper, 10)
    const historical = quote()
    delete historical.pricing_basis_currency
    delete historical.base_amount_cny
    api.createOrder.mockResolvedValueOnce(order(historical))
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(PaymentStatusPanel).exists()).toBe(false)
    expect(api.showError).toHaveBeenCalled()
    expect(window.open).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('ignores an old quote response after the amount changes', async () => {
    let resolveOld!: (value: ReturnType<typeof response>) => void
    api.quote.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve })).mockResolvedValue(response(quote(20), 'quote-20'))
    const wrapper = await mountPage()
    await setAmount(wrapper, 10)
    await setAmount(wrapper, 20)
    resolveOld(response(quote(10), 'quote-old'))
    await flushPromises()
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(api.createOrder).toHaveBeenCalledWith(expect.objectContaining({ amount: 20, quote_token: 'quote-20' }))
    wrapper.unmount()
  })

  it('refreshes an expired quote and requires another confirmation', async () => {
    api.quote.mockResolvedValueOnce(response(quote(10, 'GBP', 1500))).mockResolvedValueOnce(response(quote(), 'quote-new'))
    const wrapper = await mountPage()
    await setAmount(wrapper, 10)
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.text()).toContain('paymentRetail.expired')
    expect(wrapper.get('[data-test="create-recharge-order"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-test="refresh-retail-quote"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-test="confirm-retail-quote"]').element).toHaveProperty('checked', false)
    expect(api.createOrder).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps the GBP product total when a method settles in USD and resets confirmation', async () => {
    const wrapper = await mountPage()
    await setAmount(wrapper, 10)
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    api.quote.mockResolvedValue(response(quote(10, 'USD'), 'quote-usd'))
    wrapper.findComponent(PaymentMethodSelector).vm.$emit('select', 'stripe')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(wrapper.text()).toContain('£1.40 GBP')
    expect(wrapper.text()).toContain('$1.77 USD')
    expect(wrapper.get('[data-test="confirm-retail-quote"]').element).toHaveProperty('checked', false)
    wrapper.unmount()
  })

  it('gets a fresh quote after WeChat authorization and keeps openid for the confirmed continuation', async () => {
    routeState.query = { wechat_resume: '1', payment_type: 'wxpay', openid: 'wx-authorized-user', amount: '10', order_type: 'balance' }
    const checkout = await api.checkout()
    api.checkout.mockResolvedValue({ data: { ...checkout.data, methods: { wxpay: { ...checkout.data.methods.squarespace, currency: 'CNY' } } } })
    api.quote.mockResolvedValue(response(quote(10, 'CNY'), 'wechat-quote'))
    api.createOrder.mockResolvedValue({ ...order(quote(10, 'CNY')), payment_type: 'wxpay', qr_code: 'https://pay.example.com/qr/42', pay_url: undefined, payment_mode: 'qrcode' })
    const wrapper = await mountPage()
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(api.createOrder).not.toHaveBeenCalled()
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(api.createOrder).toHaveBeenCalledWith(expect.objectContaining({ amount: 10, payment_type: 'wxpay', quote_token: 'wechat-quote', openid: 'wx-authorized-user' }))
    wrapper.unmount()
  })

  it.each(['COMPLETED', 'EXPIRED', 'CANCELLED', 'PAID', 'RECHARGING'] as const)('does not launch checkout again for a replayed %s order', async status => {
    const wrapper = await mountPage()
    await setAmount(wrapper, 10)
    api.createOrder.mockResolvedValueOnce({ ...order(), status })
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(window.open).not.toHaveBeenCalled()
    expect(wrapper.findComponent(PaymentStatusPanel).exists()).toBe(false)
    wrapper.unmount()
  })

  it('accepts a dedicated balance-service quote without a fixed product ID and does not show internal scope to the payer', async () => {
    const dedicated = { ...quote(), product_id: undefined, order_scope_mode: 'dedicated_site_service' as const, expected_service_name: 'Pay', purpose: 'balance_topup_only' }
    api.quote.mockResolvedValue(response(dedicated))
    api.createOrder.mockResolvedValue(order(dedicated))
    const wrapper = await mountPage()
    await setAmount(wrapper, 10)
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(api.createOrder).toHaveBeenCalledTimes(1)
    expect(wrapper.findComponent(PaymentStatusPanel).exists()).toBe(true)
    expect(wrapper.text()).not.toContain('dedicated_site_service')
    expect(wrapper.text()).not.toContain('balance_topup_only')
    expect(window.open).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('rejects a changed product snapshot without exposing the product ID to the payer', async () => {
    const wrapper = await mountPage()
    await setAmount(wrapper, 10)
    api.createOrder.mockResolvedValueOnce({ ...order(), retail_quote: { ...quote(), product_id: 'abcdef0123456789abcdef01' } })
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(window.open).not.toHaveBeenCalled()
    expect(wrapper.findComponent(PaymentStatusPanel).exists()).toBe(false)
    expect(api.showError).toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('abcdef0123456789abcdef01')
    wrapper.unmount()
  })

  it('does not launch checkout when creation returns a different price from the confirmed quote', async () => {
    const wrapper = await mountPage()
    await setAmount(wrapper, 10)
    api.createOrder.mockResolvedValueOnce({ ...order(), pay_amount: 12.99 })
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(window.open).not.toHaveBeenCalled()
    expect(wrapper.findComponent(PaymentStatusPanel).exists()).toBe(false)
    expect(api.showError).toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each(['PAYMENT_QUOTE_EXPIRED', 'RETAIL_PRICING_CHANGED'])('refreshes after the server rejects %s without silently creating another order', async reason => {
    const wrapper = await mountPage()
    await setAmount(wrapper, 10)
    api.createOrder.mockRejectedValueOnce({ reason })
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(api.quote).toHaveBeenCalledTimes(2)
    expect(api.createOrder).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-test="confirm-retail-quote"]').element).toHaveProperty('checked', false)
    wrapper.unmount()
  })
  async function setupHostedAlipay() {
    const checkout = await api.checkout()
    api.checkout.mockResolvedValue({ data: { ...checkout.data, global_max: 500, methods: {
      gelv_alipay: { ...checkout.data.methods.stripe, currency: 'CNY', available: true, amount_currency: 'CNY', amount_step: 0.01, fee_rate_bps: 60, single_min: 1, single_max: 50 },
      gelv: { ...checkout.data.methods.stripe, currency: 'CNY', available: true },
    } } })
    const fixed: RetailQuote = { ...quote(12.27, 'CNY'), cash_amount_input: true, pricing_mode: 'gelv_channel_cny', credit_by_channel: { alipay_web: 12.27 },
      base_amount_gbp: 0, included_cost_gbp: 0, total_amount_gbp: 0, pay_amount: 12.34 }
    api.quote.mockResolvedValue(response(fixed))
    api.createOrder.mockResolvedValue({ ...order(fixed), payment_type: 'gelv_alipay',
      pay_url: 'https://alar1c.cn/partner-pay/#id=' + 'a'.repeat(24) + '&token=' + 'b'.repeat(64) })
    return { fixed }
  }
  it('quotes and enables Alipay when the limits API omits optional availability', async () => {
    await setupHostedAlipay()
    const checkout = await api.checkout()
    const alipay = { ...checkout.data.methods.gelv_alipay }
    delete alipay.available
    api.checkout.mockResolvedValue({ data: { ...checkout.data, methods: { gelv_alipay: alipay } } })
    const wrapper = await mountPage()
    await setAmount(wrapper, 12.34)
    expect(api.quote).toHaveBeenLastCalledWith({ amount: 12.34, payment_type: 'gelv_alipay', order_type: 'balance' })
    expect(wrapper.get('[data-test="create-recharge-order"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    expect(wrapper.get('[data-test="create-recharge-order"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(api.createOrder).toHaveBeenCalledTimes(1)
    expect(api.createOrder).toHaveBeenCalledWith(expect.objectContaining({ amount: 12.34, payment_type: 'gelv_alipay', quote_token: 'quote-1' }))
    wrapper.unmount()
  })
  it('creates hosted Alipay with arbitrary cash input and keeps mobile tracking on this site', async () => {
    await setupHostedAlipay()
    const wrapper = await mountPage()
    await setAmount(wrapper, 12.34)
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(wrapper.findComponent(AmountInput).props('paymentType')).toBe('gelv_alipay')
    expect(wrapper.findComponent(AmountInput).find('input').exists()).toBe(true)
    expect(api.quote).toHaveBeenLastCalledWith({ amount: 12.34, payment_type: 'gelv_alipay', order_type: 'balance' })
    expect(wrapper.get('[data-test=alipay-credit]').text()).toBe('$12.27')
    expect(wrapper.text()).not.toMatch(/gelv\.(android|ios|feeRates)/)
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(api.createOrder).toHaveBeenCalledWith(expect.objectContaining({ amount: 12.34, payment_type: 'gelv_alipay', quote_token: 'quote-1', order_type: 'balance' }))
    expect(window.open).not.toHaveBeenCalled()
    const panel = wrapper.findComponent(PaymentStatusPanel)
    expect(panel.props('paymentType')).toBe('gelv_alipay')
    panel.vm.$emit('checkoutUnavailable')
    await flushPromises()
    const recovery = JSON.parse(window.localStorage.getItem('payment.recovery.current') || 'null')
    expect(recovery.payUrl).toBe('')
    expect(recovery.refundReconciliationPending).toBe(true)
    expect(recovery.qrCode).toBe('')
    wrapper.unmount()
    const recovered = await mountPage()
    expect(recovered.findComponent(PaymentStatusPanel).props('payUrl')).toBe('')
    expect(recovered.findComponent(PaymentStatusPanel).props('refundReconciliationPending')).toBe(true)
    const freshUrl = 'https://alar1c.cn/partner-pay/#token=' + 'c'.repeat(64) + '&id=' + 'a'.repeat(24)
    recovered.findComponent(PaymentStatusPanel).vm.$emit('checkoutAvailable', freshUrl)
    await flushPromises()
    const released = JSON.parse(window.localStorage.getItem('payment.recovery.current') || 'null')
    expect(released.payUrl).toBe(freshUrl)
    expect(released.refundReconciliationPending).toBe(false)
    expect(window.open).not.toHaveBeenCalled()
    expect(api.createOrder).toHaveBeenCalledTimes(1)
    recovered.unmount()
  })
  it('caps new Alipay cash at 50 CNY and honors the configured minimum without tier membership', async () => {
    const { fixed } = await setupHostedAlipay()
    const wrapper = await mountPage()
    expect(wrapper.findComponent(AmountInput).props()).toMatchObject({ min: 1, max: 50, fixedOptions: undefined })
    await setAmount(wrapper, 0.99)
    expect(api.quote).not.toHaveBeenCalled()
    await setAmount(wrapper, 50.01)
    expect(api.quote).not.toHaveBeenCalled()
    expect(wrapper.get('[data-test=create-recharge-order]').attributes('disabled')).toBeDefined()
    const boundaryQuote = { ...fixed, pay_amount: 50, credited_amount_usd: 49.7, base_amount_cny: 49.7, credit_by_channel: { alipay_web: 49.7 } }
    api.quote.mockResolvedValue(response(boundaryQuote))
    await setAmount(wrapper, 50)
    expect(api.quote).toHaveBeenLastCalledWith({ amount: 50, payment_type: 'gelv_alipay', order_type: 'balance' })
    expect(wrapper.get('[data-test=alipay-credit]').text()).toBe('$49.70')
    await wrapper.get('[data-test=confirm-retail-quote]').setValue(true)
    expect(wrapper.get('[data-test=create-recharge-order]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })
  it('rejects Alipay quotes for a different cash amount and clears confirmation after editing', async () => {
    const { fixed } = await setupHostedAlipay()
    const wrapper = await mountPage()
    await setAmount(wrapper, 12.34)
    await wrapper.get('[data-test=confirm-retail-quote]').setValue(true)
    expect(wrapper.get('[data-test=create-recharge-order]').attributes('disabled')).toBeUndefined()
    await setAmount(wrapper, 12.35)
    expect(wrapper.get('[data-test=create-recharge-order]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-test=confirm-retail-quote]').exists()).toBe(false)
    api.quote.mockResolvedValue(response({ ...fixed, pay_amount: 12.35 }))
    await wrapper.get('[data-test=refresh-retail-quote]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-test=confirm-retail-quote]').element).toHaveProperty('checked', false)
    wrapper.unmount()
  })
  it('does not quote or enable hosted Alipay when its explicit rate is unavailable', async () => {
    await setupHostedAlipay()
    const checkout = await api.checkout()
    api.checkout.mockResolvedValue({ data: { ...checkout.data, methods: { gelv_alipay: { ...checkout.data.methods.gelv_alipay, available: false, topup_options: undefined } } } })
    const wrapper = await mountPage()
    await setAmount(wrapper, 12.34)
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(api.quote).not.toHaveBeenCalled()
    expect(wrapper.get('[data-test="create-recharge-order"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
  it('requires cash-input evidence for fresh Alipay quotes without treating historical net credits as cash', async () => {
    const { fixed } = await setupHostedAlipay()
    api.quote.mockResolvedValue(response({ ...fixed, cash_amount_input: undefined }))
    const wrapper = await mountPage()
    await setAmount(wrapper, 12.34)
    expect(wrapper.find('[data-test=confirm-retail-quote]').exists()).toBe(false)
    expect(wrapper.get('[data-test=create-recharge-order]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
  it('rejects unknown channel rules and mismatched Alipay order quotes', async () => {
    const { fixed } = await setupHostedAlipay()
    api.quote.mockResolvedValueOnce(response({ ...fixed, pricing_mode: 'future_rule' } as unknown as RetailQuote))
    const wrapper = await mountPage()
    await setAmount(wrapper, 12.34)
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(wrapper.find('[data-test="confirm-retail-quote"]').exists()).toBe(false)
    expect(wrapper.get('[data-test="create-recharge-order"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-test="refresh-retail-quote"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-test="confirm-retail-quote"]').setValue(true)
    api.createOrder.mockResolvedValueOnce({ ...order(fixed), payment_type: 'gelv_alipay', retail_quote: { ...fixed, credit_by_channel: { alipay_web: 9 } } })
    await wrapper.get('[data-test="create-recharge-order"]').trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(PaymentStatusPanel).exists()).toBe(false)
    expect(window.open).not.toHaveBeenCalled()
    wrapper.unmount()
  })

})
