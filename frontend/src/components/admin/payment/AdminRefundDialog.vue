<template>
  <BaseDialog :show="show" :title="t('payment.admin.refundOrder')" :description="order ? `#${order.id}` : undefined" width="normal" :close-on-escape="!interactionLocked" :show-close-button="!interactionLocked" @close="cancel">
    <form id="refund-form" :aria-busy="interactionLocked" @submit.prevent="handleSubmit">
      <fieldset :disabled="interactionLocked" class="min-w-0 space-y-5">
        <dl class="grid grid-cols-2 gap-4 rounded-[22px] bg-surface-2 p-5">
          <div><dt class="text-sm text-ink-muted">{{ t('payment.orders.payAmount') }}</dt><dd class="text-xl font-bold">{{ paymentAmountSymbol }}{{ formatDisplayAmount(order?.pay_amount, 2) }}</dd></div>
          <div><dt class="text-sm text-ink-muted">{{ t('payment.orders.creditedAmount') }}</dt><dd class="text-xl font-bold">{{ creditedAmountSymbol }}{{ formatDisplayAmount(order?.amount, 2) }}</dd></div>
          <div v-if="actuallyRefunded > 0"><dt class="text-sm text-ink-muted">{{ t('payment.admin.alreadyRefunded') }}</dt><dd class="font-semibold">{{ creditedAmountSymbol }}{{ actuallyRefunded.toFixed(2) }}</dd></div>
          <div v-if="form.deduct_balance && userBalance != null"><dt class="text-sm text-ink-muted">{{ t('payment.admin.userBalance') }}</dt><dd class="font-semibold">{{ creditedAmountSymbol }}{{ formatDisplayAmount(userBalance, 2) }}</dd></div>
        </dl>

        <div v-if="order?.refund_requested_at || order?.refund_request_reason">
          <p class="input-label">{{ t('payment.admin.refundRequestInfo') }}</p>
          <p v-if="order?.refund_request_reason">{{ order.refund_request_reason }}</p>
          <p v-if="order?.refund_requested_at" class="text-sm text-ink-muted">{{ formatDateTime(order.refund_requested_at) }}</p>
        </div>

        <div>
          <label :for="fieldLabelScope + '-amount'" class="input-label">{{ t('payment.admin.refundAmount') }} ({{ creditedAmountSymbol }})</label>
          <input :id="fieldLabelScope + '-amount'" v-model.number="form.amount" type="number" step="0.01" min="0.01" :max="maxRefundable" class="input" required :aria-describedby="fieldLabelScope + '-max'" />
          <p :id="fieldLabelScope + '-max'" class="input-hint">{{ t('payment.admin.maxRefundable') }} {{ creditedAmountSymbol }}{{ maxRefundable.toFixed(2) }}</p>
        </div>

        <div>
          <label :for="fieldLabelScope + '-reason'" class="input-label">{{ t('payment.admin.refundReason') }}</label>
          <textarea :id="fieldLabelScope + '-reason'" v-model="form.reason" rows="2" class="input" :placeholder="t('payment.admin.refundReasonPlaceholder')" required></textarea>
        </div>

        <div>
          <label for="deduct-balance" class="flex min-h-11 cursor-pointer items-center gap-3">
            <input id="deduct-balance" v-model="form.deduct_balance" type="checkbox" />
            <span class="font-semibold">{{ t('payment.admin.deductBalance') }}</span>
          </label>
          <p v-if="!form.deduct_balance" class="text-sm text-ink-muted">{{ t('payment.admin.noDeduction') }}</p>
          <p v-else-if="balanceInsufficient" class="text-[var(--ritel-danger)]">{{ t('payment.admin.insufficientBalance') }}</p>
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
      <button type="submit" form="refund-form" class="btn btn-danger" :disabled="interactionLocked || form.amount <= 0 || (requireForce && !form.force)">{{ submitting ? t('common.processing') : t('payment.admin.confirmRefund') }}</button>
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
import { currencySymbol } from '@/components/payment/currency'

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

const paymentAmountSymbol = computed(() => currencySymbol(props.order?.currency))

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

const balanceInsufficient = computed(() => {
  if (props.userBalance == null || !props.order) return false
  return props.userBalance < form.amount
})

watch(() => [props.show, props.order?.id] as const, ([show]) => {
  accepting.value = false
  if (show && props.order) {
    // For REFUND_REQUESTED, pre-fill with the requested amount
    if (props.order.status === 'REFUND_REQUESTED' && props.order.refund_amount) {
      form.amount = props.order.refund_amount
    } else {
      form.amount = maxRefundable.value
    }
    form.reason = props.order.refund_request_reason || ''
    form.deduct_balance = true
    form.force = false
  }
}, { immediate: true, flush: 'sync' })

function formatDateTime(dateStr: string): string {
  return formatOrderDateTime(dateStr)
}

function handleSubmit() {
  if (!props.show || !props.order || interactionLocked.value) return
  if (form.amount <= 0 || form.amount > maxRefundable.value) return
  if (props.requireForce && !form.force) return
  accepting.value = true
  emit('confirm', { ...form }, props.order.id)
  void nextTick(() => { if (!props.submitting) accepting.value = false })
}
</script>
