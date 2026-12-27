<template>
  <div class="space-y-4">
    <!-- ═══ Terminal States: show result, user clicks to return ═══ -->

    <!-- Success -->
    <template v-if="outcome === 'success'">
      <div class="open-section">
        <div class="flex flex-col items-center space-y-4 py-4">
          <div class="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
            <Icon name="check" size="lg" class="text-green-500" />
          </div>
          <p class="text-lg font-bold text-gray-900 dark:text-white">{{ props.orderType === 'subscription' ? t('payment.result.subscriptionSuccess') : t('payment.result.success') }}</p>
          <div v-if="paidOrder" class="w-full rounded-xl bg-gray-50 p-4 dark:bg-dark-800">
            <div class="space-y-2 text-sm">
              <div class="flex justify-between">
                <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.orderId') }}</span>
                <span class="font-medium text-gray-900 dark:text-white">#{{ paidOrder.id }}</span>
              </div>
              <div v-if="paidOrder.out_trade_no" class="flex justify-between">
                <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.orderNo') }}</span>
                <span class="font-medium text-gray-900 dark:text-white">{{ presentOrderNumber(paidOrder.out_trade_no) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.amount') }}</span>
                <span class="font-medium text-gray-900 dark:text-white">
                  {{ creditedAmountSymbol }}{{ paidOrder.amount.toFixed(2) }}
                  <span v-if="(paidOrder.bonus_amount ?? 0) > 0" class="ml-1 text-xs font-normal text-amber-600 dark:text-amber-400">
                    ({{ t('payment.orders.bonusIncluded', { amount: creditedAmountSymbol + (paidOrder.bonus_amount ?? 0).toFixed(2) }) }})
                  </span>
                </span>
              </div>
              <div class="flex justify-between">
                <span class="text-gray-500 dark:text-gray-400">{{ t(paymentType === 'gelv_alipay' ? 'gelv.orderPayable' : 'payment.orders.payAmount') }}</span>
                <span class="font-medium text-gray-900 dark:text-white">{{ formatGatewayAmount(paidOrder.pay_amount, paidOrder.currency) }}</span>
              </div>
            </div>
          </div>
          <button class="btn btn-primary" @click="handleDone">{{ t('common.confirm') }}</button>
        </div>
      </div>
    </template>

    <!-- Cancelled -->
    <template v-else-if="outcome === 'cancelled'">
      <div class="open-section">
        <div class="flex flex-col items-center space-y-4 py-4">
          <div class="flex h-16 w-16 items-center justify-center rounded-full bg-gray-100 dark:bg-dark-700">
            <svg class="h-8 w-8 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <p class="text-lg font-bold text-gray-900 dark:text-white">{{ t('payment.qr.cancelled') }}</p>
          <p class="text-sm text-gray-500 dark:text-gray-400">{{ t(isReceiptMode ? 'paymentRetail.claim.cancelledManual' : 'payment.qr.cancelledDesc') }}</p>
          <button class="btn btn-primary" @click="handleDone">{{ t('common.confirm') }}</button>
        </div>
      </div>
    </template>

    <!-- Expired / Failed -->
    <template v-else-if="outcome === 'expired'">
      <div class="open-section">
        <div class="flex flex-col items-center space-y-4 py-4">
          <div class="flex h-16 w-16 items-center justify-center rounded-full bg-orange-100 dark:bg-orange-900/30">
            <svg class="h-8 w-8 text-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <p class="text-lg font-bold text-gray-900 dark:text-white">{{ t('payment.qr.expired') }}</p>
          <p class="text-sm text-gray-500 dark:text-gray-400">{{ t('payment.qr.expiredDesc') }}</p>
          <button class="btn btn-primary" @click="handleDone">{{ t('common.confirm') }}</button>
        </div>
      </div>
      <SquarespaceReceiptClaim v-if="canClaimReceipt" :order-id="orderId" :account-email="accountEmail" @updated="onClaimUpdated" @refresh="pollStatus" />
    </template>

    <!-- ═══ Active States: QR or Popup waiting ═══ -->

    <template v-else-if="confirmation || restoring">
      <div class="open-section space-y-4 text-center">
        <div role="status" :aria-label="t('common.loading')" class="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-primary-500 border-t-transparent"></div>
        <p v-if="paidHold">{{ t('payment.result.paidReview') }}</p>
        <p v-else-if="confirmation === 'paid'">{{ t('payment.status.paid') }} · {{ t('paymentRetail.creditProcessing') }}</p>
        <p v-else>{{ t('payment.result.processingHint') }}</p>
        <button class="btn btn-secondary" @click="emit('viewOrder')">{{ t('payment.result.viewOrders') }}</button>
      </div>
    </template>
    <template v-else-if="paymentType === 'squarespace' && retailQuote">
      <SquarespaceCheckoutInstructions :quote="retailQuote" :pay-url="payUrl || ''" :order-number="outTradeNo || `#${orderId}`" :order-id="orderId" :account-email="accountEmail" :payment-claim-mode="paymentClaimMode" @updated="onClaimUpdated" @refresh="pollStatus" />
      <div class="open-section text-center">
        <p class="text-sm text-gray-500">{{ t('payment.qr.expiresIn') }}</p>
        <p class="mt-1 text-2xl font-bold tabular-nums">{{ countdownDisplay }}</p>
      </div>
      <p class="text-xs text-gray-500">{{ t('paymentRetail.claim.cancelHint') }}</p>
      <button v-if="!checkoutHeld" class="btn btn-secondary w-full" :disabled="cancelling" @click="handleCancel">{{ cancelling ? t('common.processing') : t('paymentRetail.claim.cancelLocalOrder') }}</button>
    </template>

    <!-- Mobile Alipay app handoff. The QR fallback stays hidden until launch timeout. -->
    <template v-else-if="isMobileAlipayDeepLink">
      <template v-if="!deepLinkFallbackVisible">
        <div class="open-section">
          <div class="flex flex-col items-center space-y-4 py-4 text-center">
            <div role="status" :aria-label="t('common.loading')"
              v-if="deepLinkState === 'launching'"
              class="h-10 w-10 animate-spin rounded-full border-4 border-[#00AEEF] border-t-transparent"
            ></div>
            <div
              v-else
              class="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950/30"
            >
              <Icon name="checkCircle" size="lg" class="text-[#00AEEF]" />
            </div>
            <p class="text-lg font-semibold text-gray-900 dark:text-white">
              {{ deepLinkState === 'backgrounded' ? t('payment.qr.alipayContinueInApp') : t('payment.qr.alipayOpening') }}
            </p>
            <p class="text-sm text-gray-500 dark:text-gray-400">{{ t('payment.qr.alipayWaitingHint') }}</p>
            <button
              v-if="deepLinkState === 'backgrounded'"
              data-test="reopen-alipay"
              class="btn btn-alipay inline-flex items-center gap-2 text-sm"
              :disabled="reopening" @click="reopenAlipay"
            >
              <Icon name="externalLink" size="sm" />
              {{ t('payment.qr.reopenAlipay') }}
            </button>
          </div>
        </div>
        <div class="open-section text-center">
          <p class="text-sm text-gray-500 dark:text-gray-400">{{ t('payment.qr.expiresIn') }}</p>
          <p v-if="!checkoutHeld" class="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{{ countdownDisplay }}</p>
          <p class="mt-1 text-xs text-gray-400 dark:text-gray-500">{{ t(checkoutHeld ? 'gelv.alipayHoldWaiting' : 'payment.qr.waitingPayment') }}</p>
        </div>
      </template>
      <template v-else>
        <div data-test="alipay-qr-fallback" class="open-section">
          <div class="flex flex-col items-center space-y-4">
            <div class="text-center">
              <p class="text-lg font-semibold text-gray-900 dark:text-white">{{ t('payment.qr.alipayFallbackTitle') }}</p>
              <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ t('payment.qr.alipayFallbackHint') }}</p>
            </div>
            <div class="w-full space-y-2 border-y border-gray-100 py-3 text-sm dark:border-dark-600">
              <div class="flex items-start justify-between gap-4">
                <span class="text-gray-500 dark:text-gray-400">{{ t(paymentType === 'gelv_alipay' ? 'gelv.orderPayable' : 'payment.orders.payAmount') }}</span>
                <span class="font-semibold text-gray-900 dark:text-white">{{ displayPaymentAmount }}</span>
              </div>
              <div class="flex items-start justify-between gap-4">
                <span class="text-gray-500 dark:text-gray-400">{{ t('payment.orders.orderNo') }}</span>
                <span class="max-w-[70%] break-all text-right font-mono text-xs text-gray-900 dark:text-white">
                  {{ displayOrderNumber }}
                </span>
              </div>
              <div class="flex items-start justify-between gap-4">
                <span class="text-gray-500 dark:text-gray-400">{{ t('payment.qr.expiresIn') }}</span>
                <span class="font-semibold tabular-nums text-gray-900 dark:text-white">{{ countdownDisplay }}</span>
              </div>
            </div>
            <div :class="['relative rounded-lg border-2 p-4', qrBorderClass]">
              <canvas ref="qrCanvas" class="mx-auto"></canvas>
              <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span :class="['rounded-full p-2 shadow ring-2 ring-white', qrLogoBgClass]">
                  <img :src="qrLogoIcon" alt="" class="h-5 w-5 brightness-0 invert" />
                </span>
              </div>
            </div>
            <p class="text-center text-sm leading-6 text-gray-600 dark:text-gray-300">
              {{ t('payment.qr.alipaySaveAndScanHint') }}
            </p>
            <div class="grid w-full gap-2 sm:grid-cols-2">
              <button
                data-test="reopen-alipay"
                class="btn btn-alipay inline-flex items-center justify-center gap-2"
                :disabled="reopening" @click="reopenAlipay"
              >
                <Icon name="externalLink" size="sm" />
                {{ t('payment.qr.reopenAlipay') }}
              </button>
              <button
                data-test="save-alipay-qr"
                class="btn btn-secondary inline-flex items-center justify-center gap-2"
                @click="saveQRCode"
              >
                <Icon name="download" size="sm" />
                {{ t('payment.qr.saveQRCode') }}
              </button>
            </div>
            <button class="btn btn-secondary w-full" @click="handleDone">
              {{ t('payment.result.backToRecharge') }}
            </button>
          </div>
        </div>
      </template>
    </template>

    <!-- QR Code Mode -->
    <template v-else-if="showQRCode">
      <div class="open-section">
        <div class="flex flex-col items-center space-y-4">
          <p class="text-lg font-semibold text-gray-900 dark:text-white">{{ scanTitle }}</p>
          <div :class="['relative rounded-lg border-2 p-4', qrBorderClass]">
            <img v-if="miniProgramImage" :src="qrUrl" :alt="t('gelv.scanTitle')" class="mx-auto h-64 w-64 object-contain" data-test="mini-program-code" />
            <canvas v-else ref="qrCanvas" class="mx-auto"></canvas>
            <!-- Brand logo overlay -->
            <div v-if="!miniProgramImage" class="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span :class="['rounded-full p-2 shadow ring-2 ring-white', qrLogoBgClass]">
                <img :src="qrLogoIcon" alt="" class="h-5 w-5 brightness-0 invert" />
              </span>
            </div>
          </div>
          <p v-if="scanHint" class="text-center text-sm text-gray-500 dark:text-gray-400">{{ scanHint }}</p>
          <button v-if="canOpenCheckout" class="btn btn-secondary text-sm" :disabled="reopening" @click="reopenPopup">
            {{ t(paymentType === 'gelv_alipay' ? 'gelv.openAlipay' : 'payment.qr.openPayWindow') }}
          </button>
        </div>
      </div>
      <div class="open-section text-center">
        <p class="text-sm text-gray-500 dark:text-gray-400">{{ t('payment.qr.expiresIn') }}</p>
        <p v-if="!checkoutHeld" class="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{{ countdownDisplay }}</p>
        <p class="mt-1 text-xs text-gray-400 dark:text-gray-500">{{ t(checkoutHeld ? 'gelv.alipayHoldWaiting' : 'payment.qr.waitingPayment') }}</p>
      </div>
      <button v-if="!checkoutHeld" class="btn btn-secondary w-full" :disabled="cancelling" @click="handleCancel">
        {{ cancelling ? t('common.processing') : t('payment.qr.cancelOrder') }}
      </button>
    </template>

    <!-- Waiting for Popup/Redirect Mode -->
    <template v-else>
      <RetailQuoteSummary v-if="paymentType === 'gelv_alipay' && retailQuote" :quote="retailQuote" />
      <div class="open-section">
        <div class="flex flex-col items-center space-y-4 py-4">
          <div role="status" :aria-label="t('common.loading')" class="h-10 w-10 animate-spin rounded-full border-4 border-primary-500 border-t-transparent"></div>
          <p class="text-sm text-gray-500 dark:text-gray-400">{{ t(checkoutHeld ? 'gelv.alipayHoldHint' : paymentType === 'gelv_alipay' ? 'gelv.alipayWaitingHint' : 'payment.qr.payInNewWindowHint') }}</p>
          <button v-if="canOpenCheckout" class="btn btn-secondary text-sm" :disabled="reopening" @click="reopenPopup">
            {{ t(paymentType === 'gelv_alipay' ? 'gelv.openAlipay' : 'payment.qr.openPayWindow') }}
          </button>
        </div>
      </div>
      <div class="open-section text-center">
        <p v-if="!checkoutHeld" class="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{{ countdownDisplay }}</p>
        <p class="mt-1 text-xs text-gray-400 dark:text-gray-500">{{ t(checkoutHeld ? 'gelv.alipayHoldWaiting' : 'payment.qr.waitingPayment') }}</p>
      </div>
      <button v-if="!checkoutHeld" class="btn btn-secondary w-full" :disabled="cancelling" @click="handleCancel">
        {{ cancelling ? t('common.processing') : t('payment.qr.cancelOrder') }}
      </button>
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
import { cancellationOutcome, hasOrderPayment, isPaidOrderOnHold } from './orderPaymentState'
import { markPaymentConfirmation, PAYMENT_RECOVERY_STORAGE_KEY, readPaymentRecoverySnapshot, type PaymentRecoverySnapshot } from './paymentFlow'
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { getPaymentPopupFeatures, isBuiltInAlipayMethod, isBuiltInWxpayMethod } from '@/components/payment/providerConfig'
import { currencySymbol, formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import type { PaymentOrder, RetailQuote, PaymentClaimMode } from '@/types/payment'
import Icon from '@/components/icons/Icon.vue'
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

const emit = defineEmits<{ done: []; viewOrder: []; success: []; settled: [outcome: PaymentOutcome]; checkoutUnavailable: []; checkoutAvailable: [payUrl: string] }>()

const i18n = useI18n()
const { t } = i18n
const paymentStore = usePaymentStore()
const appStore = useAppStore()

const qrCanvas = ref<HTMLCanvasElement | null>(null)
const qrUrl = ref('')
const remainingSeconds = ref(0)
const cancelling = ref(false)
const paidOrder = ref<PaymentOrder | null>(null)
// Local storage may suppress a checkout, but only a fresh response proves payment.
const confirmation = ref<PaymentRecoverySnapshot['confirmation']>(props.confirmation ? 'checking' : undefined)
const restoring = ref(!!props.restored && !props.confirmation)
const reopening = ref(false)
const paidHold = ref(false)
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

const qrBorderClass = computed(() => {
  if (isAlipay.value) return 'border-[#00AEEF] bg-blue-50 dark:border-[#00AEEF]/70 dark:bg-blue-950/20'
  if (isWxpay.value) return 'border-[#2BB741] bg-green-50 dark:border-[#2BB741]/70 dark:bg-green-950/20'
  return 'border-gray-200 bg-white dark:border-dark-600 dark:bg-dark-800'
})

const qrLogoBgClass = computed(() => {
  if (isAlipay.value) return 'bg-[#00AEEF]'
  if (isWxpay.value) return 'bg-[#2BB741]'
  return 'bg-gray-400'
})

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
  if (isAlipay.value) return t('payment.qr.scanAlipayHint')
  if (isWxpay.value) return t('payment.qr.scanWxpayHint')
  return ''
})

