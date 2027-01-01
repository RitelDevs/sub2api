<template>
  <CheckoutShell>
    <template #back>
      <button type="button" class="btn btn-secondary" @click="router.push('/purchase')"><Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ t('payment.result.backToRecharge') }}</button>
    </template>
    <section class="card card-body result">
      <PaymentState v-if="loading" kind="waiting" as="h1" :title="t('payment.result.title')" />
      <template v-else>
        <PaymentState class="result-state" as="h1" aria-live="polite" :kind="stateKind" :title="statusTitle" :hint="statusHint" />
        <p v-if="checking && order" class="text-center text-ink-muted">{{ t('payment.orders.orderNo') }} {{ order.out_trade_no || `#${fullOrder?.id}` }}</p>
        <OrderReceipt v-else-if="order" :order="order" :currency="currency" :quote="resultRetailQuote" />
        <details v-else-if="returnInfo" class="break-words">
          <summary class="font-semibold">{{ copy('orderDetails') }}</summary>
          <p>{{ t('payment.orders.orderNo') }} {{ returnInfo.outTradeNo }}</p>
          <p v-if="returnInfo.type">{{ t(paymentMethodI18nKey(returnInfo.type), normalizePaymentMethodForDisplay(returnInfo.type)) }}</p>
          <p v-if="returnInfo.money">{{ copy('original') }} {{ formatPaymentAmount(Number(returnInfo.money) || 0, currency) }}</p>
        </details>
        <PaymentAccountUpdate v-if="completed" :user-id="fullOrder?.user_id" :subscription="fullOrder?.order_type === 'subscription'" />
        <SquarespaceReceiptClaim v-if="claimableOwnedOrder && destination?.kind !== 'instructions'" :order-id="claimableOwnedOrder.id" :account-email="authStore.user?.email" @updated="onClaimUpdated" @refresh="refreshOwnedOrder" />
        <div class="grid gap-2">
          <button v-if="!order && canLookup" type="button" class="btn btn-primary btn-lg" @click="needsRefresh ? retryStatus() : loadResult()">{{ t('common.retry') }}</button>
          <button v-else-if="needsRefresh && paused" type="button" class="btn btn-primary btn-lg" @click="retryStatus">{{ t('paymentRetail.claim.refreshStatus') }}</button>
          <RouterLink v-else-if="showSubscriptions" class="btn btn-primary btn-lg" to="/subscriptions">{{ copy('openSubscriptions') }}</RouterLink>
          <button v-else-if="destination && destination.kind !== 'instructions'" type="button" data-test="continue-payment" class="btn btn-primary btn-lg" :disabled="reopening" @click="continuePayment">{{ copy('continuePayment') }}</button>
          <RouterLink v-if="showSupport && fullOrder" class="btn btn-lg" :class="needsRefresh && paused ? 'btn-secondary' : 'btn-primary'" :to="{ path: '/support-tickets', query: { order_id: String(fullOrder.id) } }">{{ copy('billing.support') }}</RouterLink>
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
import { isReceiptOrder } from './purchases/orders'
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
import { hasOrderPayment, isPaidOrderOnHold, needsReview } from '@/components/payment/orderPaymentState'
import SquarespaceReceiptClaim from '@/components/payment/SquarespaceReceiptClaim.vue'
import {
  PAYMENT_RECOVERY_STORAGE_KEY,
  clearPaymentRecoverySnapshot,
  markPaymentConfirmation,
  paymentStorage,
  readStoredPayment,
  type PaymentRecoverySnapshot,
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
type Lookup = { order: ResolvedOrder | null; owned: boolean }

const order = ref<ResolvedOrder | null>(null)
const loading = ref(true)
const authenticatedOrderLoaded = ref(false)
const lookupPending = ref(false)
const reopening = ref(false)
const confirmation = ref<PaymentRecoverySnapshot['confirmation']>()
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
  return candidate && !confirmation.value && !hasOrderPayment(candidate) && !needsReview(candidate)
    && isReceiptOrder(candidate) && ['PENDING', 'EXPIRED'].includes(candidate.status) ? candidate : null
})
const destination = computed(() => paymentEnabled.value && ownedOrder.value && !confirmation.value
  ? paymentDestination(ownedOrder.value) : null)
