<template>
  <CheckoutShell>
    <template #back>
      <RouterLink to="/purchase" class="btn btn-secondary"><Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ t('payment.cryptoCheckout.back') }}</RouterLink>
    </template>

    <section v-if="!checkout && !error" class="card card-body"><PaymentState kind="waiting" as="h1" :title="t('payment.cryptoCheckout.title')" /></section>
    <section v-else-if="!checkout" class="card card-body"><h1 class="sr-only">{{ t('payment.cryptoCheckout.title') }}</h1><PaymentState kind="failed"><p role="alert">{{ error }}</p></PaymentState><button type="button" class="btn btn-secondary w-full" :disabled="checking" @click="refresh()">{{ t('common.retry') }}</button></section>
    <template v-else>
      <p v-if="networkDelayed" role="alert" class="notice" data-testid="payment-network-delay">{{ t('payment.cryptoCheckout.networkDelayHint') }}</p>
      <TransferSummary
        :title="t('payment.cryptoCheckout.title')" :status="statusText" :done="completed"
        :label="t('payment.cryptoCheckout.exactAmount')" :amount="checkout.crypto_amount" :unit="coinName" :note="`${checkout.fiat_amount} ${checkout.currency}`"
        :countdown="transferable ? remaining : undefined" :countdown-label="t('payment.okxPay.timeLeft')" :urgent="seconds <= 60"
      >
        <button v-if="transferable" type="button" class="btn btn-secondary" @click="copy(checkout.crypto_amount)">{{ t('payment.cryptoCheckout.copyAmount') }}</button>
      </TransferSummary>

      <section class="card card-body grid gap-5">
        <template v-if="transferable">
          <p class="notice"><strong>{{ networkName }}</strong><br />{{ t('payment.cryptoCheckout.instruction', { network: networkName }) }}</p>
          <QrFrame v-if="qr"><img :src="qr" :alt="t('payment.cryptoCheckout.addressQR')" width="224" height="224" /></QrFrame>
          <CopyRow :label="t('payment.cryptoCheckout.address')" :value="checkout.address" value-testid="receiving-address" :copy-label="t('payment.cryptoCheckout.copyAddress')" @copy="copy" />
          <p v-if="copied" role="status" class="text-center text-sm">{{ t('payment.cryptoCheckout.copied') }}</p>
        </template>
        <PaymentState v-else :kind="completed ? 'success' : cancellation === 'already_paid' || cancellation === 'checking' ? 'waiting' : cancellation === 'cancelled' || ['CANCELLED', 'FAILED'].includes(checkout.status) ? 'failed' : networkDelayed || checkout.confirming || ['PAID', 'RECHARGING'].includes(checkout.status) ? 'waiting' : 'expired'" :title="statusText" :hint="networkName" />
        <p v-if="error" role="alert" class="input-error-text">{{ error }}</p>
        <PaymentAccountUpdate v-if="completed" :key="checkout.order_id" />
        <RouterLink v-if="completed" :to="{ path: '/payment/result', query: { order_id: checkout.order_id, out_trade_no: checkout.out_trade_no } }" class="btn btn-primary btn-lg w-full">{{ t('payment.cryptoCheckout.viewResult') }}</RouterLink>
        <button v-else type="button" class="btn btn-primary btn-lg w-full" :disabled="checking" @click="refresh(true)">{{ t('payment.cryptoCheckout.check') }}</button>
        <template v-if="transferable">
          <button v-if="!confirmCancel" type="button" class="btn btn-ghost justify-self-center" :disabled="checking" @click="confirmCancel = true">{{ t('common.cancel') }}</button>
          <div v-else class="notice grid gap-3">
            <p>{{ t('payment.cryptoCheckout.cancelConfirm') }}</p>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="btn btn-danger" :disabled="checking" @click="cancel">{{ t('common.confirm') }}</button>
              <button type="button" class="btn btn-secondary" @click="confirmCancel = false">{{ t('payment.cryptoCheckout.keepWaiting') }}</button>
            </div>
          </div>
        </template>
      </section>
    </template>
  </CheckoutShell>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import QRCode from 'qrcode'
