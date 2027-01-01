import { isDfyDestination } from '@/components/payment/dfyCheckout'
import type { RouteLocationRaw } from 'vue-router'
import { decidePaymentLaunch, readStoredPayment } from '@/components/payment/paymentFlow'
import { BEPUSDT_TRADE_TYPES, isValidSquarespacePayLink } from '@/components/payment/providerConfig'
import type { PaymentOrder, RetailQuote } from '@/types/payment'
import { sanitizeUrl } from '@/utils/url'
import { normalizePaymentMethodForDisplay } from '../paymentUx'
import { canCancelOrder } from '@/components/payment/orderPaymentState'
import { transferRoute } from './orders'

type Destination =
  | { kind: 'route'; to: RouteLocationRaw }
  | { kind: 'hosted'; url: string }
  | { kind: 'instructions'; order: PaymentOrder; quote: RetailQuote; url: string }

// Reopen only an existing transaction. The purchase page restores its own QR
// state. Never put gateway URLs, QR data or secrets in route queries.
export function paymentDestination(order: PaymentOrder): Destination | null {
  if (order.payment_type === 'dfy_checkout' || isDfyDestination(order.pay_url)) return null
  if (!canCancelOrder(order) || !(Date.parse(order.expires_at) > Date.now())) return null
  const saved = readStoredPayment()
  if (saved?.orderId === order.id && saved.confirmation) return null
  const transfer = transferRoute(order)
  if (transfer) return { kind: 'route', to: transfer }
  if (order.payment_type === 'gelv_alipay' || order.payment_type === 'squarespace') {
    const { pay_url: url, retail_quote: quote } = order
    if (!url || !quote || !(Date.parse(quote.expires_at) > Date.now())) return null
    const decision = decidePaymentLaunch({ ...order, order_id: order.id }, {
      visibleMethod: order.payment_type, orderType: order.order_type, isMobile: false,
    })
    if (decision.kind === 'checkout_instructions' && isValidSquarespacePayLink(url)) {
      return { kind: 'instructions', order, quote, url }
    }
    return decision.kind === 'redirect_waiting' ? { kind: 'hosted', url } : null
  }
  if (order.out_trade_no && BEPUSDT_TRADE_TYPES.some(type => type.value === order.payment_type)
    && order.pay_url?.includes('/payment/crypto/')) {
    return { kind: 'route', to: { name: 'CryptoPayment', params: { outTradeNo: order.out_trade_no } } }
  }
  const url = sanitizeUrl(order.pay_url || '')
  if (url.startsWith('https://') && order.payment_type !== 'gelv') return { kind: 'hosted', url }
  if (!saved?.qrCode || saved.refundReconciliationPending || !saved.outTradeNo
    || saved.orderId !== order.id || saved.outTradeNo !== order.out_trade_no
    || saved.orderType !== order.order_type || saved.payAmount !== order.pay_amount
    || normalizePaymentMethodForDisplay(saved.paymentType) !== normalizePaymentMethodForDisplay(order.payment_type)) return null
  return { kind: 'route', to: '/purchase' }
}
