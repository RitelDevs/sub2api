<template>
  <CheckoutShell>
    <template #back>
      <button type="button" class="btn btn-secondary" @click="router.push('/purchase')"><Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ t('payment.result.backToRecharge') }}</button>
    </template>
    <section class="card card-body result">
      <PaymentState v-if="loading" kind="waiting" as="h1" :title="t('payment.result.title')" />
      <template v-else>
        <PaymentState class="result-state" as="h1" aria-live="polite" :kind="stateKind" :title="statusTitle" :hint="statusHint" />
        <OrderReceipt v-if="order" :order="order" :currency="currency" :quote="resultRetailQuote" />
        <details v-else-if="returnInfo" class="break-words">
          <summary class="font-semibold">{{ copy('orderDetails') }}</summary>
          <p>{{ t('payment.orders.orderNo') }} {{ returnInfo.outTradeNo }}</p>
          <p v-if="returnInfo.type">{{ t(paymentMethodI18nKey(returnInfo.type), normalizePaymentMethodForDisplay(returnInfo.type)) }}</p>
          <p v-if="returnInfo.money">{{ copy('original') }} {{ formatPaymentAmount(Number(returnInfo.money) || 0, currency) }}</p>
        </details>
        <PaymentAccountUpdate v-if="completed" :user-id="fullOrder?.user_id" :subscription="fullOrder?.order_type === 'subscription'" />
        <SquarespaceReceiptClaim v-if="claimableOwnedOrder && destination?.kind !== 'instructions'" :order-id="claimableOwnedOrder.id" :account-email="authStore.user?.email" @updated="onClaimUpdated" @refresh="refreshOwnedOrder" />
        <div class="grid gap-2">
          <button v-if="!order && canLookup" type="button" class="btn btn-primary btn-lg" @click="loadResult">{{ t('common.retry') }}</button>
          <button v-else-if="needsRefresh && paused" type="button" class="btn btn-primary btn-lg" @click="retryStatus">{{ t('paymentRetail.claim.refreshStatus') }}</button>
          <RouterLink v-else-if="showSubscriptions" class="btn btn-primary btn-lg" to="/subscriptions">{{ copy('openSubscriptions') }}</RouterLink>
          <RouterLink v-else-if="showSupport && fullOrder" class="btn btn-primary btn-lg" :to="{ path: '/support-tickets', query: { order_id: String(fullOrder.id) } }">{{ copy('billing.support') }}</RouterLink>
          <button v-else-if="destination && destination.kind !== 'instructions'" type="button" data-test="continue-payment" class="btn btn-primary btn-lg" @click="continuePayment">{{ copy('continuePayment') }}</button>
          <button type="button" class="btn btn-lg" :class="secondaryOrders ? 'btn-secondary' : 'btn-primary'" @click="router.push('/orders')">{{ t('payment.result.viewOrders') }}</button>
          <RouterLink v-if="lottery.enabled && completed && fullOrder?.order_type === 'balance'" to="/lottery" class="btn btn-secondary btn-lg">{{ t('lottery.goLottery') }}</RouterLink>
        </div>
      </template>
    </section>
    <SquarespaceCheckoutInstructions v-if="!loading && destination?.kind === 'instructions'" :order-id="destination.order.id" :account-email="authStore.user?.email"
      :order-number="destination.order.out_trade_no" :payment-claim-mode="destination.order.payment_claim_mode" :pay-url="destination.url"
      :quote="destination.quote" @updated="onClaimUpdated" @refresh="refreshOwnedOrder" />
  </CheckoutShell>
</template>

