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

    <section v-else-if="retailSettlementPending" class="card card-body"><PaymentState kind="waiting" :title="t('paymentRetail.creditProcessing')" /></section>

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
          <button v-if="deepLinkState === 'backgrounded'" data-test="reopen-alipay" class="btn btn-alipay btn-lg w-full" @click="reopenAlipay">{{ t('payment.qr.reopenAlipay') }}</button>
        </template>

        <template v-else-if="showQRCode">
          <h2>{{ isMobileAlipayDeepLink ? t('payment.qr.alipayFallbackTitle') : scanTitle }}</h2>
          <QrFrame :logo="miniProgramImage ? undefined : qrLogoIcon" :brand="isAlipay ? 'alipay' : isWxpay ? 'wxpay' : undefined">
            <img v-if="miniProgramImage" :src="qrUrl" :alt="t('gelv.scanTitle')" width="256" height="256" data-test="mini-program-code" />
            <canvas v-else ref="qrCanvas"></canvas>
          </QrFrame>
          <p v-if="isMobileAlipayDeepLink || scanHint" class="text-center">{{ isMobileAlipayDeepLink ? t('payment.qr.alipaySaveAndScanHint') : scanHint }}</p>
          <div v-if="isMobileAlipayDeepLink" class="grid w-full gap-2 sm:grid-cols-2">
            <button data-test="reopen-alipay" class="btn btn-alipay" @click="reopenAlipay">{{ t('payment.qr.reopenAlipay') }}</button>
            <button data-test="save-alipay-qr" class="btn btn-secondary" @click="saveQRCode">{{ t('payment.qr.saveQRCode') }}</button>
          </div>
          <button v-else-if="canOpenCheckout" class="btn btn-primary btn-lg w-full" @click="reopenPopup">{{ t(paymentType === 'gelv_alipay' ? 'gelv.openAlipay' : 'payment.qr.openPayWindow') }}</button>
        </template>

        <template v-else>
          <PaymentState kind="waiting" :title="t(checkoutHeld ? 'gelv.alipayHoldHint' : paymentType === 'gelv_alipay' ? 'gelv.alipayWaitingHint' : 'payment.qr.payInNewWindowHint')" as="p" />
          <button v-if="canOpenCheckout" class="btn btn-primary btn-lg w-full" @click="reopenPopup">{{ t(paymentType === 'gelv_alipay' ? 'gelv.openAlipay' : 'payment.qr.openPayWindow') }}</button>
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
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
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

const emit = defineEmits<{ done: []; success: []; settled: [outcome: PaymentOutcome]; checkoutUnavailable: []; checkoutAvailable: [payUrl: string] }>()

const i18n = useI18n()
const { t } = i18n
const paymentStore = usePaymentStore()
const appStore = useAppStore()

const qrCanvas = ref<HTMLCanvasElement | null>(null)
const qrUrl = ref('')
const remainingSeconds = ref(0)
const cancelling = ref(false)
const paidOrder = ref<PaymentOrder | null>(null)
const retailSettlementPending = ref(false)
const receiptOrderStatus = ref('PENDING')
const hostedPayUrl = ref('')
const checkoutHeld = ref(props.refundReconciliationPending === true)
const canOpenCheckout = computed(() => props.paymentType === 'gelv_alipay' ? !checkoutHeld.value && isValidGelvAlipayPayURL(hostedPayUrl.value) : !!props.payUrl)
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
const showQRCode = computed(() => !!qrUrl.value && (!isMobileAlipayDeepLink.value || deepLinkFallbackVisible.value))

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

function isSuccessStatus(status: string | null | undefined): boolean {
  if (isGelvPaymentType(props.paymentType) || props.retailQuote || props.paymentType === 'squarespace') return status === 'COMPLETED'
  return status === 'COMPLETED' || status === 'PAID' || status === 'RECHARGING'
}

function reopenPopup() {
  if (props.paymentType === 'gelv_alipay') {
    if (canOpenCheckout.value) openGelvAlipayCheckout(hostedPayUrl.value)
    return
  }
  if (props.payUrl) {
    const win = window.open(props.payUrl, 'paymentPopup', getPaymentPopupFeatures())
    if (!win || win.closed) {
      window.location.href = props.payUrl
    }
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
    renderQR()
  } else if (state === 'backgrounded') {
    deepLinkFallbackVisible.value = false
  }
}

