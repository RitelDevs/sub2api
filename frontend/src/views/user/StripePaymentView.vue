<template>
  <component :is="isPopup ? CheckoutShell : AppLayout">
    <h1 v-if="isPopup" class="sr-only">{{ t('payment.stripePay') }}</h1>
    <div class="stripe">
      <section v-if="loading" class="card card-body"><PaymentState kind="waiting" /></section>
      <section v-else-if="initError" class="card card-body">
        <PaymentState kind="failed" :title="t('payment.stripeLoadFailed')" :hint="initError" />
        <button class="btn btn-primary btn-lg mt-3 w-full" @click="router.push('/purchase')">{{ t('payment.result.backToRecharge') }}</button>
      </section>
      <template v-else>
        <section v-if="order" class="stripe-total">
          <p>{{ t('payment.actualPay') }}</p>
          <p class="ritel-number-display">{{ formatGatewayAmount(order.pay_amount) }}</p>
        </section>
        <section class="card card-body">
          <div v-if="wechatQrUrl" class="grid justify-items-center gap-5 py-2 text-center">
            <h2 class="text-xl font-bold">{{ t('payment.qr.scanWxpay') }}</h2>
            <QrFrame :logo="wxpayIcon" brand="wxpay"><img :src="wechatQrUrl" :alt="t('payment.qr.scanWxpay')" width="240" height="240" /></QrFrame>
            <p class="text-ink-muted" role="status">{{ t('payment.qr.waitingPayment') }}</p>
          </div>
          <PaymentState v-else-if="redirecting" kind="waiting" :title="t('payment.qr.payInNewWindowHint')" as="p" />
          <PaymentState v-else-if="stripeSuccess" kind="success" :title="t('payment.result.success')" :hint="t('payment.stripeSuccessProcessing')" />
          <!-- 未指定方式或方式未知时展示完整 Payment Element -->
          <template v-else-if="showPaymentElement">
            <div id="stripe-payment-element" class="min-h-[200px]"></div>
            <button class="btn btn-primary btn-lg mt-6 w-full" :disabled="stripeSubmitting || !stripeReady" :aria-busy="stripeSubmitting" @click="handleGenericPay">{{ stripeSubmitting ? t('common.processing') : t('payment.stripePay') }}</button>
          </template>
          <p v-if="stripeError" class="input-error-text mt-4 text-center" role="alert">{{ stripeError }}</p>
        </section>
        <button v-if="showPaymentElement || stripeError" class="btn btn-ghost justify-self-center" @click="router.push('/purchase')">{{ t('payment.result.backToRecharge') }}</button>
      </template>
    </div>
  </component>
</template>

<script setup lang="ts">
import CheckoutShell from '@/components/payment/CheckoutShell.vue'
import PaymentState from '@/components/payment/PaymentState.vue'
import QrFrame from '@/components/payment/QrFrame.vue'
import wxpayIcon from '@/assets/icons/wxpay.svg'
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { usePaymentStore } from '@/stores/payment'
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { isMobileDevice } from '@/utils/device'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import { PAYMENT_RECOVERY_STORAGE_KEY, readPaymentRecoverySnapshot } from '@/components/payment/paymentFlow'
import type { PaymentOrder } from '@/types/payment'
import type { Stripe, StripeElements } from '@stripe/stripe-js'
import AppLayout from '@/components/layout/AppLayout.vue'

const i18n = useI18n()
const { t } = i18n
const route = useRoute()
const router = useRouter()
const paymentStore = usePaymentStore()

// 弹窗模式：指定支付宝或微信方式时跳过 AppLayout
const isPopup = computed(() => !!route.query.method)

const loading = ref(true)
const initError = ref('')
const stripeError = ref('')
const stripeSubmitting = ref(false)
const stripeSuccess = ref(false)
const stripeReady = ref(false)
const order = ref<PaymentOrder | null>(null)
const currency = ref('CNY')
const wechatQrUrl = ref('')
const redirecting = ref(false)
const showPaymentElement = ref(false)

let disposed = false
let stripeInstance: Stripe | null = null
let elementsInstance: StripeElements | null = null
let redirectTimer: ReturnType<typeof setTimeout> | null = null

onMounted(async () => {
  const orderId = Number(route.query.order_id)
  const method = String(route.query.method || '')
  const resumeToken = typeof route.query.resume_token === 'string' ? route.query.resume_token : undefined
  // client_secret 只从本浏览器下单时写入的恢复快照读取，且快照订单必须与 URL 订单一致：
  // 不信任 URL 中的 client_secret，避免页面展示的订单与实际收款的 PaymentIntent 被拼接错绑。
  const restored = typeof window !== 'undefined'
    ? readPaymentRecoverySnapshot(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY), { resumeToken })
    : null
  const clientSecret = orderId && restored?.orderId === orderId ? restored.clientSecret : ''

  if (!orderId || !clientSecret) {
    loading.value = false
    initError.value = t('payment.stripeMissingParams')
    return
  }

  try {
    currency.value = normalizePaymentCurrency(restored?.currency)
    const res = await paymentAPI.getOrder(orderId)
    order.value = res.data
    if (res.data.currency) {
      currency.value = normalizePaymentCurrency(res.data.currency)
    }

    await paymentStore.fetchConfig()
    const publishableKey = paymentStore.config?.stripe_publishable_key
    if (!publishableKey) { initError.value = t('payment.stripeNotConfigured'); return }

    const { loadStripe } = await import('@stripe/stripe-js/pure')
    const stripe = await loadStripe(publishableKey)
    if (disposed) return
    if (!stripe) { initError.value = t('payment.stripeLoadFailed'); return }

    stripeInstance = stripe
    loading.value = false

    // 指定方式直接确认，无需渲染完整 Payment Element
    if (method === 'alipay') {
      await confirmAlipay(stripe, clientSecret, orderId)
    } else if (method === 'wechat_pay') {
      await confirmWechatPay(stripe, clientSecret)
    } else {
      // 未指定方式时渲染完整 Payment Element
      showPaymentElement.value = true
      await nextTick()
      mountPaymentElement(stripe, clientSecret)
    }
  } catch (err: unknown) {
    initError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('payment.stripeLoadFailed'))
  } finally {
    loading.value = false
  }
})