<script setup lang="ts">
import OrderReceipt from './purchases/OrderReceipt.vue'
import { usePurchaseCopy } from './purchases/messages'
import { isReceiptOrder, needsReview } from './purchases/orders'
import { paymentDestination } from './purchases/continuePayment'
import { useMerchantTestPaymentAccess } from '@/composables/useMerchantTestPaymentAccess'
import SquarespaceCheckoutInstructions from '@/components/payment/SquarespaceCheckoutInstructions.vue'
import { useAppStore } from '@/stores/app'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import PaymentAccountUpdate from '@/components/payment/PaymentAccountUpdate.vue'
import CheckoutShell from '@/components/payment/CheckoutShell.vue'
import PaymentState from '@/components/payment/PaymentState.vue'
import Icon from '@/components/icons/Icon.vue'
import { isGelvPaymentType, onPaymentPageReturn, paymentPollInterval } from '@/components/payment/paymentPolling'
import { ref, computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { hasOrderPayment } from '@/components/payment/orderPaymentState'
import SquarespaceReceiptClaim from '@/components/payment/SquarespaceReceiptClaim.vue'
import {
  PAYMENT_RECOVERY_STORAGE_KEY,
  clearPaymentRecoverySnapshot,
  readPaymentRecoverySnapshot,
} from '@/components/payment/paymentFlow'
import { usePaymentStore } from '@/stores/payment'
import { useAuthStore } from '@/stores/auth'
import { useLotteryStore } from '@/stores/lottery'
import { paymentAPI } from '@/api/payment'
import type { PublicOrderVerifyResult } from '@/api/payment'
import type { PaymentOrder, RetailQuote } from '@/types/payment'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import { normalizePaymentMethodForDisplay, paymentMethodI18nKey } from './paymentUx'

const { t } = useI18n()
const copy = usePurchaseCopy()
const app = useAppStore()
const { merchantTestPaymentAccess } = useMerchantTestPaymentAccess()
const paymentEnabled = computed(() => app.cachedPublicSettings?.payment_enabled === true || merchantTestPaymentAccess.value)
const route = useRoute()
const router = useRouter()
const paymentStore = usePaymentStore()
const authStore = useAuthStore()
const lottery = useLotteryStore()

type ResolvedOrder = PaymentOrder | PublicOrderVerifyResult

const order = ref<ResolvedOrder | null>(null)
const loading = ref(true)
const authenticatedOrderLoaded = ref(false)
const currency = ref('CNY')
const recoveryRetailQuote = ref<RetailQuote | null>(null)
const resultRetailQuote = computed(() => order.value?.retail_quote || recoveryRetailQuote.value)
const fullOrder = computed(() => hasOrderId(order.value) ? order.value : null)
const ownedOrder = computed(() => {
  const candidate = fullOrder.value
  return authenticatedOrderLoaded.value && candidate?.user_id && candidate.user_id === authStore.user?.id ? candidate : null
})
const claimableOwnedOrder = computed(() => {
  const candidate = ownedOrder.value
  return candidate && !needsReview(candidate) && isReceiptOrder(candidate) && ['PENDING', 'EXPIRED'].includes(candidate.status) ? candidate : null
})
const destination = computed(() => paymentEnabled.value && ownedOrder.value ? paymentDestination(ownedOrder.value) : null)
function continuePayment() {
  // Recheck expiry, review holds and the saved order after a long idle tab.
  const target = paymentEnabled.value && ownedOrder.value && paymentDestination(ownedOrder.value)
  if (!target) return retryStatus()
  if (target.kind === 'route') return router.push(target.to)
  if (target.kind === 'hosted') window.open(target.url, '_blank', 'noopener,noreferrer')
}
const isRetailOrder = computed(() => !!resultRetailQuote.value || order.value?.payment_type === 'squarespace'
  || !!(order.value && 'retail_pricing' in order.value && order.value.retail_pricing))

interface ReturnInfo {
  outTradeNo: string
  money?: string
  type?: string
}
const returnInfo = ref<ReturnInfo | null>(null)

const SUCCESS_STATUSES = new Set(['COMPLETED', 'PAID', 'RECHARGING'])
const PENDING_STATUSES = new Set(['PENDING', 'CREATED', 'WAITING', 'PROCESSING'])
const STATUS_REFRESH_INTERVAL_MS = 2000
const STATUS_REFRESH_MAX_ATTEMPTS = 15

let statusRefreshTimer: ReturnType<typeof setTimeout> | null = null
let unmounted = false
let statusRefreshInFlight = false
let pendingStatusRefresh: (() => Promise<ResolvedOrder | null>) | null = null
let removePageReturnListener = () => {}
const waitsForCompletion = computed(() => isRetailOrder.value || isGelvPaymentType(order.value?.payment_type))
const refreshAttempts = ref(0)

const isSuccess = computed(() => isSuccessStatus(order.value?.status))

const isPending = computed(() => isPendingStatus(order.value?.status))
const fulfilling = computed(() => ['PAID', 'RECHARGING'].includes(normalizeOrderStatus(order.value?.status)))
const needsRefresh = computed(() => isPending.value || fulfilling.value)
const paused = computed(() => !waitsForCompletion.value && refreshAttempts.value >= STATUS_REFRESH_MAX_ATTEMPTS)
const completed = computed(() => normalizeOrderStatus(order.value?.status) === 'COMPLETED')
const reviewing = computed(() => !!order.value && !completed.value && (
  (fullOrder.value && needsReview(fullOrder.value)) ||
  ('refund_reconciliation_pending' in order.value && order.value.refund_reconciliation_pending === true)
))
const paidFailure = computed(() => fullOrder.value?.status === 'FAILED' && hasOrderPayment(fullOrder.value))
const showSupport = computed(() => fullOrder.value && authStore.user?.role === 'user'
  && fullOrder.value.user_id === authStore.user.id && resolveFeatureFlag(app.cachedPublicSettings, FeatureFlags.supportTickets)
  && (reviewing.value || ['FAILED', 'REFUND_FAILED', 'CANCELLED', 'EXPIRED'].includes(fullOrder.value.status))
  && !claimableOwnedOrder.value)
const showSubscriptions = computed(() => completed.value && fullOrder.value?.order_type === 'subscription'
  && !authStore.isSimpleMode && resolveFeatureFlag(app.cachedPublicSettings, FeatureFlags.subscription))
const secondaryOrders = computed(() => (!order.value && canLookup.value) || (needsRefresh.value && paused.value)
  || showSupport.value || showSubscriptions.value || destination.value || claimableOwnedOrder.value)
const stateKind = computed(() => {
  if (!order.value || reviewing.value || order.value.status === 'EXPIRED') return 'expired'
  if (needsRefresh.value) return 'waiting'
  if (isSuccess.value || ['REFUNDED', 'PARTIALLY_REFUNDED'].includes(order.value.status)) return 'success'
  return order.value.status.startsWith('REFUND_') && order.value.status !== 'REFUND_FAILED' ? 'expired' : 'failed'
})
const statusHint = computed(() => {
  if (!order.value) return copy(canLookup.value ? 'lookupHint' : 'missingHint')
  if (fullOrder.value?.coupon?.review_required) return t('coupon.reviewRequired')
  if (reviewing.value) return isGelvPaymentType(order.value.payment_type) ? t('gelv.alipayHoldHint') : copy('reviewHint')
  if (paidFailure.value) return copy('paidHint')
  if (order.value.status === 'FAILED') return copy('failedHint')
  if (order.value.status === 'REFUND_FAILED') return copy('refundHint')
  if (order.value.status === 'CANCELLED' && order.value.payment_type === 'squarespace') return t('paymentRetail.claim.cancelledManual')
  if (claimableOwnedOrder.value?.status === 'EXPIRED') return t('paymentRetail.claim.paidOnHint')
  if (['EXPIRED', 'CANCELLED'].includes(order.value.status)) return copy('closedHint')
  if (needsRefresh.value && paused.value) return t('billing.checkAgain')
  if (fulfilling.value) return t(isRetailOrder.value ? 'paymentRetail.creditProcessing' : 'billing.fulfilling')
  if (isPending.value && destination.value) return copy('resumeHint')
  if (claimableOwnedOrder.value) return t('paymentRetail.claim.hint')
  if (order.value.status === 'PENDING' && ownedOrder.value && paymentEnabled.value && !hasOrderPayment(ownedOrder.value)) return copy('pendingHint')
  return isPending.value ? t('payment.result.processingHint') : ''
})

// Qufu's orderNo is a lookup reference only. Status and amounts come from the stored order.
const gatewayReturn = computed(() => {
  const qufuOrderNo = readRouteQueryString('orderNo').trim()
  const outTradeNo = readRouteQueryString('out_trade_no') || qufuOrderNo
  const hasContext = !!qufuOrderNo || !!readRouteQueryString('trade_status').trim()
  return { outTradeNo, hasContext, qufu: !!qufuOrderNo }
})
const canLookup = computed(() => !!(readRouteQueryString('order_id') || readRouteQueryString('resume_token')
  || (gatewayReturn.value.outTradeNo && gatewayReturn.value.hasContext)))
const statusTitle = computed(() => {
  if (!order.value && canLookup.value) return t('billing.orderUnavailable')
  if (!order.value && !readRouteQueryString('trade_status')) return copy('missingOrder')
  if (reviewing.value) return copy('review')
  if (paidFailure.value) return copy('paidFailure')
  if (order.value && !isSuccess.value && !isPending.value && order.value.status !== 'FAILED') {
    return t(`payment.status.${normalizeOrderStatus(order.value.status).toLowerCase()}`, order.value.status)
  }
  if (ownedOrder.value?.status === 'PENDING' && !hasOrderPayment(ownedOrder.value)) return t('payment.status.pending')
  if (isSuccess.value) {
    const subscribed = hasOrderId(order.value) && order.value.order_type === 'subscription' && !fulfilling.value
    return t(subscribed ? 'payment.result.subscriptionSuccess' : 'payment.result.success')
  }
  if (isPending.value) {
    return t('payment.result.processing')
  }
  return t('payment.result.failed')
})

function setResolvedOrder(nextOrder: ResolvedOrder | null): void {
  if (unmounted) return
  order.value = nextOrder
  if (nextOrder && 'currency' in nextOrder && nextOrder.currency) {
    currency.value = normalizePaymentCurrency(nextOrder.currency)
  }
}

function onClaimUpdated(nextOrder: PaymentOrder) {
  if (!hasOrderId(order.value) || nextOrder.id !== order.value.id) return
  setResolvedOrder(nextOrder)
  clearRecoverySnapshotForTerminalStatus(nextOrder.status)
  if (isPendingStatus(nextOrder.status)) scheduleStatusRefresh(() => paymentStore.pollOrderStatus(nextOrder.id))
}

async function refreshOwnedOrder() {
  if (unmounted || statusRefreshInFlight || !hasOrderId(order.value)) return
  clearStatusRefreshTimer()
  statusRefreshInFlight = true
  try {
    const nextOrder = await paymentStore.pollOrderStatus(order.value.id)
    if (!unmounted && nextOrder) onClaimUpdated(nextOrder)
  } catch { /* Keep the current authoritative result and allow another read. */ }
  finally {
    statusRefreshInFlight = false
    scheduleStatusRefresh(pendingStatusRefresh)
  }
}

function hasOrderId(nextOrder: ResolvedOrder | null): nextOrder is PaymentOrder {
  return !!nextOrder && 'id' in nextOrder && typeof nextOrder.id === 'number'
}

function normalizeOrderStatus(status: string | null | undefined): string {
  return String(status || '').trim().toUpperCase()
}

function isSuccessStatus(status: string | null | undefined): boolean {
  return waitsForCompletion.value ? normalizeOrderStatus(status) === 'COMPLETED' : SUCCESS_STATUSES.has(normalizeOrderStatus(status))
}

function isPendingStatus(status: string | null | undefined): boolean {
  const normalized = normalizeOrderStatus(status)
  return PENDING_STATUSES.has(normalized) || (waitsForCompletion.value && ['PAID', 'RECHARGING'].includes(normalized))
}

function readRouteQueryString(key: string): string {
  const value = route.query[key]
  if (Array.isArray(value)) {
    return typeof value[0] === 'string' ? value[0] : ''
  }
  return typeof value === 'string' ? value : ''
}

function restoreRecoverySnapshot(context: {
  resumeToken: string
  routeOrderId: number
  routeOutTradeNo: string
}) {
  if (typeof window === 'undefined') {
    return null
  }

  let rawSnapshot: string | null
  try { rawSnapshot = window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY) } catch { return null }
  if (!rawSnapshot) {
    return null
  }

  if (context.resumeToken) {
    return readPaymentRecoverySnapshot(rawSnapshot, {
      resumeToken: context.resumeToken,
    })
  }

  if (!context.routeOrderId && !context.routeOutTradeNo) {
    return null
  }

  const restored = readPaymentRecoverySnapshot(rawSnapshot)
  if (!restored) {
    return null
  }

  if (context.routeOrderId > 0 && restored.orderId !== context.routeOrderId) {
    return null
  }

  if (context.routeOutTradeNo && restored.outTradeNo !== context.routeOutTradeNo) {
    return null
  }

  return restored
}

