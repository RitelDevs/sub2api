<template>
  <AppLayout>
    <div class="qr-page">
      <section v-if="invalidLink" class="card card-body" role="alert">
        <PaymentState kind="failed" :title="t('billing.invalidPaymentLink')" />
        <button type="button" class="btn btn-primary btn-lg w-full" @click="router.push('/orders')">{{ t('payment.result.viewOrders') }}</button>
      </section>
      <section v-else-if="expired" class="card card-body">
        <PaymentState kind="expired" :title="t('payment.qr.expired')" :hint="t('payment.qr.expiredDesc')" />
        <button class="btn btn-primary btn-lg w-full" @click="router.push('/purchase')">{{ t('payment.result.backToRecharge') }}</button>
      </section>
      <template v-else>
        <section class="qr-card">
          <h2>{{ qrUrl ? scanTitle : t(checkoutHeld ? 'gelv.alipayHoldHint' : payUrl ? 'payment.qr.payInNewWindow' : 'payment.result.processing') }}</h2>
          <QrFrame v-if="qrUrl">
            <img v-if="miniProgramImage" :src="qrUrl" :alt="t('gelv.scanTitle')" width="256" height="256" />
            <canvas v-else ref="qrCanvas" role="img" :aria-label="scanTitle"></canvas>
          </QrFrame>
          <PaymentState v-else kind="waiting" />
          <p v-if="qrUrl && scanHint">{{ scanHint }}</p>
          <button v-if="payUrl && !qrUrl" type="button" :disabled="reopening || cancelling" class="btn btn-primary btn-lg w-full" @click="pollStatus(true)">{{ t('payment.qr.openPayWindow') }}</button>
          <p v-if="remainingSeconds && !checkoutHeld && !leaving" class="qr-clock"><span>{{ t('payment.qr.expiresIn') }}</span><strong>{{ countdownDisplay }}</strong></p>
        </section>
        <button v-if="remainingSeconds && !checkoutHeld && !leaving" type="button" class="btn btn-ghost" :disabled="cancelling || reopening" @click="handleCancel">{{ cancelling ? t('common.processing') : t('payment.qr.cancelOrder') }}</button>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { onPaymentPageReturn, paymentPollInterval } from '@/components/payment/paymentPolling'
import { isValidGelvAlipayPayURL, openGelvAlipayCheckout } from '@/components/payment/gelvAlipay'
import { hasOrderPayment, needsReview } from '@/components/payment/orderPaymentState'
import {
  clearPaymentRecoverySnapshot, markPaymentConfirmation, paymentStorage,
  PAYMENT_RECOVERY_STORAGE_KEY, cancelAndReconcile, paymentResultRoute, storedConfirmation,
} from '@/components/payment/paymentFlow'
import { sanitizeUrl } from '@/utils/url'
import PaymentState from '@/components/payment/PaymentState.vue'
import QrFrame from '@/components/payment/QrFrame.vue'
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import { usePaymentStore } from '@/stores/payment'
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { useAppStore } from '@/stores'
import { isBuiltInAlipayMethod, isBuiltInWxpayMethod } from '@/components/payment/providerConfig'
import QRCode from 'qrcode'
import { isMiniProgramImage } from '@/components/payment/miniProgramImage'
import alipayIcon from '@/assets/icons/alipay.svg'
import wxpayIcon from '@/assets/icons/wxpay.svg'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const paymentStore = usePaymentStore()
const appStore = useAppStore()

const qrCanvas = ref<HTMLCanvasElement | null>(null)
const qrUrl = ref('')
const payUrl = ref('')
const orderId = ref(0)
const remainingSeconds = ref(0)
const expired = ref(false)
const invalidLink = ref(false)
let removePageReturnListener = () => {}
const cancelling = ref(false)
const reopening = ref(false)
const leaving = ref(false)
const paymentType = ref('')
const checkoutHeld = ref(false)
const miniProgramImage = computed(() => isMiniProgramImage(paymentType.value, qrUrl.value))

let pollTimer: ReturnType<typeof setInterval> | null = null
let countdownTimer: ReturnType<typeof setInterval> | null = null

const countdownDisplay = computed(() => {
  const m = Math.floor(remainingSeconds.value / 60)
  const s = remainingSeconds.value % 60
  return m.toString().padStart(2, '0') + ':' + s.toString().padStart(2, '0')
})

const isAlipay = computed(() => isBuiltInAlipayMethod(paymentType.value))
const isWxpay = computed(() => isBuiltInWxpayMethod(paymentType.value))

