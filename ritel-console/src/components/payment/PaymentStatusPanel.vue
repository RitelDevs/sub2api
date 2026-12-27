<template>
  <div class="panel">
    <section v-if="outcome === 'success'" class="card card-body">
      <PaymentState kind="success" :title="props.orderType === 'subscription' ? t('payment.result.subscriptionSuccess') : t('payment.result.success')" />
      <dl v-if="paidOrder" class="panel-rows">
        <div>
          <dt>{{ t('payment.orders.amount') }}</dt>
          <dd>{{ creditedAmountSymbol }}{{ paidOrder.amount.toFixed(2) }}<template v-if="(paidOrder.bonus_amount ?? 0) > 0"> ({{ t('payment.orders.bonusIncluded', { amount: creditedAmountSymbol + (paidOrder.bonus_amount ?? 0).toFixed(2) }) }})</template></dd>
        </div>
        <div><dt>{{ t(paymentType === 'gelv_alipay' ? 'gelv.orderPayable' : 'billing.payable') }}</dt><dd>{{ formatGatewayAmount(paidOrder.pay_amount, paidOrder.currency) }}</dd></div>
        <div><dt>{{ t('payment.orders.orderId') }}</dt><dd>#{{ paidOrder.id }}</dd></div>
        <div v-if="paidOrder.out_trade_no"><dt>{{ t('payment.orders.orderNo') }}</dt><dd>{{ presentOrderNumber(paidOrder.out_trade_no) }}</dd></div>
      </dl>
      <button class="btn btn-primary btn-lg w-full" @click="handleDone">{{ t('common.confirm') }}</button>
    </section>

    <section v-else-if="outcome === 'cancelled'" class="card card-body">
      <PaymentState kind="failed" :title="t('payment.qr.cancelled')" :hint="isReceiptMode ? t('paymentRetail.claim.cancelledManual') : ''" />
      <button class="btn btn-primary btn-lg w-full" @click="handleDone">{{ t('payment.result.backToRecharge') }}</button>
    </section>

    <template v-else-if="outcome === 'expired'">
      <section class="card card-body">
        <PaymentState kind="expired" :title="t('payment.qr.expired')" :hint="t('payment.qr.expiredDesc')" />
        <button class="btn btn-primary btn-lg w-full" @click="handleDone">{{ t('payment.result.backToRecharge') }}</button>
      </section>
      <SquarespaceReceiptClaim v-if="canClaimReceipt" :order-id="orderId" :account-email="accountEmail" @updated="onClaimUpdated" @refresh="pollStatus" />
    </template>

    <section v-else-if="confirmation || restoring" class="card card-body">
      <PaymentState kind="waiting" :title="t(paidHold ? 'payment.result.paidReview' : confirmation === 'paid' ? 'payment.status.paid' : 'payment.result.processingHint')"
        :hint="confirmation === 'paid' && !paidHold ? t('paymentRetail.creditProcessing') : ''" />
      <button type="button" class="btn btn-secondary w-full" @click="emit('viewOrder', confirmation)">{{ t('payment.result.viewOrders') }}</button>
    </section>

    <template v-else-if="paymentType === 'squarespace' && retailQuote">
      <SquarespaceCheckoutInstructions :quote="retailQuote" :pay-url="payUrl || ''" :order-number="outTradeNo || `#${orderId}`" :order-id="orderId" :account-email="accountEmail" :payment-claim-mode="paymentClaimMode" @updated="onClaimUpdated" @refresh="pollStatus" />
      <p class="panel-clock"><span>{{ t('payment.qr.expiresIn') }}</span><strong>{{ countdownDisplay }}</strong></p>
      <div v-if="!checkoutHeld" class="grid justify-items-center gap-1 text-center">
        <button class="btn btn-ghost" :disabled="cancelling" @click="handleCancel">{{ cancelling ? t('common.processing') : t('paymentRetail.claim.cancelLocalOrder') }}</button>
        <p class="text-sm text-ink-muted">{{ t('paymentRetail.claim.cancelHint') }}</p>
      </div>
    </template>

    <template v-else>
      <RetailQuoteSummary v-if="!showQRCode && paymentType === 'gelv_alipay' && retailQuote" class="card card-body" :quote="retailQuote" />
      <section class="pay-now" :data-test="isMobileAlipayDeepLink && deepLinkFallbackVisible ? 'alipay-qr-fallback' : undefined">
        <div v-if="payable > 0" class="text-center">
          <p>{{ t(paymentType === 'gelv_alipay' ? 'gelv.orderPayable' : 'payment.orders.payAmount') }}</p>
          <p class="ritel-number-display pay-now-amount">{{ displayPaymentAmount }}</p>
        </div>

        <!-- 手机端先唤起支付宝；唤起超时后才显示二维码。 -->
        <template v-if="isMobileAlipayDeepLink && !deepLinkFallbackVisible">
          <PaymentState kind="waiting" :title="deepLinkState === 'backgrounded' ? t('payment.qr.alipayContinueInApp') : t('payment.qr.alipayOpening')" />
          <button v-if="deepLinkState === 'backgrounded'" data-test="reopen-alipay" class="btn btn-alipay btn-lg w-full" :disabled="reopening" @click="reopenCheckout">{{ t('payment.qr.reopenAlipay') }}</button>
        </template>

        <template v-else-if="showQRCode">
          <h2>{{ isMobileAlipayDeepLink ? t('payment.qr.alipayFallbackTitle') : scanTitle }}</h2>
          <QrFrame :logo="miniProgramImage ? undefined : qrLogoIcon" :brand="isAlipay ? 'alipay' : isWxpay ? 'wxpay' : undefined">
            <img v-if="miniProgramImage" :src="qrUrl" :alt="t('gelv.scanTitle')" width="256" height="256" data-test="mini-program-code" />
            <canvas v-else ref="qrCanvas"></canvas>
          </QrFrame>
          <p v-if="isMobileAlipayDeepLink || scanHint" class="text-center">{{ isMobileAlipayDeepLink ? t('payment.qr.alipaySaveAndScanHint') : scanHint }}</p>
          <div v-if="isMobileAlipayDeepLink" class="grid w-full gap-2 sm:grid-cols-2">
            <button data-test="reopen-alipay" class="btn btn-alipay" :disabled="reopening" @click="reopenCheckout">{{ t('payment.qr.reopenAlipay') }}</button>
            <button data-test="save-alipay-qr" class="btn btn-secondary" @click="saveQRCode">{{ t('payment.qr.saveQRCode') }}</button>
          </div>
          <button v-else-if="canOpenCheckout" class="btn btn-primary btn-lg w-full" :disabled="reopening" @click="reopenCheckout">{{ t(paymentType === 'gelv_alipay' ? 'gelv.openAlipay' : 'payment.qr.openPayWindow') }}</button>
        </template>

        <template v-else>
          <PaymentState kind="waiting" :title="t(checkoutHeld ? 'gelv.alipayHoldHint' : paymentType === 'gelv_alipay' ? 'gelv.alipayWaitingHint' : 'payment.qr.payInNewWindowHint')" as="p" />
          <button v-if="canOpenCheckout" class="btn btn-primary btn-lg w-full" :disabled="reopening" @click="reopenCheckout">{{ t(paymentType === 'gelv_alipay' ? 'gelv.openAlipay' : 'payment.qr.openPayWindow') }}</button>
        </template>

        <p v-if="checkoutHeld" class="text-center">{{ t('gelv.alipayHoldWaiting') }}</p>
        <p v-else class="panel-clock"><span>{{ t('payment.qr.expiresIn') }}</span><strong>{{ countdownDisplay }}</strong></p>
        <p v-if="isMobileAlipayDeepLink && deepLinkFallbackVisible" class="text-sm">{{ t('payment.orders.orderNo') }} <span class="break-all">{{ displayOrderNumber }}</span></p>
      </section>
      <button v-if="isMobileAlipayDeepLink && deepLinkFallbackVisible" class="btn btn-ghost" @click="handleDone">{{ t('payment.result.backToRecharge') }}</button>
      <button v-else-if="!isMobileAlipayDeepLink && !checkoutHeld" class="btn btn-ghost" :disabled="cancelling" @click="handleCancel">{{ cancelling ? t('common.processing') : t('payment.qr.cancelOrder') }}</button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { displayOrderNumber as presentOrderNumber } from '@/utils/consoleDisplay'
