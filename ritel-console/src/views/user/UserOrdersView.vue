<template>
  <component :is="embedded ? 'section' : AppLayout">
    <template v-if="!embedded" #actions><button type="button" class="btn btn-primary" @click="router.push('/purchase')">{{ bt('billing.purchase') }}</button></template>
    <TablePageLayout class="order-list">
      <template #filters>
        <FilterBar>
          <div class="hidden flex-wrap gap-2 sm:flex" role="group" :aria-label="t('payment.orders.status')">
            <button v-for="option in statusFilters" :key="option.value" type="button" class="chip" :data-on="currentFilter === option.value" :aria-pressed="currentFilter === option.value" @click="setFilter(option.value)">{{ option.label }}</button>
          </div>
          <select class="input sm:hidden" :value="currentFilter" :aria-label="t('payment.orders.status')" @change="setFilter(($event.target as HTMLSelectElement).value)">
            <option v-for="option in statusFilters" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
          <template #tools><RefreshButton :spinning="loading || refreshing" :disabled="loading || refreshing" @click="fetchOrders" /></template>
        </FilterBar>
      </template>
      <template #table>
        <EmptyState v-if="listError && !orders.length" :title="bt('ordersFailure')" :action-text="t('common.retry')" :action-icon="false" @action="retry" />
        <UserOrderTable v-else :orders="ordered" :loading="loading">
          <template #actions="{ row }">
            <div class="flex flex-wrap items-center gap-1">
              <RouterLink v-if="transferRoute(row)" :to="transferRoute(row)!" class="btn btn-sm" :class="actionStyle(row)">
                {{ t(row.payment_type === 'binance_pay' ? 'payment.binancePay.openOrder' : 'payment.okxPay.openOrder') }}
              </RouterLink>
              <button v-else type="button" :data-test="isReceiptOrder(row) ? 'open-square-order' : 'view-original-order'" class="btn btn-sm" :class="actionStyle(row)" @click="openResult(row)">
                {{ resultLabel(row) }}
              </button>
              <MoreActions v-if="canCancelOrder(row) || canContactSupport || canRequestRefund(row)">
                <router-link v-if="canContactSupport" class="btn btn-ghost btn-sm" :to="{ path: '/support-tickets', query: { order_id: String(row.id) } }">{{ bt('billing.support') }}</router-link>
                <button v-if="canRequestRefund(row)" type="button" class="btn btn-ghost btn-sm" @click="openRefundDialog(row)">{{ t('payment.orders.requestRefund') }}</button>
                <button v-if="canCancelOrder(row)" type="button" class="btn btn-danger btn-sm" @click="handleCancel(row.id)">{{ t('payment.orders.cancel') }}</button>
              </MoreActions>
            </div>
          </template>
        </UserOrderTable>
        <InfiniteListSentinel v-if="!listError || orders.length" :loading="loading || loadingMore || refreshing" :progress="orders.length" :error="listError" :has-more="hasMore" @load-more="loadMore" @retry="retry" />
      </template>
    </TablePageLayout>

    <!-- Cancel Confirm Dialog -->
    <ConfirmDialog :show="!!cancelTargetId" :busy="cancelAction.busy.value || actionLoading" :title="`${t('payment.orders.cancel')} #${cancelTargetId}`"
      :message="t(orders.find(order => order.id === cancelTargetId)?.payment_type === 'squarespace' ? 'paymentRetail.claim.cancelHint' : 'payment.confirmCancel')"
      :confirm-text="t('payment.orders.cancel')" :cancel-text="bt('keepOrder')" danger @confirm="confirmCancel" @cancel="closeCancelDialog" />

    <!-- Refund Dialog -->
    <BaseDialog :show="!!refundTarget" :title="t('payment.orders.requestRefund')" :close-on-escape="!actionLoading" :show-close-button="!actionLoading" @close="closeRefundDialog">
      <div v-if="refundTarget" data-test="refund-summary" class="grid gap-5">
        <dl class="grid gap-2">
          <div class="flex justify-between"><dt class="text-ink-muted">{{ t('payment.orders.orderId') }}</dt><dd class="font-semibold">#{{ refundTarget.id }}</dd></div>
          <div class="flex justify-between"><dt class="text-ink-muted">{{ t('payment.orders.actualPaid') }}</dt><dd class="font-semibold">{{ formatPaymentAmount(refundTarget.pay_amount, refundTarget.currency || refundTarget.retail_quote?.currency) }}</dd></div>
        </dl>
        <label>
          <span class="input-label">{{ t('payment.refundReason') }}</span>
          <textarea v-model="refundReason" :disabled="actionLoading" rows="3" class="input" :placeholder="t('payment.refundReasonPlaceholder')" />
        </label>
      </div>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button class="btn btn-secondary" @click="closeRefundDialog" :disabled="actionLoading">{{ t('common.cancel') }}</button>
          <button class="btn btn-primary" :disabled="actionLoading || !refundReason.trim()" @click="confirmRefund">{{ actionLoading ? t('common.processing') : t('payment.orders.requestRefund') }}</button>
        </div>
      </template>
    </BaseDialog>
  </component>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import MoreActions from '@/components/common/MoreActions.vue'