const countdownDisplay = computed(() => {
  const m = Math.floor(remainingSeconds.value / 60)
  const s = remainingSeconds.value % 60
  return m.toString().padStart(2, '0') + ':' + s.toString().padStart(2, '0')
})

const displayPaymentAmount = computed(() => formatGatewayAmount(props.payAmount || props.amount || 0))
const displayOrderNumber = computed(() => presentOrderNumber(props.outTradeNo) || `#${props.orderId}`)

function formatGatewayAmount(value: number, currency?: string | null): string {
  return formatPaymentAmount(value, currency || paymentCurrency.value, localeCode.value)
}

function awaitConfirmation(state: 'checking' | 'paid') {
  if (confirmation.value === 'paid' || confirmation.value === state) return
  confirmation.value = state
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
  alipayLauncher?.dispose()
  alipayLauncher = null
  markPaymentConfirmation(window.localStorage, props.orderId, state)
}

function onRecoveryChanged(event: StorageEvent) {
  if (event.key !== PAYMENT_RECOVERY_STORAGE_KEY || outcome.value || cancelling.value) return
  const saved = readPaymentRecoverySnapshot(event.newValue)
  if (!saved?.confirmation || saved.orderId !== props.orderId) return
  awaitConfirmation('checking')
  activeRead = null
  void pollStatus()
}

