<template>
  <DataTable :primary-columns="['id', ...(showUser ? ['user_email'] : []), 'pay_amount', 'status', 'created_at', 'actions']" :column-order-key="showUser ? 'table-columns:orders-admin:v1' : 'table-columns:orders-user:v1'" :columns="columns" :data="orders" :loading="loading">
    <template #cell-id="{ value }">
      <span class="font-semibold tabular-nums">#{{ value }}</span>
    </template>
    <template #cell-out_trade_no="{ value }">
      <span class="inline-flex items-center gap-1">{{ displayOrderNumber(value) }}<button type="button" class="workspace-icon-action" :aria-label="t('common.copy')" :title="t('common.copy')" @click="copyToClipboard(value)"><Icon name="copy" size="sm" /></button></span>
    </template>
    <template v-if="showUser" #cell-user_email="{ value, row }">
      {{ value || row.user_name || '#' + row.user_id }}<span v-if="row.user_notes" class="ml-1 text-sm text-ink-muted">({{ row.user_notes }})</span>
    </template>
    <template #cell-pay_amount="{ row }">
      <OrderAmounts :order="row" />
    </template>
    <template #cell-payment_type="{ value }">
      {{ t(value === 'gelv_alipay' ? 'gelv.alipayName' : value === 'gelv' ? 'gelv.name' : 'payment.methods.' + value, value) }}
    </template>
    <template #cell-status="{ value, row }">
      <OrderStatusBadge :status="value" />
      <span v-if="isPaidOrderOnHold(row)" class="cell-note">{{ t('payment.status.paid') }}</span>
    </template>
    <template #cell-created_at="{ value }">
      <span class="text-ink-muted tabular-nums">{{ formatDate(value) }}</span>
    </template>
    <template #cell-actions="{ row }">
      <slot name="actions" :row="row" />
    </template>
  </DataTable>
</template>

<script setup lang="ts">
import { displayOrderNumber, formatTimestamp } from '@/utils/consoleDisplay'
import { useClipboard } from '@/composables/useClipboard'
import OrderAmounts from './OrderAmounts.vue'
import { isPaidOrderOnHold } from './orderPaymentState'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PaymentOrder } from '@/types/payment'
import type { Column } from '@/components/common/types'
import Icon from '@/components/icons/Icon.vue'
import DataTable from '@/components/common/DataTable.vue'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'

const { t } = useI18n()
const { copyToClipboard } = useClipboard()

const props = defineProps<{
  orders: PaymentOrder[]
  loading: boolean
  showUser?: boolean
}>()

const formatDate = formatTimestamp

const columns = computed((): Column[] => {
  const cols: Column[] = [
    { key: 'id', label: t('payment.orders.orderId') },
    { key: 'out_trade_no', label: t('payment.orders.orderNo') },
  ]
  if (props.showUser) {
    cols.push({ key: 'user_email', label: t('payment.admin.colUser') })
  }
  cols.push(
    { key: 'pay_amount', label: t('payment.orders.amount') },
    { key: 'payment_type', label: t('payment.orders.paymentMethod') },
    { key: 'status', label: t('payment.orders.status'), width: 156 },
    { key: 'created_at', label: t('payment.orders.createdAt') },
    { key: 'actions', label: t('common.actions'), width: 340 },
  )
  return cols
})
</script>
