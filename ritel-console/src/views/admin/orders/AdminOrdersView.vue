<template>
  <AppLayout>
    <div class="space-y-4">
      <ConsoleObjectLinks v-if="contextUserId" kind="user" :id="contextUserId" context />

      <div class="filter-controls">
        <SearchInput v-model="orderSearch" class="w-full sm:w-64" :label="t('payment.admin.searchOrders')" :placeholder="t('payment.admin.searchOrders')" @search="applySearch" />
        <Select v-model="orderFilters.status" class="w-[calc(50%-4px)] sm:w-36" :aria-label="t('payment.orders.status')" :options="statusFilterOptions" @change="resetOrders" />
        <Select v-model="orderFilters.payment_type" class="w-[calc(50%-4px)] sm:w-40" :aria-label="t('payment.orders.paymentMethod')" :options="paymentTypeFilterOptions" @change="resetOrders" />
        <Select v-model="orderFilters.order_type" class="w-[calc(50%-4px)] sm:w-36" :aria-label="t('payment.orders.orderType')" :options="orderTypeFilterOptions" @change="resetOrders" />
        <div ref="tableToolbarTarget" class="min-w-0" />
        <RefreshButton class="ml-auto" :spinning="ordersLoading || ordersRefreshing" :disabled="ordersLoading || ordersRefreshing" @click="loadOrders" />
      </div>

      <div class="people-list">
        <OrderTable :orders="orders" :loading="ordersLoading" show-user>
          <template #actions="{ row }">
            <div class="flex flex-wrap items-center justify-end gap-1">
              <button v-if="canCancelOrder(row)" type="button" class="btn btn-ghost btn-sm" :disabled="cancelling.has(row.id)" @click="handleCancelOrder(row)">{{ t('payment.orders.cancel') }}</button>
              <StatusBadge v-if="row.payment_type === 'dfy_checkout' && row.refund_reconciliation_pending" status="review" tone="warning" :label="t('payment.admin.detail.events.channelReview')" />
              <StatusBadge v-else-if="row.subscription_restart_review" status="subscription_restart_review" tone="warning" :label="t('payment.admin.restartReview')" />
              <button v-else-if="row.payment_type !== 'dfy_checkout' && (row.status === 'FAILED' || (row.paid_at && row.coupon?.review_required && ['CANCELLED', 'EXPIRED'].includes(row.status)))" type="button" class="btn btn-tonal btn-sm" @click="handleRetryOrder(row)">{{ t('payment.admin.retry') }}</button>
              <template v-if="canApproveRefund(row)">
                <template v-if="row.status === 'REFUND_REQUESTED'">
                  <strong v-if="row.refund_amount">{{ creditedAmountSymbol }}{{ formatDisplayAmount(row.refund_amount, 2) }}</strong>
                  <button type="button" class="btn btn-tonal btn-sm" @click="openRefundDialog(row)">{{ t('payment.admin.approveRefund') }}</button>
                </template>
                <button v-else-if="row.status === 'REFUND_FAILED'" type="button" class="btn btn-tonal btn-sm" @click="openRefundDialog(row)">{{ t('payment.admin.retryRefund') }}</button>
                <button v-else type="button" class="btn btn-ghost btn-sm" @click="openRefundDialog(row)">{{ t('payment.admin.refund') }}</button>
              </template>
              <button v-else-if="row.payment_type !== 'dfy_checkout' && row.payment_type !== 'squarespace' && (row.status === 'REFUNDING' || row.status === 'REFUND_PENDING')" type="button" class="btn btn-tonal btn-sm" :disabled="refundQueryingIds.has(row.id)" @click="handleQueryRefund(row)">{{ t(row.status === 'REFUNDING' ? 'payment.admin.resumeRefund' : 'payment.admin.queryRefundStatus') }}</button>
              <button type="button" class="btn btn-ghost btn-sm" @click="showOrderDetail(row)">{{ t('common.view') }}</button>
            </div>
          </template>
        </OrderTable>
      </div>
      <InfiniteListSentinel :loading="ordersLoading || ordersLoadingMore || ordersRefreshing" :error="ordersError" :has-more="hasMoreOrders" @load-more="loadMoreOrders" @retry="retryOrders" />
    </div>

    <BaseDialog :show="!!selectedOrder" :title="t('payment.admin.orderDetail')" placement="right" width="normal" @close="closeOrderDetail">
      <div v-if="selectedOrder" class="space-y-6">
        <div v-if="detailUnavailable" class="card-tone-orange flex flex-wrap items-center justify-between gap-2 rounded-[22px] px-5 py-4" role="alert">
          {{ t('payment.cryptoCheckout.loadError') }}
          <button type="button" class="btn btn-secondary" @click="selectedOrder && showOrderDetail(selectedOrder)">{{ t('common.retry') }}</button>
        </div>
        <p v-if="selectedOrder.subscription_restart_review || selectedOrder.payment_review_required" class="card-tone-orange rounded-[22px] px-5 py-4">{{ t(selectedOrder.subscription_restart_review ? 'payment.admin.restartReviewDetail' : 'payment.admin.paymentReviewConfirm') }}</p>
        <p v-if="selectedOrder.coupon?.review_required" class="card-tone-orange rounded-[22px] px-5 py-4">{{ t('coupon.honorConfirm') }}</p>

        <div class="flex items-center justify-between gap-4">
          <strong class="text-lg">#{{ selectedOrder.id }}</strong>
          <div class="flex flex-wrap justify-end gap-2">
            <OrderStatusBadge v-if="isPaidOrderOnHold(selectedOrder)" status="PAID" />
            <OrderStatusBadge :status="selectedOrder.status" />
          </div>
        </div>

        <AdminRetailOrderAmounts v-if="selectedOrder.retail_quote" :quote="selectedOrder.retail_quote" :order="selectedOrder" class="rounded-[22px] bg-surface-2 p-5" />
        <dl v-else class="grid grid-cols-2 gap-4 rounded-[22px] bg-surface-2 p-5">
          <div><dt class="text-sm text-ink-muted">{{ t('payment.orders.payAmount') }}</dt><dd class="break-words text-xl font-bold">{{ formatPaymentAmount(selectedOrder.pay_amount, selectedOrder.currency) }}</dd></div>
          <div><dt class="text-sm text-ink-muted">{{ t('payment.orders.amount') }}</dt><dd class="text-xl font-bold">{{ creditedAmountSymbol }}{{ formatDisplayAmount(selectedOrder.amount, 2) }}</dd></div>
          <div v-if="selectedOrder.fee_rate"><dt class="text-sm text-ink-muted">{{ t('payment.admin.feeRate') }}</dt><dd>{{ selectedOrder.fee_rate }}%</dd></div>
        </dl>

        <dl class="order-facts">
          <div v-if="selectedOrder.user_email || selectedOrder.user_name"><dt>{{ t('payment.admin.colUser') }}</dt><dd>{{ selectedOrder.user_email || selectedOrder.user_name }}</dd></div>
          <div><dt>{{ t('payment.orders.orderNo') }}</dt><dd><p class="break-all">{{ displayOrderNumber(selectedOrder.out_trade_no) }}</p></dd></div>
          <div><dt>{{ t('payment.orders.paymentMethod') }}</dt><dd>{{ selectedOrder.payment_type === 'gelv_alipay' ? t('gelv.alipayName') : selectedOrder.payment_type === 'gelv' ? t('gelv.name') : selectedOrder.payment_type === 'squarespace' ? t('squarespaceProvider.name') : t('payment.methods.' + selectedOrder.payment_type, selectedOrder.payment_type) }}</dd></div>
          <div v-if="selectedOrder.coupon">
            <dt>{{ t('payment.admin.colCoupon') }}</dt>
            <dd>
              {{ selectedOrder.coupon.name }}
              <p v-if="selectedOrder.coupon.discount_amount">{{ t('coupon.discount') }} {{ selectedOrder.currency || 'USD' }} {{ formatDisplayAmount(selectedOrder.coupon.discount_amount, 2) }}</p>
              <p v-if="selectedOrder.coupon.bonus_amount">{{ t('coupon.couponBonus') }} {{ formatDisplayAmount(selectedOrder.coupon.bonus_amount, 2) }}</p>
            </dd>
          </div>
          <div><dt>{{ t('payment.orders.createdAt') }}</dt><dd>{{ formatDateTime(selectedOrder.created_at) }}</dd></div>
          <div v-if="!hasOrderPayment(selectedOrder)"><dt>{{ t('payment.admin.expiresAt') }}</dt><dd>{{ formatDateTime(selectedOrder.expires_at) }}</dd></div>
          <div v-if="selectedOrder.paid_at"><dt>{{ t('payment.admin.paidAt') }}</dt><dd>{{ formatDateTime(selectedOrder.paid_at) }}</dd></div>
          <div v-if="selectedOrder.completed_at"><dt>{{ t('payment.admin.completedAt') }}</dt><dd>{{ formatDateTime(selectedOrder.completed_at) }}</dd></div>
          <div v-if="selectedOrder.refund_amount"><dt>{{ t('payment.admin.refundAmount') }}</dt><dd class="font-semibold">{{ creditedAmountSymbol }}{{ formatDisplayAmount(selectedOrder.refund_amount, 2) }}</dd></div>
          <div v-if="selectedOrder.refund_reason"><dt>{{ t('payment.admin.refundReason') }}</dt><dd>{{ selectedOrder.refund_reason }}</dd></div>
          <template v-if="selectedOrder.refund_requested_at">
            <div><dt>{{ t('payment.admin.refundRequestedAt') }}</dt><dd>{{ formatDateTime(selectedOrder.refund_requested_at) }} · #{{ selectedOrder.refund_requested_by }}</dd></div>
            <div v-if="selectedOrder.refund_request_reason"><dt>{{ t('payment.admin.refundRequestReason') }}</dt><dd>{{ selectedOrder.refund_request_reason }}</dd></div>
          </template>
        </dl>

        <section v-if="orderAuditLogs.length > 0">
          <AppHeading as="h3" variant="section" class="mb-3">{{ t('payment.admin.auditLogs') }}</AppHeading>
          <ol class="segmented">
            <li v-for="log in displayAuditLogs" :key="log.id" class="px-5 py-3">
              <div class="flex flex-wrap items-baseline justify-between gap-x-4">
                <span class="font-semibold">{{ t(log.titleKey) }}</span>
                <span class="text-sm text-ink-muted">{{ formatDateTime(log.created_at) }}</span>
              </div>
              <p v-if="log.summaryKey" class="text-sm text-ink-muted">{{ t(log.summaryKey, log.params) }}</p>
              <details class="text-sm text-ink-muted" data-testid="audit-technical-detail">
                <summary class="py-1">{{ t('payment.admin.detail.technicalDetails') }}</summary>
                <p class="mt-1 break-all">{{ log.action }}</p>
                <pre v-if="log.detail" class="mt-1 whitespace-pre-wrap break-all font-mono">{{ formatAuditDetail(log.detail) }}</pre>
                <p v-if="log.operator" class="mt-1">{{ t('payment.admin.operator') }}: {{ log.operator }}</p>
              </details>
            </li>
          </ol>
        </section>
      </div>
    </BaseDialog>

    <AdminRefundDialog :show="showRefundDialog" :order="refundOrder" :submitting="refundSubmitting" :require-force="refundRequireForce" :warning="refundWarning" @confirm="handleRefund" @cancel="closeRefundDialog" />
  </AppLayout>
