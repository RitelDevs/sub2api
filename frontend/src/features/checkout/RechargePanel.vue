<template>
  <template v-if="!methods.length">
    <EmptyState :title="t('payment.notAvailable')" />
    <LotteryRechargeNotice source="recharge" />
  </template>
  <CheckoutReview
    v-else v-model:choice="choice" recharge :methods="methods" :sub-methods="checkout.methods.stripe?.sub_methods"
    :fees="fees" :ready="ready" :busy="busy" :label="label" @confirm="confirm"
  >
    <section class="card card-body pay-step">
      <h2><BrandShape shape="cookie9" tone="dot" :size="34">1</BrandShape>{{ t(amountLabel) }}</h2>
      <p v-if="retail && choice.method === 'squarespace'" data-test="gbp-payment-notice" class="text-ink-muted">{{ t('paymentRetail.gbpPaymentNotice') }}</p>
      <p v-if="retail" class="text-ink-muted">{{ t(amountHint) }}</p>
      <div v-if="bonusNotice" class="bonus-notice" data-testid="recharge-bonus-notice" v-html="bonusNotice" />
      <AmountInput v-model="input" v-bind="inputOptions" />
      <p v-if="error" class="input-error-text" role="alert">{{ error }}</p>
    </section>
    <template #methodHint>
      <p v-if="choice.method === 'binance_pay'" class="text-ink-muted">{{ t('payment.binancePay.quoteNotice') }}</p>
      <p v-else-if="choice.method === 'okx_pay'" class="text-ink-muted">{{ t('payment.okxPay.quoteNotice') }}</p>
      <p v-if="retail" data-test="admin-payment-hint" class="text-ink-muted">
        {{ t('paymentRetail.adminPaymentHint') }}<span v-if="app.contactInfo" class="ml-1 break-words">{{ app.contactInfo }}</span>
      </p>
      <RechargeCouponPicker
        v-else-if="!['binance_pay', 'okx_pay'].includes(choice.method)"
        :amount="amount" :method="choice.method" :currency="inputOptions.currency"
        :disabled="busy" :initial-id="initialCoupon" @change="changeCoupon"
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
            <label class="flex min-h-11 cursor-pointer items-start gap-3 py-2">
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
        <div data-testid="recharge-credited-row">
          <p class="font-semibold">{{ t('payment.creditedBalance') }}</p>
          <p class="pay-total ritel-number-display">{{ couponReady ? '$' + formatAmount(credited, 2) : '—' }}</p>
        </div>
        <dl v-if="amount > 0 && couponReady && (fees || showBonus)" class="pay-rows">
          <div v-if="fees">
            <dt>{{ t('payment.paymentAmount') }}</dt>
            <dd :class="{ 'line-through': discount > 0 }">{{ money(amount) }}</dd>
          </div>
          <div v-if="discount > 0" data-testid="recharge-discount-row">
            <dt>{{ coupon ? t('coupon.discount') : t('payment.rechargeBonus.discountLabelWithPercent', { percent }) }}</dt>
            <dd>-{{ money(discount) }}</dd>
          </div>
          <div v-if="showBonus" data-testid="recharge-bonus-row">
            <dt>{{ t('payment.rechargeBonus.amountLabelWithPercent', { percent }) }}</dt>
            <dd>+${{ bonus.bonus.toFixed(2) }}</dd>
          </div>
        </dl>
        <p v-if="amount > 0 && inputOptions.multiplier !== 1" class="text-sm">
          {{ t('payment.rechargeRatePreview', { currency: inputOptions.currency, usd: formatBalanceRechargeMultiplier(inputOptions.multiplier) }) }}
        </p>
      </template>
    </template>
    <template #footer>
      <p class="text-center text-sm">{{ t('payment.currentBalance') }} {{ Number.isFinite(balance) ? '$' + formatAmount(balance, 2) : '—' }}</p>
    </template>
    <template #aside><LotteryRechargeNotice source="recharge" /></template>
  </CheckoutReview>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import type { CheckoutInfoResponse } from '@/types/payment'
import { formatAmount, formatTimestamp } from '@/utils/consoleDisplay'
import { formatBalanceRechargeMultiplier, formatRechargeBonusNumber } from '@/utils/rechargeBonus'
import BrandShape from '@/components/brand/BrandShape.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LotteryRechargeNotice from '@/components/lottery/LotteryRechargeNotice.vue'
import AmountInput from '@/components/payment/AmountInput.vue'
import RechargeCouponPicker from '@/components/payment/RechargeCouponPicker.vue'
import RetailQuoteSummary from '@/components/payment/RetailQuoteSummary.vue'
import CheckoutReview from './CheckoutReview.vue'
import { checkoutMarkdown } from './checkoutMarkdown'
import { useRechargeQuote } from './useRechargeQuote'
import type { PaymentChoice } from './pricing'
import type { OrderIntent } from './gateway'

const props = defineProps<{ checkout: CheckoutInfoResponse; balance?: number; initialCoupon?: number; busy: boolean }>()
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
