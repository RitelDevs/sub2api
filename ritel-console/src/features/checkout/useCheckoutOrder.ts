import { handoffDfy } from './dfyHandoff'
import { ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Router } from 'vue-router'
import { useAppStore } from '@/stores'
import { useAuthStore } from '@/stores/auth'
import { usePaymentStore } from '@/stores/payment'
import { useSubscriptionStore } from '@/stores/subscriptions'
import type { CheckoutInfoResponse, CreateOrderResult } from '@/types/payment'
import { extractApiErrorCode, extractApiErrorMetadata, extractI18nErrorMessage } from '@/utils/apiError'
import { getPaymentPopupFeatures } from '@/components/payment/providerConfig'
import { isValidGelvAlipayPayURL } from '@/components/payment/gelvAlipay'
import {
  clearPaymentRecoverySnapshot, markPaymentConfirmation, paymentStorage, paymentResultRoute, readStoredPayment,
  writePaymentRecoverySnapshot, type PaymentLaunchDecision, type PaymentRecoverySnapshot,
} from '@/components/payment/paymentFlow'
import { buildPaymentErrorToastMessage, describePaymentScenarioError } from '@/views/user/paymentUx'
import { launchDecision, matchesConfirmedQuote, orderContext, orderPayload, type OrderIntent } from './gateway'
import { isRetailRecharge } from './pricing'
import { invokeWechat, wechatAuthorizeUrl } from './wechat'

function openPopup(url: string) {
  const win = window.open(url, 'paymentPopup', getPaymentPopupFeatures())
  if (!win || win.closed) window.location.href = url
}

function saveRecovery(snapshot: PaymentRecoverySnapshot, action: 'checkout' | 'hosted' | 'checking', previousOrderId?: number) {
  const storage = paymentStorage()
  if (!storage || !(snapshot.orderId > 0)) return
  try {
    // The single recovery slot may have changed owners since the last request.
    const saved = readStoredPayment()
    if (action === 'checking') {
      if (saved) return markPaymentConfirmation(storage, snapshot.orderId, 'checking')
      return writePaymentRecoverySnapshot(storage, { ...snapshot, confirmation: 'checking' })
    }
    if (action === 'hosted' && saved?.orderId !== snapshot.orderId) return
    if (saved && saved.orderId !== snapshot.orderId && saved.orderId !== previousOrderId) return
    if (saved?.orderId === snapshot.orderId && saved.confirmation) return
    writePaymentRecoverySnapshot(storage, snapshot)
  } catch { /* Keep tracking the existing order in memory when storage is unavailable. */ }
}

