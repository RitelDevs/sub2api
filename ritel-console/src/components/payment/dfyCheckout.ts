import { isDfyPreview } from '@/utils/dfyPreview'
import type { CheckoutInfoResponse } from '@/types/payment'
import { isMobileDevice } from '@/utils/device'
import { hasPaymentAmountPrecision } from './currency'

export function allowsDfy(info: CheckoutInfoResponse): boolean {
  const method = info.methods?.dfy_checkout
  return isDfyPreview() && info.payment_enabled === true && info.balance_disabled === false
    && method?.payment_type === 'dfy_checkout' && method.currency === 'CNY'
    && (method.available === undefined || method.available === true)
    && /Windows NT|Macintosh|X11;|CrOS /i.test(navigator.userAgent)
    && !isMobileDevice() && !/MicroMessenger|WeChat|Mobile|Tablet|Android|HarmonyOS|iP(?:hone|ad|od)/i.test(navigator.userAgent)
    && !(/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 0)
}

export function validDfyCash(value: { currency?: string; pay_amount: number }) {
  return value.currency === 'CNY' && value.pay_amount > 0 && hasPaymentAmountPrecision(value.pay_amount, 'CNY')
    && Number.isSafeInteger(Math.round(value.pay_amount * 100))
}

// Never let an old or mislabelled order send a ticket through generic payment recovery.
export function isDfyDestination(value: unknown): boolean {
  if (typeof value !== 'string' || !value) return false
  try {
    const url = new URL(value)
    return url.hostname === 'dafeiyuchat.cn' && url.pathname === '/partner-pay/' && !!url.hash
  } catch { return false }
}

export function isDfyTicketURL(value: unknown): value is string {
  return typeof value === 'string' && /^https:\/\/dafeiyuchat\.cn\/partner-pay\/#[A-Za-z0-9_-]{42}-$/.test(value)
}
