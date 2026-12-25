<template>
  <section class="receipt">
    <header v-if="full" class="flex flex-wrap items-baseline justify-between gap-2">
      <strong>{{ copy(full.order_type === 'subscription' ? 'plan' : 'topUp') }} <span class="font-normal text-ink-muted">#{{ full.id }}</span></strong>
      <span v-if="full.payment_type" class="text-sm text-ink-muted">{{ t(paymentMethodI18nKey(full.payment_type), normalizePaymentMethodForDisplay(full.payment_type)) }}</span>
    </header>
    <dl v-if="full && charge" class="rows">
      <div><dt>{{ charge.label }}</dt><dd class="text-xl">{{ charge.value }}</dd></div>
      <div v-if="full.order_type === 'balance' && hasOrderCredit(full)">
        <dt>{{ t('payment.orders.creditedAmount') }}</dt><dd class="text-xl">{{ formatMoney(full.amount) }}</dd>
      </div>
      <div v-if="full.plan_id"><dt>{{ copy('billing.plans') }}</dt><dd>#{{ full.plan_id }}</dd></div>
      <div v-if="canCancelOrder(full) && full.expires_at"><dt>{{ copy('due') }}</dt><dd>{{ formatTimestamp(full.expires_at) }}</dd></div>
    </dl>
    <details v-if="full || quote">
      <summary class="font-semibold">{{ copy('orderDetails') }}</summary>
      <div class="grid gap-4 pt-2">
        <dl class="rows">
          <div v-if="order.out_trade_no"><dt>{{ t('payment.orders.orderNo') }}</dt><dd class="select-all">{{ displayOrderNumber(order.out_trade_no) }}</dd></div>
          <div v-if="order.created_at"><dt>{{ t('payment.orders.createdAt') }}</dt><dd>{{ formatTimestamp(order.created_at) }}</dd></div>
          <div v-if="full?.coupon"><dt>{{ t('coupon.title') }}</dt><dd>{{ full.coupon.name }}</dd></div>
          <div v-if="full?.bonus_amount && full.bonus_amount > 0 && hasOrderCredit(full)"><dt>{{ copy('included') }}</dt><dd>{{ formatMoney(full.bonus_amount) }}</dd></div>
          <template v-if="full && fee">
            <div><dt>{{ t('payment.orders.baseAmount') }}</dt><dd>{{ formatPaymentAmount(fee.base, currency) }}</dd></div>
            <div><dt>{{ t('payment.orders.fee') }} ({{ full.fee_rate }}%)</dt><dd>{{ formatPaymentAmount(fee.amount, currency) }}</dd></div>
          </template>
        </dl>
        <RetailQuoteSummary v-if="quote" :quote="quote" />
      </div>
    </details>
    <p v-else class="text-center text-ink-muted">{{ displayOrderNumber(order.out_trade_no) }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PublicOrderVerifyResult } from '@/api/payment'
import type { PaymentOrder, RetailQuote } from '@/types/payment'
import { displayOrderNumber, formatMoney, formatTimestamp } from '@/utils/consoleDisplay'
import { formatPaymentAmount } from '@/components/payment/currency'
import { hasOrderCredit } from '@/components/payment/orderPaymentState'
import RetailQuoteSummary from '@/components/payment/RetailQuoteSummary.vue'
import { normalizePaymentMethodForDisplay, paymentMethodI18nKey } from '../paymentUx'
import { usePurchaseCopy } from './messages'
import { canCancelOrder, useOrderCharge } from './orders'

const props = defineProps<{ order: PaymentOrder | PublicOrderVerifyResult; currency: string; quote?: RetailQuote | null }>()
const { t } = useI18n()
const copy = usePurchaseCopy()
const full = computed(() => 'id' in props.order ? props.order : null)
const orderCharge = useOrderCharge(t, copy)
const charge = computed(() => full.value && typeof full.value.pay_amount === 'number' && typeof full.value.amount === 'number'
  ? orderCharge(full.value, props.currency) : null)
// Retail orders already carry an itemized price. Do not infer a second gateway fee.
const fee = computed(() => {
  const order = full.value
  if (props.quote || !order || !charge.value || !(order.fee_rate > 0)) return null
  const base = Math.round(order.pay_amount / (1 + order.fee_rate / 100) * 100) / 100
  return { base, amount: Math.round((order.pay_amount - base) * 100) / 100 }
})
</script>

<style scoped>
.receipt { display: grid; min-width: 0; gap: 12px; padding: 18px 22px 10px; border-radius: 26px; background: var(--ritel-surface-2); overflow-wrap: anywhere; }
.rows { display: grid; gap: 8px; }
.rows div { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; }
.rows dt { color: var(--ritel-muted); }
.rows dd { margin-left: auto; font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; }
.receipt details[open] { padding-bottom: 10px; }
</style>
