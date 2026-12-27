<template>
  <main class="flex min-h-svh items-center justify-center bg-gray-50 px-4 dark:bg-dark-900">
    <div class="open-page w-full max-w-xl py-8">
      <!-- Loading -->
      <div v-if="loading" class="flex items-center justify-center py-20">
        <div role="status" :aria-label="t('common.loading')" class="h-8 w-8 animate-spin rounded-full border-4 border-primary-500 border-t-transparent"></div>
      </div>
      <template v-else>
        <!-- Status Icon -->
        <div class="text-center">
          <div v-if="isSuccess"
            class="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
            <svg class="h-10 w-10 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"
              stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <div v-else-if="isPending"
            class="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-yellow-100 dark:bg-yellow-900/30">
            <div role="status" :aria-label="t('common.loading')" class="h-10 w-10 animate-spin rounded-full border-4 border-yellow-500 border-t-transparent"></div>
          </div>
          <div v-else
            class="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
            <svg class="h-10 w-10 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <AppHeading variant="empty" as="h1" class="mt-4 text-gray-900 dark:text-white">
            {{ statusTitle }}
          </AppHeading>
          <button v-if="isPending && !waitsForCompletion && refreshAttempts >= STATUS_REFRESH_MAX_ATTEMPTS"
            class="btn btn-secondary mt-2" @click="refreshStatus()">{{ t('common.refresh') }}</button>
          <p v-else-if="isPending" class="mt-2 text-sm text-gray-500 dark:text-gray-400">
            {{ t(paidHold ? 'payment.result.paidReview' : isRetailOrder ? 'paymentRetail.creditProcessing' : 'payment.result.processingHint') }}
          </p>
        </div>
        <!-- Order Info -->
        <div v-if="order" class="open-section py-6">
          <div class="payment-result-details space-y-3 text-sm">
            <div v-if="hasOrderId(order)" class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.orderId') }}</span>
              <span class="font-medium text-gray-900 dark:text-white">#{{ order.id }}</span>
            </div>
            <div v-if="order.out_trade_no" class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.orderNo') }}</span>
              <span class="font-medium text-gray-900 dark:text-white">{{ displayOrderNumber(order.out_trade_no) }}</span>
            </div>
            <RetailQuoteSummary v-if="resultRetailQuote" :quote="resultRetailQuote" />
            <div v-if="hasAmountFields(order) && !resultRetailQuote" class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.baseAmount') }}</span>
              <span class="font-medium text-gray-900 dark:text-white">{{ formatGatewayAmount(baseAmount) }}</span>
            </div>
            <div v-if="hasAmountFields(order) && !resultRetailQuote && order.fee_rate > 0" class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.fee') }} ({{ order.fee_rate }}%)</span>
              <span class="font-medium text-gray-900 dark:text-white">{{ formatGatewayAmount(feeAmount) }}</span>
            </div>
            <div v-if="hasAmountFields(order) && !resultRetailQuote" class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t(order?.payment_type === 'gelv_alipay' ? 'gelv.orderPayable' : 'payment.orders.payAmount') }}</span>
              <span class="font-bold text-primary-600 dark:text-primary-400">{{ formatGatewayAmount(order.pay_amount) }}</span>
            </div>
            <div v-if="hasAmountFields(order) && !resultRetailQuote && orderBonusAmount(order) > 0" class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.bonusAmount') }}</span>
              <span class="font-medium text-amber-600 dark:text-amber-400">+${{ orderBonusAmount(order).toFixed(2) }}</span>
            </div>
            <div v-if="hasAmountFields(order) && !resultRetailQuote && (order.amount !== order.pay_amount || orderBonusAmount(order) > 0)" class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.creditedAmount') }}</span>
              <span class="font-medium text-gray-900 dark:text-white">{{ order.order_type === 'balance' ? '$' + formatDisplayAmount(order.amount, 2) : formatGatewayAmount(order.amount) }}</span>
            </div>
            <div v-if="hasPaymentType(order)" class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.paymentMethod') }}</span>
              <span class="font-medium text-gray-900 dark:text-white">{{ t(paymentMethodI18nKey(order.payment_type), normalizedOrderPaymentType(order.payment_type)) }}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.status') }}</span>
              <OrderStatusBadge :status="paidHold ? 'PAID' : displayOrderStatus(order.status)" />
            </div>
          </div>
        </div>
        <!-- Gateway return reference (when no persisted order can be loaded) -->
        <div v-else-if="returnInfo" class="open-section py-6">
          <div class="payment-result-details space-y-3 text-sm">
            <div v-if="returnInfo.outTradeNo" class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.orderId') }}</span>
              <span class="font-medium text-gray-900 dark:text-white">{{ returnInfo.outTradeNo }}</span>
            </div>
            <div v-if="returnInfo.money" class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t(returnInfo.type === 'gelv_alipay' ? 'gelv.orderPayable' : 'payment.orders.payAmount') }}</span>
              <span class="font-medium text-gray-900 dark:text-white">{{ formatGatewayAmount(Number(returnInfo.money) || 0) }}</span>
            </div>
            <div v-if="returnInfo.type" class="flex justify-between">
              <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.paymentMethod') }}</span>
              <span class="font-medium text-gray-900 dark:text-white">{{ t(paymentMethodI18nKey(returnInfo.type), normalizedOrderPaymentType(returnInfo.type)) }}</span>
            </div>
          </div>
        </div>
        <p v-if="!paidHold && order?.payment_type === 'squarespace' && order.status === 'CANCELLED'" class="rounded-xl border border-amber-200 p-4 text-sm text-amber-800 dark:border-amber-800 dark:text-amber-200">{{ t('paymentRetail.claim.cancelledManual') }}</p>
        <SquarespaceReceiptClaim v-if="claimableOwnedOrder" :order-id="claimableOwnedOrder.id" :account-email="authStore.user?.email" @updated="onClaimUpdated" @refresh="refreshOwnedOrder" />
        <!-- Actions -->
        <router-link v-if="lottery.enabled && order?.status === 'COMPLETED' && hasAmountFields(order) && order.order_type === 'balance'" to="/lottery" class="btn btn-secondary w-full">{{ t('lottery.goLottery') }}</router-link>
        <div class="grid gap-3 sm:grid-cols-2">
          <button class="btn btn-secondary flex-1" @click="router.push('/purchase')">{{ t('payment.result.backToRecharge') }}</button>
          <button class="btn btn-primary flex-1" @click="router.push('/orders')">{{ t('payment.result.viewOrders') }}</button>
        </div>
      </template>
    </div>
  </main>