const scanTitle = computed(() => {
  if (paymentType.value === 'gelv') return t('gelv.scanTitle')
  if (isAlipay.value) return t('payment.qr.scanAlipay')
  if (isWxpay.value) return t('payment.qr.scanWxpay')
  return t('payment.qr.scanToPay')
})

const scanHint = computed(() => {
  if (paymentType.value === 'gelv') return t('gelv.scanHint')
  return ''
})

function getLogoForType(): string | null {
  if (isAlipay.value) return alipayIcon
  if (isWxpay.value) return wxpayIcon
  return null
}

async function renderQR() {
  if (miniProgramImage.value) return
  await nextTick()
  if (!qrCanvas.value || !qrUrl.value) return

  // Use medium error correction to support logo overlay while keeping QR code scannable
  const logoSrc = getLogoForType()
  const canvas = qrCanvas.value
  await QRCode.toCanvas(canvas, qrUrl.value, {
    width: 256,
    margin: 2,
    errorCorrectionLevel: logoSrc ? 'M' : 'L',
  })

  if (!logoSrc || canvas !== qrCanvas.value) return

  // Draw logo in center of QR code
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const img = new Image()
  img.src = logoSrc
  img.onload = () => {
    const logoSize = 48
    const x = (canvas.width - logoSize) / 2
    const y = (canvas.height - logoSize) / 2
    // White background with rounded corners
    const pad = 5
    ctx.fillStyle = '#FFFFFF'
    ctx.beginPath()
    const r = 6
    ctx.moveTo(x - pad + r, y - pad)
    ctx.arcTo(x + logoSize + pad, y - pad, x + logoSize + pad, y + logoSize + pad, r)
    ctx.arcTo(x + logoSize + pad, y + logoSize + pad, x - pad, y + logoSize + pad, r)
    ctx.arcTo(x - pad, y + logoSize + pad, x - pad, y - pad, r)
    ctx.arcTo(x - pad, y - pad, x + logoSize + pad, y - pad, r)
    ctx.fill()
    // Draw logo
    ctx.drawImage(img, x, y, logoSize, logoSize)
  }
}

let disposed = false
let activeRead: symbol | null = null

function currentPage() {
  return !disposed && !leaving.value && orderId.value === Number(route.query.order_id)
}

function showResult(confirmation?: 'checking' | 'paid') {
  cleanup()
  leaving.value = true
  const id = orderId.value
  if (confirmation) markPaymentConfirmation(paymentStorage(), id, confirmation)
  return router.push(paymentResultRoute(id, confirmation))
}

function resumeConfirmation() {
  if (!currentPage() || cancelling.value || !storedConfirmation(orderId.value)) return false
  cleanup()
  leaving.value = true
  void router.replace(paymentResultRoute(orderId.value))
  return true
}

function onRecoveryChanged(event: StorageEvent) {
  if (event.key === PAYMENT_RECOVERY_STORAGE_KEY) resumeConfirmation()
}

function openCheckout(url: string) {
  if (paymentType.value === 'gelv_alipay') return openGelvAlipayCheckout(url)
  const link = document.createElement('a')
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.referrerPolicy = 'no-referrer'
  link.click()
}

async function pollStatus(reopen = false) {
  if (!pollTimer || !currentPage() || cancelling.value || reopening.value || resumeConfirmation()) return
  // A user click needs its own fresh read. Background reads share one slot.
  if (activeRead && !reopen) return
  const read = Symbol()
  activeRead = read
  reopening.value = reopen
  try {
    const order = await paymentStore.pollOrderStatus(orderId.value).catch(() => null)
    if (activeRead !== read || !currentPage() || resumeConfirmation()) return
    if (!order || order.id !== orderId.value) {
      if (reopen) appStore.showError(t('billing.orderUnavailable'))
      return
    }
    if (hasOrderPayment(order)) return showResult('paid')
    if (order.refund_reconciliation_pending != null) checkoutHeld.value = order.refund_reconciliation_pending
    if (checkoutHeld.value) {
      payUrl.value = qrUrl.value = ''
      if (countdownTimer) clearInterval(countdownTimer)
      countdownTimer = null
      return
    }
    if (needsReview(order) || order.status === 'FAILED' || order.status === 'CANCELLED') return showResult()
    const remaining = Math.ceil((Date.parse(order.expires_at) - Date.now()) / 1000)
    if (order.status === 'EXPIRED' || remaining <= 0) {
      expired.value = true
      cleanup()
      return
    }
    if (order.status !== 'PENDING' || !Number.isFinite(remaining)) {
      payUrl.value = qrUrl.value = ''
      return
    }
    if (!countdownTimer || remaining < remainingSeconds.value) startCountdown(remaining)
    if (order.payment_type === 'gelv_alipay' || paymentType.value === 'gelv_alipay') {
      paymentType.value = 'gelv_alipay'
      qrUrl.value = ''
      payUrl.value = isValidGelvAlipayPayURL(order.pay_url) ? order.pay_url : ''
    } else {
      paymentType.value = order.payment_type || paymentType.value
      qrUrl.value = typeof route.query.qr === 'string' ? route.query.qr : ''
      payUrl.value = sanitizeUrl(order.pay_url || '')
    }
    if (reopen && payUrl.value && !qrUrl.value) openCheckout(payUrl.value)
  } finally {
    if (activeRead === read) {
      activeRead = null
      reopening.value = false
    }
  }
}