import { formatPaymentAmount } from '@/components/payment/currency'
import { ref, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores'
import { useAuthStore } from '@/stores/auth'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import FilterBar from '@/components/common/FilterBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { usePurchaseCopy } from './purchases/messages'
import { isReceiptOrder, transferRoute } from './purchases/orders'
import { canCancelOrder, isPaidOrderOnHold, needsReview } from '@/components/payment/orderPaymentState'
import { cancelAndReconcile, clearPaymentRecoverySnapshot, markPaymentConfirmation, paymentResultRoute, paymentStorage } from '@/components/payment/paymentFlow'
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import type { PaymentOrder } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useConfirmedAction, useConfirmationContext } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import UserOrderTable from './purchases/UserOrderTable.vue'

withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })
const { t } = useI18n()
const bt = usePurchaseCopy()
const router = useRouter()
const appStore = useAppStore()
const authStore = useAuthStore()
const canContactSupport = computed(() => authStore.user?.role === 'user' && resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.supportTickets))

const actionLoading = ref(false)
const refundEligibleProviders = ref<Set<string>>(new Set())
const currentFilter = ref('')
const cancelTargetId = ref<number | null>(null)
const refundTarget = ref<PaymentOrder | null>(null)
const refundReason = ref('')

const statusFilters = computed(() => [
  { value: '', label: t('common.all') },
  { value: 'PENDING', label: t('payment.status.pending') },
  { value: 'COMPLETED', label: t('payment.status.completed') },
  { value: 'FAILED', label: t('payment.status.failed') },
  { value: 'REFUNDED', label: t('payment.status.refunded') },
])

const { items: orders, loading, loadingMore, refreshing, error: listError, hasMore, loadMore, retry, reset, refresh } = useInfiniteList<PaymentOrder>({
  pageSize: 50,
  keyOf: order => order.id,
  fetchPage: async page => {
    const res = await paymentAPI.getMyOrders({ page, page_size: 50, status: currentFilter.value || undefined })
    return { items: res.data.items || [], total: res.data.total || 0 }
  },
})
// Preserve server order within each group, including across appended pages.
const ordered = computed(() => [
  ...orders.value.filter(row => row.status === 'PENDING'),
  ...orders.value.filter(row => row.status !== 'PENDING'),
])
const actionStyle = (row: PaymentOrder) => row.status === 'PENDING' ? 'btn-tonal' : 'btn-ghost'
function resultLabel(row: PaymentOrder) {
  if (needsReview(row) || isPaidOrderOnHold(row) || row.status === 'FAILED' || row.status === 'REFUND_FAILED') return bt('resolve')
  if (canCancelOrder(row) || (isReceiptOrder(row) && row.status === 'EXPIRED')) return t('paymentRetail.claim.openOrder')
  if (['PENDING', 'PAID', 'RECHARGING'].includes(row.status)) return bt('checkStatus')
  return t('paymentRetail.claim.viewResult')
}
const fetchOrders = () => refresh()
function setFilter(status: string) {
  if (status === currentFilter.value) return
  currentFilter.value = status
  void reset()
}
function openResult(order: PaymentOrder) { return router.push({ path: '/payment/result', query: { order_id: String(order.id) } }) }

function handleCancel(orderId: number) {
  if (!actionLoading.value) cancelTargetId.value = orderId
}
function closeCancelDialog() { if (!actionLoading.value) cancelTargetId.value = null }
function closeRefundDialog() { if (!actionLoading.value) refundTarget.value = null }

