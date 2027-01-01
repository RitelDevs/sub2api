<template>
  <EmptyState v-if="!visibleMethods.length" class="card" :title="t('payment.notAvailable')" />
  <CheckoutReview
    v-else v-model:choice="choice" recharge :methods="visibleMethods" :sub-methods="checkout.methods.stripe?.sub_methods"
    :has-amount="amount > 0" :error="orderError" :fees="fees" :ready="ready" :busy="busy" :label="label" @confirm="confirm"
  >
    <section class="card card-body pay-step">
      <AppHeading as="h2" variant="subsection">{{ t(amountLabel) }}</AppHeading>
      <p v-if="retail && choice.method === 'squarespace'" data-test="gbp-payment-notice" class="text-ink-muted">{{ t('paymentRetail.gbpPaymentNotice') }}</p>
      <p v-if="retail" class="text-ink-muted">{{ t(amountHint) }}</p>
      <AmountInput v-model="input" v-bind="inputOptions" />
      <p v-if="error" class="input-error-text" role="alert">{{ error }}</p>
      <p v-if="waiver" class="text-sm font-semibold" role="status" data-testid="waiver-threshold">
        {{ t(waiver.applied ? 'payment.waiverApplied' : 'payment.waiverFrom', { amount: money(waiver.threshold) }) }}
      </p>
      <details v-if="bonusNotice">
        <summary class="font-semibold">{{ t('billing.bonusTerms') }}</summary>
        <div class="bonus-notice" data-testid="recharge-bonus-notice" v-html="bonusNotice" />
      </details>
    </section>
    <template #methodHint>
      <p v-if="choice.method === 'binance_pay'" class="text-ink-muted">{{ t('payment.binancePay.quoteNotice') }}</p>
      <p v-else-if="choice.method === 'okx_pay'" class="text-ink-muted">{{ t('payment.okxPay.quoteNotice') }}</p>
      <p v-if="retail && !dfy" data-test="admin-payment-hint" class="text-ink-muted">
        {{ t('paymentRetail.adminPaymentHint') }}<span v-if="app.contactInfo" class="ml-1 break-words">{{ app.contactInfo }}</span>
      </p>
      <RechargeCouponPicker
        v-else-if="!dfy && !['binance_pay', 'okx_pay'].includes(choice.method)"
        :amount="amount" :method="choice.method" :currency="inputOptions.currency"
        :disabled="busy" :initial-id="couponId" @change="selectCoupon"
      />
    </template>
    <template #summary>
      <template v-if="retail">
        <p v-if="loading" role="status">{{ t('paymentRetail.loading') }}</p>
        <template v-else-if="quote">
          <RetailQuoteSummary :quote="quote" />
          <p v-if="expired" class="font-semibold">{{ t('paymentRetail.expired') }}</p>
          <template v-else>
            <p class="text-sm">{{ t('paymentRetail.expires', { time: formatTimestamp(quote.expires_at) }) }}</p>
            <label v-if="!dfy" class="flex min-h-11 cursor-pointer items-start gap-3 py-2">
              <input v-model="confirmed" data-test="confirm-retail-quote" type="checkbox" class="mt-1 flex-none" :disabled="busy" />
              <span>{{ t('paymentRetail.confirm') }}</span>
            </label>
          </template>
        </template>
        <p v-else-if="failed" class="font-semibold" role="alert">{{ t('paymentRetail.unavailable') }}</p>
        <button v-if="expired || failed" type="button" data-test="refresh-retail-quote" class="btn btn-secondary" :disabled="loading || busy" @click="refresh">
          {{ t('paymentRetail.refresh') }}
        </button>
      </template>
      <template v-else>
        <p data-testid="recharge-credited-row" class="flex flex-wrap items-baseline justify-between gap-2 font-semibold">
          {{ t(dfy ? 'payment.dfy.estimate' : 'paymentRetail.siteCredit') }}
          <strong class="text-xl tabular-nums">{{ couponReady ? '$' + formatAmount(credited, 2) : '—' }}</strong>
        </p>
        <dl v-if="couponReady && (discount > 0 || showBonus)" class="pay-rows">
          <div v-if="discount > 0">
            <dt>{{ t('billing.beforeDiscount') }}</dt>
            <dd class="line-through">{{ money(amount) }}</dd>
          </div>
          <div v-if="discount > 0" data-testid="recharge-discount-row">
            <dt>{{ coupon ? t('coupon.discount') : t('payment.rechargeBonus.discountLabelWithPercent', { percent }) }}</dt>
            <dd>-{{ money(discount) }}</dd>
          </div>
          <div v-if="showBonus" data-testid="recharge-bonus-row">
            <dt>{{ t('billing.bonusIncluded', { percent }) }}</dt>
            <dd>+${{ bonus.bonus.toFixed(2) }}</dd>
          </div>
        </dl>
        <p v-if="amount > 0 && inputOptions.multiplier !== 1" class="text-sm">
          {{ t('payment.rechargeRatePreview', { currency: inputOptions.currency, usd: formatBalanceRechargeMultiplier(inputOptions.multiplier) }) }}
        </p>
      </template>
    </template>
  </CheckoutReview>
  <CheckoutRewards source="recharge" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import type { CheckoutInfoResponse } from '@/types/payment'