</template>

<script setup lang="ts">
import { isPaymentTypeVisible } from '@/utils/dfyPreview'
import RefreshButton from '@/components/common/RefreshButton.vue'
import '@/components/admin/user/peopleList.css'
import AppHeading from '@/components/common/AppHeading.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'

import { displayOrderNumber } from '@/utils/consoleDisplay'
import { provide, ref, reactive, computed, onMounted, onScopeDispose, watch } from 'vue'
import { useRoute } from 'vue-router'
import { objectQueryId } from '../objectContext'
import ConsoleObjectLinks from '@/components/admin/ConsoleObjectLinks.vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminPaymentAPI } from '@/api/admin/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { formatOrderDateTime } from '@/components/payment/orderUtils'
import type { AdminOrderDetail, PaymentOrder } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useConfirmedAction, useConfirmationContext } from '@/composables/useConfirmation'
import { useInfiniteList } from '@/composables/useInfiniteList'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import AdminRefundDialog from '@/components/admin/payment/AdminRefundDialog.vue'
import AdminRetailOrderAmounts from '@/components/admin/payment/AdminRetailOrderAmounts.vue'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'
import OrderTable from '@/components/payment/OrderTable.vue'
import { canCancelOrder, cancellationOutcome, isPaidOrderOnHold } from '@/components/payment/orderPaymentState'
import { currencySymbol, formatPaymentAmount } from '@/components/payment/currency'
import { BEPUSDT_TRADE_TYPES } from '@/components/payment/providerConfig'

