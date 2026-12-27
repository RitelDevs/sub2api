import type { PaymentOrder } from '@/types/payment'

// Dates preserve paid orders whose fulfillment subsequently failed. Statuses cover old
// admin responses that omitted the timestamps; amounts never establish payment or platform.
type PaymentEvidence = { status: string; paid_at?: string; completed_at?: string; paid?: boolean }

export function hasOrderPayment(order: PaymentEvidence): boolean {
  return !!(order.paid_at || order.completed_at || order.paid) || [
    'PAID', 'RECHARGING', 'COMPLETED', 'REFUND_REQUESTED', 'REFUNDING',
    'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED', 'REFUND_FAILED',
  ].includes(order.status)
}

// Payment confirmation binds the final amount before fulfillment credits the balance.
export function hasOrderCredit(order: PaymentOrder): boolean {
  return !!order.completed_at || [
    'COMPLETED', 'REFUND_REQUESTED', 'REFUNDING', 'REFUND_PENDING',
    'PARTIALLY_REFUNDED', 'REFUNDED', 'REFUND_FAILED',
  ].includes(order.status)
}

export function isPaidOrderOnHold(order: PaymentEvidence): boolean {
  return ['FAILED', 'CANCELLED', 'EXPIRED'].includes(order.status) && hasOrderPayment(order)
}

export function needsReview(order: PaymentOrder) {
  return Boolean(order.refund_reconciliation_pending || order.coupon?.review_required || order.payment_review_required || order.subscription_restart_review)
}

export function canCancelOrder(order: PaymentOrder) {
  return order.status === 'PENDING' && !hasOrderPayment(order) && !needsReview(order)
}

// Both acknowledged outcomes use HTTP 200. Unrecognized responses and transport
// errors require reconciliation against the original order.
export async function cancellationOutcome(request: Promise<{ data: { message?: string } }>) {
  try {
    const response = await request
    const message = response?.data?.message
    if (message === 'cancelled' || message === 'already_paid') return { message, error: null }
    return { message: 'unknown', error: null }
  } catch (error) {
    return { message: 'unknown', error }
  }
}
