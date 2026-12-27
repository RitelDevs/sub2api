<template>
  <CheckoutReview
    v-model:choice="choice" :busy="busy" :ready="ready" :label="label"
    :methods="useBalance ? undefined : methods" :sub-methods="checkout.methods.stripe?.sub_methods"
    :fees="!useBalance && plan.price > 0 ? gateway : undefined" :error="orderError" @confirm="confirm"
  >
    <section class="card card-body pay-step" aria-labelledby="selected-plan-title">
      <header class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div>
          <AppHeading id="selected-plan-title" as="h2" variant="subsection" tabindex="-1">{{ plan.name }}</AppHeading>
          <p class="text-sm text-ink-muted">{{ platformLabel(plan.group_platform || '') }} / {{ planValiditySuffix(plan, t) }}</p>
        </div>
        <p class="grid text-right">
          <strong class="pay-total ritel-number-display">{{ priceLabel(plan.price) }}</strong>
          <s v-if="plan.original_price" class="text-sm text-ink-muted">{{ priceLabel(plan.original_price) }}</s>
        </p>
      </header>
      <PlanTerms :plan="plan" />
    </section>
    <section v-if="!useBalance && active" class="card card-body pay-step" data-test="renewal-mode-selector">
      <header class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <AppHeading as="h2" variant="subsection">{{ t('payment.renewalMode.title') }}</AppHeading>
        <span class="text-sm tabular-nums text-ink-muted">{{ active.expires_at ? t('userSubscriptions.expiresOn', { date: formatTimestamp(active.expires_at) }) : t('userSubscriptions.noExpiration') }}</span>
      </header>
      <SegmentedControl v-model="renewalMode" class="renewal-modes" :disabled="busy" :options="modes" :label="t('payment.renewalMode.title')" />
      <div class="renewal-effects" aria-live="polite" aria-atomic="true">
        <p><Icon name="chart" size="sm" aria-hidden="true" />{{ t(`billing.renewal.${renewalMode}Quota`) }}</p>
        <p :class="{ 'term-warning': renewalMode === 'restart' }">
          <Icon :name="renewalMode === 'restart' ? 'exclamationTriangle' : 'clock'" size="sm" aria-hidden="true" />{{ t(`billing.renewal.${renewalMode}Term`) }}
        </p>
      </div>
    </section>
    <template #summary>
      <p class="flex flex-wrap justify-between gap-2">
        <strong>{{ plan.name }}</strong>
        <span v-if="!useBalance && active">{{ t(`payment.renewalMode.${renewalMode}`) }}</span>
        <span v-else>{{ planValiditySuffix(plan, t) }}</span>
      </p>
      <div v-if="useBalance" data-test="balance-subscription-summary" class="grid gap-4">
        <strong>{{ t('paymentRetail.balanceSubscription.notice') }}</strong>
        <dl class="pay-rows">
          <div><dt>{{ t('paymentRetail.balanceSubscription.available') }}</dt><dd>${{ formatAmount(balance, 2) }}</dd></div>
          <div class="font-bold"><dt>{{ t('paymentRetail.balanceSubscription.debit') }}</dt><dd>${{ formatAmount(plan.price, 2) }}</dd></div>
        </dl>
        <p v-if="pending && !busy" role="status" class="font-semibold">{{ t('paymentRetail.balanceSubscription.pending') }}</p>
        <div v-else-if="!pending && balance < plan.price" class="flex flex-wrap items-center justify-between gap-3">
          <p class="font-semibold">{{ t('paymentRetail.balanceSubscription.insufficient') }}</p>
          <button v-if="!checkout.balance_disabled" type="button" class="btn btn-secondary" data-test="subscription-top-up" @click="emit('topUp')">
            {{ t('paymentRetail.balanceSubscription.recharge') }}
          </button>
        </div>
      </div>
    </template>
    <template #footer>
      <button type="button" class="btn btn-secondary w-full" :disabled="pending || busy" @click="emit('cancel')">{{ t('billing.changePlan') }}</button>
    </template>
  </CheckoutReview>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UserSubscription } from '@/types'