import PaymentAccountUpdate from '@/components/payment/PaymentAccountUpdate.vue'
import CheckoutShell from '@/components/payment/CheckoutShell.vue'
import PaymentState from '@/components/payment/PaymentState.vue'
import TransferSummary from '@/components/payment/TransferSummary.vue'
import CopyRow from '@/components/payment/CopyRow.vue'
import QrFrame from '@/components/payment/QrFrame.vue'
import Icon from '@/components/icons/Icon.vue'
import { cancellationOutcome } from '@/components/payment/orderPaymentState'
import { paymentAPI, type CryptoCheckout } from '@/api/payment'
import { useClipboard } from '@/composables/useClipboard'
import { BEPUSDT_TRADE_TYPES } from '@/components/payment/providerConfig'
const { t } = useI18n()
const route = useRoute()
const checkout = ref<CryptoCheckout | null>(null)
const error = ref('')
const qr = ref('')
const checking = ref(false)
const { copied, copyToClipboard } = useClipboard()
const confirmCancel = ref(false)
const cancellation = ref<'checking' | 'cancelled' | 'already_paid'>()
const now = ref(Date.now())
let alive = true
let timer: ReturnType<typeof setInterval> | undefined
let revision = 0
const outTradeNo = computed(() => String(route.params.outTradeNo || ''))
const networkName = computed(() => BEPUSDT_TRADE_TYPES.find(method => method.value === checkout.value?.network)?.label || checkout.value?.network)
const coinName = computed(() => checkout.value?.crypto === 'GRAM' ? 'TON' : checkout.value?.crypto)
const completed = computed(() => checkout.value?.status === 'COMPLETED')
const networkDelayed = computed(() => checkout.value?.network_status === 'delayed' && ['PENDING', 'EXPIRED'].includes(checkout.value?.status || ''))
const seconds = computed(() => Math.max(0, Math.ceil((new Date(checkout.value?.expires_at || 0).getTime() - now.value) / 1000)))
const payable = computed(() => checkout.value?.status === 'PENDING' && (seconds.value > 0 || checkout.value.confirming))
const transferable = computed(() => payable.value && !cancellation.value && !checkout.value?.confirming && !networkDelayed.value)
const remaining = computed(() => `${Math.floor(seconds.value / 60)}:${String(seconds.value % 60).padStart(2, '0')}`)
const statusText = computed(() => {
  const status = checkout.value?.status
  if (completed.value) return t('payment.cryptoCheckout.paid')
  if (cancellation.value === 'checking') return t('payment.result.processing')
  if (cancellation.value === 'cancelled' && status === 'PENDING') return t('payment.cryptoCheckout.cancelled')
  if (cancellation.value === 'already_paid' || ['PAID', 'RECHARGING'].includes(status || '')) return t('payment.cryptoCheckout.fulfillment')
  if (checkout.value?.confirming) return t('payment.cryptoCheckout.confirming')
  if (status === 'CANCELLED') return t('payment.cryptoCheckout.cancelled')
  if (status === 'FAILED') return t('payment.cryptoCheckout.failed')
  if (status === 'EXPIRED' || seconds.value === 0) return t('payment.cryptoCheckout.expired')
  if (networkDelayed.value) return t('payment.cryptoCheckout.networkDelayed')
  return t('payment.cryptoCheckout.waiting')
})
async function refresh(verify = false) {
  if (checking.value || !outTradeNo.value) return
  checking.value = true
  const currentRevision = ++revision
  const currentOrder = outTradeNo.value
  try {
    if (verify) await paymentAPI.verifyOrder(currentOrder)
    const { data } = await paymentAPI.getCryptoCheckout(currentOrder)
    if (!alive || currentRevision !== revision) return
    const changedAddress = checkout.value?.address !== data.address
    checkout.value = data
    if (cancellation.value === 'checking' && data.status !== 'PENDING') cancellation.value = undefined
    error.value = ''
    if (changedAddress) qr.value = ''
    if (transferable.value && !qr.value) {
      const nextQR = await QRCode.toDataURL(data.address, { width: 240, margin: 2 })
      if (alive && currentRevision === revision) qr.value = nextQR
    }
  } catch (cause) { if (alive && currentRevision === revision) error.value = (cause as { message?: string }).message || t('payment.cryptoCheckout.loadError') }
  finally { if (alive && currentRevision === revision) checking.value = false }
}
async function copy(value: string) {
  if (!await copyToClipboard(value, t('payment.cryptoCheckout.copied'))) error.value = t('payment.cryptoCheckout.copyError')
}
async function cancel() {
  if (!checkout.value || checking.value || !transferable.value) return
  const current = ++revision
  checking.value = true
  cancellation.value = 'checking'
  const { message } = await cancellationOutcome(paymentAPI.cancelOrder(checkout.value.order_id))
  if (!alive || revision !== current) return
  if (message === 'cancelled' || message === 'already_paid') cancellation.value = message
  confirmCancel.value = false
  checking.value = false
  await refresh()
}
onMounted(() => {
  void refresh()
  let ticks = 0
  timer = setInterval(() => {
    now.value = Date.now()
    ticks++
    const status = checkout.value?.status || ''
    if (ticks % 5 === 0 && ['PENDING', 'PAID', 'RECHARGING'].includes(status)) void refresh(true)
    // A transfer sent before expiry can be recognized during outage recovery.
    if (ticks % 15 === 0 && status === 'EXPIRED' && now.value < new Date(checkout.value?.expires_at || 0).getTime() + 3 * 60 * 60 * 1000) void refresh(true)
  }, 1000)
})
watch(outTradeNo, () => { revision++; checking.value = false; cancellation.value = undefined; checkout.value = null; confirmCancel.value = false; qr.value = ''; error.value = ''; void refresh() })
onUnmounted(() => { alive = false; if (timer) clearInterval(timer) })
</script>

<style scoped>
.notice { padding: 16px 22px; border-radius: 24px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
</style>
