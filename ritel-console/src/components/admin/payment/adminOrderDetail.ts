import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'
export type { OrderAuditLog } from '@/types/payment'
import type { OrderAuditLog, PaymentOrder } from '@/types/payment'
import { currencySymbol, hasPaymentAmountPrecision, normalizePaymentCurrency, paymentCurrencyFractionDigits } from '@/components/payment/currency'

import { hasOrderCredit, hasOrderPayment } from '@/components/payment/orderPaymentState'
export { hasOrderCredit, hasOrderPayment } from '@/components/payment/orderPaymentState'

export function isUnfulfilledRestart(order: PaymentOrder | null): boolean {
  // The review flag also survives a provider refusal (REFUND_FAILED).
  return !!order?.subscription_restart_review && !order.completed_at
    && (order.status === 'FAILED' || order.status === 'REFUND_FAILED')
}

export function canApproveRefund(order: PaymentOrder): boolean {
  if (order.payment_type === 'dfy_checkout' || order.payment_type === 'squarespace' || order.payment_type === 'balance') return false
  return ['COMPLETED', 'REFUND_REQUESTED', 'REFUND_FAILED'].includes(order.status)
    || (order.status === 'FAILED' && !!order.paid_at && isUnfulfilledRestart(order))
}

// Both stored order amounts are decimal(20,2). Keep the ratio exact until
// rounding half up to the provider's currency unit, even for a near-full refund.
function providerRefund(order: PaymentOrder, amount: number) {
  const code = order.currency?.trim().toUpperCase()
  if (!code || normalizePaymentCurrency(code) !== code) return null
  const digits = paymentCurrencyFractionDigits(code)
  const cents = (value: number) => BigInt(Math.round(value * 100))
  const divisor = cents(order.amount) * 100n
  const scaled = cents(order.pay_amount) * cents(amount) * 10n ** BigInt(digits)
  const units = (scaled + divisor / 2n) / divisor
  const text = units.toString().padStart(digits + 1, '0')
  const value = digits ? `${text.slice(0, -digits)}.${text.slice(-digits)}` : text
  return { units, label: `${code} ${value}` }
}

function isPositiveCentAmount(value: number) {
  return value > 0 && hasPaymentAmountPrecision(value, 'USD') && Number.isSafeInteger(Math.round(value * 100))
}

export function reviewRefund(order: PaymentOrder | null, amount: number, deduct: boolean) {
  const deductBalance = deduct && !isUnfulfilledRestart(order)
  const validAmount = !!order && amount <= order.amount && [amount, order.amount, order.pay_amount].every(isPositiveCentAmount)
  const eligible = !!order && canApproveRefund(order)
  const estimate = validAmount && eligible ? providerRefund(order, amount) : null
  const invalidAmount = !validAmount || estimate?.units === 0n
  const partialSubscription = !invalidAmount && order?.order_type === 'subscription' && deductBalance && amount < order.amount
  return {
    deductBalance, invalidAmount, partialSubscription, estimate: estimate?.label,
    canSubmit: eligible && !invalidAmount && !partialSubscription,
  }
}

export function getVerifiedSettlement(order: PaymentOrder) {
  const settlement = order.settlement
  if (order.payment_type !== 'gelv' || !hasOrderPayment(order) || settlement?.verified !== true) return null
  const expectedRate = settlement.channel === 'wechat_virtual' ? 100 : settlement.channel === 'apple_iap' ? 1200 : null
  return expectedRate !== null && settlement.fee_rate_bps === expectedRate ? settlement : null
}

function parseDetail(detail: string | null): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(detail || '')
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  } catch { return {} }
}

function amount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

function cash(value: number, order: PaymentOrder): string {
  return currencySymbol(order.currency || order.retail_quote?.currency) + value.toFixed(2) + (order.currency || order.retail_quote?.currency ? ' ' + (order.currency || order.retail_quote?.currency) : '')
}

