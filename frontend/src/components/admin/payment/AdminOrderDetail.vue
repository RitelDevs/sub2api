<template>
  <BaseDialog
    :show="show"
    :title="t('payment.admin.orderDetail')"
    width="wide"
    @close="emit('close')"
  >
    <div v-if="order" class="space-y-4">
      <div class="grid grid-cols-2 gap-4">
        <div>
          <p class="text-xs text-ink-muted">{{ t('payment.orders.orderId') }}</p>
          <p class="font-mono text-sm font-medium text-ink">#{{ order.id }}</p>
        </div>
        <div>
          <p class="text-xs text-ink-muted">{{ t('payment.orders.status') }}</p>
          <span :class="['badge', statusBadgeClass(order.status)]">
            {{ t('payment.status.' + order.status.toLowerCase(), order.status) }}
          </span>
        </div>
        <AdminRetailOrderAmounts v-if="order.retail_quote" :quote="order.retail_quote" :order="order" class="col-span-2" />
        <template v-else>
        <div>
          <p class="text-xs text-ink-muted">{{ t('payment.orders.baseAmount') }}</p>
          <p class="text-sm font-medium text-ink">{{ paymentAmountSymbol }}{{ formatDisplayAmount(baseAmount, 2) }}</p>
        </div>
        <div v-if="order.fee_rate > 0">
          <p class="text-xs text-ink-muted">{{ t('payment.orders.fee') }} ({{ order.fee_rate }}%)</p>
          <p class="text-sm font-medium text-ink">{{ paymentAmountSymbol }}{{ formatDisplayAmount(feeAmount, 2) }}</p>
        </div>
        <div>
          <p class="text-xs text-ink-muted">{{ t('payment.orders.payAmount') }}</p>
          <p class="text-sm font-medium text-ink">{{ paymentAmountSymbol }}{{ formatDisplayAmount(order.pay_amount, 2) }}</p>
        </div>
        <div v-if="(order.bonus_amount ?? 0) > 0">
          <p class="text-xs text-ink-muted">{{ t('payment.orders.bonusAmount') }}</p>
          <p class="text-sm font-medium text-[var(--ritel-orange-deep)]">+{{ creditedAmountSymbol }}{{ formatDisplayAmount((order.bonus_amount ?? 0), 2) }}</p>
        </div>
        <div v-if="order.amount !== order.pay_amount || (order.bonus_amount ?? 0) > 0">
          <p class="text-xs text-ink-muted">{{ t('payment.orders.creditedAmount') }}</p>
          <p class="text-sm font-medium text-ink">{{ creditedAmountSymbol }}{{ formatDisplayAmount(order.amount, 2) }}</p>
        </div>
        </template>
        <div>
          <p class="text-xs text-ink-muted">{{ t('payment.orders.paymentMethod') }}</p>
          <p class="text-sm text-ink">
            {{ order.payment_type === 'gelv_alipay' ? t('gelv.alipayName') : order.payment_type === 'gelv' ? t('gelv.name') : order.payment_type === 'squarespace' ? t('squarespaceProvider.name') : t('payment.methods.' + order.payment_type, order.payment_type) }}
          </p>
        </div>
        <div>
          <p class="text-xs text-ink-muted">{{ t('payment.admin.orderType') }}</p>
          <p class="text-sm text-ink">
            {{ t('payment.admin.' + order.order_type + 'Order', order.order_type) }}
          </p>
        </div>
        <div>
          <p class="text-xs text-ink-muted">{{ t('payment.orders.userId') }}</p>
          <p class="text-sm text-ink">#{{ order.user_id }}</p>
        </div>
        <div>
          <p class="text-xs text-ink-muted">{{ t('payment.orders.createdAt') }}</p>
          <p class="text-sm text-ink">{{ formatDateTime(order.created_at) }}</p>
        </div>
        <div v-if="!hasOrderPayment(order)">
          <p class="text-xs text-ink-muted">{{ t('payment.admin.expiresAt') }}</p>
          <p class="text-sm text-ink">{{ formatDateTime(order.expires_at) }}</p>
        </div>
        <div v-if="order.paid_at">
          <p class="text-xs text-ink-muted">{{ t('payment.admin.paidAt') }}</p>
          <p class="text-sm text-ink">{{ formatDateTime(order.paid_at) }}</p>
        </div>
        <div v-if="order.completed_at">
          <p class="text-xs text-ink-muted">{{ t('payment.admin.completedAt') }}</p>
          <p class="text-sm text-ink">{{ formatDateTime(order.completed_at) }}</p>
        </div>
      </div>

      <div
        v-if="order.refund_amount"
        class="rounded-[18px] bg-[var(--ritel-rose-container)] p-3"
      >
        <AppHeading as="h4" variant="minor" class="mb-2 text-[var(--ritel-danger)]">
          {{ t('payment.admin.refundInfo') }}
        </AppHeading>
        <div class="grid grid-cols-2 gap-2 text-sm">
          <div>
            <span class="text-[var(--ritel-danger)]">{{ t('payment.admin.refundAmount') }}:</span>
            <span class="ml-1 font-medium text-[var(--ritel-danger)]">{{ creditedAmountSymbol }}{{ formatDisplayAmount(order.refund_amount, 2) }}</span>
          </div>
          <div v-if="order.refund_reason" class="col-span-2">
            <span class="text-[var(--ritel-danger)]">{{ t('payment.admin.refundReason') }}:</span>
            <span class="ml-1 text-[var(--ritel-danger)]">{{ order.refund_reason }}</span>
          </div>
        </div>
      </div>

      <div class="flex items-center justify-end gap-2 pt-4">
        <button
          v-if="order.status === 'PENDING'"
          @click="emit('cancel', order)"
          class="btn btn-sm rounded-md bg-[var(--ritel-gold-container)] px-3 py-1.5 text-sm text-[var(--ritel-gold-deep)] hover:bg-surface-3"
        >
          {{ t('payment.orders.cancel') }}
        </button>
        <button
          v-if="order.status === 'FAILED'"
          @click="emit('retry', order)"
          class="btn btn-sm btn-secondary"
        >
          {{ t('payment.admin.retry') }}
        </button>