</template>

<style scoped>
.payment-result-details > .flex {
  gap: 8px 16px;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
}
.payment-result-details > .flex > :last-child {
  min-width: 0;
  margin-inline-start: auto;
  text-align: end;
  font-variant-numeric: tabular-nums;
}
</style>

<script setup lang="ts">
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'

import { displayOrderNumber } from '@/utils/consoleDisplay'
import AppHeading from '@/components/common/AppHeading.vue'
import { isGelvPaymentType, onPaymentPageReturn, paymentPollInterval } from '@/components/payment/paymentPolling'
import { ref, computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'
import RetailQuoteSummary from '@/components/payment/RetailQuoteSummary.vue'
import SquarespaceReceiptClaim from '@/components/payment/SquarespaceReceiptClaim.vue'
import {
  PAYMENT_RECOVERY_STORAGE_KEY,
  clearPaymentRecoverySnapshot,
  readPaymentRecoverySnapshot,
} from '@/components/payment/paymentFlow'
import { usePaymentStore } from '@/stores/payment'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { isPaidOrderOnHold } from '@/components/payment/orderPaymentState'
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
  if (paidHold.value || !authenticatedOrderLoaded.value || !hasOrderId(candidate) || candidate.payment_type !== 'squarespace'
    || (candidate.retail_quote?.payment_claim_mode || candidate.payment_claim_mode) !== 'receipt_otp'
    || !['PENDING', 'EXPIRED'].includes(candidate.status)) return null
  return candidate
})
const isRetailOrder = computed(() => !!resultRetailQuote.value || order.value?.payment_type === 'squarespace'
  || !!(order.value && 'retail_pricing' in order.value && order.value.retail_pricing))