async function resolveOrderFromResumeToken(resumeToken: string): Promise<ResolvedOrder | null> {
  try {
    const result = await paymentAPI.resolveOrderPublicByResumeToken(resumeToken)
    return result.data
  } catch (_err: unknown) {
    return null
  }
}

async function resolveOrderFromOutTradeNo(outTradeNo: string): Promise<ResolvedOrder | null> {
  try {
    const result = await paymentAPI.verifyOrder(outTradeNo)
    return result.data
  } catch (_err: unknown) {
    try {
      const result = await paymentAPI.verifyOrderPublic(outTradeNo)
      return result.data
    } catch (_innerErr: unknown) {
      return null
    }
  }
}

function clearStatusRefreshTimer(): void {
  if (statusRefreshTimer !== null) {
    clearTimeout(statusRefreshTimer)
    statusRefreshTimer = null
  }
}

function clearRecoverySnapshot(): void {
  if (typeof window === 'undefined') return
  let saved
  try { saved = readPaymentRecoverySnapshot(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)) } catch { return }
  if (saved) {
    const matchesToken = saved.resumeToken && saved.resumeToken === readRouteQueryString('resume_token')
    const matchesOrder = hasOrderId(order.value)
      ? saved.orderId === order.value.id
      : saved.outTradeNo && saved.outTradeNo === order.value?.out_trade_no
    if (!matchesToken && !matchesOrder) return
  }
  try { clearPaymentRecoverySnapshot(window.localStorage, PAYMENT_RECOVERY_STORAGE_KEY) } catch { /* Storage is optional. */ }
}