async function checkBeforeReopening() {
  if (reopening.value || cancelling.value || outcome.value || confirmation.value || checkoutHeld.value) return
  reopening.value = true
  // Supersede an older timer read with a read initiated by this click.
  activeRead = null
  try {
    const order = await pollStatus()
    if (unmounted || cancelling.value || outcome.value || confirmation.value || checkoutHeld.value) return
    if (!order) {
      appStore.showError(t('payment.result.processingHint'))
      return
    }
    return order
  } finally {
    reopening.value = false
  }
}

async function reopenPopup() {
  const order = await checkBeforeReopening()
  if (!order) return
  if (props.paymentType === 'gelv_alipay') {
    if (canOpenCheckout.value) openGelvAlipayCheckout(hostedPayUrl.value)
    return
  }
  // Stripe and Airwallex use an application route constructed at checkout.
  // It may be reopened only for the matching original order on this origin.
  let target = order.pay_url
  if (!target && props.payUrl) {
    const route = new URL(props.payUrl, window.location.origin)
    if (route.origin === window.location.origin && ['/payment/stripe', '/payment/airwallex'].includes(route.pathname)
      && route.searchParams.get('order_id') === String(order.id)) target = route.href
  }
  if (target) {
    const win = window.open(target, 'paymentPopup', getPaymentPopupFeatures())
    if (!win || win.closed) window.location.href = target
  } else {
    emit('viewOrder')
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

async function reopenAlipay() {
  if (await checkBeforeReopening()) alipayLauncher?.launch()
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
  if (unmounted || order.id !== props.orderId || outcome.value === 'success') return
  activeRead = null
  receiptOrderStatus.value = order.status
  if (order.status === 'COMPLETED') {
    cleanup()
    paidOrder.value = order
    setOutcome('success')
    emit('success')
  } else {
    outcome.value = null
    if (hasOrderPayment(order)) awaitConfirmation('paid')
    else if (order.status === 'PENDING') awaitConfirmation('checking')
    if (!pollTimer) pollTimer = setInterval(pollStatus, paymentPollInterval(props.paymentType, 3000))
  }
}

let activeRead: symbol | null = null
async function pollStatus() {
  if (unmounted || !props.orderId || (outcome.value && !canClaimReceipt.value)) return
  // Timer and page-return reads share one in-flight guard, including legacy verification.
  if (activeRead) return
  const read = Symbol()
  activeRead = read
  try {
    let order = await paymentStore.pollOrderStatus(props.orderId)
    if (unmounted || activeRead !== read || !order || order.id !== props.orderId) return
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
      if (checkoutHeld.value && order.refund_reconciliation_pending !== false) return
      // Only an explicit authoritative false may release a previously held checkout.
      const wasHeld = checkoutHeld.value
      if (order.refund_reconciliation_pending === false) checkoutHeld.value = false
      // Recovery never opens a stored token until a fresh owned-order read permits it.
      hostedPayUrl.value = !checkoutHeld.value && isValidGelvAlipayPayURL(order.pay_url) ? order.pay_url : ''
      if (hostedPayUrl.value && !confirmation.value && order.status === 'PENDING' && !hasOrderPayment(order)) {
        if (wasHeld || props.payUrl !== hostedPayUrl.value) emit('checkoutAvailable', hostedPayUrl.value)
        if (wasHeld && !restoring.value && order.status === 'PENDING') {
          const remaining = Math.floor((Date.parse(order.expires_at || props.expiresAt) - Date.now()) / 1000)
          if (remaining > 0) startCountdown(remaining)
        }
      } else if (!checkoutHeld.value && !confirmation.value) emit('checkoutUnavailable')
    }
    if (!confirmation.value && !hasOrderPayment(order)) order = await tryRecoverPendingOrder(order)
    if (unmounted || activeRead !== read || order.id !== props.orderId) return
    if (outcome.value && !canClaimReceipt.value) return
    if (cancelling.value && !hasOrderPayment(order)) return
    receiptOrderStatus.value = order.status
    if (order.status === 'COMPLETED') {
      cleanup()
      paidOrder.value = order
      setOutcome('success')
      emit('success')
    } else if (hasOrderPayment(order) || confirmation.value === 'paid') {
      // A paid order can be held for review with a failed or cancelled status.
      outcome.value = null
      paidHold.value = isPaidOrderOnHold(order)
      awaitConfirmation('paid')
    } else if (order.status === 'CANCELLED') {
      cleanup()
      setOutcome('cancelled')
    } else if (order.status === 'EXPIRED' || order.status === 'FAILED') {
      cleanup()
      setOutcome('expired')
    } else if (order.status === 'PENDING' && !confirmation.value && !checkoutHeld.value
      && !order.refund_reconciliation_pending && Date.parse(order.expires_at) > Date.now()
      && (!props.outTradeNo || props.outTradeNo === order.out_trade_no)) {
      if (restoring.value) {
        restoring.value = false
        startCountdown(Math.floor((Date.parse(order.expires_at) - Date.now()) / 1000))
        if (isMobileAlipayDeepLink.value) deepLinkFallbackVisible.value = true
        await nextTick()
        if (unmounted || activeRead !== read || outcome.value || confirmation.value) return
        void renderQR()
      }
      return order
    }
  } finally {
    if (activeRead === read) activeRead = null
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
  if (!props.orderId || cancelling.value || confirmation.value || outcome.value) return
  cancelling.value = true
  // Persist before dispatch so closing this tab cannot relaunch the checkout.
  awaitConfirmation('checking')
  const { message, error } = await cancellationOutcome(paymentAPI.cancelOrder(props.orderId))
  cancelling.value = false
  if (unmounted || outcome.value) return
  // An earlier GET or provider verification can finish after the fresh read.
  activeRead = null
  if (message === 'cancelled' && confirmation.value !== 'paid') {
    cleanup()
    setOutcome('cancelled')
    return
  }
  if (message === 'already_paid') awaitConfirmation('paid')
  if (error) appStore.showError(extractI18nErrorMessage(error, t, 'payment.errors', t('common.error')))
  await pollStatus()
}

function handleDone() { cleanup(); emit('done') }

function cleanup() {
  window.removeEventListener('storage', onRecoveryChanged)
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
if (!checkoutHeld.value && !confirmation.value && !restoring.value) startCountdown(seconds)
pollTimer = setInterval(pollStatus, paymentPollInterval(props.paymentType, 3000))
renderQR()

watch([() => qrUrl.value, showQRCode], () => renderQR())
onMounted(() => {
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
