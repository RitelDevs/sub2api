<template>
  <component :is="embedded ? 'section' : AppLayout">
    <template v-if="!embedded" #actions><button type="button" class="btn btn-primary" @click="router.push('/purchase')">{{ bt('billing.purchase') }}</button></template>
    <div class="open-page">
      <div class="flex flex-wrap items-center gap-2">
        <div class="flex flex-wrap gap-2" role="group" :aria-label="t('payment.orders.status')">
          <button v-for="option in statusFilters" :key="option.value" type="button" class="chip" :data-on="currentFilter === option.value" :aria-pressed="currentFilter === option.value" @click="setFilter(option.value)">{{ option.label }}</button>
        </div>
        <div class="ml-auto flex items-center gap-2">
          <div ref="tableToolbarTarget" class="min-w-0" />
          <RefreshButton :spinning="loading || refreshing" :disabled="loading || refreshing" @click="fetchOrders" />
        </div>
      </div>

      <OrderTable :orders="orders" :loading="loading">
        <template #actions="{ row }">
          <div class="flex flex-wrap items-center gap-1 whitespace-nowrap">
            <button v-if="row.payment_type === 'squarespace' && (row.retail_quote?.payment_claim_mode || row.payment_claim_mode) === 'receipt_otp'" type="button" data-test="open-square-order" class="btn btn-ghost btn-sm" @click="openResult(row)">{{ t(['PENDING', 'EXPIRED'].includes(row.status) ? 'paymentRetail.claim.openOrder' : 'paymentRetail.claim.viewResult') }}</button>
            <RouterLink v-else-if="row.payment_type === 'binance_pay'" :to="{ path: '/payment/binance', query: { order_id: String(row.id) } }" class="btn btn-ghost btn-sm">{{ t('payment.binancePay.openOrder') }}</RouterLink>
            <RouterLink v-else-if="row.payment_type === 'okx_pay'" :to="{ path: '/payment/okx', query: { order_id: String(row.id) } }" class="btn btn-ghost btn-sm">{{ t('payment.okxPay.openOrder') }}</RouterLink>
            <button v-else type="button" data-test="view-original-order" class="btn btn-ghost btn-sm" @click="openResult(row)">{{ t('paymentRetail.claim.viewResult') }}</button>
            <button v-if="row.status === 'PENDING'" type="button" class="btn btn-ghost btn-sm" @click="handleCancel(row.id)">{{ t('payment.orders.cancel') }}</button>
            <MoreActions v-if="canContactSupport || canRequestRefund(row)">
              <router-link v-if="canContactSupport" :to="{ path: '/support-tickets', query: { order_id: String(row.id) } }">{{ bt('billing.support') }}</router-link>
              <button v-if="canRequestRefund(row)" type="button" @click="openRefundDialog(row)">{{ t('payment.orders.requestRefund') }}</button>
            </MoreActions>
          </div>
        </template>
      </OrderTable>

      <InfiniteListSentinel :loading="loading || loadingMore || refreshing" :error="listError" :has-more="hasMore" @load-more="loadMore" @retry="retry" />
    </div>

    <!-- Cancel Confirm Dialog -->
    <ConfirmDialog :show="!!cancelTargetId" :busy="cancelAction.busy.value || actionLoading" :title="t('payment.orders.cancel')"
      :message="t(orders.find(order => order.id === cancelTargetId)?.payment_type === 'squarespace' ? 'paymentRetail.claim.cancelHint' : 'payment.confirmCancel')"
      :confirm-text="t('payment.orders.cancel')" danger @confirm="confirmCancel" @cancel="closeCancelDialog" />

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
import { provide, ref, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores'
import { useAuthStore } from '@/stores/auth'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import { billingMessages } from '@/components/user/billingNavigation'
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import type { PaymentOrder } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useConfirmedAction, useConfirmationContext } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import OrderTable from '@/components/payment/OrderTable.vue'

withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })
const { t } = useI18n()
const tableToolbarTarget = ref<HTMLElement | null>(null)
provide('tableToolbarTarget', tableToolbarTarget)
const { t: bt } = useI18n({ useScope: 'local', messages: billingMessages })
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
const fetchOrders = () => refresh()
function setFilter(status: string) { if (status === currentFilter.value) return; currentFilter.value = status; void reset() }
function openResult(order: PaymentOrder) { return router.push({ path: '/payment/result', query: { order_id: String(order.id) } }) }

function handleCancel(orderId: number) { if (!actionLoading.value) cancelTargetId.value = orderId }
function closeCancelDialog() { if (!actionLoading.value) cancelTargetId.value = null }
function closeRefundDialog() { if (!actionLoading.value) refundTarget.value = null }

function confirmCancel() {
  if (actionLoading.value || !cancelTargetId.value) return
  const id = cancelTargetId.value
  return cancelAction.run(async (isCurrent) => {
    actionLoading.value = true
    try {
      await paymentAPI.cancelOrder(id)
      if (!isCurrent()) return
      appStore.showSuccess(t('common.success'))
      cancelTargetId.value = null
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
  if (order.payment_type === 'squarespace' || order.order_type === 'subscription') return false
  if (order.status !== 'COMPLETED') return false
  if (!order.provider_instance_id) return false
  return refundEligibleProviders.value.has(order.provider_instance_id)
}

async function loadRefundEligibility() {
  try {
    const res = await paymentAPI.getRefundEligibleProviders()
    refundEligibleProviders.value = new Set(res.data.provider_instance_ids || [])
  } catch { /* ignore — default to hiding refund button */ }
}

onMounted(() => { fetchOrders(); loadRefundEligibility() })
const cancelAction = useConfirmedAction(() => ({ active: cancelTargetId.value !== null, identity: cancelTargetId.value }))
const refundAction = useConfirmedAction(() => ({ active: refundTarget.value !== null, identity: refundTarget.value?.id }))
const orderSession = useConfirmationContext(() => ({ active: true, identity: authStore.user?.id }))
watch(orderSession, () => { cancelTargetId.value = null; refundTarget.value = null; refundReason.value = '' }, { deep: true, flush: 'sync' })
</script>
