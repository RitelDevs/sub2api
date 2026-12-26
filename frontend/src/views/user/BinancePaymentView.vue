<template>
  <CheckoutShell>
    <template #back>
      <RouterLink :to="{ name: 'PurchaseSubscription' }" data-testid="binance-back-to-recharge" class="btn btn-secondary"><Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ t('payment.binancePay.back') }}</RouterLink>
    </template>

    <section v-if="loading" class="card card-body"><PaymentState kind="waiting" as="h1" :title="t('payment.binancePay.title')" /></section>
    <section v-else-if="!order?.binance_pay" class="card card-body" role="alert"><PaymentState kind="failed" as="h1" :title="t('payment.binancePay.invalid')" :hint="error" /></section>
    <template v-else>
      <TransferSummary
        :title="t('payment.binancePay.title')" :status="statusLabel" :done="complete"
        :label="t(canPay ? 'payment.binancePay.amount' : 'payment.okxPay.orderAmount')" :amount="order.binance_pay.exact_amount" unit="USDT"
        :amount-testid="canPay ? 'binance-exact-amount' : undefined"
        :countdown="canPay ? countdown : undefined" :countdown-label="t('payment.okxPay.timeLeft')" :urgent="remainingSeconds <= 60"
      >
        <button v-if="canPay" type="button" class="btn btn-secondary" @click="copy(order.binance_pay.exact_amount)">{{ t('payment.okxPay.copyAmount') }}</button>
      </TransferSummary>

      <section class="card card-body grid gap-5">
        <template v-if="canPay">
          <div v-if="qrImage" class="grid justify-items-center gap-4" data-testid="binance-receive-qr">
            <h2 class="font-bold">{{ t('payment.binancePay.scan') }}</h2>
            <QrFrame><img :src="qrImage" :alt="t('payment.binancePay.scan')" width="240" height="240" /></QrFrame>
            <a :href="order.binance_pay.receive_link" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">{{ t('payment.binancePay.openApp') }}</a>
          </div>
          <div class="grid gap-2">
            <p>{{ t('payment.binancePay.instructions') }}</p>
            <CopyRow :label="t('payment.binancePay.receiver')" :value="order.binance_pay.receiver_id" :copy-label="t('payment.binancePay.copy')" @copy="copy" />
            <CopyRow :label="t('payment.binancePay.reference')" :value="order.binance_pay.reference" :copy-label="t('payment.binancePay.copy')" @copy="copy" />
            <p class="text-sm text-ink-muted">{{ t('payment.binancePay.amountNote') }}</p>
          </div>
        </template>
        <PaymentState v-else :kind="complete ? 'success' : expired ? 'expired' : processing ? 'waiting' : 'failed'" :title="statusLabel" :hint="expired ? t('payment.binancePay.expired') : ''" />
        <PaymentAccountUpdate v-if="complete" :user-id="order.user_id" :subscription="order.order_type === 'subscription'" />
        <RouterLink v-if="complete" :to="{ name: 'Dashboard' }" data-testid="binance-back-to-dashboard" class="btn btn-primary btn-lg w-full">{{ t('payment.binancePay.backToDashboard') }}</RouterLink>
        <dl class="flex justify-between gap-4"><dt class="text-ink-muted">{{ t('payment.binancePay.credited') }}</dt><dd class="font-semibold tabular-nums">${{ order.amount.toFixed(2) }}</dd></dl>
        <p v-if="error" class="input-error-text" role="alert">{{ error }}</p>
        <p v-if="copyNotice" class="text-center text-sm" role="status">{{ copyNotice }}</p>
        <button v-if="!complete" type="button" class="btn btn-primary btn-lg w-full" :disabled="checking" :aria-busy="checking" @click="checkPayment">{{ t('payment.binancePay.check') }}</button>
        <details v-if="!complete">
          <summary class="py-2.5 font-semibold">{{ t('payment.binancePay.paidHelp') }}</summary>
          <div class="grid gap-3 pt-2">
            <p class="text-sm text-ink-muted">{{ t('payment.binancePay.claimHint') }}</p>
            <input v-model="receiptId" class="input" inputmode="numeric" maxlength="32" :aria-label="t('payment.binancePay.receiptId')" :placeholder="t('payment.binancePay.receiptId')" />
            <button type="button" class="btn btn-secondary" :disabled="checking || !/^[0-9]{6,32}$/.test(receiptId)" @click="claimReceipt">{{ t('payment.binancePay.claim') }}</button>
          </div>
        </details>
      </section>
    </template>
  </CheckoutShell>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import QRCode from 'qrcode'