async function continuePayment() {
  if (reopening.value || !destination.value || !ownedOrder.value) return
  reopening.value = true
  try {
    const fresh = await refreshStatus('reopen')
    if (unmounted || !fresh || !ownedOrder.value || !paymentEnabled.value || confirmation.value) return
    const target = paymentDestination(ownedOrder.value)
    if (target?.kind === 'route') return router.push(target.to)
    if (target?.kind === 'hosted') window.open(target.url, '_blank', 'noopener,noreferrer')
  } finally {
    reopening.value = false
  }
}
const isRetailOrder = computed(() => !!resultRetailQuote.value || order.value?.payment_type === 'squarespace'
  || !!(order.value && 'retail_pricing' in order.value && order.value.retail_pricing))

interface ReturnInfo {
  outTradeNo: string
  money?: string
  type?: string
}
const returnInfo = ref<ReturnInfo | null>(null)

const PENDING_STATUSES = new Set(['PENDING', 'CREATED', 'WAITING', 'PROCESSING', 'PAID', 'RECHARGING'])
const STATUS_REFRESH_INTERVAL_MS = 2000
const STATUS_REFRESH_MAX_ATTEMPTS = 15

let statusRefreshTimer: ReturnType<typeof setTimeout> | null = null
let unmounted = false
let activeRead: symbol | null = null
let pendingStatusRefresh: (() => Promise<Lookup>) | null = null
let removePageReturnListener = () => {}
const refreshAttempts = ref(0)

const status = computed(() => normalizeOrderStatus(order.value?.status))
const completed = computed(() => status.value === 'COMPLETED')
const isPending = computed(() => PENDING_STATUSES.has(status.value))
const fulfilling = computed(() => isPending.value && !!order.value && hasOrderPayment(order.value))
const paidHold = computed(() => !!order.value && isPaidOrderOnHold(order.value))
// A snapshot can block another payment, but only the server can establish payment or fulfillment.
const checking = computed(() => !!confirmation.value && !!order.value && !hasOrderPayment(order.value)
  && (isPending.value || confirmation.value === 'paid'))
const needsRefresh = computed(() => lookupPending.value || isPending.value || paidHold.value || checking.value)
const waitsForCompletion = computed(() => fulfilling.value || isRetailOrder.value || isGelvPaymentType(order.value?.payment_type))
const paused = computed(() => !waitsForCompletion.value && refreshAttempts.value >= STATUS_REFRESH_MAX_ATTEMPTS)
const reviewing = computed(() => !!order.value && (!completed.value || order.value.payment_type === 'dfy_checkout') && (
  (fullOrder.value && needsReview(fullOrder.value)) ||
  ('refund_reconciliation_pending' in order.value && order.value.refund_reconciliation_pending === true)
))
const paidFailure = computed(() => fullOrder.value?.status === 'FAILED' && paidHold.value && !reviewing.value)
const showSupport = computed(() => fullOrder.value && authStore.user?.role === 'user'
  && fullOrder.value.user_id === authStore.user.id && resolveFeatureFlag(app.cachedPublicSettings, FeatureFlags.supportTickets)
  && (reviewing.value || ['FAILED', 'REFUND_FAILED', 'CANCELLED', 'EXPIRED'].includes(fullOrder.value.status))
  && !claimableOwnedOrder.value)
const showSubscriptions = computed(() => completed.value && fullOrder.value?.order_type === 'subscription'
  && !authStore.isSimpleMode && resolveFeatureFlag(app.cachedPublicSettings, FeatureFlags.subscription))
const secondaryOrders = computed(() => (!order.value && canLookup.value) || (needsRefresh.value && paused.value)
  || showSupport.value || showSubscriptions.value || destination.value || claimableOwnedOrder.value)
