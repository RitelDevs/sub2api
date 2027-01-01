import type { CheckoutInfoResponse, MethodLimit, SubscriptionPlan } from '@/types/payment'
import type { PaymentMethodOption } from '@/components/payment/PaymentMethodSelector.vue'
import { METHOD_ORDER } from '@/components/payment/providerConfig'
import { gelvAlipayAmountRange } from '@/components/payment/gelvAlipay'
import { paymentFeeRange, paymentRangeFitsLimits, quotePaymentFee, type FeeRange } from '@/components/payment/fees'
import {
  DEFAULT_PAYMENT_CURRENCY, formatPaymentAmount, normalizePaymentCurrency, paymentCurrencyFractionDigits,
} from '@/components/payment/currency'

export interface PaymentChoice {
  method: string
  subtype: string
}

export function planAvailable(plan: SubscriptionPlan) {
  return plan.for_sale !== false && (!plan.group_status || plan.group_status === 'active')
}

export function defaultChoice({ methods }: CheckoutInfoResponse): PaymentChoice {
  const names = Object.keys(methods)
  const ordered = [...METHOD_ORDER.filter(type => methods[type]), ...names].filter(type => type !== 'dfy_checkout')
  return {
    method: ordered.find(type => methods[type].available !== false) ?? ordered[0] ?? '',
    subtype: Object.keys(methods.stripe?.sub_methods ?? {})[0] ?? '',
  }
}

export function isRetailRecharge(checkout: CheckoutInfoResponse, method: string) {
  return checkout.balance_retail_pricing_enabled === true || method === 'gelv_alipay'
}

export function rechargeBounds(checkout: CheckoutInfoResponse, method: string) {
  const { methods, global_min: min, global_max: max } = checkout
  if (method === 'gelv_alipay') return gelvAlipayAmountRange(methods[method], min, max)
  if (method === 'gelv') {
    const tiers = methods[method]?.topup_options
    return { min: tiers?.[0]?.credits || 0, max: tiers?.at(-1)?.credits || 0 }
  }
  if (isRetailRecharge(checkout, method)) return { min, max }
  const limits = Object.values(methods)
  return {
    min: limits.length && limits.every(l => l.single_min > 0) ? Math.min(...limits.map(l => l.single_min)) : 0,
    max: limits.length && limits.every(l => l.single_max > 0) ? Math.max(...limits.map(l => l.single_max)) : 0,
  }
}

export function roundCash(value: number, currency: string) {
  if (!Number.isFinite(value)) return 0
  const factor = 10 ** paymentCurrencyFractionDigits(currency)
  return Math.round(value * factor) / factor
}

// Conversion applies to the gateway preview only. The request keeps the plan's original price.
export function subscriptionCash(price: number, currency: string, rate: number) {
  const convert = currency === DEFAULT_PAYMENT_CURRENCY && Number.isFinite(rate) && rate > 0
  return roundCash(convert ? price * rate : price, currency)
}

function ratesFor(checkout: CheckoutInfoResponse, { method, subtype }: PaymentChoice) {
  const limit = checkout.methods[method]
  const rates = method === 'stripe' ? limit?.sub_methods?.[subtype] ?? limit : limit
  return paymentFeeRange(rates, checkout.recharge_fee_rate)
}

function feeTotals(base: number, rates: FeeRange, currency: string) {
  const digits = paymentCurrencyFractionDigits(currency)
  return { min: quotePaymentFee(base, rates.min, digits), max: quotePaymentFee(base, rates.max, digits) }
}

function fits(base: number, totals: ReturnType<typeof feeTotals>, limit: MethodLimit) {
  return base <= 0 || paymentRangeFitsLimits(totals.min.total, totals.max.total, limit.single_min, limit.single_max)
}

// Keep Stripe selectable if another subtype fits. Submission checks the actual subtype below.
export function methodOptions(
  checkout: CheckoutInfoResponse,
  choice: PaymentChoice,
  purpose: 'recharge' | 'retail' | 'subscription',
  baseFor: (currency: string) => number,
): PaymentMethodOption[] {
  return Object.entries(checkout.methods)
    .filter(([type]) => purpose !== 'subscription' || !['dfy_checkout', 'squarespace', 'gelv', 'gelv_alipay'].includes(type))
    .map(([type, limit]) => {
      const retail = purpose === 'retail'
      const rates = retail ? { min: 0, max: 0 } : ratesFor(checkout, { ...choice, method: type })
      const currency = normalizePaymentCurrency(limit.currency)
      const base = retail ? 0 : baseFor(currency)
      const candidates = type === 'stripe' && limit.sub_methods
        ? Object.values(limit.sub_methods).map(sub => paymentFeeRange(sub, checkout.recharge_fee_rate))
        : [rates]
      return {
        type, display_name: limit.display_name,
        fee_rate: rates.min, fee_rate_min: rates.min, fee_rate_max: rates.max,
        available: limit.available !== false && (retail || candidates.some(range => fits(base, feeTotals(base, range, currency), limit))),
      }
    })
}

export function gatewayQuote(checkout: CheckoutInfoResponse, choice: PaymentChoice, base: number) {
  const limit = checkout.methods[choice.method]
  const currency = normalizePaymentCurrency(limit?.currency)
  const rates = ratesFor(checkout, choice)
  const totals = feeTotals(base, rates, currency)
  const varies = rates.min !== rates.max
  function label(field: 'fee' | 'total') {
    const min = formatPaymentAmount(totals.min[field], currency)
    const max = formatPaymentAmount(totals.max[field], currency)
    return min === max ? min : `${min} – ${max}`
  }
  const subtypeReady = choice.method !== 'stripe' || !limit?.sub_methods
    || Object.prototype.hasOwnProperty.call(limit.sub_methods, choice.subtype)
  return {
    canPay: !!limit && limit.available !== false && subtypeReady && fits(base, totals, limit),
    belowMinimum: limit?.single_min > 0 && totals.max.total < limit.single_min,
    aboveMaximum: limit?.single_max > 0 && totals.min.total > limit.single_max,
    minimumTotal: totals.min.total, maximumTotal: totals.max.total,
    hasFee: rates.max > 0, varies,
    rate: varies ? `${rates.min}–${rates.max}` : String(rates.min),
    fee: label('fee'), total: label('total'),
  }
}

export type GatewayQuote = ReturnType<typeof gatewayQuote>