import { formatAmount, formatTimestamp } from '@/utils/consoleDisplay'
import { formatBalanceRechargeMultiplier, formatRechargeBonusNumber } from '@/utils/rechargeBonus'
import AppHeading from '@/components/common/AppHeading.vue'
import { rechargeWaiver } from '@/components/payment/fees'
import EmptyState from '@/components/common/EmptyState.vue'
import CheckoutRewards from './CheckoutRewards.vue'
import AmountInput from '@/components/payment/AmountInput.vue'
import RechargeCouponPicker from '@/components/payment/RechargeCouponPicker.vue'
import RetailQuoteSummary from '@/components/payment/RetailQuoteSummary.vue'
import CheckoutReview from './CheckoutReview.vue'
import { checkoutMarkdown } from './checkoutMarkdown'
import { useRechargeQuote } from './useRechargeQuote'
import type { PaymentChoice } from './pricing'
import type { OrderIntent } from './gateway'

const props = defineProps<{ checkout: CheckoutInfoResponse; orderError?: string; busy: boolean }>()
const couponId = defineModel<number>('couponId')
const input = defineModel<number | null>('amount', { required: true })
const choice = defineModel<PaymentChoice>('choice', { required: true })
const emit = defineEmits<{ submit: [intent: OrderIntent, refresh: () => Promise<void>] }>()
const { t } = useI18n()
const app = useAppStore()
const {
  inputOptions, amount, methods, retail, server, error, label, ready, prepare,
  changeCoupon, coupon, couponReady, bonus, credited, discount, money, fees,
} = useRechargeQuote(props.checkout, input, choice)
const { quote, loading, expired, confirmed, failed, refresh } = server
const dfy = computed(() => choice.value.method === 'dfy_checkout')
const visibleMethods = computed(() => couponId.value || coupon.value
  ? methods.value.filter(option => option.type !== 'dfy_checkout') : methods.value)
const waiver = computed(() => rechargeWaiver(props.checkout, choice.value.method, amount.value))
const amountLabel = computed(() => {
  if (!retail.value) return 'payment.amountLabel'
  return ['gelv', 'gelv_alipay'].includes(choice.value.method) ? 'gelv.cashLabel' : 'paymentRetail.amountLabel'
})
const amountHint = computed(() => {
  if (choice.value.method === 'gelv_alipay') return 'gelv.alipayPickTier'
  return choice.value.method === 'gelv' ? 'gelv.pickTier' : 'paymentRetail.amountHint'
})
const bonusNotice = computed(() => retail.value ? '' : checkoutMarkdown(props.checkout.recharge_bonus_notice, true))
const showBonus = computed(() => !coupon.value && bonus.value.mode !== 'discount' && bonus.value.bonus > 0)
const percent = computed(() => formatRechargeBonusNumber(bonus.value.percent))
function selectCoupon(...args: Parameters<typeof changeCoupon>) {
  couponId.value = args[0] || undefined
  changeCoupon(...args)
}
function confirm() {
  if (props.busy) return
  const intent = prepare()
  if (intent) emit('submit', intent, refresh)
}
</script>

<style scoped>
.bonus-notice { padding: 14px 20px; border-radius: 22px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); overflow-wrap: anywhere; }
.bonus-notice :deep(:is(h1, h2, h3, strong)) { font-weight: 700; }
.bonus-notice :deep(a) { text-decoration: underline; }
.bonus-notice :deep(:is(ul, ol)) { margin-left: 1.25rem; list-style: disc; }
.bonus-notice :deep(ol) { list-style: decimal; }
</style>
