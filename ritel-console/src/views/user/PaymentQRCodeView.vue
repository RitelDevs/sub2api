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
          <a v-if="payUrl && !qrUrl" :href="payUrl" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" class="btn btn-primary btn-lg w-full">{{ t('payment.qr.openPayWindow') }}</a>
          <p v-if="!checkoutHeld" class="qr-clock"><span>{{ t('payment.qr.expiresIn') }}</span><strong>{{ countdownDisplay }}</strong></p>
        </section>
        <button v-if="orderId && !checkoutHeld" class="btn btn-ghost" :disabled="cancelling" @click="handleCancel">{{ cancelling ? t('common.processing') : t('payment.qr.cancelOrder') }}</button>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { isGelvPaymentType, onPaymentPageReturn, paymentPollInterval } from '@/components/payment/paymentPolling'
import { isValidGelvAlipayPayURL } from '@/components/payment/gelvAlipay'
import PaymentState from '@/components/payment/PaymentState.vue'
import QrFrame from '@/components/payment/QrFrame.vue'
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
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
  await QRCode.toCanvas(qrCanvas.value, qrUrl.value, {
    width: 256,
    margin: 2,
    errorCorrectionLevel: logoSrc ? 'M' : 'L',
  })

  if (!logoSrc) return

  // Draw logo in center of QR code
  const canvas = qrCanvas.value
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

let pollInFlight = false
async function pollStatus() {
  if (!orderId.value) return
  // 防重入：接口响应慢于 3 秒轮询间隔时避免并发重叠请求与重复跳转。
  if (pollInFlight) return
  pollInFlight = true
  try {
    const order = await paymentStore.pollOrderStatus(orderId.value)
    if (!order) return
    // 定时器已被 cleanup 清除时不再执行终态跳转（响应可能在 cleanup 后才回来）。
    if (!pollTimer) return
    if (paymentType.value === 'gelv_alipay') {
      if (order.refund_reconciliation_pending === true) checkoutHeld.value = true
      else if (order.refund_reconciliation_pending === false) checkoutHeld.value = false
      payUrl.value = !checkoutHeld.value && isValidGelvAlipayPayURL(order.pay_url) ? order.pay_url : ''
      if (checkoutHeld.value) {
        if (countdownTimer) clearInterval(countdownTimer)
        countdownTimer = null
        return
      }
      if (!countdownTimer && order.status === 'PENDING') {
        const remaining = Math.floor((Date.parse(order.expires_at) - Date.now()) / 1000)
        if (Number.isFinite(remaining)) startCountdown(remaining)
      }
    }
    if (['COMPLETED', 'PAID', 'RECHARGING'].includes(order.status)) {
      cleanup()
      router.push({ path: '/payment/result', query: { order_id: String(orderId.value), status: 'success' } })
    } else if (order.status === 'EXPIRED' || order.status === 'CANCELLED' || order.status === 'FAILED') {
      cleanup()
      expired.value = true
    }
  } finally {
    pollInFlight = false
  }
}

function startCountdown(seconds: number) {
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
  if (!orderId.value || cancelling.value) return
  cancelling.value = true
  try {
    await paymentAPI.cancelOrder(orderId.value)
    cleanup()
    router.push('/purchase')
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    cancelling.value = false
  }
}

function cleanup() {
  removePageReturnListener()
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
}

watch(qrUrl, () => renderQR())

onMounted(() => {
  orderId.value = Number(route.query.order_id) || 0
  if (!Number.isSafeInteger(orderId.value) || orderId.value <= 0) {
    invalidLink.value = true
    return
  }
  qrUrl.value = String(route.query.qr || '')
  payUrl.value = String(route.query.pay_url || '')
  paymentType.value = String(route.query.payment_type || '')
  if (paymentType.value === 'gelv_alipay') {
    // Never open a recovered query-string token before an owned-order read.
    payUrl.value = ''
    qrUrl.value = ''
  }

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
  startCountdown(seconds)
  if (expired.value) return
  pollTimer = setInterval(pollStatus, paymentPollInterval(paymentType.value, 3000))
  removePageReturnListener = onPaymentPageReturn(pollStatus)
  if (isGelvPaymentType(paymentType.value)) void pollStatus()
})

onUnmounted(() => cleanup())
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