import RetailQuoteSummary from './RetailQuoteSummary.vue'
import { isGelvPaymentType, onPaymentPageReturn, paymentPollInterval } from './paymentPolling'
import { isValidGelvAlipayPayURL, openGelvAlipayCheckout } from './gelvAlipay'
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePaymentStore } from '@/stores/payment'
import { useAppStore } from '@/stores'
import { hasOrderPayment, isPaidOrderOnHold, needsReview } from './orderPaymentState'
import {
  cancelAndReconcile, markPaymentConfirmation, paymentStorage, PAYMENT_RECOVERY_STORAGE_KEY,
  readPaymentRecoverySnapshot, type PaymentRecoverySnapshot,
} from './paymentFlow'
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { sanitizeUrl } from '@/utils/url'
import { getPaymentPopupFeatures, isBuiltInAlipayMethod, isBuiltInWxpayMethod } from '@/components/payment/providerConfig'
import { currencySymbol, formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import type { PaymentOrder, RetailQuote, PaymentClaimMode } from '@/types/payment'
import PaymentState from './PaymentState.vue'
import QrFrame from './QrFrame.vue'
import SquarespaceCheckoutInstructions from './SquarespaceCheckoutInstructions.vue'
import SquarespaceReceiptClaim from './SquarespaceReceiptClaim.vue'
import QRCode from 'qrcode'
import { isMiniProgramImage } from './miniProgramImage'
import alipayIcon from '@/assets/icons/alipay.svg'
import wxpayIcon from '@/assets/icons/wxpay.svg'
import paymentIcon from '@/assets/icons/payment.svg'
import {
  createAlipayDeepLinkLauncher,
  type AlipayDeepLinkLauncher,
  type AlipayDeepLinkState,
} from './alipayDeepLink'

const props = defineProps<{
  orderId: number
  restored?: boolean
  confirmation?: PaymentRecoverySnapshot['confirmation']
  amount?: number
  payAmount?: number
  qrCode: string
  expiresAt: string
  paymentType: string
  payUrl?: string
  orderType?: string
  currency?: string
  outTradeNo?: string
  mobileAlipayDeepLink?: boolean
  retailQuote?: RetailQuote
  paymentClaimMode?: PaymentClaimMode
  accountEmail?: string
  refundReconciliationPending?: boolean
}>()

type PaymentOutcome = 'success' | 'cancelled' | 'expired'

const emit = defineEmits<{ done: []; viewOrder: [confirmation?: PaymentRecoverySnapshot['confirmation']]; success: []; settled: [outcome: PaymentOutcome]; checkoutUnavailable: []; checkoutAvailable: [payUrl: string] }>()

const i18n = useI18n()
const { t } = i18n
const paymentStore = usePaymentStore()
const appStore = useAppStore()

const qrCanvas = ref<HTMLCanvasElement | null>(null)
const qrUrl = computed(() => props.qrCode)
const remainingSeconds = ref(0)
const cancelling = ref(false)
const reopening = ref(false)
const paidOrder = ref<PaymentOrder | null>(null)
// A saved flag suppresses checkout. Only the server can confirm payment.
const confirmation = ref<PaymentRecoverySnapshot['confirmation']>(props.confirmation ? 'checking' : undefined)
const restoring = ref(!!props.restored && !props.confirmation)
const paidHold = ref(false)
const receiptOrderStatus = ref('PENDING')
const hostedPayUrl = ref('')
const checkoutHeld = ref(props.refundReconciliationPending === true)
const canOpenCheckout = computed(() => !checkoutHeld.value && (props.paymentType === 'gelv_alipay' ? !!hostedPayUrl.value : !!props.payUrl))
const isReceiptMode = computed(() => props.paymentType === 'squarespace' && (props.retailQuote?.payment_claim_mode || props.paymentClaimMode) === 'receipt_otp')
const canClaimReceipt = computed(() => isReceiptMode.value && props.orderId > 0 && ['PENDING', 'EXPIRED'].includes(receiptOrderStatus.value))
const deepLinkState = ref<AlipayDeepLinkState>('idle')
const deepLinkFallbackVisible = ref(false)
const paymentCurrency = computed(() => normalizePaymentCurrency(props.currency))
const creditedAmountSymbol = currencySymbol('USD')
const localeCode = computed(() => {
  const raw = i18n.locale as unknown
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return String((raw as { value?: string }).value || '')
  }
  return undefined
})

