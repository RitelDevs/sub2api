<template>
  <div class="checkout">
    <fieldset class="steps" :disabled="busy">
      <slot />
      <section v-if="methods" class="card card-body pay-step">
        <h2>
          <BrandShape v-if="recharge" shape="clover" tone="dot" :size="34">2</BrandShape>
          {{ t('payment.paymentMethod') }}
        </h2>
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
      </section>
    </fieldset>

    <aside class="review">
      <section class="summary" aria-live="polite">
        <slot name="summary" />
        <dl v-if="fees" class="pay-rows">
          <div v-if="fees.hasFee">
            <dt>{{ t('payment.fee') }} ({{ fees.rate }}%)</dt><dd>{{ fees.fee }}</dd>
          </div>
          <div class="font-bold">
            <dt>{{ t(fees.varies ? 'payment.estimatedPay' : 'payment.actualPay') }}</dt><dd>{{ fees.total }}</dd>
          </div>
        </dl>
        <p v-if="fees?.varies" class="text-sm" data-testid="fee-range-hint">{{ t('payment.feeRangeHint') }}</p>
        <button
          type="button" class="btn btn-primary btn-lg w-full"
          :data-test="recharge ? 'create-recharge-order' : 'confirm-subscription'"
          :disabled="!ready || busy" :aria-busy="busy" @click="emit('confirm')"
        >{{ busy ? t('common.processing') : label }}</button>
        <slot name="footer" />
      </section>
      <slot name="aside" />
    </aside>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { MethodFeeRates } from '@/types/payment'
import BrandShape from '@/components/brand/BrandShape.vue'
import PaymentMethodSelector, { type PaymentMethodOption } from '@/components/payment/PaymentMethodSelector.vue'
import StripeSubtypeSelector from '@/components/payment/StripeSubtypeSelector.vue'
import type { GatewayQuote, PaymentChoice } from './pricing'

const { t } = useI18n()
const choice = defineModel<PaymentChoice>('choice', { required: true })
defineProps<{
  recharge?: boolean
  methods?: PaymentMethodOption[]
  subMethods?: Record<string, MethodFeeRates>
  fees?: GatewayQuote
  label: string
  ready: boolean
  busy: boolean
}>()
const emit = defineEmits<{ confirm: [] }>()
</script>

<style scoped>
.checkout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(320px, 400px); gap: var(--ritel-gap); align-items: start; }
.steps, .review { display: grid; min-width: 0; gap: var(--ritel-gap); }
.checkout :deep(.pay-step) { display: grid; min-width: 0; gap: 18px; justify-items: stretch; }
.checkout :deep(.pay-step h2) { display: flex; align-items: center; gap: 12px; font-size: 1.1875rem; font-weight: 700; }
.checkout :deep(.pay-step h2 .brand-shape) { font-size: 1rem; font-variant-numeric: lining-nums; }
.summary { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 28px; border-radius: 40px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); isolation: isolate; overflow-wrap: anywhere; }
.summary::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: var(--ritel-primary-mid); clip-path: circle(105px at 93% 3%); opacity: .5; }
.summary :deep(.pay-total) { font-size: clamp(2.5rem, 4.4vw, 3.75rem); line-height: 1.2; letter-spacing: -.02em; }
.summary :deep(.btn) { white-space: normal; min-height: 44px; height: auto; }
.checkout :deep(.pay-rows) { display: grid; gap: 8px; }
.checkout :deep(.pay-rows div) { display: flex; justify-content: space-between; gap: 16px; }
.checkout :deep(.pay-rows dd) { flex: none; max-width: 65%; font-variant-numeric: tabular-nums; text-align: right; }
@media (min-width: 1101px) { .review { position: sticky; top: 18px; } }
@media (max-width: 1100px) { .checkout { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 639px) { .summary { padding: 24px 22px; border-radius: 32px; } }
</style>
