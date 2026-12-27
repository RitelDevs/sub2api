<template>
  <DataTable :columns="columns" :data="rows" :loading="loading" :row-attrs="rowAttrs" :primary-columns="primary" row-key="id" column-order-key="table-columns:orders-user:v1">
    <template #cell-order_type="{ row }">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <strong>{{ copy(row.order_type === 'subscription' ? 'plan' : 'topUp') }}</strong>
        <span class="text-sm font-normal text-ink-muted">#{{ row.id }}</span>
        <OrderStatusBadge v-if="compact" class="ml-auto" :status="row.status" />
      </div>
      <span v-if="compact && isPaidOrderOnHold(row)" class="cell-note">{{ t('payment.status.paid') }} · {{ copy('review') }}</span>
      <span v-else-if="compact && needsReview(row)" class="cell-note">{{ copy('review') }}</span>
      <span v-else-if="compact && canCancelOrder(row) && row.expires_at" class="cell-note">{{ copy('due') }} {{ formatTimestamp(row.expires_at) }}</span>
      <span v-else-if="row.plan_id" class="cell-note">{{ copy('planNumber', { id: row.plan_id }) }}</span>
      <span v-else-if="row.status === 'PENDING'" class="cell-note">{{ t(paymentMethodI18nKey(row.payment_type), normalizePaymentMethodForDisplay(row.payment_type)) }}</span>
      <span v-else-if="compact" class="cell-note">{{ formatTimestamp(row.created_at) }}</span>
    </template>
    <template #cell-pay_amount="{ row }">
      <div class="order-amount tabular-nums">
        <template v-if="row.order_type === 'balance' && hasOrderCredit(row)">
          <span v-if="compact" class="cell-note" aria-hidden="true">{{ row.charge.label }}</span>
          <OrderAmounts :order="row" />
        </template>
        <template v-else>
          <strong>{{ row.charge.value }}</strong>
          <span class="cell-note">{{ row.charge.label }}</span>
        </template>
      </div>
    </template>
    <template #cell-status="{ row }">
      <OrderStatusBadge :status="row.status" />
      <span v-if="isPaidOrderOnHold(row)" class="cell-note">{{ t('payment.status.paid') }} · {{ copy('review') }}</span>
      <span v-else-if="needsReview(row)" class="cell-note">{{ copy('review') }}</span>
    </template>
    <template #cell-created_at="{ row }">
      <span class="tabular-nums text-ink-muted">{{ formatTimestamp(row.created_at) }}</span>
      <span v-if="!compact && canCancelOrder(row) && row.expires_at" class="cell-note">{{ copy('due') }} {{ formatTimestamp(row.expires_at) }}</span>
    </template>
    <template #cell-payment_type="{ value }">{{ t(paymentMethodI18nKey(value), normalizePaymentMethodForDisplay(value)) }}</template>
    <template #cell-out_trade_no="{ value }">
      <span class="inline-flex items-center gap-2">
        {{ displayOrderNumber(value) }}
        <button v-if="value" type="button" class="btn btn-ghost btn-icon btn-sm" :aria-label="t('common.copy')" :title="t('common.copy')" @click.stop="copyToClipboard(value)"><Icon name="copy" size="sm" /></button>
      </span>
    </template>
    <template #cell-actions="{ row }"><slot name="actions" :row="row" /></template>
    <template #empty><EmptyState :title="t('payment.orders.empty')" /></template>
  </DataTable>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useWindowSize } from '@vueuse/core'
import OrderAmounts from '@/components/payment/OrderAmounts.vue'
import { useI18n } from 'vue-i18n'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import type { Column } from '@/components/common/types'
import Icon from '@/components/icons/Icon.vue'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'
import { canCancelOrder, hasOrderCredit, isPaidOrderOnHold, needsReview } from '@/components/payment/orderPaymentState'
import { useClipboard } from '@/composables/useClipboard'
import type { PaymentOrder } from '@/types/payment'
import { displayOrderNumber, formatTimestamp } from '@/utils/consoleDisplay'
import { normalizePaymentMethodForDisplay, paymentMethodI18nKey } from '../paymentUx'
import { usePurchaseCopy } from './messages'
import { useOrderCharge } from './orders'

const props = defineProps<{ orders: PaymentOrder[]; loading: boolean }>()
const { t } = useI18n()
const copy = usePurchaseCopy()
const { width } = useWindowSize()
const compact = computed(() => width.value < 768)
const { copyToClipboard } = useClipboard()
const orderCharge = useOrderCharge(t, copy)
const rows = computed(() => props.orders.map(order => ({ ...order, charge: orderCharge(order) })))
const primary = computed(() => compact.value ? ['order_type', 'pay_amount', 'actions'] : ['order_type', 'pay_amount', 'status', 'created_at', 'actions'])
const rowAttrs = (row: PaymentOrder) => ({ 'data-pending': row.status === 'PENDING' || undefined })
const columns = computed<Column[]>(() => [
  { key: 'order_type', label: copy('billing.order'), weight: 1.1 },
  { key: 'pay_amount', label: t('payment.orders.amount') },
  ...(compact.value ? [] : [{ key: 'status', label: t('payment.orders.status'), width: 154 }]),
  { key: 'created_at', label: t('payment.orders.createdAt'), weight: 1.25 },
  { key: 'payment_type', label: t('payment.orders.paymentMethod') },
  { key: 'out_trade_no', label: t('payment.orders.orderNo') },
  { key: 'actions', label: t('common.actions'), width: 245 },
])
</script>
