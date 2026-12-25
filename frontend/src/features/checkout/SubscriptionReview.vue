<template>
  <CheckoutReview
    v-model:choice="choice" :busy="busy" :ready="ready" :label="label"
    :methods="useBalance ? undefined : methods" :sub-methods="checkout.methods.stripe?.sub_methods"
    :fees="!useBalance && plan.price > 0 && gateway.hasFee ? gateway : undefined" @confirm="confirm"
  >
    <section v-if="useBalance" data-test="balance-subscription-summary" class="card card-body pay-step">
      <h2>{{ t('paymentRetail.balanceSubscription.notice') }}</h2>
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
    </section>
    <section v-else-if="active" class="card card-body pay-step" data-test="renewal-mode-selector">
      <h2>{{ t('payment.renewalMode.title') }}</h2>
      <p class="text-ink-muted">{{ t('payment.renewalMode.currentExpiry', { date: formatDateTimeToMinute(active.expires_at) }) }}</p>
      <SegmentedControl v-model="renewalMode" class="justify-self-start" :options="modes" :label="t('payment.renewalMode.title')" />
      <p>{{ t(`payment.renewalMode.${renewalMode}Hint`) }}</p>
    </section>
    <template #summary>
      <div>
        <h2 class="text-xl font-bold">{{ plan.name }}</h2>
        <p class="pay-total ritel-number-display">{{ priceLabel(plan.price) }}</p>
        <p>
          <s v-if="plan.original_price" class="mr-2 opacity-70">{{ priceLabel(plan.original_price) }}</s>
          {{ platformLabel(plan.group_platform || '') }} / {{ planValiditySuffix(plan, t) }}
        </p>
      </div>
      <p v-if="plan.description">{{ plan.description }}</p>
      <dl class="pay-rows">
        <div v-for="row in limits" :key="row.label"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div>
      </dl>
    </template>
    <template #footer>
      <button type="button" class="btn cancel w-full" :disabled="pending || busy" @click="emit('cancel')">{{ t('common.cancel') }}</button>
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
import { hasPositivePlanLimit } from '@/components/payment/planGroupTerms'
import { formatAmount } from '@/utils/consoleDisplay'
import { formatDateTimeToMinute } from '@/utils/format'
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
}>()
const choice = defineModel<PaymentChoice>('choice', { required: true })
const renewalMode = defineModel<SubscriptionRenewalMode>('renewalMode', { required: true })
const emit = defineEmits<{ submit: [intent: OrderIntent]; buy: []; topUp: []; cancel: [] }>()
const { t } = useI18n()
const active = computed(() => props.subscriptions.find(sub => sub.group_id === props.plan.group_id && sub.status === 'active'))
const modes = computed(() => (['restart', 'extend'] as const).map(value => ({ value, label: t(`payment.renewalMode.${value}`) })))
const limits = computed(() => {
  const plan = props.plan
  const rows = ([['dailyLimit', plan.daily_limit_usd], ['weeklyLimit', plan.weekly_limit_usd], ['monthlyLimit', plan.monthly_limit_usd]] as const)
    .filter(([, value]) => hasPositivePlanLimit(value))
    .map(([key, value]) => ({ label: t(`payment.planCard.${key}`), value: `$${value}` }))
  return rows.length ? rows : [{ label: t('payment.planCard.quota'), value: t('payment.planCard.unlimited') }]
})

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
    orderType: 'subscription', planId: props.plan.id, amount: props.plan.price, renewalMode: renewalMode.value,
    paymentType: choice.value.method, paymentSubtype: choice.value.subtype,
  })
}
</script>

<style scoped>
.cancel { background: var(--ritel-primary-mid); color: var(--ritel-on-primary-container); }
</style>
