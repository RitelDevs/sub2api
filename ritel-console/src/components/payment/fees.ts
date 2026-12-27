import type { CheckoutInfoResponse, MethodFeeRates } from '@/types/payment'
import { BEPUSDT_TRADE_TYPES } from './providerConfig'

export interface FeeRange { min: number; max: number }

const usdtMethods = new Set([
  'binance_pay', 'okx_pay',
  ...BEPUSDT_TRADE_TYPES.map(({ value }) => value).filter(type => type.startsWith('usdt.')),
])

/** The threshold uses the amount entered before coupons, discounts or bonuses. */
export function rechargeWaiver(checkout: CheckoutInfoResponse, method: string, amount: number) {
  if (checkout.balance_retail_pricing_enabled || method === 'gelv_alipay' || !checkout.methods[method]) return
  const threshold = usdtMethods.has(method) ? checkout.usdt_recharge_fee_waiver_min : checkout.recharge_fee_waiver_min
  if (threshold > 0) return { threshold, applied: amount >= threshold }
}

/** Use explicit zero ranges so neither the global rate nor a Stripe subtype can reintroduce fees. */
export function rechargeMethods(checkout: CheckoutInfoResponse, amount: number): CheckoutInfoResponse['methods'] {
  const methods = { ...checkout.methods }
  const free = { fee_rate: 0, fee_rate_min: 0, fee_rate_max: 0 }
  for (const [type, limit] of Object.entries(methods)) {
    if (!rechargeWaiver(checkout, type, amount)?.applied) continue
    const waived = { ...limit, ...free }
    if (limit.sub_methods) {
      waived.sub_methods = Object.fromEntries(Object.keys(limit.sub_methods).map(key => [key, free]))
    }
    methods[type] = waived
  }
  return methods
}

/** Older checkout responses exposed a zero placeholder and a separate global fee. */
export function paymentFeeRange(rates: Partial<MethodFeeRates> | undefined, globalRate = 0): FeeRange {
  const fallback = rates?.fee_rate || globalRate
  const min = rates?.fee_rate_min ?? fallback
  const max = rates?.fee_rate_max ?? min
  return { min, max }
}

/** Rates have two decimal places. Calculate in minor units to avoid float ceil errors. */
export function quotePaymentFee(amount: number, rate: number, fractionDigits: number): { fee: number; total: number } {
  if (!Number.isFinite(amount) || amount <= 0) return { fee: 0, total: 0 }
  const factor = 10 ** fractionDigits
  const minor = BigInt(Math.round(amount * factor))
  const hundredths = BigInt(Math.round(Math.max(0, rate) * 100))
  const feeMinor = (minor * hundredths + 9999n) / 10000n
  return { fee: Number(feeMinor) / factor, total: Number(minor + feeMinor) / factor }
}

export function paymentRangeFitsLimits(min: number, max: number, singleMin: number, singleMax: number): boolean {
  return !(singleMin > 0 && max < singleMin) && !(singleMax > 0 && min > singleMax)
}