// Terminal outcome: null = still active, 'success' | 'cancelled' | 'expired'
const outcome = ref<PaymentOutcome | null>(null)

let pollTimer: ReturnType<typeof setInterval> | null = null
let countdownTimer: ReturnType<typeof setInterval> | null = null
let unmounted = false
let removePageReturnListener = () => {}
let verifyAttempts = 0
let lastVerifyAt = 0
let alipayLauncher: AlipayDeepLinkLauncher | null = null

const VERIFY_RETRY_INTERVAL_MS = 15000
const VERIFY_RETRY_MAX_ATTEMPTS = 6

const isAlipay = computed(() => isBuiltInAlipayMethod(props.paymentType))
const isWxpay = computed(() => isBuiltInWxpayMethod(props.paymentType))
const miniProgramImage = computed(() => isMiniProgramImage(props.paymentType, qrUrl.value))
const isMobileAlipayDeepLink = computed(() => props.mobileAlipayDeepLink === true && isAlipay.value && !!qrUrl.value)
const showQRCode = computed(() => !restoring.value && !confirmation.value && !outcome.value && !!qrUrl.value &&
  (!isMobileAlipayDeepLink.value || deepLinkFallbackVisible.value))

const qrLogoIcon = computed(() => {
  if (isAlipay.value) return alipayIcon
  if (isWxpay.value) return wxpayIcon
  return paymentIcon
})