function clearRecoverySnapshotForTerminalStatus(status: string | null | undefined): void {
  if (!status) return
  if (!isPendingStatus(status)) {
    clearRecoverySnapshot()
  }
}

function scheduleStatusRefresh(refreshOrder: (() => Promise<ResolvedOrder | null>) | null): void {
  pendingStatusRefresh = refreshOrder
  clearStatusRefreshTimer()
  if (unmounted || statusRefreshInFlight || !refreshOrder || !needsRefresh.value || paused.value) {
    return
  }
  statusRefreshTimer = setTimeout(() => {
    statusRefreshTimer = null
    void refreshStatus()
  }, paymentPollInterval(order.value?.payment_type, STATUS_REFRESH_INTERVAL_MS))
}

function retryStatus() {
  if (statusRefreshInFlight) return
  refreshAttempts.value = 0
  void refreshStatus()
}

async function refreshStatus(ownedOnly = false): Promise<void> {
  if (unmounted || loading.value || statusRefreshInFlight || !needsRefresh.value || !pendingStatusRefresh) return
  if (ownedOnly && !hasOrderId(order.value)) return
  clearStatusRefreshTimer()
  statusRefreshInFlight = true
  refreshAttempts.value += 1
  try {
    const refreshedOrder = ownedOnly && hasOrderId(order.value)
      ? await paymentStore.pollOrderStatus(order.value.id)
      : await pendingStatusRefresh()
    // A late read must neither revive an unmounted view nor replace a terminal result.
    if (unmounted || !needsRefresh.value) return
    if (refreshedOrder) {
      if (ownedOnly) authenticatedOrderLoaded.value = true
      setResolvedOrder(refreshedOrder)
      clearRecoverySnapshotForTerminalStatus(refreshedOrder.status)
    }
  } catch {
    // Keep the last persisted state and retry on the next tick.
  } finally {
    statusRefreshInFlight = false
    scheduleStatusRefresh(pendingStatusRefresh)
  }
}

