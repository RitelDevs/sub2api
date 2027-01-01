import { paymentAPI } from '@/api/payment'
import type { DfyCheckoutRequest, DfyCheckoutLaunch } from '@/api/admin/console.generated'
import { allowsDfy, isDfyTicketURL, validDfyCash } from '@/components/payment/dfyCheckout'
import type { CheckoutInfoResponse, CreateOrderResult } from '@/types/payment'
import { matchesConfirmedQuote, type OrderIntent } from './gateway'

type Balance = Extract<OrderIntent, { orderType: 'balance' }>

function matchesOrder(result: CreateOrderResult, intent: Balance): result is CreateOrderResult & DfyCheckoutLaunch {
  if (result.payment_type !== 'dfy_checkout' || result.payment_mode !== 'redirect' || result.status !== 'PENDING'
    || !isDfyTicketURL(result.pay_url) || !(Date.parse(result.expires_at) > Date.now()) || !validDfyCash(result)
    || result.qr_code || result.client_secret || result.oauth || result.jsapi || result.jsapi_payload) return false
  const number = result.out_trade_no ?? ''
  if (intent.retail) {
    return /^sub2_[0-9a-f]{32}$/.test(number)
      && matchesConfirmedQuote(result, intent.retail.retail_quote, 'dfy_checkout')
  }
  return !result.retail_quote && /^sub2_[0-9]{8}[A-Za-z0-9]{8}$/.test(number)
    && result.pay_amount >= (intent.minimumTotal ?? Infinity) && result.pay_amount <= (intent.maximumTotal ?? 0)
}

// Reserve a fresh tab under user activation. A blocked tab must not create a payable order.
function reserveTab() {
  const tab = window.open('about:blank', '_blank')
  if (!tab || tab.closed) return
  try {
    tab.opener = null
    return tab
  } catch {
    tab.close()
  }
}

export async function handoffDfy(intent: OrderIntent, info: CheckoutInfoResponse, signal: AbortSignal) {
  if (intent.orderType !== 'balance' || intent.couponId || intent.openid || intent.wechatResumeToken
    || !allowsDfy(info) || !Number.isFinite(intent.amount) || intent.amount <= 0
    || (info.balance_retail_pricing_enabled === true) !== !!intent.retail
    || (intent.retail && (!intent.retail.quote_token || !validDfyCash(intent.retail.retail_quote)))) return
  const tab = reserveTab()
  if (!tab) return { blocked: true } as const
  const request: DfyCheckoutRequest = {
    payment_type: 'dfy_checkout', amount: intent.amount, order_type: 'balance', is_mobile: false, payment_source: 'hosted_redirect',
  }
  if (intent.retail) request.quote_token = intent.retail.quote_token
  let orderId = 0
  let opened = false
  try {
    // Keep the response out of Pinia actions, reactive state, saved orders and error messages.
    const { data } = await paymentAPI.createOrder(request)
    if (Number.isSafeInteger(data.order_id) && data.order_id > 0) orderId = data.order_id
    if (!signal.aborted && orderId && matchesOrder(data, intent)
      && !tab.closed && tab.location.href === 'about:blank' && tab.opener === null) {
      // A detached link in the initial blank document suppresses the referring page.
      // The destination removes the fragment synchronously on arrival.
      const link = tab.document.createElement('a')
      link.rel = 'noopener noreferrer'
      link.referrerPolicy = 'no-referrer'
      link.href = data.pay_url + '!pay'
      try {
        link.click()
        opened = true
      } finally { link.removeAttribute('href') }
    }
  } catch { /* Missing receipts and interrupted navigation are lookup-only. */ }
  finally { if (!opened) tab.close() }
  return { blocked: false, orderId, opened } as const
}