const scanTitle = computed(() => {
  if (props.paymentType === 'gelv') return t('gelv.scanTitle')
  if (isAlipay.value) return t('payment.qr.scanAlipay')
  if (isWxpay.value) return t('payment.qr.scanWxpay')
  return t('payment.qr.scanToPay')
})

const scanHint = computed(() => {
  if (props.paymentType === 'gelv') return t('gelv.scanHint')
  return ''
})

const countdownDisplay = computed(() => {
  const m = Math.floor(remainingSeconds.value / 60)
  const s = remainingSeconds.value % 60
  return m.toString().padStart(2, '0') + ':' + s.toString().padStart(2, '0')
})

const payable = computed(() => props.payAmount || props.amount || 0)
const displayPaymentAmount = computed(() => formatGatewayAmount(payable.value))
const displayOrderNumber = computed(() => presentOrderNumber(props.outTradeNo) || `#${props.orderId}`)

function formatGatewayAmount(value: number, currency?: string | null): string {
  return formatPaymentAmount(value, currency || paymentCurrency.value, localeCode.value)
}

function stopCountdown() {
  if (countdownTimer) clearInterval(countdownTimer)
  countdownTimer = null
}

function awaitConfirmation(state: 'checking' | 'paid') {
  if (confirmation.value === 'paid' || confirmation.value === state) return
  confirmation.value = state
  stopCountdown()
  alipayLauncher?.dispose()
  alipayLauncher = null
  markPaymentConfirmation(paymentStorage(), props.orderId, state)
}