import { canApproveRefund, reviewRefund, hasOrderPayment, summarizeOrderAuditLog, formatAuditDetail, type OrderAuditLog } from '@/components/admin/payment/adminOrderDetail'

const { t } = useI18n()
const tableToolbarTarget = ref<HTMLElement | null>(null)
provide('tableToolbarTarget', tableToolbarTarget)
const appStore = useAppStore()

const route = useRoute()
const contextUserId = computed(() => objectQueryId(route?.query?.user_id))
const orderSearch = ref('')
const appliedOrderSearch = ref('')
const orderFilters = reactive({ status: '', payment_type: '', order_type: '' })
// Only the admin response includes the account identity and audit trail.
type AdminOrder = AdminOrderDetail['order']
const detailSnapshot = ref<AdminOrder | null>(null)
const detailUnavailable = ref(false)
const showRefundDialog = ref(false)
const refundOrder = ref<PaymentOrder | null>(null)
const refundRequireForce = ref(false)
const refundWarning = ref('')
const refundQueryingIds = ref(new Set<number>())
const orderAuditLogs = ref<OrderAuditLog[]>([])
const creditedAmountSymbol = currencySymbol('USD')

function applySearch() {
  appliedOrderSearch.value = orderSearch.value
  void resetOrders()
}

const {
  items: orders, loading: ordersLoading, loadingMore: ordersLoadingMore,
  refreshing: ordersRefreshing, error: ordersError, hasMore: hasMoreOrders,
  reset: resetOrders, refresh: loadOrders, loadMore: loadMoreOrders, retry: retryOrders,
} = useInfiniteList<AdminOrder>({
  pageSize: 20,
  keyOf: order => order.id,
  fetchPage: async page => {
    const res = await adminPaymentAPI.getOrders({
      page, page_size: 20,
      user_id: contextUserId.value,
      keyword: appliedOrderSearch.value || undefined, status: orderFilters.status || undefined,
      payment_type: orderFilters.payment_type || undefined, order_type: orderFilters.order_type || undefined,
    })
    return { items: res.data.items || [], total: res.data.total }
  },
})
// If the detail endpoint fails during cancellation, prefer the refreshed row
// over the PENDING snapshot captured when the action started.
const selectedOrder = computed(() => {
  const order = detailSnapshot.value
  if (!order || !detailUnavailable.value) return order
  return orders.value.find(row => row.id === order.id) ?? order
})
const displayAuditLogs = computed(() => orderAuditLogs.value.map(log => ({
  ...log, ...summarizeOrderAuditLog(log, selectedOrder.value),
})))
watch(contextUserId, () => { void resetOrders() })
watch(ordersError, error => {
  if (error) appStore.showError(extractI18nErrorMessage(error, t, 'payment.errors', t('common.error')))
})