const stateKind = computed(() => {
  if (paidHold.value || checking.value || lookupPending.value) return 'waiting'
  if (!order.value || reviewing.value || order.value.status === 'EXPIRED') return 'expired'
  if (needsRefresh.value) return 'waiting'
  if (completed.value || ['REFUNDED', 'PARTIALLY_REFUNDED'].includes(order.value.status)) return 'success'
  return order.value.status.startsWith('REFUND_') && order.value.status !== 'REFUND_FAILED' ? 'expired' : 'failed'
})
const statusHint = computed(() => {
  if (!order.value) return copy(canLookup.value ? 'lookupHint' : 'missingHint')
  if (paidFailure.value) return copy('paidHint')
  if (paidHold.value) return t('payment.result.paidReview')
  if (fullOrder.value?.coupon?.review_required) return t('coupon.reviewRequired')
  if (reviewing.value) return isGelvPaymentType(order.value.payment_type) ? t('gelv.alipayHoldHint') : copy('reviewHint')
  if (needsRefresh.value && paused.value) return t('billing.checkAgain')
  if (order.value.payment_type === 'dfy_checkout' && order.value.status === 'PENDING' && !fulfilling.value) return t('payment.dfy.pending')
  if (checking.value) return t('payment.result.processingHint')
  if (order.value.status === 'FAILED') return copy('failedHint')
  if (order.value.status === 'REFUND_FAILED') return copy('refundHint')
  if (order.value.status === 'CANCELLED' && order.value.payment_type === 'squarespace') return t('paymentRetail.claim.cancelledManual')
  if (claimableOwnedOrder.value?.status === 'EXPIRED') return t('paymentRetail.claim.paidOnHint')
  if (['EXPIRED', 'CANCELLED'].includes(order.value.status)) return copy('closedHint')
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
  if (paidFailure.value) return copy('paidFailure')
  if (reviewing.value || paidHold.value) return copy('review')
  if (checking.value) return t('payment.result.processing')
  if (order.value && !completed.value && !isPending.value && order.value.status !== 'FAILED') {
    return t(`payment.status.${status.value.toLowerCase()}`, order.value.status)
  }
  if (ownedOrder.value?.status === 'PENDING' && !hasOrderPayment(ownedOrder.value)) return t('payment.status.pending')
  if (completed.value) {
    const subscribed = fullOrder.value?.order_type === 'subscription'
    return t(subscribed ? 'payment.result.subscriptionSuccess' : 'payment.result.success')
  }
  if (isPending.value) {
    return t('payment.result.processing')
  }
  return t('payment.result.failed')
})

function setResolvedOrder(nextOrder: ResolvedOrder, owned = false): boolean {
  if (unmounted || completed.value) return false
  const previous = order.value
  if (previous) {
    if (hasOrderId(previous) && hasOrderId(nextOrder) && previous.id !== nextOrder.id) return false
    if (previous.out_trade_no && nextOrder.out_trade_no && previous.out_trade_no !== nextOrder.out_trade_no) return false
    if (hasOrderPayment(previous) && !hasOrderPayment(nextOrder)) return false
  }
  const history = window.history.state
  if (hasOrderId(nextOrder) && history?.paymentCheckId === nextOrder.id
    && (history.paymentCheck === 'paid' || history.paymentCheck === 'checking') && !confirmation.value) {
    confirmation.value = history.paymentCheck
  }
  // Only grant checkout actions after the same read has passed all identity checks.
  authenticatedOrderLoaded.value = owned
  order.value = nextOrder
  lookupPending.value = false
  const saved = matchingRecovery(nextOrder)
  if (!previous && saved) {
    recoveryRetailQuote.value = saved.retailQuote || null
    if (saved.currency) currency.value = normalizePaymentCurrency(saved.currency)
  }
  if ('currency' in nextOrder && nextOrder.currency) {
    currency.value = normalizePaymentCurrency(nextOrder.currency)
  }
  if (confirmation.value !== 'paid' && saved?.confirmation) confirmation.value = saved.confirmation
  if (completed.value || (status.value === 'CANCELLED' && !paidHold.value && !checking.value && !reviewing.value)) {
    clearPaymentRecoverySnapshot(paymentStorage(), nextOrder)
  } else if (hasOrderPayment(nextOrder)) {
    const id = hasOrderId(nextOrder) ? nextOrder.id : saved?.orderId
    if (id) markPaymentConfirmation(paymentStorage(), id, 'paid')
  }
  return true
}

