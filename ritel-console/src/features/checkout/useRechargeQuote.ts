import { computed, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { CouponQuote } from '@/api/coupons'
import type { CheckoutInfoResponse, PaymentQuoteRequest } from '@/types/payment'
import { useRetailQuote } from '@/components/payment/useRetailQuote'
import {
  currencySymbol, formatPaymentAmount, hasPaymentAmountPrecision, normalizePaymentCurrency, paymentCurrencyFractionDigits,
} from '@/components/payment/currency'
import { normalizeRechargeBonusMode, normalizeRechargeBonusTiers, quoteRechargeBonus } from '@/utils/rechargeBonus'
import { gatewayQuote, isRetailRecharge, methodOptions, rechargeBounds, roundCash, type PaymentChoice } from './pricing'
import type { OrderIntent } from './gateway'

export function useRechargeQuote(checkout: CheckoutInfoResponse, input: Ref<number | null>, choice: Ref<PaymentChoice>) {
  const { t } = useI18n()
  const amount = computed(() => input.value ?? 0)
  const method = computed(() => choice.value.method)
  const limit = computed(() => checkout.methods[method.value])
  const currency = computed(() => normalizePaymentCurrency(limit.value?.currency))
  const retail = computed(() => isRetailRecharge(checkout, method.value))
  const hosted = computed(() => method.value === 'gelv_alipay')
  const bounds = computed(() => rechargeBounds(checkout, method.value))
  const fixedOptions = computed(() => method.value === 'gelv' ? limit.value?.topup_options : undefined)
  watch(fixedOptions, options => {
    if (options?.length && !options.some(option => option.credits === input.value)) input.value = options[0].credits
  }, { immediate: true })

  const rate = checkout.balance_recharge_multiplier
  const multiplier = Number.isFinite(rate) && rate > 0 ? rate : 1
  const mode = normalizeRechargeBonusMode(checkout.recharge_bonus_mode)
  const tiers = computed(() => retail.value ? [] : normalizeRechargeBonusTiers(checkout.recharge_bonus_tiers))
  const inputOptions = computed(() => ({
    ...bounds.value, paymentType: method.value, currency: currency.value,
    amounts: method.value === 'gelv' ? (fixedOptions.value ?? []).map(option => option.credits) : undefined,
    fixedOptions: fixedOptions.value, bonusTiers: tiers.value, bonusMode: mode, multiplier,
    symbol: retail.value ? (hosted.value ? '¥' : '$') : currencySymbol(currency.value),
  }))

  function bonusFor(code: string) {
    return quoteRechargeBonus(tiers.value, amount.value, { multiplier, mode, currencyDigits: paymentCurrencyFractionDigits(code) })
  }
  const methods = computed(() => methodOptions(checkout, choice.value, retail.value ? 'retail' : 'recharge', code => bonusFor(code).payBase))
  watch(methods, options => {
    if (retail.value || amount.value <= 0 || options.some(m => m.type === method.value && m.available)) return
    const next = options.find(m => m.available && m.type !== 'dfy_checkout')
    if (next) choice.value = { ...choice.value, method: next.type }
  }, { immediate: true })

  const coupon = ref<{ id: number; quote: CouponQuote | null; pending: boolean }>()
  function changeCoupon(id: number, quote: CouponQuote | null, pending: boolean) {
    coupon.value = id ? { id, quote, pending } : undefined
  }
  watch([method, currency], () => { coupon.value = undefined }, { flush: 'sync' })
  const couponReady = computed(() => !coupon.value || (!coupon.value.pending && !!coupon.value.quote))
  const bonus = computed(() => bonusFor(currency.value))
  const payBase = computed(() => coupon.value?.quote?.pay_base ?? bonus.value.payBase)
  const discount = computed(() => roundCash(amount.value - payBase.value, currency.value))
  const credited = computed(() => coupon.value?.quote?.credited ?? bonus.value.credited)
  const gateway = computed(() => gatewayQuote(checkout, choice.value, payBase.value))
  const fees = computed(() => !retail.value && amount.value > 0 && couponReady.value
    ? gateway.value : undefined)
  const money = (value: number) => formatPaymentAmount(value, currency.value)

  // Retail input represents site credit except for hosted Alipay, which accepts CNY cash.
  const inputError = computed(() => {
    if (amount.value <= 0) return ''
    if (retail.value) {
      const { min, max } = bounds.value
      const unit = hosted.value ? 'CNY' : 'USD'
      if (min > 0 && amount.value < min) return t('payment.amountTooLow', { min: formatPaymentAmount(min, unit) })
      if (max > 0 && amount.value > max) return t('payment.amountTooHigh', { max: formatPaymentAmount(max, unit) })
      if (!hosted.value || Math.abs(amount.value * 100 - Math.round(amount.value * 100)) <= 0.000001) return ''
    } else if (hasPaymentAmountPrecision(amount.value, currency.value)) {
      if (!methods.value.some(m => m.available)) return t('payment.amountNoMethod')
      if (gateway.value.belowMinimum) return t('payment.amountTooLow', { min: money(limit.value.single_min) })
      if (gateway.value.aboveMaximum) return t('payment.amountTooHigh', { max: money(limit.value.single_max) })
      return ''
    }
    return t('payment.amountPrecision', { currency: currency.value, digits: paymentCurrencyFractionDigits(currency.value) })
  })
  const request = computed<PaymentQuoteRequest | null>(() => {
    if (!retail.value || !limit.value || limit.value.available === false || !(amount.value > 0) || inputError.value) return null
    return { amount: amount.value, payment_type: method.value, order_type: 'balance' }
  })
  const server = useRetailQuote(request)
  const error = computed(() => {
    if (!retail.value || inputError.value || !server.quote.value) return inputError.value
    const cash = server.quote.value.pay_amount
    const { single_min: min, single_max: max } = limit.value
    if (min > 0 && cash < min) return t('paymentRetail.cashAmountTooLow', { min: money(min), currency: currency.value })
    if (max > 0 && cash > max) return t('paymentRetail.cashAmountTooHigh', { max: money(max), currency: currency.value })
    return ''
  })

  const ready = computed(() => {
    if (!(amount.value > 0) || !limit.value || limit.value.available === false) return false
    if (retail.value) return !!request.value && !!server.quote.value
      && (method.value === 'dfy_checkout' || server.confirmed.value)
      && !server.expired.value && !server.loading.value && !error.value
    return couponReady.value && hasPaymentAmountPrecision(amount.value, currency.value) && gateway.value.canPay
  })
  const label = computed(() => {
    if (method.value === 'dfy_checkout') return t('payment.dfy.action')
    if (!retail.value) return t('payment.createOrder') + (amount.value > 0 && couponReady.value ? ` ${gateway.value.total}` : '')
    const quote = server.quote.value
    const total = quote && !server.expired.value ? ` ${formatPaymentAmount(quote.pay_amount, quote.currency)} ${quote.currency}` : ''
    return t('paymentRetail.createOrder') + total
  })
  function prepare(): OrderIntent | undefined {
    if (!ready.value) return
    const base = { amount: amount.value, paymentType: method.value, paymentSubtype: choice.value.subtype }
    if (!retail.value) {
      if (method.value !== 'dfy_checkout') return { ...base, orderType: 'balance', couponId: coupon.value?.id }
      const { minimumTotal, maximumTotal } = gateway.value
      return { ...base, orderType: 'balance', minimumTotal, maximumTotal }
    }
    if (!server.current() || !server.response.value) {
      void server.refresh()
      return
    }
    return { ...base, orderType: 'balance', retail: server.response.value }
  }

  return {
    inputOptions, amount, methods, retail, server, error, label, ready, prepare,
    changeCoupon, coupon, couponReady, bonus, credited, discount, money, fees,
  }
}
