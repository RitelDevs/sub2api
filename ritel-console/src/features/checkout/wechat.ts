import type { WechatJSAPIPayload } from '@/types/payment'
import type { OrderIntent } from './gateway'

interface WeixinJSBridge {
  invoke(action: string, payload: WechatJSAPIPayload, callback: (result: { err_msg?: string }) => void): void
}

function getBridge() {
  return (window as Window & { WeixinJSBridge?: WeixinJSBridge }).WeixinJSBridge
}

function waitForBridge(signal: AbortSignal): Promise<WeixinJSBridge | undefined> {
  const existing = getBridge()
  if (existing || signal.aborted) return Promise.resolve(existing)
  return new Promise(resolve => {
    function finish() {
      document.removeEventListener('WeixinJSBridgeReady', finish)
      document.removeEventListener('onWeixinJSBridgeReady', finish)
      signal.removeEventListener('abort', finish)
      window.clearTimeout(timer)
      resolve(getBridge())
    }
    const timer = window.setTimeout(finish, 4000)
    document.addEventListener('WeixinJSBridgeReady', finish)
    document.addEventListener('onWeixinJSBridgeReady', finish)
    signal.addEventListener('abort', finish)
  })
}

export async function invokeWechat(payload: WechatJSAPIPayload, signal: AbortSignal) {
  const bridge = await waitForBridge(signal)
  if (signal.aborted) return
  if (!bridge) throw new Error('WECHAT_JSAPI_UNAVAILABLE')
  const message = await new Promise<string>(resolve => {
    bridge.invoke('getBrandWCPayRequest', payload, result => resolve(String(result?.err_msg || '').toLowerCase()))
  })
  // Dismissing the sheet does not cancel the order on the server.
  if (message && !message.includes('ok') && !message.includes('cancel')) throw new Error('get_brand_wcpay_request:fail')
}

export function wechatAuthorizeUrl(authorizeUrl: string, intent: OrderIntent) {
  const url = authorizeUrl.trim()
  if (!url) return url
  try {
    const target = new URL(url, window.location.origin)
    const redirect = new URL(target.searchParams.get('redirect') || '/purchase', window.location.origin)
    const params = redirect.searchParams
    params.set('payment_type', intent.paymentType || 'wxpay')
    params.set('order_type', intent.orderType)
    if (intent.orderType === 'subscription' && intent.planId) params.set('plan_id', String(intent.planId))
    else params.delete('plan_id')
    if (intent.orderType === 'subscription') params.set('renewal_mode', intent.renewalMode)
    else params.delete('renewal_mode')
    if (intent.amount > 0) params.set('amount', String(intent.amount))
    else params.delete('amount')
    target.searchParams.set('redirect', `${redirect.pathname}${redirect.search}`)
    return target.toString()
  } catch {
    return url
  }
}