function onClaimUpdated(nextOrder: PaymentOrder) {
  if (!ownedOrder.value || !setResolvedOrder(nextOrder, true)) return
  activeRead = null
  if (status.value === 'PENDING' && !hasOrderPayment(nextOrder)) {
    confirmation.value = 'checking'
    markPaymentConfirmation(paymentStorage(), nextOrder.id, 'checking')
  }
  scheduleStatusRefresh()
}

function refreshOwnedOrder() {
  if (ownedOrder.value) void refreshStatus('owned')
}

async function readOwnedOrder(id: number): Promise<Lookup> {
  const result = await paymentStore.pollOrderStatus(id).catch(() => null)
  return { order: result?.id === id ? result : null, owned: true }
}

function hasOrderId(nextOrder: ResolvedOrder | null): nextOrder is PaymentOrder {
  return !!nextOrder && 'id' in nextOrder && typeof nextOrder.id === 'number'
}

function normalizeOrderStatus(status: string | null | undefined): string {
  return String(status || '').trim().toUpperCase()
}

function readRouteQueryString(key: string): string {
  const value = route.query[key]
  if (Array.isArray(value)) {
    return typeof value[0] === 'string' ? value[0] : ''
  }
  return typeof value === 'string' ? value : ''
}

function matchingRecovery(current: ResolvedOrder) {
  const saved = readStoredPayment()
  if (!saved) return null
  if (saved.outTradeNo && current.out_trade_no && saved.outTradeNo !== current.out_trade_no) return null
  if (hasOrderId(current)) return saved.orderId === current.id ? saved : null
  return saved.outTradeNo && saved.outTradeNo === current.out_trade_no ? saved : null
}

function restoreRecoverySnapshot(resumeToken: string, id: number, reference: string) {
  const saved = readStoredPayment()
  if (!saved) return null
  if (resumeToken) return saved.resumeToken === resumeToken ? saved : null
  if (!id && !reference) return null
  if (id && saved.orderId !== id) return null
  if (reference && saved.outTradeNo !== reference) return null
  return saved
}

