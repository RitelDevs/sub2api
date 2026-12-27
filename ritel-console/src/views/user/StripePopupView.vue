<template>
  <CheckoutShell>
    <h1 class="sr-only">{{ t('payment.stripePay') }}</h1>
    <section class="card card-body">
      <div v-if="amount" class="pt-3 text-center">
        <p class="ritel-number-display text-5xl">¥{{ amount }}</p>
        <p v-if="orderId" class="mt-2 text-sm text-ink-muted">{{ t('payment.orders.orderId') }}: {{ orderId }}</p>
      </div>
      <PaymentState v-if="error" kind="failed"><p role="alert">{{ error }}</p></PaymentState>
      <PaymentState v-else-if="success" kind="success" :title="t('payment.result.success')" />
      <PaymentState v-else kind="waiting" :hint="hint" />
      <button v-if="error || success" type="button" class="btn btn-secondary btn-lg w-full" @click="closeWindow">{{ t(hasOpener ? 'common.close' : 'payment.result.viewOrders') }}</button>
    </section>
  </CheckoutShell>
</template>

<script setup lang="ts">
import { consoleFetch, consoleAuthHeaders } from '@/utils/centralAccount'
import { ref, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { extractI18nErrorMessage } from '@/utils/apiError'
import CheckoutShell from '@/components/payment/CheckoutShell.vue'
import PaymentState from '@/components/payment/PaymentState.vue'
import { isMobileDevice } from '@/utils/device'
import { buildApiUrl } from '@/api/client'

interface StripeWithWechatPay {
  confirmWechatPayPayment(clientSecret: string, options: Record<string, unknown>): Promise<{ error?: { message?: string }; paymentIntent?: { status: string } }>
}

const { t } = useI18n()
const route = useRoute()

const hasOpener = !!window.opener
const orderId = String(route.query.order_id || '')
const method = String(route.query.method || 'alipay')
const amount = String(route.query.amount || '')

const error = ref('')
const success = ref(false)
const hint = ref(t('payment.stripePopup.redirecting'))

let pollTimer: ReturnType<typeof setInterval> | null = null
let initTimeoutTimer: ReturnType<typeof setTimeout> | null = null
let messageHandler: ((event: MessageEvent) => void) | null = null

function closeWindow() {
  if (window.opener) window.close()
  else window.location.assign('/orders')
}

function clearInitTimeout() {
  if (initTimeoutTimer) {
    clearTimeout(initTimeoutTimer)
    initTimeoutTimer = null
  }
}

onMounted(() => {
  if (!window.opener || !Number.isSafeInteger(Number(orderId)) || Number(orderId) <= 0 || !['alipay', 'wechat_pay'].includes(method)) {
    error.value = t('billing.invalidPaymentLink')
    return
  }
  messageHandler = (event: MessageEvent) => {
    if (event.origin !== window.location.origin || event.source !== window.opener) return
    if (event.data?.type !== 'STRIPE_POPUP_INIT') return
    // INIT 已到达，取消兜底超时，避免长时间的扫码支付被误判为超时。
    clearInitTimeout()
    if (messageHandler) {
      window.removeEventListener('message', messageHandler)
      messageHandler = null
    }
    initStripe(event.data.clientSecret, event.data.publishableKey)
  }
  window.addEventListener('message', messageHandler)

  if (window.opener) {
    window.opener.postMessage({ type: 'STRIPE_POPUP_READY' }, window.location.origin)
  }

  // 仅兜底“父窗口始终未发 STRIPE_POPUP_INIT”的场景。
  initTimeoutTimer = setTimeout(() => {
    if (!error.value && !success.value) {
      error.value = t('payment.stripePopup.timeout')
    }
  }, 15000)
})

onUnmounted(() => {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
  clearInitTimeout()
  if (messageHandler) {
    window.removeEventListener('message', messageHandler)
    messageHandler = null
  }
})

async function initStripe(clientSecret: string, publishableKey: string) {
  if (!clientSecret || !publishableKey) {
    error.value = t('payment.stripeMissingParams')
    return
  }
  try {
    const { loadStripe } = await import('@stripe/stripe-js/pure')
    const stripe = await loadStripe(publishableKey)
    if (!stripe) { error.value = t('payment.stripeLoadFailed'); return }

    const returnUrl = window.location.origin + '/payment/result?order_id=' + orderId + '&status=success'

    if (method === 'alipay') {
      // Alipay: redirect this popup to Alipay payment page
      const { error: err } = await stripe.confirmAlipayPayment(clientSecret, { return_url: returnUrl })
      if (err) error.value = err.message || t('payment.result.failed')
    } else if (method === 'wechat_pay') {
      // WeChat: Stripe shows its built-in QR dialog, user scans, promise resolves
      hint.value = t('payment.stripePopup.loadingQr')
      const result = await (stripe as unknown as StripeWithWechatPay).confirmWechatPayPayment(clientSecret, {
        payment_method_options: { wechat_pay: { client: isMobileDevice() ? 'mobile_web' : 'web' } },
      })
      if (result.error) {
        error.value = result.error.message || t('payment.result.failed')
      } else if (result.paymentIntent?.status === 'succeeded') {
        success.value = true
        setTimeout(closeWindow, 2000)
      } else {
        // Payment not completed (user closed QR dialog)
        startPolling()
      }
    }
  } catch (err: unknown) {
    error.value = extractI18nErrorMessage(err, t, 'payment.errors', t('payment.stripeLoadFailed'))
  }
}

function startPolling() {
  let inFlight = false
  pollTimer = setInterval(async () => {
    // 防重入：接口响应慢于轮询间隔时避免并发重叠请求。
    if (inFlight) return
    inFlight = true
    try {
      const res = await consoleFetch(buildApiUrl(`/payment/orders/${orderId}`), {
        headers: consoleAuthHeaders(),
        credentials: 'include',
      })
      if (!res.ok) return
      const data = await res.json()
      const status = data?.data?.status
      if (['COMPLETED', 'PAID', 'RECHARGING'].includes(status)) {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
        success.value = true
        setTimeout(closeWindow, 2000)
      } else if (['EXPIRED', 'CANCELLED', 'FAILED'].includes(status)) {
        if (pollTimer) clearInterval(pollTimer)
        pollTimer = null
        error.value = t(`payment.status.${status.toLowerCase()}`)
      }
    } catch { /* ignore */ } finally {
      inFlight = false
    }
  }, 3000)
}
</script>