function onRecoveryChanged(event: StorageEvent) {
  if (event.key !== PAYMENT_RECOVERY_STORAGE_KEY || outcome.value || cancelling.value) return
  const saved = readPaymentRecoverySnapshot(event.newValue)
  if (!saved?.confirmation || saved.orderId !== props.orderId) return
  awaitConfirmation('checking')
  void refreshOrder()
}

function localCheckoutRoute(orderId: number) {
  if (!props.payUrl) return
  try {
    const route = new URL(props.payUrl, window.location.origin)
    if (route.origin === window.location.origin && ['/payment/stripe', '/payment/airwallex'].includes(route.pathname)
      && route.searchParams.get('order_id') === String(orderId)) return route.href
  } catch { /* Invalid recovery URL. Offer the original order instead. */ }
}

async function reopenCheckout() {
  if (reopening.value || cancelling.value || outcome.value || confirmation.value || checkoutHeld.value) return
  reopening.value = true
  try {
    const order = await refreshOrder()
    if (unmounted || cancelling.value || outcome.value || confirmation.value || checkoutHeld.value) return
    if (!order) {
      appStore.showError(t('payment.result.processingHint'))
      return
    }
    if (isMobileAlipayDeepLink.value) return alipayLauncher?.launch()
    if (props.paymentType === 'gelv_alipay') {
      if (canOpenCheckout.value) openGelvAlipayCheckout(hostedPayUrl.value)
      return
    }
    const target = order.pay_url ? sanitizeUrl(order.pay_url) : localCheckoutRoute(order.id)
    if (!target) return emit('viewOrder')
    const win = window.open(target, 'paymentPopup', getPaymentPopupFeatures())
    if (!win || win.closed) window.location.href = target
  } finally {
    reopening.value = false
  }
}

function setOutcome(next: PaymentOutcome) {
  if (next === 'cancelled') receiptOrderStatus.value = 'CANCELLED'
  else if (next === 'expired' && receiptOrderStatus.value === 'PENDING') receiptOrderStatus.value = 'EXPIRED'
  if (outcome.value === next) return
  outcome.value = next
  emit('settled', next)
}

async function renderQR() {
  if (miniProgramImage.value) return
  await nextTick()
  if (!showQRCode.value || !qrCanvas.value || !qrUrl.value) return
  await QRCode.toCanvas(qrCanvas.value, qrUrl.value, {
    width: 220, margin: 2,
    errorCorrectionLevel: 'M',
  })
}

function updateDeepLinkState(state: AlipayDeepLinkState) {
  deepLinkState.value = state
  if (state === 'fallback') {
    deepLinkFallbackVisible.value = true
  } else if (state === 'backgrounded') {
    deepLinkFallbackVisible.value = false
  }
}

function saveQRCode() {
  const canvas = qrCanvas.value
  if (!canvas) return
  const link = document.createElement('a')
  link.href = canvas.toDataURL('image/png')
  link.download = `alipay-${props.outTradeNo || props.orderId}.png`
  document.body.appendChild(link)
  link.click()
  link.remove()
}

function payableOrder(order: PaymentOrder) {
  return order.status === 'PENDING' && !confirmation.value && !checkoutHeld.value && !hasOrderPayment(order)
    && !needsReview(order) && Date.parse(order.expires_at) > Date.now()
    && (!props.outTradeNo || props.outTradeNo === order.out_trade_no)
}

async function tryRecoverPendingOrder(order: PaymentOrder): Promise<PaymentOrder> {
  if (!isWxpay.value && !isAlipay.value) return order
  const outTradeNo = String(order.out_trade_no || '').trim()
  if (!outTradeNo) return order
  const now = Date.now()
  if (verifyAttempts >= VERIFY_RETRY_MAX_ATTEMPTS || now - lastVerifyAt < VERIFY_RETRY_INTERVAL_MS) {
    return order
  }

  lastVerifyAt = now
  verifyAttempts += 1
  try {
    const result = await paymentAPI.verifyOrder(outTradeNo)
    return result.data ?? order
  } catch {
    return order
  }
}

