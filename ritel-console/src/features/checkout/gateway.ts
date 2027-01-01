import type { Router } from 'vue-router'
import type { CheckoutInfoResponse, CreateOrderResult, PaymentQuoteResponse, RetailQuote, SubscriptionRenewalMode } from '@/types/payment'
import { buildCreateOrderPayload, decidePaymentLaunch } from '@/components/payment/paymentFlow'
import { isGelvAlipayQuote, isRetailQuote } from '@/components/payment/retailQuote'
import { isMobileDevice } from '@/utils/device'

// A single click captures one intent, including the exact retail response being confirmed.
export type OrderIntent = {
  amount: number
  paymentType: string
  paymentSubtype?: string
  openid?: string
  wechatResumeToken?: string
} & (
  | { orderType: 'balance'; minimumTotal?: number; maximumTotal?: number; couponId?: number; retail?: PaymentQuoteResponse }
  | { orderType: 'subscription'; planId?: number; renewalMode: SubscriptionRenewalMode }
)

export function orderContext(checkout: CheckoutInfoResponse, intent: OrderIntent) {
  return {
    visibleMethod: intent.paymentType,
    orderType: intent.orderType,
    isMobile: isMobileDevice(),
    isWechatBrowser: /MicroMessenger/i.test(window.navigator.userAgent),
    forceQRCode: !!checkout.alipay_force_qrcode && intent.paymentType === 'alipay',
    mobilePrecreateDeepLink: checkout.alipay_mobile_precreate_deep_link === true,
  }
}

type OrderContext = ReturnType<typeof orderContext>

export function orderPayload(intent: OrderIntent, context: OrderContext) {
  const payload = buildCreateOrderPayload({
    ...context, ...intent, origin: window.location.origin,
    quoteToken: intent.orderType === 'balance' ? intent.retail?.quote_token : undefined,
  })
  if (intent.orderType === 'balance' && !intent.retail && intent.couponId) payload.coupon_id = intent.couponId
  if (intent.openid) payload.openid = intent.openid
  if (intent.wechatResumeToken) payload.wechat_resume_token = intent.wechatResumeToken
  return payload
}

export function matchesConfirmedQuote(result: CreateOrderResult, confirmed: RetailQuote, method: string) {
  const actual = result.retail_quote
  if (!isRetailQuote(actual) || (method === 'gelv_alipay' && !isGelvAlipayQuote(actual))) return false
  const validCredit = confirmed.pricing_mode === 'gelv_channel_cny'
    ? Object.values(confirmed.credit_by_channel ?? {}).includes(result.amount)
    : result.amount === confirmed.credited_amount_usd
  if (!validCredit || result.pay_amount !== confirmed.pay_amount || result.currency !== confirmed.currency) return false
  if (confirmed.order_scope_mode !== 'dedicated_site_service' && actual.product_id !== confirmed.product_id) return false

  const terms = [
    'cash_amount_input', 'pricing_mode', 'pricing_basis_currency', 'base_amount_cny', 'credited_amount_usd',
    'total_amount_gbp', 'pay_amount', 'currency', 'order_scope_mode', 'expected_service_name', 'purpose',
  ] as const
  const channels = ['wechat_virtual', 'apple_iap', 'alipay_web'] as const
  return terms.every(key => actual[key] === confirmed[key])
    && channels.every(key => actual.credit_by_channel?.[key] === confirmed.credit_by_channel?.[key])
}

export function launchDecision(router: Router, result: CreateOrderResult, context: OrderContext) {
  const { visibleMethod } = context
  const query = { order_id: String(result.order_id), resume_token: result.resume_token || undefined }
  // A dedicated Stripe checkout leaves the payment element free to choose a method.
  const method = visibleMethod === 'stripe' ? undefined : visibleMethod === 'wxpay' ? 'wechat_pay' : 'alipay'
  const stripeRouteUrl = result.client_secret && visibleMethod !== 'airwallex'
    ? router.resolve({ path: '/payment/stripe', query: { ...query, method } }).href
    : undefined
  const airwallexRouteUrl = result.client_secret && result.intent_id
    ? router.resolve({ path: '/payment/airwallex', query: { ...query, out_trade_no: result.out_trade_no || undefined } }).href
    : undefined
  return decidePaymentLaunch(result, { ...context, stripeRouteUrl, stripePopupUrl: stripeRouteUrl, airwallexRouteUrl })
}
