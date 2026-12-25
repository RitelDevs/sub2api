<template>
  <CheckoutShell>
    <template #back>
      <button type="button" class="btn btn-secondary" @click="router.push('/purchase')"><Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ t('payment.result.backToRecharge') }}</button>
    </template>
    <section class="card card-body grid gap-6">
      <PaymentState v-if="loading" kind="waiting" as="h1" :title="t('payment.result.title')" />
      <template v-else>
        <PaymentState as="h1" :kind="isSuccess ? 'success' : isPending ? 'waiting' : 'failed'" :title="statusTitle" :hint="statusHint" />
        <button v-if="!order && canLookup" type="button" class="btn btn-secondary" @click="loadResult">{{ t('common.retry') }}</button>
        <button v-if="needsRefresh && paused" type="button" class="btn btn-secondary" @click="retryStatus">{{ t('common.refresh') }}</button>
        <PaymentAccountUpdate v-if="order && normalizeOrderStatus(order.status) === 'COMPLETED'" :user-id="hasOrderId(order) ? order.user_id : undefined" :subscription="hasOrderId(order) && order.order_type === 'subscription'" />
        <RetailQuoteSummary v-if="order && resultRetailQuote" :quote="resultRetailQuote" />
        <dl v-if="order" class="rows">
          <template v-if="hasAmountFields(order) && !resultRetailQuote">
            <div class="is-total"><dt>{{ t(hasOrderPayment(order) ? 'payment.orders.payAmount' : 'billing.payable') }}</dt><dd>{{ formatGatewayAmount(order.pay_amount) }}</dd></div>
            <div v-if="order.order_type === 'balance' && hasOrderCredit(order)"><dt>{{ t('payment.orders.creditedAmount') }}</dt><dd>{{ '$' + formatDisplayAmount(order.amount, 2) }}</dd></div>
            <div v-if="hasOrderCredit(order) && orderBonusAmount(order) > 0"><dt>{{ t('payment.orders.bonusAmount') }}</dt><dd>+${{ orderBonusAmount(order).toFixed(2) }}</dd></div>
            <div v-if="baseAmount !== order.pay_amount"><dt>{{ t('payment.orders.baseAmount') }}</dt><dd>{{ formatGatewayAmount(baseAmount) }}</dd></div>
            <div v-if="order.fee_rate > 0"><dt>{{ t('payment.orders.fee') }} ({{ order.fee_rate }}%)</dt><dd>{{ formatGatewayAmount(feeAmount) }}</dd></div>
          </template>
          <div v-if="hasPaymentType(order)"><dt>{{ t('payment.orders.paymentMethod') }}</dt><dd>{{ t(paymentMethodI18nKey(order.payment_type), normalizedOrderPaymentType(order.payment_type)) }}</dd></div>
          <div v-if="!isSuccess && !isPending && order.status === 'FAILED'"><dt>{{ t('payment.orders.status') }}</dt><dd><OrderStatusBadge :status="displayOrderStatus(order.status)" /></dd></div>
          <div v-if="hasOrderId(order)"><dt>{{ t('payment.orders.orderId') }}</dt><dd>#{{ order.id }}</dd></div>
          <div v-if="order.out_trade_no"><dt>{{ t('payment.orders.orderNo') }}</dt><dd>{{ displayOrderNumber(order.out_trade_no) }}</dd></div>
        </dl>
        <!-- 只有网关回跳参数、没有订单时 -->
        <dl v-else-if="returnInfo" class="rows">
          <div v-if="returnInfo.money" class="is-total"><dt>{{ t(returnInfo.type === 'gelv_alipay' ? 'gelv.orderPayable' : 'payment.orders.payAmount') }}</dt><dd>{{ formatGatewayAmount(Number(returnInfo.money) || 0) }}</dd></div>
          <div v-if="returnInfo.type"><dt>{{ t('payment.orders.paymentMethod') }}</dt><dd>{{ t(paymentMethodI18nKey(returnInfo.type), normalizedOrderPaymentType(returnInfo.type)) }}</dd></div>
          <div v-if="returnInfo.outTradeNo"><dt>{{ t('payment.orders.orderId') }}</dt><dd>{{ returnInfo.outTradeNo }}</dd></div>
        </dl>
        <p v-if="order?.payment_type === 'squarespace' && order.status === 'CANCELLED'" class="notice">{{ t('paymentRetail.claim.cancelledManual') }}</p>
        <SquarespaceReceiptClaim v-if="claimableOwnedOrder" :order-id="claimableOwnedOrder.id" :account-email="authStore.user?.email" @updated="onClaimUpdated" @refresh="refreshOwnedOrder" />
        <div class="grid gap-2">
          <button type="button" class="btn btn-primary btn-lg w-full" @click="router.push('/orders')">{{ t('payment.result.viewOrders') }}</button>
          <router-link v-if="lottery.enabled && order?.status === 'COMPLETED' && hasAmountFields(order) && order.order_type === 'balance'" to="/lottery" class="btn btn-secondary btn-lg w-full">{{ t('lottery.goLottery') }}</router-link>
        </div>
      </template>
    </section>
  </CheckoutShell>
</template>

<script setup lang="ts">
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'