interface ReturnInfo {
  outTradeNo: string
  money: string
  type: string
  tradeStatus: string
}
const returnInfo = ref<ReturnInfo | null>(null)

const lookupPending = ref(false)
const PENDING_STATUSES = new Set(['PENDING', 'CREATED', 'WAITING', 'PROCESSING', 'PAID', 'RECHARGING'])
const STATUS_REFRESH_INTERVAL_MS = 2000
const STATUS_REFRESH_MAX_ATTEMPTS = 15

let statusRefreshTimer: ReturnType<typeof setTimeout> | null = null
let accountRefreshStarted = false
let unmounted = false
let statusRefreshInFlight = false
let pendingStatusRefresh: (() => Promise<ResolvedOrder | null>) | null = null
let removePageReturnListener = () => {}
const waitsForCompletion = computed(() => isRetailOrder.value || isGelvPaymentType(order.value?.payment_type)
  || order.value?.status === 'PAID' || order.value?.status === 'RECHARGING')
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

const isSuccess = computed(() => normalizeOrderStatus(order.value?.status) === 'COMPLETED')
const paidHold = computed(() => !!order.value && isPaidOrderOnHold(order.value))

const isPending = computed(() => {
  return lookupPending.value || paidHold.value || isPendingStatus(order.value?.status)
})