function onRecoveryChanged(event: StorageEvent) {
  if (unmounted || event.key !== PAYMENT_RECOVERY_STORAGE_KEY || !order.value || completed.value) return
  const saved = matchingRecovery(order.value)
  if (!saved?.confirmation) return
  if (confirmation.value !== 'paid') confirmation.value = saved.confirmation
  retryStatus()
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

function scheduleStatusRefresh(): void {
  clearStatusRefreshTimer()
  if (unmounted || activeRead || !pendingStatusRefresh || !needsRefresh.value || paused.value) {
    return
  }
  statusRefreshTimer = setTimeout(() => {
    statusRefreshTimer = null
    void refreshStatus()
  }, paymentPollInterval(order.value?.payment_type, STATUS_REFRESH_INTERVAL_MS))
}

function retryStatus() {
  if (activeRead) return
  refreshAttempts.value = 0
  void refreshStatus()
}

async function refreshStatus(mode: 'auto' | 'owned' | 'reopen' = 'auto') {
  if (unmounted || loading.value || (activeRead && mode !== 'reopen') || completed.value) return false
  if (!needsRefresh.value && !(mode === 'owned' && claimableOwnedOrder.value)) return false
  if (!pendingStatusRefresh || (mode !== 'auto' && !fullOrder.value)) return false
  clearStatusRefreshTimer()
  const read = Symbol()
  activeRead = read
  refreshAttempts.value += 1
  try {
    const refreshed = mode !== 'auto' && fullOrder.value ? await readOwnedOrder(fullOrder.value.id) : await pendingStatusRefresh()
    if (unmounted || activeRead !== read) return false
    if (refreshed.order && setResolvedOrder(refreshed.order, refreshed.owned)) return true
    if (mode === 'reopen') app.showError(t('billing.orderUnavailable'))
    return false
  } finally {
    if (activeRead === read) {
      activeRead = null
      scheduleStatusRefresh()
    }
  }
}

onMounted(() => {
  window.addEventListener('storage', onRecoveryChanged)
  removePageReturnListener = onPaymentPageReturn(() => {
    if (isGelvPaymentType(order.value?.payment_type) || order.value?.payment_type === 'dfy_checkout') void refreshStatus('owned')
    else if (fulfilling.value || checking.value || paidHold.value || lookupPending.value) retryStatus()
  })
  void loadResult()
})

async function loadResult() {
  loading.value = true
  const resumeToken = readRouteQueryString('resume_token')
  const requestedId = Number(readRouteQueryString('order_id'))
  const routeOrderId = Number.isSafeInteger(requestedId) && requestedId > 0 ? requestedId : 0
  const gateway = gatewayReturn.value
  const restored = restoreRecoverySnapshot(resumeToken, routeOrderId, gateway.outTradeNo)
  const outTradeNo = gateway.outTradeNo || restored?.outTradeNo || ''
  let orderId = routeOrderId || restored?.orderId || 0
  // Never use a second, unbound query parameter to look up a different order.
  const paired = routeOrderId > 0 && restored?.orderId === routeOrderId && !!gateway.outTradeNo
    && restored.outTradeNo === gateway.outTradeNo
  async function readReturnOrder() {
    if (routeOrderId) {
      if (!paired || orderId !== routeOrderId || (order.value && order.value.out_trade_no !== outTradeNo)) return null
      try {
        const { data } = await paymentAPI.verifyOrderPublic(outTradeNo)
        if (data.out_trade_no !== outTradeNo || (hasOrderId(data) && data.id !== routeOrderId)) return null
        return data
      } catch { return null }
    }
    return outTradeNo && gateway.hasContext ? resolveOrderFromOutTradeNo(outTradeNo) : null
  }

  if (resumeToken) {
    const resolved = await resolveOrderFromResumeToken(resumeToken)
    if (unmounted) return
    if (resolved) {
      setResolvedOrder(resolved)
      // A signed return can supersede both the route ID and a stale tab's recovery.
      orderId = hasOrderId(resolved) ? resolved.id : matchingRecovery(resolved)?.orderId || 0
    }
  }

  if (!order.value && orderId && (!resumeToken || routeOrderId)) {
    const { order: owned } = await readOwnedOrder(orderId)
    if (unmounted) return
    if (owned) setResolvedOrder(owned, true)
  }

  if (!order.value) {
    const legacyOrder = await readReturnOrder()
    if (unmounted) return
    if (legacyOrder) {
      setResolvedOrder(legacyOrder)
      if (hasOrderId(legacyOrder)) orderId = legacyOrder.id
    }
  }

  if (!order.value && !orderId && outTradeNo && gateway.hasContext) {
    returnInfo.value = gateway.qufu ? { outTradeNo } : {
      outTradeNo,
      money: readRouteQueryString('money'),
      type: readRouteQueryString('type'),
    }
  }

  if (orderId > 0 && !authenticatedOrderLoaded.value && !completed.value && order.value?.payment_type === 'squarespace') {
    const { order: owned } = await readOwnedOrder(orderId)
    if (unmounted) return
    if (owned) setResolvedOrder(owned, true)
  }

  pendingStatusRefresh = async () => {
    // Only a bound, checking order can fall back after an authenticated read. Gelv stays read-only.
    if (orderId && (authenticatedOrderLoaded.value || isGelvPaymentType(order.value?.payment_type))) {
      const owned = await readOwnedOrder(orderId)
      if (owned.order || unmounted || !paired || !confirmation.value || isGelvPaymentType(order.value?.payment_type)) return owned
      return { order: await readReturnOrder(), owned: false }
    }
    if (resumeToken) {
      const resolved = await resolveOrderFromResumeToken(resumeToken)
      if (resolved || unmounted) return { order: resolved, owned: false }
    }
    if (orderId) {
      const owned = await readOwnedOrder(orderId)
      if (owned.order || unmounted) return owned
    }
    return { order: await readReturnOrder(), owned: false }
  }

  lookupPending.value = !order.value && (orderId > 0 || !!resumeToken)
  loading.value = false
  scheduleStatusRefresh()
}

onBeforeUnmount(() => {
  unmounted = true
  activeRead = null
  window.removeEventListener('storage', onRecoveryChanged)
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
