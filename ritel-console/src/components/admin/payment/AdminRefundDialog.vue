<template>
  <BaseDialog :show="show" :title="t('payment.admin.refundOrder')" :description="order ? `#${order.id}` : undefined" width="normal" :close-on-escape="!interactionLocked" :show-close-button="!interactionLocked" @close="cancel">
    <form id="refund-form" :aria-busy="interactionLocked" @submit.prevent="handleSubmit">
      <fieldset :disabled="interactionLocked" class="min-w-0 space-y-5">
        <dl class="grid grid-cols-2 gap-4 rounded-[22px] bg-surface-2 p-5">
          <div><dt class="text-sm text-ink-muted">{{ t('payment.orders.payAmount') }}</dt><dd class="break-words text-xl font-bold">{{ order ? formatPaymentAmount(order.pay_amount, order.currency) : '—' }}</dd></div>
          <div><dt class="text-sm text-ink-muted">{{ t(subscription ? 'payment.admin.orderAmount' : 'payment.orders.creditedAmount') }}</dt><dd class="break-words text-xl font-bold">{{ creditedAmountSymbol }}{{ formatDisplayAmount(order?.amount, 2) }}</dd></div>
          <div v-if="actuallyRefunded > 0"><dt class="text-sm text-ink-muted">{{ t('payment.admin.alreadyRefunded') }}</dt><dd class="font-semibold">{{ creditedAmountSymbol }}{{ actuallyRefunded.toFixed(2) }}</dd></div>
          <div v-if="!subscription && review.deductBalance && userBalance != null"><dt class="text-sm text-ink-muted">{{ t('payment.admin.userBalance') }}</dt><dd class="font-semibold">{{ creditedAmountSymbol }}{{ formatDisplayAmount(userBalance, 2) }}</dd></div>
        </dl>

        <div v-if="order?.refund_requested_at || order?.refund_request_reason">
          <p class="input-label">{{ t('payment.admin.refundRequestInfo') }}</p>
          <p v-if="order?.refund_request_reason">{{ order.refund_request_reason }}</p>
          <p v-if="order?.refund_requested_at" class="text-sm text-ink-muted">{{ formatDateTime(order.refund_requested_at) }}</p>
        </div>

        <div>
          <label :for="fieldLabelScope + '-amount'" class="input-label">{{ t('payment.admin.refundAmount') }} ({{ creditedAmountSymbol }})</label>
          <input :id="fieldLabelScope + '-amount'" v-model.number="form.amount" type="number" inputmode="decimal" step="0.01" min="0.01" :max="maxRefundable" class="input" required :aria-invalid="review.invalidAmount" :aria-describedby="fieldLabelScope + '-summary'" />
          <div :id="fieldLabelScope + '-summary'" aria-live="polite">
            <p class="input-hint">{{ t('payment.admin.maxRefundable') }} {{ creditedAmountSymbol }}{{ maxRefundable.toFixed(2) }}</p>
            <p v-if="review.estimate" class="mt-2 text-sm">{{ t('payment.admin.refundEstimate') }} · <strong class="tabular-nums">{{ review.estimate }}</strong></p>
            <p v-if="review.invalidAmount" class="text-sm text-[var(--ritel-danger)]">{{ t('payment.errors.INVALID_AMOUNT') }}</p>
          </div>
        </div>

        <div>
          <label :for="fieldLabelScope + '-reason'" class="input-label">{{ t('payment.admin.refundReason') }}</label>
          <textarea :id="fieldLabelScope + '-reason'" v-model="form.reason" rows="2" class="input" :placeholder="t('payment.admin.refundReasonPlaceholder')" required></textarea>
        </div>

        <div>
          <p v-if="isUnfulfilledRestart(order)" class="text-sm">{{ t('payment.admin.deductSubscription') }} · {{ t('common.no') }}</p>
          <label v-else for="deduct-balance" class="flex min-h-11 cursor-pointer items-center gap-3">
            <input id="deduct-balance" v-model="form.deduct_balance" type="checkbox" />
            <span class="font-semibold">{{ t(subscription ? 'payment.admin.deductSubscription' : 'payment.admin.deductBalance') }}</span>
          </label>
          <p v-if="review.partialSubscription" class="card-tone-orange rounded-[22px] px-5 py-4" role="alert">{{ t('payment.admin.partialSubscriptionReview') }}</p>
          <template v-else-if="!subscription">
            <p v-if="!review.deductBalance" class="text-sm text-ink-muted">{{ t('payment.admin.noDeduction') }}</p>
            <p v-else-if="userBalance != null && userBalance < form.amount" class="text-[var(--ritel-danger)]">{{ t('payment.admin.insufficientBalance') }}</p>
          </template>
        </div>

        <div v-if="warning || requireForce" class="card-tone-orange rounded-[22px] px-5 py-4" role="alert">
          <p v-if="warning">{{ warning }}</p>
          <label v-if="requireForce" for="force-refund" class="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
            <input id="force-refund" v-model="form.force" type="checkbox" />
            {{ t('payment.admin.forceRefund') }}
          </label>
        </div>
      </fieldset>
    </form>

    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="interactionLocked" @click="cancel">{{ t('common.cancel') }}</button>
      <button type="submit" form="refund-form" class="btn btn-danger" :disabled="!canSubmit">{{ submitting ? t('common.processing') : t('payment.admin.confirmRefund') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import { reactive, computed, watch, ref, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import type { PaymentOrder } from '@/types/payment'
import { formatOrderDateTime } from '@/components/payment/orderUtils'
import { currencySymbol, formatPaymentAmount } from '@/components/payment/currency'
import { isUnfulfilledRestart, reviewRefund } from './adminOrderDetail'

const { t } = useI18n()

const props = defineProps<{
  show: boolean
  order: PaymentOrder | null
  submitting?: boolean
  userBalance?: number | null
  requireForce?: boolean
  warning?: string
}>()

const emit = defineEmits<{
  (e: 'confirm', data: { amount: number; reason: string; deduct_balance: boolean; force: boolean }, orderId: number): void
  (e: 'cancel'): void
}>()

const accepting = ref(false)
const interactionLocked = computed(() => !!props.submitting || accepting.value)
watch(() => props.submitting, (busy, previous) => { if (previous && !busy) accepting.value = false }, { flush: 'sync' })
function cancel() { if (!interactionLocked.value) emit('cancel') }

const creditedAmountSymbol = currencySymbol('USD')

const subscription = computed(() => props.order?.order_type === 'subscription')

const form = reactive({
  amount: 0,
  reason: '',
  deduct_balance: true,
  force: false,
})

// In REFUND_REQUESTED / REFUND_PENDING status, refund_amount is requested/pending, not actually refunded.
// Only PARTIALLY_REFUNDED / REFUNDED have real refund amounts.
const actuallyRefunded = computed(() => {
  if (!props.order) return 0
  const s = props.order.status
  if (s === 'PARTIALLY_REFUNDED' || s === 'REFUNDED') return props.order.refund_amount || 0
  return 0
})

const maxRefundable = computed(() => {
  if (!props.order) return 0
  return props.order.amount - actuallyRefunded.value
})

const review = computed(() => reviewRefund(props.order, form.amount, form.deduct_balance))
const canSubmit = computed(() => props.show && !interactionLocked.value && review.value.canSubmit && (!props.requireForce || form.force))

watch(() => [props.show, props.order?.id] as const, ([show]) => {
  accepting.value = false
  if (show && props.order) {
    // An absent or zero request must never silently become a full refund.
    form.amount = ['REFUND_REQUESTED', 'REFUND_FAILED'].includes(props.order.status)
      ? props.order.refund_amount : maxRefundable.value
    form.reason = props.order.refund_request_reason || ''
    form.deduct_balance = !isUnfulfilledRestart(props.order)
    form.force = false
  }
}, { immediate: true, flush: 'sync' })

function formatDateTime(dateStr: string): string {
  return formatOrderDateTime(dateStr)
}

function handleSubmit() {
  if (!props.order || !canSubmit.value) return
  accepting.value = true
  emit('confirm', { ...form, deduct_balance: review.value.deductBalance }, props.order.id)
  void nextTick(() => { if (!props.submitting) accepting.value = false })
}
</script>