import type { CheckoutInfoResponse, SubscriptionPlan, SubscriptionRenewalMode } from '@/types/payment'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import { planValiditySuffix } from '@/components/payment/validity'
import AppHeading from '@/components/common/AppHeading.vue'
import Icon from '@/components/icons/Icon.vue'
import PlanTerms from './PlanTerms.vue'
import { formatAmount, formatTimestamp } from '@/utils/consoleDisplay'
import { platformLabel } from '@/utils/platformColors'
import CheckoutReview from './CheckoutReview.vue'
import { gatewayQuote, methodOptions, subscriptionCash, type PaymentChoice } from './pricing'
import type { OrderIntent } from './gateway'

const props = defineProps<{
  checkout: CheckoutInfoResponse
  plan: SubscriptionPlan
  subscriptions: UserSubscription[]
  balance: number
  pending: boolean
  busy: boolean
  orderError?: string
}>()
const choice = defineModel<PaymentChoice>('choice', { required: true })
const renewalMode = defineModel<SubscriptionRenewalMode>('renewalMode', { required: true })
const emit = defineEmits<{ submit: [intent: OrderIntent]; buy: []; topUp: []; cancel: [] }>()
const { t } = useI18n()
const active = computed(() => props.subscriptions.find(sub => sub.group_id === props.plan.group_id && sub.status === 'active'))
const modes = computed(() => (['restart', 'extend'] as const).map(value => ({ value, label: t(`payment.renewalMode.${value}`) })))
// An unresolved balance purchase always retries its saved terms, regardless of available gateways.
const useBalance = computed(() => props.pending || (props.checkout.balance_retail_pricing_enabled === true && props.plan.currency === 'CNY'))
const currency = computed(() => normalizePaymentCurrency(props.checkout.methods[choice.value.method]?.currency))
const cash = (price: number, code: string) => subscriptionCash(price, code, props.checkout.subscription_usd_to_cny_rate)
const priceLabel = (price: number) => useBalance.value ? formatPaymentAmount(price, 'CNY') : formatPaymentAmount(cash(price, currency.value), currency.value)
const methods = computed(() => methodOptions(props.checkout, choice.value, 'subscription', code => cash(props.plan.price, code)))
watch(methods, options => {
  if (useBalance.value || options.some(m => m.type === choice.value.method)) return
  const next = options.find(m => m.available)
  if (next) choice.value = { ...choice.value, method: next.type }
}, { immediate: true })
const gateway = computed(() => gatewayQuote(props.checkout, choice.value, cash(props.plan.price, currency.value)))
const ready = computed(() => useBalance.value
  ? props.pending || props.balance >= props.plan.price
  : methods.value.some(m => m.type === choice.value.method && m.available) && gateway.value.canPay)
const label = computed(() => {
  if (!useBalance.value) return `${t('payment.createOrder')} ${gateway.value.total}`
  const action = props.pending ? 'paymentRetail.balanceSubscription.retry' : 'paymentRetail.balanceSubscription.buy'
  return `${t(action)} $${formatAmount(props.plan.price, 2)}`
})
function confirm() {
  if (props.busy || !ready.value) return
  if (useBalance.value) return emit('buy')
  emit('submit', {
    orderType: 'subscription', planId: props.plan.id, amount: props.plan.price,
    // A different purchase can activate this group before our payment settles.
    renewalMode: active.value ? renewalMode.value : 'extend',
    paymentType: choice.value.method, paymentSubtype: choice.value.subtype,
  })
}
</script>

<style scoped>
.renewal-modes :deep(button[role="radio"]) { flex: 1 1 auto; white-space: normal; }
.renewal-effects { display: grid; gap: 6px; font-size: .9375rem; }
.renewal-effects p { display: flex; gap: 8px; }
.renewal-effects svg { flex: none; margin-top: .2em; }
.term-warning { color: var(--ritel-orange-deep); font-weight: 600; }
@media (max-width: 400px) {
  .renewal-modes :deep(button[role="radio"]) { padding: 6px 12px; }
}
</style>
