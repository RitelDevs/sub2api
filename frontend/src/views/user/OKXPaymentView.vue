<template>
  <CheckoutShell>
    <template #back>
      <RouterLink :to="{ name: 'PurchaseSubscription' }" class="btn btn-secondary"><Icon name="arrowLeft" size="sm" aria-hidden="true" />{{ t('payment.okxPay.back') }}</RouterLink>
    </template>

    <section v-if="loading" class="card card-body"><PaymentState kind="waiting" as="h1" :title="t('payment.okxPay.title')" /></section>
    <section v-else-if="!order" class="card card-body" role="alert"><PaymentState kind="failed" as="h1" :title="t('payment.okxPay.invalid')" :hint="error" /></section>
    <template v-else>
      <TransferSummary
        :title="t('payment.okxPay.title')" :status="statusLabel" :done="complete"
        :label="t(canPay ? 'payment.okxPay.amount' : 'payment.okxPay.orderAmount')" :amount="order.okx_pay!.exact_amount" unit="USDT"
        :amount-testid="canPay ? 'okx-exact-amount' : 'okx-order-amount'"
        :countdown="canPay ? countdown : undefined" :countdown-label="t('payment.okxPay.timeLeft')" countdown-testid="okx-countdown" :urgent="remainingSeconds <= 60"
      >
        <button v-if="canPay" type="button" class="btn btn-secondary" data-testid="copy-amount" :aria-label="t('payment.okxPay.copyAmount')" @click="copy('amount', order.okx_pay!.exact_amount)">
          {{ t(copiedField === 'amount' ? 'payment.okxPay.copied' : 'payment.okxPay.copyAmount') }}
        </button>
      </TransferSummary>

      <section class="card card-body grid gap-5">
        <template v-if="canPay">
          <CopyRow
            :label="t('payment.okxPay.receiver')" :value="order.okx_pay!.receiver_id" value-testid="okx-uid" button-testid="copy-uid"
            :copy-label="t(copiedField === 'uid' ? 'payment.okxPay.copied' : 'payment.okxPay.copyUid')" :aria-label="t('payment.okxPay.copyUid')"
            @copy="copy('uid', $event)"
          />
          <div class="grid gap-1.5">
            <h2 class="font-bold">{{ t('payment.okxPay.transferTitle') }}</h2>
            <p>{{ t('payment.okxPay.transferPath') }}</p>
            <p class="text-ink-muted">{{ t('payment.okxPay.amountNote') }}</p>
          </div>
        </template>
        <PaymentState
          v-else :kind="complete ? 'success' : processing ? 'waiting' : expired ? 'expired' : 'failed'"
          :title="complete ? t('payment.okxPay.success') : expired ? t('payment.okxPay.expiredTitle') : statusLabel"
          :hint="complete ? '' : t(processing ? 'payment.okxPay.processingHint' : expired ? 'payment.okxPay.expired' : 'payment.okxPay.closedHint')"
        />
        <PaymentAccountUpdate v-if="complete" :user-id="order.user_id" :subscription="order.order_type === 'subscription'" />
        <RouterLink v-if="complete" :to="{ name: 'Dashboard' }" class="btn btn-primary btn-lg w-full">{{ t('payment.okxPay.home') }}</RouterLink>
        <dl class="grid gap-2">
          <div v-if="order.order_type !== 'subscription'" class="flex justify-between gap-4"><dt class="text-ink-muted">{{ t('payment.okxPay.credited') }}</dt><dd class="font-semibold tabular-nums">${{ order.amount.toFixed(2) }}</dd></div>
          <div v-else class="flex justify-between gap-4"><dt class="text-ink-muted">{{ t('payment.okxPay.orderType') }}</dt><dd class="font-semibold">{{ t('payment.okxPay.subscription') }}</dd></div>
          <div class="flex justify-between gap-4"><dt class="text-ink-muted">{{ t('payment.orders.orderId') }}</dt><dd class="font-semibold tabular-nums">#{{ order.id }}</dd></div>
        </dl>
        <p v-if="error" class="input-error-text" role="alert">{{ error }}</p>
        <div v-if="canCheck" class="grid gap-3 text-center">
          <button type="button" class="btn btn-primary btn-lg w-full" data-testid="check-payment" :disabled="checking" :aria-busy="checking" @click="checkPayment">{{ t(checking ? 'payment.okxPay.checking' : 'payment.okxPay.check') }}</button>
          <p class="text-sm text-ink-muted">{{ t(autoPolling ? 'payment.okxPay.autoCheck' : 'payment.okxPay.manualCheck') }}</p>
        </div>
        <p class="sr-only" role="status" aria-live="polite">{{ copyNotice }}</p>
      </section>
    </template>
  </CheckoutShell>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { paymentAPI } from '@/api/payment'