function applyOrder(order: PaymentOrder) {
  receiptOrderStatus.value = order.status
  if (order.status === 'COMPLETED') {
    cleanup()
    paidOrder.value = order
    setOutcome('success')
    emit('success')
  } else if (hasOrderPayment(order) || confirmation.value === 'paid') {
    outcome.value = null
    paidHold.value = isPaidOrderOnHold(order) || needsReview(order)
    awaitConfirmation('paid')
  } else if (needsReview(order)) {
    awaitConfirmation('checking')
  } else if (order.status === 'CANCELLED') {
    cleanup()
    setOutcome('cancelled')
  } else if (order.status === 'EXPIRED' || order.status === 'FAILED') {
    cleanup()
    setOutcome('expired')
  }
}

function onClaimUpdated(order: PaymentOrder) {
  if (unmounted || order.id !== props.orderId || outcome.value === 'success') return
  activeRead = null
  outcome.value = null
  if (order.status === 'PENDING') awaitConfirmation('checking')
  applyOrder(order)
  if (!outcome.value && !pollTimer) pollTimer = setInterval(pollStatus, paymentPollInterval(props.paymentType, 3000))
}

function updateHostedCheckout(order: PaymentOrder) {
  const wasHeld = checkoutHeld.value
  if (order.refund_reconciliation_pending != null) checkoutHeld.value = order.refund_reconciliation_pending
  if (checkoutHeld.value) stopCountdown()
  hostedPayUrl.value = payableOrder(order) && isValidGelvAlipayPayURL(order.pay_url) ? order.pay_url : ''
  if (confirmation.value) return
  if (!hostedPayUrl.value) emit('checkoutUnavailable')
  else if (wasHeld || props.payUrl !== hostedPayUrl.value) emit('checkoutAvailable', hostedPayUrl.value)
  if (wasHeld && !restoring.value && payableOrder(order)) startOrderCountdown(order)
}

let activeRead: symbol | null = null
function refreshOrder() {
  // An explicit action needs a newer read than any timer or verification already in flight.
  activeRead = null
  return pollStatus()
}

async function pollStatus() {
  if (unmounted || activeRead || !props.orderId || (outcome.value && !canClaimReceipt.value)) return
  const read = Symbol()
  activeRead = read
  try {
    let order = await paymentStore.pollOrderStatus(props.orderId)
    if (activeRead !== read || !order || order.id !== props.orderId) return
    if (props.outTradeNo && order.out_trade_no && props.outTradeNo !== order.out_trade_no) return
    if (props.paymentType === 'gelv_alipay') updateHostedCheckout(order)
    // A missing reconciliation flag cannot release a previous hold.
    if (checkoutHeld.value) return
    const trade = order.out_trade_no
    if (payableOrder(order)) order = await tryRecoverPendingOrder(order)
    if (activeRead !== read || order.id !== props.orderId) return
    if (trade && order.out_trade_no && order.out_trade_no !== trade) return
    if (cancelling.value && !hasOrderPayment(order)) return
    applyOrder(order)
    if (!payableOrder(order) || outcome.value) return
    if (restoring.value) {
      restoring.value = false
      startOrderCountdown(order)
      if (isMobileAlipayDeepLink.value) deepLinkFallbackVisible.value = true
    }
    return order
  } finally {
    if (activeRead === read) activeRead = null
  }
}

function startOrderCountdown(order: PaymentOrder) {
  startCountdown(Math.ceil((Date.parse(order.expires_at) - Date.now()) / 1000))
}

