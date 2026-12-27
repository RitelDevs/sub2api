import { formatPaymentAmount } from '@/components/payment/currency'
import { hasOrderPayment } from '@/components/payment/orderPaymentState'
import { formatMoney } from '@/utils/consoleDisplay'
import type { PaymentOrder } from '@/types/payment'

export function isReceiptOrder(order: PaymentOrder) {
  return order.payment_type === 'squarespace' && (order.retail_quote?.payment_claim_mode || order.payment_claim_mode) === 'receipt_otp'
}

export function needsReview(order: PaymentOrder) {
  return Boolean(order.refund_reconciliation_pending || order.coupon?.review_required || order.payment_review_required)
}

export function canCancelOrder(order: PaymentOrder) {
  return order.status === 'PENDING' && !hasOrderPayment(order) && !needsReview(order)
}

export function transferRoute(order: PaymentOrder) {
  if (order.payment_type !== 'binance_pay' && order.payment_type !== 'okx_pay') return null
  return {
    path: order.payment_type === 'binance_pay' ? '/payment/binance' : '/payment/okx',
    query: { order_id: String(order.id) },
  }
}

type Translate = (key: string) => string

export function useOrderCharge(t: Translate, copy: Translate) {
  return (order: PaymentOrder, currency?: string) => {
    // Site-credit subscriptions have a zero gateway charge and a separate balance debit.
    if (order.order_type === 'subscription' && order.payment_type === 'balance' && hasOrderPayment(order)) {
      return { label: copy('deducted'), value: formatMoney(order.amount) }
    }
    if (canCancelOrder(order) && (order.payment_type === 'binance_pay' || order.payment_type === 'okx_pay')) {
      // The provider may add cents to distinguish simultaneous transfers.
      const exact = order[order.payment_type]?.exact_amount
      return { label: t('payment.cryptoCheckout.exactAmount'), value: exact && /^\d+\.\d{2}$/.test(exact) ? `${exact} USDT` : '—' }
    }
    const value = formatPaymentAmount(order.pay_amount, order.currency || order.retail_quote?.currency || currency)
    if (hasOrderPayment(order)) return { label: t('payment.orders.payAmount'), value }
    return { label: canCancelOrder(order) ? t('billing.payable') : copy('original'), value }
  }
}