import type { PaymentOrder } from '@/types/payment'
import PaymentAccountUpdate from '@/components/payment/PaymentAccountUpdate.vue'
import CheckoutShell from '@/components/payment/CheckoutShell.vue'
import PaymentState from '@/components/payment/PaymentState.vue'
import TransferSummary from '@/components/payment/TransferSummary.vue'
import CopyRow from '@/components/payment/CopyRow.vue'
import Icon from '@/components/icons/Icon.vue'

const route = useRoute()
const { t } = useI18n()
const order = ref<PaymentOrder | null>(null)
const loading = ref(true), checking = ref(false), error = ref(''), copyNotice = ref('')
const copiedField = ref<'uid' | 'amount' | null>(null)
const now = ref(Date.now())
let disposed = false
let poll: ReturnType<typeof setTimeout> | undefined
let clock: ReturnType<typeof setInterval> | undefined
let copyTimer: ReturnType<typeof setTimeout> | undefined
const complete = computed(() => order.value?.status === 'COMPLETED')
const expired = computed(() => order.value?.status === 'EXPIRED' || order.value?.status === 'PENDING' && Date.parse(order.value.expires_at) <= now.value)
const processing = computed(() => ['PAID', 'RECHARGING'].includes(order.value?.status || ''))
const canPay = computed(() => order.value?.status === 'PENDING' && !expired.value)
const canCheck = computed(() => !!order.value && ['PENDING', 'EXPIRED', 'CANCELLED', 'PAID', 'RECHARGING'].includes(order.value.status))
const autoPolling = computed(() => !!order.value && !complete.value && !['FAILED', 'CANCELLED', 'REFUNDED'].includes(order.value.status) && now.value <= Date.parse(order.value.expires_at) + 5 * 60_000)
const remainingSeconds = computed(() => Math.max(0, Math.ceil((Date.parse(order.value?.expires_at || '') - now.value) / 1000)))
const countdown = computed(() => `${String(Math.floor(remainingSeconds.value / 60)).padStart(2, '0')}:${String(remainingSeconds.value % 60).padStart(2, '0')}`)
const statusLabel = computed(() => {
  if (complete.value) return t('payment.okxPay.success')
  if (expired.value) return t('payment.okxPay.expiredTitle')
  if (processing.value) return t('payment.okxPay.processing')
  if (canPay.value) return t('payment.okxPay.waiting')
  return t(`payment.status.${order.value?.status.toLowerCase()}`)
})

function acceptOrder(value: PaymentOrder) {
  if (value.id !== Number(route.query.order_id) || value.payment_type !== 'okx_pay' || !value.okx_pay || !/^\d+\.\d{2}$/.test(value.okx_pay.exact_amount) || !/^[1-9]\d*$/.test(value.okx_pay.receiver_id) || !Number.isFinite(Date.parse(value.expires_at))) {
    throw new Error('invalid order')
  }
  order.value = value
}

function schedulePoll() {
  if (poll) clearTimeout(poll)
  // Keep checking recently expired orders for payments made before the deadline.
  if (disposed || !autoPolling.value) return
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
    if (!disposed) error.value = t('payment.okxPay.error')
  } finally {
    if (!disposed) { checking.value = false; schedulePoll() }
  }
}

async function copy(field: 'uid' | 'amount', value: string) {
  if (error.value === t('payment.okxPay.copyError')) error.value = ''
  copyNotice.value = ''
  copiedField.value = null
  clearTimeout(copyTimer)
  try {
    await navigator.clipboard.writeText(value)
    if (disposed) return
    copiedField.value = field
    copyNotice.value = t('payment.okxPay.copied')
    copyTimer = setTimeout(() => { copiedField.value = null }, 2000)
  } catch {
    if (!disposed) { copyNotice.value = t('payment.okxPay.copyError'); error.value = copyNotice.value }
  }
}

onMounted(async () => {
  clock = setInterval(() => { now.value = Date.now() }, 1000)
  try {
    const id = Number(route.query.order_id)
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('invalid order id')
    const { data } = await paymentAPI.getOrder(id)
    if (!disposed) { acceptOrder(data); schedulePoll() }
  } catch {
    if (!disposed) error.value = t('payment.okxPay.error')
  } finally { if (!disposed) loading.value = false }
})
onUnmounted(() => { disposed = true; clearTimeout(poll); clearInterval(clock); clearTimeout(copyTimer) })
</script>