const statusFilterOptions = computed(() => [
  { value: '', label: t('payment.admin.allStatuses') },
  { value: 'PENDING', label: t('payment.status.pending') },
  { value: 'PAID', label: t('payment.status.paid') },
  { value: 'RECHARGING', label: t('payment.status.recharging') },
  { value: 'COMPLETED', label: t('payment.status.completed') },
  { value: 'EXPIRED', label: t('payment.status.expired') },
  { value: 'CANCELLED', label: t('payment.status.cancelled') },
  { value: 'FAILED', label: t('payment.status.failed') },
  { value: 'PARTIALLY_REFUNDED', label: t('payment.status.partially_refunded') },
  { value: 'REFUNDED', label: t('payment.status.refunded') },
  { value: 'REFUND_REQUESTED', label: t('payment.status.refund_requested') },
  { value: 'REFUNDING', label: t('payment.status.refunding') },
  { value: 'REFUND_PENDING', label: t('payment.status.refund_pending') },
  { value: 'REFUND_FAILED', label: t('payment.status.refund_failed') },
])

const paymentTypeFilterOptions = computed(() => [
  { value: 'gelv_alipay', label: t('gelv.alipayName') },
  ...BEPUSDT_TRADE_TYPES,
  { value: '', label: t('payment.admin.allPaymentTypes') },
  { value: 'alipay', label: t('payment.methods.alipay') },
  { value: 'wxpay', label: t('payment.methods.wxpay') },
  { value: 'dfy_checkout', label: t('payment.dfy.provider') },
  { value: 'stripe', label: t('payment.methods.stripe') },
  { value: 'airwallex', label: t('payment.methods.airwallex') },
  { value: 'squarespace', label: t('squarespaceProvider.name') },
].filter(({ value }) => isPaymentTypeVisible(value)))