function reopenAlipay() {
  alipayLauncher?.launch()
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

async function tryRecoverPendingOrder(order: PaymentOrder): Promise<PaymentOrder> {
  if (!isWxpay.value && !isAlipay.value) return order
  const outTradeNo = String(order.out_trade_no || '').trim()
  if (!outTradeNo) return order
  const normalizedStatus = String(order.status || '').trim().toUpperCase()
  if (normalizedStatus !== 'PENDING') return order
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

function onClaimUpdated(order: PaymentOrder) {
  if (order.id !== props.orderId) return
  receiptOrderStatus.value = order.status
  if (order.status === 'COMPLETED') {
    cleanup()
    paidOrder.value = order
    setOutcome('success')
    emit('success')
  } else {
    outcome.value = null
    retailSettlementPending.value = ['PAID', 'RECHARGING', 'PENDING'].includes(order.status)
    if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
    if (!pollTimer) pollTimer = setInterval(pollStatus, paymentPollInterval(props.paymentType, 3000))
  }
}

let pollInFlight = false
async function pollStatus() {
  if (unmounted || !props.orderId || (outcome.value && !canClaimReceipt.value)) return
  // Timer and page-return reads share one in-flight guard, including legacy verification.
  if (pollInFlight) return
  pollInFlight = true
  try {
    let order = await paymentStore.pollOrderStatus(props.orderId)
    if (unmounted || !order) return
    // 已进入终态则不再处理迟到的响应。
    if (outcome.value && !canClaimReceipt.value) return
    if (props.paymentType === 'gelv_alipay') {
      if (order.refund_reconciliation_pending === true) {
        checkoutHeld.value = true
        hostedPayUrl.value = ''
        emit('checkoutUnavailable')
        if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
        return
      }
      // Only an explicit authoritative false may release a previously held checkout.
      const wasHeld = checkoutHeld.value
      if (order.refund_reconciliation_pending === false) checkoutHeld.value = false
      // Recovery never opens a stored token until a fresh owned-order read permits it.
      hostedPayUrl.value = !checkoutHeld.value && isValidGelvAlipayPayURL(order.pay_url) ? order.pay_url : ''
      if (hostedPayUrl.value) {
        if (wasHeld || props.payUrl !== hostedPayUrl.value) emit('checkoutAvailable', hostedPayUrl.value)
        if (wasHeld && order.status === 'PENDING') {
          const remaining = Math.floor((Date.parse(order.expires_at || props.expiresAt) - Date.now()) / 1000)
          if (remaining > 0) startCountdown(remaining)
        }
      } else if (!checkoutHeld.value) emit('checkoutUnavailable')
    }
    order = await tryRecoverPendingOrder(order)
    if (unmounted) return
    receiptOrderStatus.value = order.status
    if (outcome.value && !canClaimReceipt.value) return
    if ((isGelvPaymentType(props.paymentType) || props.retailQuote || props.paymentType === 'squarespace') && ['PAID', 'RECHARGING'].includes(order.status)) {
      outcome.value = null
      retailSettlementPending.value = true
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
      return
    }
    if (isSuccessStatus(order.status)) {
      cleanup()
      paidOrder.value = order
      setOutcome('success')
      emit('success')
    } else if (order.status === 'CANCELLED') {
      cleanup()
      setOutcome('cancelled')
    } else if (order.status === 'EXPIRED' || order.status === 'FAILED') {
      cleanup()
      setOutcome('expired')
    }
  } finally {
    pollInFlight = false
  }
}

function startCountdown(seconds: number) {
  remainingSeconds.value = Math.max(0, seconds)
  const deadline = Date.now() + remainingSeconds.value * 1000
  if (remainingSeconds.value <= 0) { setOutcome('expired'); return }
  countdownTimer = setInterval(() => {
    remainingSeconds.value = Math.max(0, Math.floor((deadline - Date.now()) / 1000))
    if (remainingSeconds.value <= 0) { setOutcome('expired'); cleanup() }
  }, 1000)
}

async function handleCancel() {
  if (!props.orderId || cancelling.value) return
  cancelling.value = true
  try {
    await paymentAPI.cancelOrder(props.orderId)
    cleanup()
    setOutcome('cancelled')
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    cancelling.value = false
  }
}

function handleDone() { cleanup(); emit('done') }

function cleanup() {
  removePageReturnListener()
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
  alipayLauncher?.dispose()
  alipayLauncher = null
}

// Initialize on mount
qrUrl.value = props.qrCode
verifyAttempts = 0
lastVerifyAt = 0
let seconds = 30 * 60
if (props.expiresAt) {
  seconds = Math.floor((new Date(props.expiresAt).getTime() - Date.now()) / 1000)
}
if (!checkoutHeld.value) startCountdown(seconds)
pollTimer = setInterval(pollStatus, paymentPollInterval(props.paymentType, 3000))
renderQR()

watch([() => qrUrl.value, showQRCode], () => renderQR())
onMounted(() => {
  if (isGelvPaymentType(props.paymentType)) {
    removePageReturnListener = onPaymentPageReturn(() => {
      if (!outcome.value) void pollStatus()
    })
  }
  if (props.paymentType === 'gelv_alipay') void pollStatus()
  if (!isMobileAlipayDeepLink.value) return
  alipayLauncher = createAlipayDeepLinkLauncher({
    qrCode: qrUrl.value,
    document,
    lifecycleTarget: window,
    userAgent: window.navigator.userAgent,
    assignLocation: (url) => window.location.assign(url),
    onStateChange: updateDeepLinkState,
  })
  alipayLauncher.launch()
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
