<template>
  <dl data-test="retail-quote" class="quote">
    <div class="quote-credit">
      <dt>{{ t(cnyBasis ? 'paymentRetail.siteCredit' : 'paymentRetail.credited') }}</dt>
      <dd v-if="alipay" data-test="alipay-credit" class="ritel-number-display">${{ quote.credited_amount_usd.toFixed(2) }}</dd>
      <dd v-else-if="fixedCNY" class="is-double">
        <span>{{ t('gelv.androidCredit', { amount: quote.credit_by_channel!.wechat_virtual!.toFixed(2) }) }}</span>
        <span>{{ t('gelv.iosCredit', { amount: quote.credit_by_channel!.apple_iap!.toFixed(2) }) }}</span>
      </dd>
      <dd v-else class="ritel-number-display">{{ cnyBasis ? '$' + quote.credited_amount_usd.toFixed(2) : money(quote.credited_amount_usd, 'USD') + ' USD' }}</dd>
    </div>
    <div data-test="retail-included-fee">
      <dt>{{ t(alipay ? 'gelv.agreedDeduction' : 'paymentRetail.includedCost') }}</dt>
      <dd>{{ alipay ? money(quote.pay_amount - quote.credited_amount_usd, 'CNY') + ' CNY' : fixedCNY ? t('gelv.feeRates') : money(quote.included_cost_gbp, 'GBP') + ' GBP' }}</dd>
    </div>
    <p v-if="fixedCNY && !alipay" class="text-sm">{{ t('gelv.channelRule') }}</p>
    <div class="font-bold">
      <dt>{{ t(alipay ? 'gelv.orderPayable' : 'paymentRetail.actualPay') }}</dt>
      <dd>{{ money(quote.pay_amount, quote.currency) }} {{ quote.currency }}</dd>
    </div>
    <details v-if="!fixedCNY && (cnyBasis || quote.currency !== 'GBP')" data-test="retail-price-details">
      <summary>{{ t('paymentRetail.priceDetails') }}</summary>
      <div class="grid gap-2 text-sm">
        <template v-if="cnyBasis">
          <div data-test="retail-cny-principal"><span>{{ t('paymentRetail.principalCNY') }}</span><span>{{ money(quote.base_amount_cny!, 'CNY') }} CNY</span></div>
          <p data-test="retail-credit-policy">{{ t('paymentRetail.creditPolicy') }}</p>
          <p data-test="retail-gbp-cny-rate">{{ t('paymentRetail.gbpCnyRate', { rate: rateLabel }) }}</p>
          <p>{{ t('paymentRetail.fxAsOf', { time: fxAsOfLabel }) }}</p>
        </template>
        <div v-if="quote.currency !== 'GBP'"><span>{{ t('paymentRetail.total') }}</span><span>{{ money(quote.total_amount_gbp, 'GBP') }} GBP</span></div>
      </div>
    </details>
  </dl>
</template>

<script setup lang="ts">
import { formatTimestamp as formatDisplayTimestamp } from "@/utils/consoleDisplay"

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { isGelvAlipayQuote } from './retailQuote'
import type { RetailQuote } from '@/types/payment'
import { formatPaymentAmount } from './currency'
const props = defineProps<{ quote: RetailQuote }>()
const alipay = computed(() => isGelvAlipayQuote(props.quote))
const fixedCNY = computed(() => props.quote.pricing_mode === 'gelv_channel_cny')
const cnyBasis = computed(() => props.quote.pricing_basis_currency === 'CNY')
const { t, locale } = useI18n()
const rateLabel = computed(() => props.quote.fx.CNY.toLocaleString(locale?.value, { maximumFractionDigits: 6 }))
const fxAsOfLabel = computed(() => formatDisplayTimestamp(props.quote.fx_asof))
const money = (amount: number, currency: string) => formatPaymentAmount(amount, currency, locale?.value)
</script>

<style scoped>
.quote { display: grid; gap: 10px; }
.quote div:not(.quote-credit, .grid) { display: flex; justify-content: space-between; gap: 16px; }
.quote dd { text-align: right; font-variant-numeric: tabular-nums; }
.quote-credit { margin-bottom: 6px; }
.quote-credit dt { font-weight: 600; }
.quote-credit dd { text-align: left; font-size: clamp(2.25rem, 4vw, 3.25rem); line-height: 1.2; overflow-wrap: anywhere; }
.quote-credit .is-double { display: grid; font-size: 1.25rem; font-weight: 700; }
.quote summary { width: fit-content; min-height: 44px; padding-block: 10px; cursor: pointer; font-weight: 600; }
</style>