const orderTypeFilterOptions = computed(() => [
  { value: '', label: t('payment.admin.allOrderTypes') },
  { value: 'balance', label: t('payment.admin.balanceOrder') },
  { value: 'subscription', label: t('payment.admin.subscriptionOrder') },
])

let detailRequest = 0
function closeOrderDetail() {
  detailRequest++
  detailSnapshot.value = null
}

async function showOrderDetail(order: AdminOrder) {
  const request = ++detailRequest
  detailSnapshot.value = order
  detailUnavailable.value = false
  orderAuditLogs.value = []
  try {
    const res = await adminPaymentAPI.getOrder(order.id)
    if (request !== detailRequest) return
    const data = res.data
    const detail = 'order' in data ? data.order : data
    if (detail?.id !== order.id) {
      detailUnavailable.value = true
      return
    }
    detailSnapshot.value = { ...order, ...detail }
    if ('order' in data) orderAuditLogs.value = data.auditLogs ?? data.audit_logs ?? []
  } catch {
    if (request === detailRequest) detailUnavailable.value = true
  }
}

const cancelling = reactive(new Set<number>())
let sessionRevision = 0
async function handleCancelOrder(order: AdminOrder) {
  if (!canCancelOrder(order) || cancelling.has(order.id)) return
  const startedIn = sessionRevision
  const previousDetail = detailRequest
  cancelling.add(order.id)
  try {
    const { message, error } = await cancellationOutcome(adminPaymentAPI.cancelOrder(order.id))
    if (startedIn !== sessionRevision) return
    if (message === 'cancelled') {
      appStore.showSuccess(t('payment.admin.orderCancelled'))
    } else if (error) {
      appStore.showError(extractI18nErrorMessage(error, t, 'payment.errors', t('common.error')))
    }
    // Refresh independently so a slow detail lookup cannot leave a stale cancel button.
    const refresh = loadOrders()
    const canOpenDetail = previousDetail === detailRequest && !showRefundDialog.value
    if (selectedOrder.value?.id === order.id || (message !== 'cancelled' && canOpenDetail)) {
      await showOrderDetail(order)
    }
    await refresh
  } finally {
    cancelling.delete(order.id)
  }
}