export function useCheckoutOrder(router: Router) {
  const { t } = useI18n()
  const app = useAppStore()
  const auth = useAuthStore()
  const payments = usePaymentStore()
  const subscriptions = useSubscriptionStore()
  const order = shallowRef<PaymentRecoverySnapshot | null>(null)
  const lookupOnly = shallowRef<ReturnType<typeof paymentResultRoute> | '/orders'>()
  const restored = ref(false)
  const creating = ref(false)
  const error = ref('')

  function reset() {
    order.value = null
    lookupOnly.value = undefined
    restored.value = false
    error.value = ''
    creating.value = false
  }

  function restore(resumeToken?: string) {
    order.value = readStoredPayment(resumeToken)
    restored.value = !!order.value
    return order.value
  }

  function updateHosted(payUrl?: string) {
    if (order.value?.paymentType !== 'gelv_alipay') return
    if (payUrl !== undefined && !isValidGelvAlipayPayURL(payUrl)) return
    order.value = { ...order.value, payUrl: payUrl ?? '', qrCode: '', refundReconciliationPending: !payUrl }
    saveRecovery(order.value, 'hosted')
  }

  function showResult(state = order.value, confirmation?: PaymentRecoverySnapshot['confirmation']) {
    if (!state) return
    const query: Record<string, string> = {}
    if (state.outTradeNo) query.out_trade_no = state.outTradeNo
    if (state.resumeToken) query.resume_token = state.resumeToken
    return router.push(paymentResultRoute(state.orderId, confirmation, query))
  }

  // Expiry and leaving the panel can still be followed by reconciliation.
  function settled(outcome: 'success' | 'cancelled' | 'expired') {
    if (outcome === 'cancelled' && order.value) clearPaymentRecoverySnapshot(paymentStorage(), { id: order.value.orderId })
  }

  function finish(action: 'success' | 'done') {
    const current = order.value
    if (!current) return
    if (current.orderType === 'subscription') {
      subscriptions.fetchActiveSubscriptions(true, { afterWrite: true }).catch(() => {})
    }
    if (action === 'success') {
      clearPaymentRecoverySnapshot(paymentStorage(), { id: current.orderId })
      void auth.refreshUser().catch(() => {})
      return showResult(current)
    }
    reset()
  }

  type Context = ReturnType<typeof orderContext> & { previousOrderId?: number }
  function report(err: unknown, context: Context) {
    const reason = extractApiErrorCode(err)
    const scenario = describePaymentScenarioError(err, { ...context, paymentMethod: context.visibleMethod })
    if (reason === 'TOO_MANY_PENDING') {
      error.value = t('payment.errors.tooManyPending', { max: extractApiErrorMetadata(err)?.max || '' })
    } else if (reason === 'CANCEL_RATE_LIMITED') {
      error.value = t('payment.errors.cancelRateLimited')
    } else {
      error.value = scenario ? t(scenario.messageKey) : extractI18nErrorMessage(err, t, 'payment.errors', t('payment.result.failed'))
    }
    app.showError(buildPaymentErrorToastMessage(error.value, scenario?.hintKey ? t(scenario.hintKey) : ''))
  }

  function track(decision: PaymentLaunchDecision, context: Context) {
    restored.value = false
    order.value = decision.paymentState
    saveRecovery(decision.recovery, 'checkout', context.previousOrderId)
  }

  // Only an explicit mobile configuration failure permits a second request. Keep the
  // original amount, coupon and renewal terms, but drop the in-app authorization.
  async function tryWechatQr(err: unknown, intent: OrderIntent, context: Context, signal: AbortSignal) {
    if (!context.isMobile || context.visibleMethod !== 'wxpay') return false
    const reason = (err as { reason?: string } | null)?.reason
    if (reason !== 'WECHAT_H5_NOT_AUTHORIZED' && reason !== 'WECHAT_PAYMENT_MP_NOT_CONFIGURED') return false
    const desktop = { ...context, isMobile: false, isWechatBrowser: false }
    try {
      const payload = orderPayload({ ...intent, openid: undefined, wechatResumeToken: undefined }, desktop)
      const result = await payments.createOrder(payload)
      if (signal.aborted) return false
      const decision = launchDecision(router, result, desktop)
      if (decision.kind !== 'qr_waiting' || !decision.paymentState.qrCode) return false
      track(decision, context)
      app.showWarning(t('payment.errors.mobilePaymentFallbackToQr'))
      return true
    } catch { return false }
  }

  async function launch(result: CreateOrderResult, intent: OrderIntent, context: Context, signal: AbortSignal) {
    const method = context.visibleMethod
    const confirmed = intent.orderType === 'balance' && intent.retail?.retail_quote
    if (confirmed && !matchesConfirmedQuote(result, confirmed, method)) {
      throw new Error(t('paymentRetail.unavailable'))
    }
    if (method === 'binance_pay' || method === 'okx_pay') {
      const path = method === 'binance_pay' ? '/payment/binance' : '/payment/okx'
      await router.push({ path, query: { order_id: String(result.order_id) } })
      return
    }
    const decision = launchDecision(router, result, context)
    const { kind, paymentState: state } = decision
    if (kind === 'wechat_oauth' && decision.oauth?.authorize_url) {
      window.location.href = wechatAuthorizeUrl(decision.oauth.authorize_url, intent)
      return
    }
    if (kind === 'unhandled' && !(result.order_id > 0)) {
      report({ reason: 'UNHANDLED_PAYMENT_SCENARIO' }, context)
      return
    }
    if (kind === 'order_result' || kind === 'unhandled') {
      const checking = kind === 'unhandled' || result.status === 'PAID' || result.status === 'RECHARGING'
      if (checking) saveRecovery(decision.recovery, 'checking')
      await showResult(state, checking ? 'checking' : undefined)
      return
    }

    if (kind === 'wechat_jsapi' && decision.jsapi) {
      // Persist the lookup before opening WeChat. Even a closed sheet can settle.
      saveRecovery(decision.recovery, 'checking')
      const original = { ...state, confirmation: 'checking' as const }
      order.value = original
      try {
        await invokeWechat(decision.jsapi, signal)
      } catch (err) {
        if (!signal.aborted && order.value === original) report(err, context)
      }
      if (signal.aborted || order.value !== original) return
      order.value = null
      await showResult(original, original.confirmation)
      return
    }

    track(decision, context)
    if (kind === 'stripe_popup') openPopup(state.payUrl)
    else if (kind === 'stripe_route' || kind === 'airwallex_route') window.location.href = state.payUrl
    else if (kind === 'redirect_waiting' && method !== 'gelv_alipay' && state.payUrl) {
      if (context.isMobile) window.location.href = state.payUrl
      else openPopup(state.payUrl)
    }
  }

  async function submit(intent: OrderIntent, checkout: CheckoutInfoResponse, signal: AbortSignal, refreshQuote?: () => Promise<void>) {
    if (creating.value || order.value || lookupOnly.value || signal.aborted) return
    creating.value = true
    error.value = ''
    // A new click can replace the previous slot. A WeChat continuation cannot
    // take ownership of an unrelated order, even if it predates the callback.
    const context: Context = {
      ...orderContext(checkout, intent),
      previousOrderId: intent.wechatResumeToken || intent.openid ? undefined : readStoredPayment()?.orderId,
    }
    try {
      if (intent.paymentType === 'dfy_checkout') {
        const result = await handoffDfy(intent, checkout, signal)
        if (!result || signal.aborted) return
        if (result.blocked) {
          error.value = t('payment.dfy.popup')
          return
        }
        lookupOnly.value = result.orderId ? paymentResultRoute(result.orderId) : '/orders'
        if (result.opened) await router.replace(lookupOnly.value)
        return
      }
      const payload = orderPayload(intent, context)
      let result: CreateOrderResult
      try {
        result = await payments.createOrder(payload)
      } catch (err) {
        if (signal.aborted) return
        const retail = intent.orderType === 'balance' && isRetailRecharge(checkout, intent.paymentType)
        const reason = extractApiErrorCode(err) ?? ''
        if (retail && (reason.includes('QUOTE') || reason === 'RETAIL_PRICING_CHANGED')) {
          await refreshQuote?.()
          if (!signal.aborted) app.showWarning(t(reason === 'RETAIL_PRICING_CHANGED' ? 'paymentRetail.pricingChanged' : 'paymentRetail.expired'))
          return
        }
        if (!retail && await tryWechatQr(err, intent, context, signal)) return
        throw err
      }
      if (!signal.aborted) await launch(result, intent, context, signal)
    } catch (err) {
      if (!signal.aborted) report(err, context)
    } finally {
      if (!signal.aborted) creating.value = false
    }
  }

  return { order, lookupOnly, restored, creating, error, restore, reset, submit, updateHosted, settled, finish, showResult }
}