<MoreActions>        <button
          v-if="canRefund(order)"
          @click="emit('refund', order)"
          class="btn btn-sm rounded-md bg-[var(--ritel-rose-container)] px-3 py-1.5 text-sm text-[var(--ritel-danger)] hover:bg-surface-3"
        >
          {{ t('payment.admin.refund') }}
        </button></MoreActions>
      </div>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'

import MoreActions from '@/components/common/MoreActions.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import AdminRetailOrderAmounts from './AdminRetailOrderAmounts.vue'
import { hasOrderPayment } from './adminOrderDetail'
import type { PaymentOrder } from '@/types/payment'
import { statusBadgeClass, canRefund as canRefundStatus, formatOrderDateTime } from '@/components/payment/orderUtils'
import { currencySymbol } from '@/components/payment/currency'

const { t } = useI18n()

const props = defineProps<{
  show: boolean
  order: PaymentOrder | null
}>()

const creditedAmountSymbol = currencySymbol('USD')

const paymentAmountSymbol = computed(() => currencySymbol(props.order?.currency))

/** 充值金额 (base amount before fee) = pay_amount - fee = pay_amount / (1 + fee_rate/100) */
const baseAmount = computed(() => {
  if (!props.order || props.order.retail_quote) return 0
  const feeRate = Number(props.order.fee_rate) || 0
  if (feeRate <= 0) return props.order.pay_amount
  return props.order.pay_amount / (1 + feeRate / 100)
})

/** 手续费 = pay_amount - baseAmount */
const feeAmount = computed(() => {
  if (!props.order || props.order.retail_quote) return 0
  const feeRate = Number(props.order.fee_rate) || 0
  if (feeRate <= 0) return 0
  return props.order.pay_amount - baseAmount.value
})

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'cancel', order: PaymentOrder): void
  (e: 'retry', order: PaymentOrder): void
  (e: 'refund', order: PaymentOrder): void
}>()

function canRefund(order: PaymentOrder): boolean {
  return order.payment_type !== 'squarespace' && canRefundStatus(order.status)
}

function formatDateTime(dateStr: string): string {
  return formatOrderDateTime(dateStr)
}
</script>