async function handleRetryOrder(order: PaymentOrder) {
  if (order.subscription_restart_review) return
  const confirmedReview = Boolean(order.payment_review_required || order.coupon?.review_required)
  const confirmationKey = order.payment_review_required ? 'payment.admin.paymentReviewConfirm' : 'coupon.honorConfirm'
  if (confirmedReview && !window.confirm(t(confirmationKey))) return
  try { await adminPaymentAPI.retryRecharge(order.id, confirmedReview); appStore.showSuccess(t('payment.admin.retrySuccess')); loadOrders() }
  catch (err: unknown) { appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
}

function openRefundDialog(order: PaymentOrder) {
  refundOrder.value = { ...order }
  refundRequireForce.value = false
  refundWarning.value = ''
  showRefundDialog.value = true
}

function closeRefundDialog() {
  if (refundSubmitting.value) return
  resetRefundDialog()
}

function resetRefundDialog() {
  refundOrder.value = null
  showRefundDialog.value = false
  refundRequireForce.value = false
  refundWarning.value = ''
}

function isRefundPendingWarning(warning: string | undefined): boolean {
  return /pending|处理中|待/.test(String(warning || '').toLowerCase())
}

function handleRefund(data: { amount: number; reason: string; deduct_balance: boolean; force: boolean }, orderId: number) {
  if (refundOrder.value?.id !== orderId) return
  const review = reviewRefund(refundOrder.value, data.amount, data.deduct_balance)
  if (!review.canSubmit || (refundRequireForce.value && !data.force)) return
  const payload = { amount: data.amount, reason: data.reason, deduct_balance: review.deductBalance, force: data.force }
  return refundAction.run(async (isCurrent) => {
    try {
      const res = await adminPaymentAPI.refundOrder(orderId, payload)
      if (!isCurrent()) return
      if (res.data.success || isRefundPendingWarning(res.data.warning)) {
        appStore.showSuccess(t(res.data.success ? 'payment.admin.refundSuccess' : 'payment.admin.refundPending'))
        resetRefundDialog()
        loadOrders()
        return
      }
      if (res.data.require_force) {
        refundRequireForce.value = true
        refundWarning.value = res.data.warning || ''
        return
      }
      appStore.showError(res.data.warning || t('common.error'))
    } catch (err: unknown) {
      if (isCurrent()) appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
    }
  })
}

async function handleQueryRefund(order: PaymentOrder) {
  if (refundQueryingIds.value.has(order.id)) return
  refundQueryingIds.value = new Set(refundQueryingIds.value).add(order.id)
  try {
    const res = await adminPaymentAPI.queryRefund(order.id)
    if (res.data.success) {
      appStore.showSuccess(t('payment.admin.refundSuccess'))
    } else if (isRefundPendingWarning(res.data.warning)) {
      appStore.showSuccess(t('payment.admin.refundPending'))
    } else {
      appStore.showError(res.data.warning || t('common.error'))
    }
    loadOrders()
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    const next = new Set(refundQueryingIds.value)
    next.delete(order.id)
    refundQueryingIds.value = next
  }
}

function formatDateTime(dateStr: string): string { return formatOrderDateTime(dateStr) }

onMounted(() => resetOrders())
const refundAction = useConfirmedAction(() => ({ active: showRefundDialog.value, identity: refundOrder.value?.id }))
const refundSubmitting = refundAction.busy
const orderSession = useConfirmationContext(() => ({ active: true, identity: contextUserId.value }))
watch(orderSession, resetRefundDialog, { deep: true, flush: 'sync' })
watch([orderSession, appliedOrderSearch, orderFilters], () => {
  sessionRevision++
  closeOrderDetail()
}, { deep: true, flush: 'sync' })
onScopeDispose(() => {
  sessionRevision++
  detailRequest++
})
</script>

<style scoped>
.order-facts { display: grid; gap: 12px; }
.order-facts > div { display: grid; grid-template-columns: 6.5rem minmax(0, 1fr); gap: 16px; }
.order-facts dt { color: var(--ritel-muted); }
.order-facts dd { overflow-wrap: anywhere; }
</style>
