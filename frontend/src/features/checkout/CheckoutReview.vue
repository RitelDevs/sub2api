<template>
  <div class="checkout">
    <fieldset class="steps" :disabled="busy">
      <slot />
    </fieldset>
    <section class="card card-body payment">
      <fieldset v-if="methods" :disabled="busy" class="steps">
        <AppHeading as="h2" variant="subsection">{{ t('payment.paymentMethod') }}</AppHeading>
        <PaymentMethodSelector
          v-if="methods.length" :methods="methods" :selected="choice.method"
          @select="choice = { ...choice, method: $event }"
        />
        <StripeSubtypeSelector
          v-if="choice.method === 'stripe' && subMethods && Object.keys(subMethods).length"
          :model-value="choice.subtype" :methods="subMethods"
          @update:model-value="choice = { ...choice, subtype: $event }"
        />
        <p v-if="!recharge && !methods.some(method => method.available)" role="alert">{{ t('payment.amountNoMethod') }}</p>
        <slot name="methodHint" />
      </fieldset>
      <template v-if="!recharge || hasAmount">
        <div class="summary" aria-live="polite">
          <slot name="summary" />
          <dl v-if="fees" class="pay-rows">
            <div v-if="fees.hasFee">
              <dt>{{ t('payment.fee') }} ({{ fees.rate }}%)</dt><dd>{{ fees.fee }}</dd>
            </div>
            <div class="amount-due font-bold">
              <dt>{{ t(fees.varies ? 'payment.estimatedPay' : 'billing.payable') }}</dt>
              <dd :class="{ 'pay-total ritel-number-display': !fees.varies }">{{ fees.total }}</dd>
            </div>
          </dl>
          <p v-if="fees?.varies" class="text-sm" data-testid="fee-range-hint">{{ t('payment.feeRangeHint') }}</p>
        </div>
        <p v-if="error" role="alert" class="input-error-text">{{ error }}</p>
        <button
          type="button" class="btn btn-primary btn-lg w-full"
          :data-test="recharge ? 'create-recharge-order' : 'confirm-subscription'"
          :disabled="!ready || busy" :aria-busy="busy" @click="emit('confirm')"
        >{{ busy ? t('common.processing') : label }}</button>
      </template>
      <slot name="footer" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { MethodFeeRates } from '@/types/payment'
import AppHeading from '@/components/common/AppHeading.vue'
import PaymentMethodSelector, { type PaymentMethodOption } from '@/components/payment/PaymentMethodSelector.vue'
import StripeSubtypeSelector from '@/components/payment/StripeSubtypeSelector.vue'
import type { GatewayQuote, PaymentChoice } from './pricing'

const { t } = useI18n()
const choice = defineModel<PaymentChoice>('choice', { required: true })
defineProps<{
  recharge?: boolean
  hasAmount?: boolean
  methods?: PaymentMethodOption[]
  subMethods?: Record<string, MethodFeeRates>
  fees?: GatewayQuote
  label: string
  error?: string
  ready: boolean
  busy: boolean
}>()
const emit = defineEmits<{ confirm: [] }>()
</script>

<style scoped>
.checkout { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: var(--ritel-gap); align-items: start; overflow-wrap: anywhere; }
.steps, .payment, .checkout :deep(.pay-step) { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: var(--ritel-gap); }
.summary { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 18px 20px; border-radius: 24px; background: var(--ritel-surface-2); }
.summary:empty { display: none; }
.checkout :deep(.pay-total) { font-size: clamp(1.75rem, 3vw, 2.5rem); letter-spacing: -.02em; line-height: 1.2; }
.payment :deep(.btn) { white-space: normal; min-height: 44px; height: auto; }
.checkout :deep(.pay-rows) { display: grid; gap: 8px; }
.checkout :deep(.pay-rows div) { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; }
.checkout :deep(.pay-rows dd) { flex: none; max-width: 65%; font-variant-numeric: tabular-nums; text-align: right; }
.checkout .pay-rows .amount-due { flex-wrap: wrap; row-gap: 4px; color: var(--ritel-primary); }
.checkout .amount-due dd { margin-left: auto; max-width: 100%; }
@media (max-width: 1099px) and (min-width: 961px), (max-width: 819px) {
  .checkout { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 639px) {
  .payment, .checkout :deep(.pay-step) { padding: 20px; }
  .summary { padding: 14px 16px; }
}
</style>