const eventLabels: Record<string, string> = {
  ORDER_CREATED: 'payment.admin.detail.events.created', ORDER_PAID: 'payment.admin.detail.events.paid', RECHARGE_SUCCESS: 'payment.admin.detail.events.credited',
  AFFILIATE_REBATE_APPLIED: 'payment.admin.detail.events.rebate', AFFILIATE_REBATE_SKIPPED: 'payment.admin.detail.events.rebateSkipped',
  AFFILIATE_REBATE_FAILED: 'payment.admin.detail.events.rebateFailed', ORDER_RECOVERED: 'payment.admin.detail.events.recovered',
  ORDER_CANCELLED: 'payment.admin.detail.events.cancelled', ORDER_EXPIRED: 'payment.admin.detail.events.expired',
  RECHARGE_RETRY: 'payment.admin.detail.events.retry', FULFILLMENT_FAILED: 'payment.admin.detail.events.failed',
  SUBSCRIPTION_ASSIGNED: 'payment.admin.detail.events.subscriptionAssigned',
  SUBSCRIPTION_RESTART_REVIEW: 'payment.admin.restartReview',
  REFUND_REQUESTED: 'payment.admin.detail.events.refundRequested', REFUND_PENDING: 'payment.admin.detail.events.refundPending',
  REFUND_QUERY_PENDING: 'payment.admin.detail.events.refundPending', REFUND_SUCCESS: 'payment.admin.detail.events.refunded', REFUND_FAILED: 'payment.admin.detail.events.refundFailed',
  GELV_CHANNEL_REVIEW_REQUIRED: 'payment.admin.detail.events.channelReview', GELV_REFUND_REVIEW_REQUIRED: 'payment.admin.detail.events.refundReview',
  PAYMENT_UPSTREAM_UNCONFIRMED: 'payment.admin.detail.events.unconfirmed',
}

export function summarizeOrderAuditLog(log: OrderAuditLog, order: PaymentOrder | null) {
  const titleKey = eventLabels[log.action] || 'payment.admin.detail.events.other'
  const data = parseDetail(log.detail)
  let summaryKey = ''
  const params: Record<string, string> = {}
  if (!order) return { titleKey, summaryKey, params }

  if (log.action === 'ORDER_CREATED') {
    const paid = amount(data.payAmount)
    const credit = amount(data.creditedAmount)
    // Creation records the frozen quote. Never present it as settled credit.
    if (paid !== undefined) {
      summaryKey = 'payment.admin.detail.createdPayment'
      params.paid = cash(paid, order)
    }
    if (credit !== undefined && paid !== undefined && order.order_type === 'balance' && !(order.payment_type === 'gelv' && hasOrderPayment(order))) {
      summaryKey = 'payment.admin.detail.createdEstimate'
      params.credit = '$' + formatDisplayAmount(credit, 2)
    }
  } else if (log.action === 'ORDER_PAID') {
    const paid = amount(data.paidAmount) ?? (hasOrderPayment(order) ? amount(order.pay_amount) : undefined)
    if (paid !== undefined) {
      summaryKey = 'payment.admin.detail.paidSummary'
      params.paid = cash(paid, order)
    }
  } else if (log.action === 'RECHARGE_SUCCESS' && order.order_type === 'balance') {
    // Only a final fulfillment event (or its paid order) supplies actual credit.
    const credit = amount(data.creditedAmount) ?? (hasOrderCredit(order) ? amount(order.amount) : undefined)
    if (credit !== undefined) {
      summaryKey = 'payment.admin.detail.creditSummary'
      params.credit = '$' + formatDisplayAmount(credit, 2)
    }
  } else if (log.action === 'AFFILIATE_REBATE_APPLIED') {
    const rebate = amount(data.rebateAmount)
    const base = amount(data.baseAmount)
    if (rebate !== undefined && base !== undefined) {
      summaryKey = 'payment.admin.detail.rebateSummary'
      params.rebate = '$' + rebate.toFixed(2)
      params.base = '$' + base.toFixed(2)
    }
  }
  return { titleKey, summaryKey, params }
}

export function formatAuditDetail(detail: string | null): string {
  try { return JSON.stringify(JSON.parse(detail || ''), null, 2) }
  catch { return detail || '' }
}