const localeCode = computed(() => {
  const raw = i18n.locale as unknown
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return String((raw as { value?: string }).value || '')
  }
  return undefined
})

function formatGatewayAmount(value: number): string {
  return formatPaymentAmount(value, currency.value, localeCode.value)
}

async function confirmAlipay(stripe: Stripe, clientSecret: string, orderId: number) {
  redirecting.value = true
  const returnUrl = window.location.origin + '/payment/result?order_id=' + orderId + '&status=success'
  const { error } = await stripe.confirmAlipayPayment(clientSecret, { return_url: returnUrl })
  if (error) {
    redirecting.value = false
    stripeError.value = error.message || t('payment.result.failed')
  }
  // 无错误时 Stripe 会自动跳转
}

async function confirmWechatPay(stripe: Stripe, clientSecret: string) {
  const { paymentIntent, error } = await (stripe as Stripe & {
    confirmWechatPayPayment: (cs: string, opts: Record<string, unknown>) => Promise<{ paymentIntent?: { status: string; next_action?: { wechat_pay_display_qr_code?: { image_data_url?: string } } }; error?: { message?: string } }>
  }).confirmWechatPayPayment(clientSecret, {
    payment_method_options: { wechat_pay: { client: isMobileDevice() ? 'mobile_web' : 'web' } },
  })

  if (error) {
    stripeError.value = error.message || t('payment.result.failed')
    return
  }

  // 从 next_action 中提取二维码
  const qrData = paymentIntent?.next_action?.wechat_pay_display_qr_code?.image_data_url
  if (qrData) {
    wechatQrUrl.value = qrData
    // 轮询支付完成状态
    startPolling()
  } else if (paymentIntent?.status === 'succeeded') {
    stripeSuccess.value = true
    scheduleClose()
  } else {
    stripeError.value = t('payment.result.failed')
  }
}

function mountPaymentElement(stripe: Stripe, clientSecret: string) {
  if (disposed) return
  const isDark = document.documentElement.classList.contains('dark')
  const elements = stripe.elements({
    clientSecret,
    appearance: { theme: isDark ? 'night' : 'stripe', variables: { borderRadius: '8px' } },
  })
  elementsInstance = elements
  const paymentElement = elements.create('payment', {
    layout: 'tabs',
    paymentMethodOrder: ['alipay', 'wechat_pay', 'card', 'link'],
  } as Record<string, unknown>)
  paymentElement.mount('#stripe-payment-element')
  paymentElement.on('ready', () => { stripeReady.value = true })
}

async function handleGenericPay() {
  if (!stripeInstance || !elementsInstance || stripeSubmitting.value) return
  stripeSubmitting.value = true
  stripeError.value = ''
  try {
    const { error } = await stripeInstance.confirmPayment({
      elements: elementsInstance,
      confirmParams: {
        return_url: window.location.origin + '/payment/result?order_id=' + route.query.order_id + '&status=success',
      },
      redirect: 'if_required',
    })
    if (error) {
      stripeError.value = error.message || t('payment.result.failed')
    } else {
      stripeSuccess.value = true
      scheduleClose()
    }
  } catch (err: unknown) {
    stripeError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('payment.result.failed'))
  } finally {
    stripeSubmitting.value = false
  }
}

let pollTimer: ReturnType<typeof setInterval> | null = null

function startPolling() {
  const orderId = Number(route.query.order_id)
  if (!orderId || disposed) return
  let checking = false
  pollTimer = setInterval(async () => {
    if (checking || disposed) return
    checking = true
    const o = await paymentStore.pollOrderStatus(orderId).finally(() => { checking = false })
    if (!o || disposed || !pollTimer) return
    if (['COMPLETED', 'PAID', 'RECHARGING'].includes(o.status)) {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
      stripeSuccess.value = true
      wechatQrUrl.value = ''
      scheduleClose()
    } else if (['CANCELLED', 'EXPIRED', 'FAILED'].includes(o.status)) {
      clearInterval(pollTimer)
      pollTimer = null
      wechatQrUrl.value = ''
      stripeError.value = t(`payment.status.${o.status.toLowerCase()}`)
    }
  }, 3000)
}

function scheduleClose() {
  if (disposed) return
  if (window.opener) {
    redirectTimer = setTimeout(() => { window.close() }, 2000)
  } else {
    redirectTimer = setTimeout(() => {
      router.push({ path: '/payment/result', query: { order_id: String(route.query.order_id || ''), status: 'success' } })
    }, 2000)
  }
}

onUnmounted(() => {
  disposed = true
  if (redirectTimer) clearTimeout(redirectTimer)
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<style scoped>
.stripe { display: grid; width: 100%; max-width: 580px; gap: var(--ritel-gap); margin-inline: auto; }
.stripe-total { padding: 26px 30px; border-radius: 40px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.stripe-total .ritel-number-display { font-size: clamp(2.75rem, 9vw, 4rem); line-height: 1.15; overflow-wrap: anywhere; }
</style>
