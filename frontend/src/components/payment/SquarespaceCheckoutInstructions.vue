<template>
  <div data-test="squarespace-instructions" class="card card-body grid gap-5">
    <div class="grid gap-2">
      <AppHeading as="h2" variant="subsection">{{ t('paymentRetail.checkoutTitle') }}</AppHeading>
      <p>{{ t(claimMode === 'receipt_otp' ? 'paymentRetail.receiptCheckoutHint' : claimMode === 'reference' ? 'paymentRetail.checkoutHint' : 'paymentRetail.claim.serviceUnavailable') }}</p>
      <p v-if="claimMode === 'receipt_otp' && accountEmail" class="break-all font-semibold">{{ t('paymentRetail.balanceAccount') }}: {{ accountEmail }}</p>
    </div>
    <RetailQuoteSummary :quote="quote" />
    <div class="grid gap-4">
      <div>
        <label :id="'field-' + fieldLabelScope + '-1'" class="input-label">{{ t('paymentRetail.exactAmount') }}</label>
        <div class="flex gap-2">
          <input :aria-labelledby="'field-' + fieldLabelScope + '-1'" data-test="checkout-exact-amount" readonly :value="exactAmount" class="input min-w-0 flex-1 tabular-nums" @focus="selectValue" />
          <button data-test="copy-checkout-amount" class="btn btn-tonal shrink-0" @click="copy(exactAmount, 'amount')">{{ t(amountCopied ? 'paymentRetail.copied' : 'paymentRetail.copyAmount') }}</button>
        </div>
      </div>
      <div v-if="claimMode === 'reference'">
        <label :id="'field-' + fieldLabelScope + '-2'" class="input-label">{{ t('paymentRetail.reference') }}</label>
        <div class="flex gap-2">
          <input :aria-labelledby="'field-' + fieldLabelScope + '-2'" data-test="checkout-reference" readonly :value="quote.checkout_reference" class="input min-w-0 flex-1" @focus="selectValue" />
          <button data-test="copy-checkout-reference" class="btn btn-tonal shrink-0" @click="copy(quote.checkout_reference, 'reference')">{{ t(referenceCopied ? 'paymentRetail.copied' : 'paymentRetail.copyReference') }}</button>
        </div>
      </div>
      <p class="break-all text-sm text-ink-muted">{{ t('payment.orders.orderNo') }}: {{ orderNumber }}</p>
      <label v-if="claimMode" class="flex cursor-pointer items-start gap-3 py-1">
        <input v-model="confirmed" data-test="checkout-confirm" type="checkbox" class="mt-1" />
        <span>{{ t(claimMode === 'receipt_otp' ? 'paymentRetail.receiptCheckoutConfirm' : 'paymentRetail.checkoutConfirm') }}</span>
      </label>
      <button data-test="open-squarespace-checkout" class="btn btn-primary btn-lg w-full" :disabled="!confirmed || !validPayUrl || quote.currency !== 'GBP' || !claimMode" @click="openCheckout">{{ t('paymentRetail.openCheckout') }}</button>
      <p class="text-center text-sm text-ink-muted">{{ t('paymentRetail.awaitingCredit') }}</p>
    </div>
    <SquarespaceReceiptClaim v-if="claimMode === 'receipt_otp' && orderId" :order-id="orderId" :account-email="accountEmail" @updated="emit('updated', $event)" @refresh="emit('refresh')" />
  </div>
</template>

<script setup lang="ts">
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import AppHeading from '@/components/common/AppHeading.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import type { RetailQuote, PaymentClaimMode, PaymentOrder } from '@/types/payment'
import RetailQuoteSummary from './RetailQuoteSummary.vue'
import { isValidSquarespacePayLink } from './providerConfig'
import SquarespaceReceiptClaim from './SquarespaceReceiptClaim.vue'
const props = defineProps<{ quote: RetailQuote; payUrl: string; orderNumber: string; orderId?: number; accountEmail?: string; paymentClaimMode?: PaymentClaimMode }>()
const emit = defineEmits<{ updated: [order: PaymentOrder]; refresh: [] }>()
const claimMode = computed(() => props.quote.payment_claim_mode || props.paymentClaimMode)
const { t } = useI18n()
const appStore = useAppStore()
const amountCopied = ref(false)
const referenceCopied = ref(false)
const confirmed = ref(false)
const exactAmount = computed(() => props.quote.pay_amount.toFixed(2))
const validPayUrl = computed(() => isValidSquarespacePayLink(props.payUrl))
function selectValue(event: Event) { (event.target as HTMLInputElement).select() }
async function copy(value: string, field: 'amount' | 'reference') {
  try {
    await navigator.clipboard.writeText(value)
    if (field === 'amount') amountCopied.value = true
    else referenceCopied.value = true
  } catch { appStore.showError(t('paymentRetail.copyFailed')) }
}
function openCheckout() {
  if (!confirmed.value || !validPayUrl.value || props.quote.currency !== 'GBP' || !claimMode.value) return
  window.open(props.payUrl, '_blank', 'noopener,noreferrer')
}
</script>