function startCountdown(seconds: number) {
  stopCountdown()
  remainingSeconds.value = Math.max(0, seconds)
  const deadline = Date.now() + remainingSeconds.value * 1000
  if (remainingSeconds.value <= 0) { setOutcome('expired'); return }
  countdownTimer = setInterval(() => {
    remainingSeconds.value = Math.max(0, Math.floor((deadline - Date.now()) / 1000))
    if (remainingSeconds.value <= 0) { setOutcome('expired'); cleanup() }
  }, 1000)
}

async function handleCancel() {
  if (!props.orderId || cancelling.value || confirmation.value || outcome.value || checkoutHeld.value) return
  cancelling.value = true
  // Closing the tab during cancellation must not restore a payable checkout.
  awaitConfirmation('checking')
  const { message, error } = await cancelAndReconcile(props.orderId, () => paymentAPI.cancelOrder(props.orderId))
  cancelling.value = false
  if (unmounted || outcome.value) return
  if (message === 'cancelled' && confirmation.value !== 'paid') {
    cleanup()
    setOutcome('cancelled')
    return
  }
  if (message === 'already_paid') awaitConfirmation('paid')
  if (error) appStore.showError(extractI18nErrorMessage(error, t, 'payment.errors', t('common.error')))
  await refreshOrder()
}

function handleDone() { cleanup(); emit('done') }

function cleanup() {
  activeRead = null
  window.removeEventListener('storage', onRecoveryChanged)
  removePageReturnListener()
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
  stopCountdown()
  alipayLauncher?.dispose()
  alipayLauncher = null
}

if (!checkoutHeld.value && !confirmation.value && !restoring.value) {
  startCountdown(props.expiresAt ? Math.floor((Date.parse(props.expiresAt) - Date.now()) / 1000) : 30 * 60)
}
if (!outcome.value) pollTimer = setInterval(pollStatus, paymentPollInterval(props.paymentType, 3000))

watch([qrUrl, showQRCode], renderQR, { immediate: true })
onMounted(() => {
  if (outcome.value) return
  window.addEventListener('storage', onRecoveryChanged)
  if (isGelvPaymentType(props.paymentType)) {
    removePageReturnListener = onPaymentPageReturn(() => {
      if (!outcome.value) void pollStatus()
    })
  }
  if (props.paymentType === 'gelv_alipay' || confirmation.value || restoring.value) void pollStatus()
  if (confirmation.value || !isMobileAlipayDeepLink.value) return
  alipayLauncher = createAlipayDeepLinkLauncher({
    qrCode: qrUrl.value,
    document,
    lifecycleTarget: window,
    userAgent: window.navigator.userAgent,
    assignLocation: (url) => window.location.assign(url),
    onStateChange: updateDeepLinkState,
  })
  if (!restoring.value) alipayLauncher.launch()
})
onUnmounted(() => { unmounted = true; cleanup() })
</script>

<style scoped>
.panel { display: grid; width: 100%; max-width: 580px; gap: var(--ritel-gap); margin-inline: auto; }
.panel > .btn { justify-self: center; }
.panel-rows { display: grid; gap: 10px; margin-block: 8px 24px; }
.panel-rows div { display: flex; justify-content: space-between; gap: 16px; }
.panel-rows dt { flex: none; color: var(--ritel-muted); }
.panel-rows dd { min-width: 0; font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; overflow-wrap: anywhere; }
.pay-now { display: grid; justify-items: center; gap: 20px; padding: 30px; border-radius: 40px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.pay-now h2 { font-size: 1.1875rem; font-weight: 700; }
.pay-now-amount { font-size: clamp(2.75rem, 9vw, 4rem); line-height: 1.15; overflow-wrap: anywhere; }
.pay-now .btn-secondary { background: var(--ritel-primary-mid); color: var(--ritel-on-primary-container); }
.panel-clock { display: flex; align-items: baseline; justify-content: center; gap: 10px; }
.panel-clock strong { font-size: 1.375rem; font-variant-numeric: tabular-nums; }
@media (max-width: 639px) { .pay-now { padding: 24px 20px; border-radius: 32px; } }
</style>