import { displayOrderNumber } from '@/utils/consoleDisplay'
import PaymentAccountUpdate from '@/components/payment/PaymentAccountUpdate.vue'
import CheckoutShell from '@/components/payment/CheckoutShell.vue'
import PaymentState from '@/components/payment/PaymentState.vue'
import Icon from '@/components/icons/Icon.vue'
import { isGelvPaymentType, onPaymentPageReturn, paymentPollInterval } from '@/components/payment/paymentPolling'
import { ref, computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { hasOrderPayment, hasOrderCredit } from '@/components/payment/orderPaymentState'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'
import RetailQuoteSummary from '@/components/payment/RetailQuoteSummary.vue'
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
import type { OrderStatus, PaymentOrder, RetailQuote } from '@/types/payment'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import { normalizePaymentMethodForDisplay, paymentMethodI18nKey } from './paymentUx'

const i18n = useI18n()
const { t } = i18n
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
const claimableOwnedOrder = computed(() => {
  const candidate = order.value
  if (!authenticatedOrderLoaded.value || !hasOrderId(candidate) || candidate.payment_type !== 'squarespace'
    || (candidate.retail_quote?.payment_claim_mode || candidate.payment_claim_mode) !== 'receipt_otp'
    || !['PENDING', 'EXPIRED'].includes(candidate.status)) return null
  return candidate
})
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

/** 充值金额 = pay_amount / (1 + fee_rate/100)，fee_rate=0 时等于 pay_amount */
const baseAmount = computed(() => {
  if (!hasAmountFields(order.value)) return 0
  const feeRate = Number(order.value.fee_rate) || 0
  if (feeRate <= 0) return order.value.pay_amount ?? 0
  return Math.round((order.value.pay_amount / (1 + feeRate / 100)) * 100) / 100
})

/** 手续费 = pay_amount - baseAmount */
const feeAmount = computed(() => {
  if (!hasAmountFields(order.value)) return 0
  const feeRate = Number(order.value.fee_rate) || 0
  if (feeRate <= 0) return 0
  return Math.round((order.value.pay_amount - baseAmount.value) * 100) / 100
})

const localeCode = computed(() => {
  const raw = i18n.locale as unknown
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return String((raw as { value?: string }).value || '')
  }
  return undefined
})

const isSuccess = computed(() => {
  return isSuccessStatus(order.value?.status)
})

const isPending = computed(() => isPendingStatus(order.value?.status))
const fulfilling = computed(() => ['PAID', 'RECHARGING'].includes(normalizeOrderStatus(order.value?.status)))
const needsRefresh = computed(() => isPending.value || fulfilling.value)
const paused = computed(() => !waitsForCompletion.value && refreshAttempts.value >= STATUS_REFRESH_MAX_ATTEMPTS)
const statusHint = computed(() => {
  if (hasOrderId(order.value) && order.value.coupon?.review_required) return t('coupon.reviewRequired')
  if (needsRefresh.value && paused.value) return t('billing.checkAgain')
  if (fulfilling.value && !isRetailOrder.value) return t('billing.fulfilling')
  if (isPending.value) return t(isRetailOrder.value ? 'paymentRetail.creditProcessing' : 'payment.result.processingHint')
  return ''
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
  if (!order.value && !readRouteQueryString('trade_status')) return t('billing.invalidPaymentLink')
  if (order.value && !isSuccess.value && !isPending.value && order.value.status !== 'FAILED') {
    return t(`payment.status.${normalizeOrderStatus(order.value.status).toLowerCase()}`, order.value.status)
  }
  if (isSuccess.value) {
    const subscribed = hasOrderId(order.value) && order.value.order_type === 'subscription' && !fulfilling.value
    return t(subscribed ? 'payment.result.subscriptionSuccess' : 'payment.result.success')
  }
  if (isPending.value) {
    return t('payment.result.processing')
  }
  return t('payment.result.failed')
})

function normalizedOrderPaymentType(paymentType: string): string {
  return normalizePaymentMethodForDisplay(paymentType || '') || paymentType || ''
}

function formatGatewayAmount(value: number): string {
  return formatPaymentAmount(value, currency.value, localeCode.value)
}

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

function hasAmountFields(nextOrder: ResolvedOrder | null): nextOrder is PaymentOrder {
  return !!nextOrder && 'pay_amount' in nextOrder && typeof nextOrder.pay_amount === 'number' && 'amount' in nextOrder && typeof nextOrder.amount === 'number'
}

/** 充值赠送额度（USD）；老接口/订阅订单没有该字段时视为 0 */
function orderBonusAmount(target: unknown): number {
  const value = (target as { bonus_amount?: unknown } | null | undefined)?.bonus_amount
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function hasPaymentType(nextOrder: ResolvedOrder | null): nextOrder is PaymentOrder {
  return !!nextOrder && 'payment_type' in nextOrder && typeof nextOrder.payment_type === 'string' && nextOrder.payment_type.trim() !== ''
}

function normalizeOrderStatus(status: string | null | undefined): string {
  return String(status || '').trim().toUpperCase()
}

function displayOrderStatus(status: string): OrderStatus {
  return normalizeOrderStatus(status) as OrderStatus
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

  const rawSnapshot = window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)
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
  const saved = readPaymentRecoverySnapshot(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY))
  if (saved) {
    const matchesToken = saved.resumeToken && saved.resumeToken === readRouteQueryString('resume_token')
    const matchesOrder = hasOrderId(order.value)
      ? saved.orderId === order.value.id
      : saved.outTradeNo && saved.outTradeNo === order.value?.out_trade_no
    if (!matchesToken && !matchesOrder) return
  }
  clearPaymentRecoverySnapshot(window.localStorage, PAYMENT_RECOVERY_STORAGE_KEY)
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
.rows { display: grid; gap: 10px; }
.rows div { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; }
.rows dt { flex: none; color: var(--ritel-muted); }
.rows dd { min-width: 0; font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; overflow-wrap: anywhere; }
.rows .is-total dd { font-size: 1.5rem; font-weight: 700; }
.notice { padding: 16px 22px; border-radius: 24px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
</style>