function confirmCancel() {
  if (actionLoading.value || !cancelTargetId.value) return
  const id = cancelTargetId.value
  if (!orders.value.some(order => order.id === id && canCancelOrder(order))) return closeCancelDialog()
  return cancelAction.run(async (isCurrent) => {
    actionLoading.value = true
    try {
      const storage = paymentStorage()
      const { message, error, confirmation } = await cancelAndReconcile(id, () => paymentAPI.cancelOrder(id))
      if (!isCurrent()) return
      cancelTargetId.value = null
      if (message !== 'cancelled') {
        if (message === 'already_paid') markPaymentConfirmation(storage, id, 'paid')
        if (error) appStore.showError(extractI18nErrorMessage(error, t, 'payment.errors', t('common.error')))
        await router.push(paymentResultRoute(id, confirmation))
        return
      }
      clearPaymentRecoverySnapshot(storage, { id })
      appStore.showSuccess(t('payment.qr.cancelled'))
      await fetchOrders()
    } catch (err: unknown) {
      if (isCurrent()) appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
    } finally { actionLoading.value = false }
  })
}

function openRefundDialog(order: PaymentOrder) {
  if (actionLoading.value) return
  refundTarget.value = { ...order }
  refundReason.value = ''
}

function confirmRefund() {
  if (actionLoading.value || !refundTarget.value || !refundReason.value.trim()) return
  const id = refundTarget.value.id
  if (!orders.value.some(order => order.id === id && canRequestRefund(order))) return closeRefundDialog()
  const reason = refundReason.value.trim()
  return refundAction.run(async (isCurrent) => {
    actionLoading.value = true
    try {
      await paymentAPI.requestRefund(id, { reason })
      if (!isCurrent()) return
      appStore.showSuccess(t('common.success'))
      refundTarget.value = null
      refundReason.value = ''
      await fetchOrders()
    } catch (err: unknown) {
      if (isCurrent()) appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
    } finally { actionLoading.value = false }
  })
}

function canRequestRefund(order: PaymentOrder): boolean {
  if (order.payment_type === 'dfy_checkout' || order.payment_type === 'squarespace' || order.order_type === 'subscription') return false
  if (order.status !== 'COMPLETED') return false
  if (!order.provider_instance_id) return false
  return refundEligibleProviders.value.has(order.provider_instance_id)
}

async function loadRefundEligibility() {
  const owner = authStore.user?.id
  refundEligibleProviders.value = new Set()
  try {
    const res = await paymentAPI.getRefundEligibleProviders()
    if (owner === authStore.user?.id) refundEligibleProviders.value = new Set(res.data.provider_instance_ids || [])
  } catch { /* ignore — default to hiding refund button */ }
}

onMounted(() => { fetchOrders(); loadRefundEligibility() })
watch(() => authStore.user?.id, () => { void reset(); void loadRefundEligibility() })
const cancelAction = useConfirmedAction(() => ({ active: cancelTargetId.value !== null, identity: cancelTargetId.value }))
const refundAction = useConfirmedAction(() => ({ active: refundTarget.value !== null, identity: refundTarget.value?.id }))
const orderSession = useConfirmationContext(() => ({ active: true, identity: authStore.user?.id }))
watch(orderSession, () => { cancelTargetId.value = null; refundTarget.value = null; refundReason.value = '' }, { deep: true, flush: 'sync' })
</script>

<style scoped>
.order-list :deep(.table-row[data-pending]) { --table-row-background: var(--ritel-orange-container); }
.order-list :deep(.table-record[data-pending]) { background: var(--ritel-orange-container); }
.order-list :deep(.table-record .table-details-toggle) { min-height: 44px; }
@media (max-width: 767px) {
  .order-list :deep(.table-record > div) { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 12px; }
  .order-list :deep(.table-record > div > *) { grid-column: 1 / -1; margin: 0; }
  .order-list :deep(.is-actions:has(+ .table-details-toggle)) { grid-column: 1; }
  .order-list :deep(.is-actions + .table-details-toggle) { grid-column: 2; place-self: center end; }
  .order-list :deep(.is-actions .table-record-value > div) { justify-content: flex-start; }
  .order-list :deep(.is-actions .btn) { white-space: normal; }
  .order-list :deep(.table-record-field[data-field='pay_amount']) { grid-template-columns: minmax(0, 1fr); }
  .order-list :deep([data-field='pay_amount'] .table-record-label) { display: none; }
  .order-list :deep(.table-record-value .order-amount) { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 1.125rem; }
  .order-list :deep(.order-amount .cell-note) { order: -1; text-align: left; margin: 0; }
}
</style>
