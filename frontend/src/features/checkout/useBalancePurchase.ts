import { ref, shallowRef } from 'vue'
import { paymentAPI } from '@/api/payment'
import {
  clearBalancePurchase, newBalancePurchase, readBalancePurchase, saveBalancePurchase, type PendingBalancePurchase,
} from '@/components/payment/balanceSubscriptionPurchase'
import type { SubscriptionPlan } from '@/types/payment'

const changedTerms = ['PLAN_PRICE_CHANGED', 'PLAN_NOT_AVAILABLE', 'GROUP_NOT_FOUND']
const rejected = [...changedTerms, 'INSUFFICIENT_BALANCE', 'PAYMENT_DISABLED', 'USER_INACTIVE', 'INVALID_INPUT', 'PURCHASE_NONCE_CONFLICT']

export function useBalancePurchase() {
  const pending = shallowRef<PendingBalancePurchase | null>(null)
  const buying = ref(false)

  function restore(userId: number) {
    pending.value = readBalancePurchase(userId)
    return pending.value?.plan
  }

  function reset() {
    pending.value = null
    buying.value = false
  }

  // A late confirmation can retire its own retry record, never a newer purchase.
  function forget(request: PendingBalancePurchase) {
    if (readBalancePurchase(request.userId)?.request.purchase_nonce === request.request.purchase_nonce) {
      clearBalancePurchase(request.userId)
    }
    if (pending.value === request) pending.value = null
  }

  async function buy(plan: SubscriptionPlan, userId: number, signal: AbortSignal) {
    if (buying.value || signal.aborted || !userId) return
    buying.value = true
    try {
      const purchase = pending.value ?? newBalancePurchase(userId, plan)
      if (purchase.userId !== userId || purchase.request.expected_user_id !== userId) return
      if (!saveBalancePurchase(purchase)) return 'storageUnavailable'
      pending.value = purchase
      try {
        const { data } = await paymentAPI.buySubscriptionWithBalance(purchase.request)
        if (data.status !== 'COMPLETED' || data.site_credit_amount !== purchase.request.expected_price || !(data.order_id > 0)) return 'pending'
        forget(purchase)
        return data.renewed ? 'renewed' : 'success'
      } catch (err) {
        const reason = (err as { reason?: string } | null)?.reason ?? ''
        // Timeouts and unknown outcomes must keep the frozen nonce for an explicit retry.
        if (signal.aborted || !rejected.includes(reason)) return 'pending'
        forget(purchase)
        if (changedTerms.includes(reason)) return 'changed'
        return reason === 'INSUFFICIENT_BALANCE' ? 'insufficient' : 'error'
      }
    } catch {
      return 'storageUnavailable'
    } finally {
      if (!signal.aborted) buying.value = false
    }
  }

  return { pending, buying, restore, reset, buy }
}
