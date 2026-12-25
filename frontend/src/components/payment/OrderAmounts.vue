<template>
  <div class="grid gap-0.5" data-testid="order-amounts">
    <div data-testid="order-paid" class="font-semibold tabular-nums"><span class="sr-only">{{ t('payment.orders.actualPaid') }}: </span>{{ paid ? cash : '—' }}</div>
    <div data-testid="order-credited" class="text-sm text-ink-muted tabular-nums">{{ t('payment.orders.actualCredited') }}: {{ credited && order.order_type === 'balance' ? formatMoney(order.amount) : '—' }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PaymentOrder } from '@/types/payment'
import { formatPaymentAmount } from './currency'
import { formatMoney } from '@/utils/consoleDisplay'
import { hasOrderCredit, hasOrderPayment } from './orderPaymentState'
const props = defineProps<{ order: PaymentOrder }>()
const { t } = useI18n()
const paid = computed(() => hasOrderPayment(props.order))
const credited = computed(() => hasOrderCredit(props.order))
const cash = computed(() => {
  const currency = props.order.currency || props.order.retail_quote?.currency
  return formatPaymentAmount(props.order.pay_amount, currency)
})
</script>
