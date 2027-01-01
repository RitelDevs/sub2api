import { describe, expect, it, vi } from 'vitest'
import { canApproveRefund } from '@/components/admin/payment/adminOrderDetail'
import { isDfyTicketURL } from '@/components/payment/dfyCheckout'
import { decidePaymentLaunch, readPaymentRecoverySnapshot, writePaymentRecoverySnapshot } from '@/components/payment/paymentFlow'
import { isBuiltInWxpayMethod } from '@/components/payment/providerConfig'
import { parseWechatResumeRoute } from '@/views/user/paymentWechatResume'
import { paymentDestination } from '@/views/user/purchases/continuePayment'
import type { CheckoutInfoResponse, PaymentOrder } from '@/types/payment'
import { defaultChoice, methodOptions } from '../pricing'

describe('DFY checkout boundaries', () => {
  const method = 'dfy_checkout'
  const prefix = 'https://dafeiyuchat.cn/partner-pay/'
  const ticket = 'a'.repeat(41) + '_-'
  const valid = prefix + '#' + ticket

  it('matches raw origin, exact path and a single 43-character URL-safe fragment', () => {
    expect(isDfyTicketURL(valid)).toBe(true)
    for (const malformed of [
      valid.replace('https:', 'http:'), valid.replace('.cn/', '.cn.invalid/'), valid.replace('.cn/', '.cn:443/'),
      valid.replace('https://', 'https://user@'), valid.replace('pay/', 'pay'), valid.replace('pay/', 'pay/../partner-pay/'),
      valid.replace('/#', '/?next=1#'), valid.replace('_', '%5F'), valid.slice(1), valid.slice(0, -1), valid + 'x',
      valid + '\n', valid + '#', valid + '?', valid.replace('-', '+'), valid.slice(0, -1) + 'A', ['not a string'],
    ]) expect(isDfyTicketURL(malformed)).toBe(false)
  })

  it('cannot become a subscription method, default, OAuth resume or active refund', () => {
    const info = { methods: { [method]: { currency: 'CNY', available: true } } } as unknown as CheckoutInfoResponse
    const choice = defaultChoice(info)
    expect(choice.method).toBe('')
    expect(methodOptions(info, choice, 'subscription', () => 10)).toEqual([])
    expect(isBuiltInWxpayMethod(method)).toBe(false)
    expect(parseWechatResumeRoute({ payment_type: method, wechat_resume_token: 'synthetic' }, [], 0)).toBeNull()
    expect(canApproveRefund({ payment_type: method, status: 'COMPLETED' } as PaymentOrder)).toBe(false)
  })

  it('keeps ticket-bearing replies out of legacy launch, recovery and order links even if mislabelled', () => {
    const storage = { setItem: vi.fn(), removeItem: vi.fn() }
    for (const type of [method, 'wxpay']) {
      const snapshot = {
        paymentType: type, orderId: 1, orderType: 'balance' as const, payUrl: valid, qrCode: '', resumeToken: '',
        amount: 10, payAmount: 10, createdAt: Date.now(), clientSecret: '', countryCode: '', currency: 'CNY',
        paymentEnv: '', intentId: '', paymentMode: 'redirect', outTradeNo: '', expiresAt: '2099-01-01T00:00:00Z',
      }
      writePaymentRecoverySnapshot(storage, snapshot)
      expect(storage.setItem.mock.calls.length).toBe(0)
      expect(readPaymentRecoverySnapshot(JSON.stringify(snapshot)) === null).toBe(true)
      const order = { id: 1, payment_type: type, pay_url: valid, status: 'PENDING', expires_at: snapshot.expiresAt } as PaymentOrder
      expect(paymentDestination(order) === null).toBe(true)
      expect(() => decidePaymentLaunch({ ...order, order_id: 1 }, {
        orderType: 'balance', visibleMethod: type, isMobile: false,
      })).toThrow('Dedicated checkout required')
    }
  })
})