import PaymentAccountUpdate from '@/components/payment/PaymentAccountUpdate.vue'
import CheckoutShell from '@/components/payment/CheckoutShell.vue'
import PaymentState from '@/components/payment/PaymentState.vue'
import TransferSummary from '@/components/payment/TransferSummary.vue'
import CopyRow from '@/components/payment/CopyRow.vue'
import QrFrame from '@/components/payment/QrFrame.vue'
import Icon from '@/components/icons/Icon.vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { paymentAPI } from '@/api/payment'
import type { PaymentOrder } from '@/types/payment'

const qrImage = ref(''), receiptId = ref('')
const route = useRoute()
const { t } = useI18n()
const order = ref<PaymentOrder | null>(null)
const loading = ref(true), checking = ref(false), error = ref(''), copyNotice = ref('')
const now = ref(Date.now())
let disposed = false
let poll: ReturnType<typeof setTimeout> | undefined
let clock: ReturnType<typeof setInterval> | undefined
const complete = computed(() => order.value?.status === 'COMPLETED')
const expired = computed(() => order.value?.status === 'EXPIRED' || order.value?.status === 'PENDING' && Date.parse(order.value.expires_at) <= now.value)
const canPay = computed(() => order.value?.status === 'PENDING' && !expired.value)
const processing = computed(() => ['PAID', 'RECHARGING'].includes(order.value?.status || ''))
const remainingSeconds = computed(() => Math.max(0, Math.ceil((Date.parse(order.value?.expires_at || '') - now.value) / 1000)))
const countdown = computed(() => `${String(Math.floor(remainingSeconds.value / 60)).padStart(2, '0')}:${String(remainingSeconds.value % 60).padStart(2, '0')}`)
const statusLabel = computed(() => complete.value ? t('payment.binancePay.success') : expired.value ? t('payment.status.expired') : canPay.value ? t('payment.binancePay.waiting') : t(`payment.status.${order.value?.status.toLowerCase()}`))

watch(() => order.value?.binance_pay?.receive_link, async (link) => {
  qrImage.value = ''
  if (!link || !/^https:\/\/app\.binance\.com\/uni-qr\/[^\s]+$/.test(link)) return
  try {
    const rendered = await QRCode.toDataURL(link, { width: 240, margin: 2, errorCorrectionLevel: 'M' })
    if (!disposed && order.value?.binance_pay?.receive_link === link) qrImage.value = rendered
  } catch { /* UID and exact amount remain usable when local QR rendering fails. */ }
})

function acceptOrder(value: PaymentOrder) {
  if (value.id !== Number(route.query.order_id) || value.payment_type !== 'binance_pay' || !value.binance_pay || !/^\d+\.\d{2}$/.test(value.binance_pay.exact_amount) || !/^\d+$/.test(value.binance_pay.receiver_id)) {
    throw new Error('invalid order')
  }
  order.value = value
}

function schedulePoll() {
  if (poll) clearTimeout(poll)
  if (disposed || !order.value || complete.value || ['FAILED', 'CANCELLED', 'REFUNDED'].includes(order.value.status)) return
  // Keep checking recently expired orders for payments made before the deadline.
  if (now.value > Date.parse(order.value.expires_at) + 5 * 60_000) return
  poll = setTimeout(checkPayment, 10_000)
}

async function checkPayment() {
  if (!order.value || checking.value || disposed) return
  checking.value = true
  error.value = ''
  try {
    const { data } = await paymentAPI.verifyOrder(order.value.out_trade_no)
    if (!disposed) acceptOrder(data)
  } catch {
    if (!disposed) error.value = t('payment.binancePay.error')
  } finally {
    if (!disposed) { checking.value = false; schedulePoll() }
  }
}

async function claimReceipt() {
  if (!order.value || checking.value) return
  checking.value = true; error.value = ''
  try {
    const { data } = await paymentAPI.claimBinanceOrder(order.value.id, receiptId.value)
    if (!disposed) acceptOrder(data)
  } catch (cause) { if (!disposed) error.value = (cause as { message?: string }).message || t('payment.binancePay.error') }
  finally { if (!disposed) { checking.value = false; schedulePoll() } }
}

async function copy(value: string) {
  try { await navigator.clipboard.writeText(value); copyNotice.value = t('payment.binancePay.copied') }
  catch { copyNotice.value = t('payment.binancePay.copyError') }
}

onMounted(async () => {
  clock = setInterval(() => { now.value = Date.now() }, 1000)
  try {
    const id = Number(route.query.order_id)
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('invalid order id')
    const { data } = await paymentAPI.getOrder(id)
    if (!disposed) { acceptOrder(data); schedulePoll() }
  } catch {
    if (!disposed) error.value = t('payment.binancePay.error')
  } finally { if (!disposed) loading.value = false }
})
onUnmounted(() => { disposed = true; clearTimeout(poll); clearInterval(clock) })
</script>