const statusTitle = computed(() => {
  if (isSuccess.value) {
    return t('payment.result.success')
  }
  if (isPending.value) {
    return t('payment.result.processing')
  }
  if (order.value?.status === 'CANCELLED') return t('payment.qr.cancelled')
  if (order.value?.status === 'EXPIRED') return t('payment.qr.expired')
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
  if (nextOrder) lookupPending.value = false
  if (nextOrder && 'currency' in nextOrder && nextOrder.currency) {
    currency.value = normalizePaymentCurrency(nextOrder.currency)
  }
  refreshAccountForSuccessfulOrder(nextOrder)
}

function onClaimUpdated(nextOrder: PaymentOrder) {
  if (!hasOrderId(order.value) || nextOrder.id !== order.value.id) return
  setResolvedOrder(nextOrder)
  clearResolvedRecovery()
  if (isPending.value) scheduleStatusRefresh(() => paymentStore.pollOrderStatus(nextOrder.id))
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

function refreshAccountForSuccessfulOrder(nextOrder: ResolvedOrder | null): void {
  if (!nextOrder || accountRefreshStarted || normalizeOrderStatus(nextOrder.status) !== 'COMPLETED') {
    return
  }
  if (hasOrderId(nextOrder) && nextOrder.order_type === 'subscription') {
    if (authStore.user?.id && (!nextOrder.user_id || authStore.user.id === nextOrder.user_id)) {
      accountRefreshStarted = true
      void useSubscriptionStore().fetchActiveSubscriptionsIfCurrent(authStore.user.id).catch(() => {})
    }
    return
  }

  accountRefreshStarted = true
  void lottery.refresh(true)
  void authStore.refreshUser().catch(() => {
    // The order result remains authoritative even if refreshing profile data fails.
  })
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

function isPendingStatus(status: string | null | undefined): boolean {
  const normalized = normalizeOrderStatus(status)
  return PENDING_STATUSES.has(normalized)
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

function clearResolvedRecovery(): void {
  const current = order.value
  if (!current || paidHold.value) return
  if (current.status === 'COMPLETED' || current.status === 'CANCELLED') {
    clearPaymentRecoverySnapshot(window.localStorage, current)
  }
}

function scheduleStatusRefresh(refreshOrder: (() => Promise<ResolvedOrder | null>) | null): void {
  pendingStatusRefresh = refreshOrder
  clearStatusRefreshTimer()
  if (unmounted || statusRefreshInFlight || !refreshOrder || !isPending.value
    || (!waitsForCompletion.value && refreshAttempts.value >= STATUS_REFRESH_MAX_ATTEMPTS)) {
    return
  }
  statusRefreshTimer = setTimeout(() => {
    statusRefreshTimer = null
    void refreshStatus()
  }, paymentPollInterval(order.value?.payment_type, STATUS_REFRESH_INTERVAL_MS))
}

async function refreshStatus(ownedOnly = false): Promise<void> {
  if (unmounted || loading.value || statusRefreshInFlight || !isPending.value || !pendingStatusRefresh) return
  if (ownedOnly && !hasOrderId(order.value)) return
  clearStatusRefreshTimer()
  statusRefreshInFlight = true
  refreshAttempts.value += 1
  try {
    const refreshedOrder = ownedOnly && hasOrderId(order.value)
      ? await paymentStore.pollOrderStatus(order.value.id)
      : await pendingStatusRefresh()
    // A late read must neither revive an unmounted view nor replace a terminal result.
    if (unmounted || !isPending.value) return
    if (refreshedOrder) {
      if (ownedOnly) authenticatedOrderLoaded.value = true
      setResolvedOrder(refreshedOrder)
      clearResolvedRecovery()
    }
  } catch {
    // Keep the last persisted state and retry on the next tick.
  } finally {
    statusRefreshInFlight = false
    scheduleStatusRefresh(pendingStatusRefresh)
  }
}

onMounted(async () => {
  removePageReturnListener = onPaymentPageReturn(() => {
    if (isGelvPaymentType(order.value?.payment_type)) void refreshStatus(true)
  })
  const resumeToken = readRouteQueryString('resume_token')
  const routeOrderId = Number(readRouteQueryString('order_id')) || 0
  const qufuOrderNo = readRouteQueryString('orderNo')
  let outTradeNo = readRouteQueryString('out_trade_no') || qufuOrderNo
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
      if (hasOrderId(resolvedOrder)) orderId = resolvedOrder.id
    } else if (routeOrderId > 0) {
      resumeTokenLookupFailed = true
      orderId = routeOrderId
    } else {
      resumeTokenLookupFailed = true
    }
  } else if (routeOrderId > 0) {
    orderId = routeOrderId
  }

  // Gateway return parameters are lookup hints only. In particular, Qufu's
  // orderStatus=2 must never establish success or trigger a balance refresh.
  const hasLegacyFallbackContext = readRouteQueryString('trade_status').trim() !== '' || qufuOrderNo !== ''
  const shouldUsePublicOutTradeNo = outTradeNo !== '' && (hasLegacyFallbackContext || routeOrderId > 0 || orderId > 0)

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

  if (!order.value && !orderId && outTradeNo && hasLegacyFallbackContext) {
    returnInfo.value = {
      outTradeNo,
      money: qufuOrderNo ? '' : readRouteQueryString('money'),
      type: qufuOrderNo ? '' : readRouteQueryString('type'),
      tradeStatus: qufuOrderNo ? '' : readRouteQueryString('trade_status'),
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
      return paymentStore.pollOrderStatus(orderId)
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

  lookupPending.value = !order.value && (orderId > 0 || !!resumeToken)
  if (isPending.value) scheduleStatusRefresh(refreshOrder)
  else clearResolvedRecovery()
  loading.value = false
})

onBeforeUnmount(() => {
  unmounted = true
  removePageReturnListener()
  clearStatusRefreshTimer()
})
</script>