onMounted(() => {
  removePageReturnListener = onPaymentPageReturn(() => {
    if (isGelvPaymentType(order.value?.payment_type)) void refreshStatus(true)
    else if (fulfilling.value) retryStatus()
  })
  void loadResult()
})

async function loadResult() {
  loading.value = true
  const resumeToken = readRouteQueryString('resume_token')
  const routeOrderId = Number(readRouteQueryString('order_id')) || 0
  const gateway = gatewayReturn.value
  let outTradeNo = gateway.outTradeNo
  let orderId = 0
  let resumeTokenLookupFailed = false

  const restored = restoreRecoverySnapshot({
    resumeToken,
    routeOrderId,
    routeOutTradeNo: outTradeNo,
  })
  if (restored?.orderId) {
    orderId = restored.orderId
  }
  recoveryRetailQuote.value = restored?.retailQuote || null
  if (restored?.currency) {
    currency.value = normalizePaymentCurrency(restored.currency)
  }
  if (!outTradeNo && restored?.outTradeNo) {
    outTradeNo = restored.outTradeNo
  }

  if (resumeToken) {
    const resolvedOrder = await resolveOrderFromResumeToken(resumeToken)
    if (unmounted) return
    if (resolvedOrder) {
      setResolvedOrder(resolvedOrder)
      if (!orderId) {
        orderId = hasOrderId(resolvedOrder) ? resolvedOrder.id : 0
      }
    } else if (routeOrderId > 0) {
      resumeTokenLookupFailed = true
      orderId = routeOrderId
    } else {
      resumeTokenLookupFailed = true
    }
  } else if (routeOrderId > 0) {
    orderId = routeOrderId
  }

  const shouldUsePublicOutTradeNo = outTradeNo !== '' && (gateway.hasContext || routeOrderId > 0 || orderId > 0)

  if (!order.value && orderId && (!resumeToken || routeOrderId > 0)) {
    try {
      const ownedOrder = await paymentStore.pollOrderStatus(orderId)
      if (unmounted) return
      authenticatedOrderLoaded.value = !!ownedOrder
      setResolvedOrder(ownedOrder)
    } catch (_err: unknown) {
      // Order lookup failed, will try legacy fallback below when possible.
    }
  }

  if (!order.value && shouldUsePublicOutTradeNo && (!resumeToken || resumeTokenLookupFailed)) {
    const legacyOrder = await resolveOrderFromOutTradeNo(outTradeNo)
    if (unmounted) return
    if (legacyOrder) {
      setResolvedOrder(legacyOrder)
      if (!orderId) {
        orderId = hasOrderId(legacyOrder) ? legacyOrder.id : 0
      }
    }
  }

  if (!order.value && !orderId && outTradeNo && gateway.hasContext) {
    returnInfo.value = gateway.qufu ? { outTradeNo } : {
      outTradeNo,
      money: readRouteQueryString('money'),
      type: readRouteQueryString('type'),
    }
  }

  if (orderId > 0 && !authenticatedOrderLoaded.value && order.value?.payment_type === 'squarespace') {
    try {
      const ownedOrder = await paymentStore.pollOrderStatus(orderId)
      if (ownedOrder) { authenticatedOrderLoaded.value = true; setResolvedOrder(ownedOrder) }
    } catch { /* Public status remains visible when an authenticated read is unavailable. */ }
  }

  if (unmounted) return

  const refreshOrder = async (): Promise<ResolvedOrder | null> => {
    // Gelv freshness is supplied by the worker; never verify upstream on these ticks.
    if (isGelvPaymentType(order.value?.payment_type) && orderId > 0) {
      const ownedOrder = await paymentStore.pollOrderStatus(orderId)
      if (ownedOrder && !unmounted) authenticatedOrderLoaded.value = true
      return ownedOrder
    }
    if (authenticatedOrderLoaded.value && orderId > 0) {
      const ownedOrder = await paymentStore.pollOrderStatus(orderId)
      if (ownedOrder) return ownedOrder
    }
    if (resumeToken) {
      const resolvedOrder = await resolveOrderFromResumeToken(resumeToken)
      if (resolvedOrder) {
        return resolvedOrder
      }
    }

    if (orderId) {
      try {
        const ownedOrder = await paymentStore.pollOrderStatus(orderId)
        if (ownedOrder) authenticatedOrderLoaded.value = true
        return ownedOrder
      } catch (_err: unknown) {
        // Fall through to legacy public verification when order polling is unavailable.
      }
    }

    if (shouldUsePublicOutTradeNo) {
      return await resolveOrderFromOutTradeNo(outTradeNo)
    }

    return null
  }

  if (needsRefresh.value) {
    if (isSuccess.value) clearRecoverySnapshot()
    scheduleStatusRefresh(refreshOrder)
  } else if (order.value) {
    clearRecoverySnapshotForTerminalStatus(order.value.status)
  } else if (returnInfo.value) {
    clearRecoverySnapshot()
  }
  loading.value = false
}

onBeforeUnmount(() => {
  unmounted = true
  removePageReturnListener()
  clearStatusRefreshTimer()
})
</script>

<style scoped>
.result { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; overflow-wrap: anywhere; }
.result .btn { white-space: normal; }
.result-state { padding-block: 6px; }
@media (max-width: 639px) { .result { padding: 20px; } }
</style>