function startCountdown(seconds: number) {
  if (countdownTimer) clearInterval(countdownTimer)
  remainingSeconds.value = Math.max(0, seconds)
  const deadline = Date.now() + remainingSeconds.value * 1000
  if (remainingSeconds.value <= 0) {
    expired.value = true
    cleanup()
    return
  }
  countdownTimer = setInterval(() => {
    remainingSeconds.value = Math.max(0, Math.floor((deadline - Date.now()) / 1000))
    if (remainingSeconds.value <= 0) {
      expired.value = true
      cleanup()
    }
  }, 1000)
}

async function handleCancel() {
  if (!currentPage() || !pollTimer || cancelling.value || reopening.value || checkoutHeld.value || resumeConfirmation()) return
  const id = orderId.value
  cancelling.value = true
  cleanup()
  const { message, error, confirmation } = await cancelAndReconcile(id, () => paymentAPI.cancelOrder(id))
  if (!currentPage()) return
  if (message === 'cancelled') {
    leaving.value = true
    clearPaymentRecoverySnapshot(paymentStorage(), { id })
    await router.push('/purchase')
    return
  }
  if (error) appStore.showError(extractI18nErrorMessage(error, t, 'payment.errors', t('common.error')))
  await showResult(confirmation)
}

function cleanup() {
  activeRead = null
  payUrl.value = qrUrl.value = ''
  window.removeEventListener('storage', onRecoveryChanged)
  removePageReturnListener()
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
}

watch(qrUrl, () => renderQR())

onMounted(async () => {
  orderId.value = Number(route.query.order_id) || 0
  if (!Number.isSafeInteger(orderId.value) || orderId.value <= 0) {
    invalidLink.value = true
    return
  }
  if (resumeConfirmation()) return
  paymentType.value = String(route.query.payment_type || '')

  // Calculate countdown from expiresAt
  const expiresAtStr = String(route.query.expires_at || '')
  let seconds = 30 * 60 // fallback: 30 minutes
  if (expiresAtStr) {
    const expiresAt = new Date(expiresAtStr)
    const now = new Date()
    if (!Number.isFinite(expiresAt.getTime())) {
      invalidLink.value = true
      return
    }
    seconds = Math.floor((expiresAt.getTime() - now.getTime()) / 1000)
  }
  // A stale browser deadline closes checkout, but the original order may already be paid.
  if (seconds <= 0) {
    const order = await paymentStore.pollOrderStatus(orderId.value).catch(() => null)
    if (!currentPage() || resumeConfirmation()) return
    if (order?.id === orderId.value && (hasOrderPayment(order) || needsReview(order))) {
      await showResult(hasOrderPayment(order) ? 'paid' : undefined)
    } else {
      expired.value = true
    }
    return
  }
  startCountdown(seconds)
  window.addEventListener('storage', onRecoveryChanged)
  pollTimer = setInterval(() => pollStatus(), paymentPollInterval(paymentType.value, 3000))
  removePageReturnListener = onPaymentPageReturn(() => pollStatus())
  void pollStatus()
})

onBeforeUnmount(() => { disposed = true; cleanup() })
</script>

<style scoped>
.qr-page { display: grid; width: 100%; max-width: 580px; justify-items: center; gap: var(--ritel-gap); margin-inline: auto; }
.qr-page > section { width: 100%; }
.qr-card { display: grid; justify-items: center; gap: 20px; padding: 30px; border-radius: 40px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); text-align: center; }
.qr-card h2 { font-size: 1.5rem; font-weight: 700; }
.qr-clock { display: flex; align-items: baseline; gap: 10px; }
.qr-clock strong { font-size: 1.375rem; font-variant-numeric: tabular-nums; }
@media (max-width: 639px) { .qr-card { padding: 24px 20px; border-radius: 32px; } }
</style>
