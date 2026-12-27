import { describe, expect, it } from 'vitest'
import type { CreateOrderResult, MethodLimit } from '@/types/payment'
import {
  buildCreateOrderPayload,
  decidePaymentLaunch,
  getVisibleMethods,
  clearPaymentRecoverySnapshot, markPaymentConfirmation, PAYMENT_RECOVERY_STORAGE_KEY,
  readPaymentRecoverySnapshot, writePaymentRecoverySnapshot,
  type PaymentRecoverySnapshot,
} from '@/components/payment/paymentFlow'

function methodLimit(overrides: Partial<MethodLimit> = {}): MethodLimit {
  return {
    daily_limit: 0,
    daily_used: 0,
    daily_remaining: 0,
    single_min: 0,
    single_max: 0,
    fee_rate: 0,
    available: true,
    ...overrides,
  }
}

function createOrderResult(overrides: Partial<CreateOrderResult> = {}): CreateOrderResult {
  return {
    order_id: 101,
    amount: 88,
    pay_amount: 88,
    fee_rate: 0,
    expires_at: '2099-01-01T00:10:00.000Z',
    ...overrides,
  }
}

describe('getVisibleMethods', () => {
  it('keeps Squarespace as a distinct visible card channel', () => {
    expect(getVisibleMethods({ squarespace: methodLimit({ currency: 'GBP', display_name: 'Card / Squarespace' }) }))
      .toEqual({ squarespace: methodLimit({ currency: 'GBP', display_name: 'Card / Squarespace' }) })
    expect(buildCreateOrderPayload({ amount: 10, paymentType: 'squarespace', orderType: 'balance', isMobile: true, isWechatBrowser: false, quoteToken: 'opaque-quote' }))
      .toMatchObject({ amount: 10, payment_type: 'squarespace', quote_token: 'opaque-quote' })
  })


  it('keeps Stripe subtype fees attached to the Stripe route', () => {
    const subMethods = { card: { fee_rate: 3, fee_rate_min: 3, fee_rate_max: 3 } }
    expect(getVisibleMethods({ stripe: methodLimit({ sub_methods: subMethods }) }).stripe.sub_methods).toEqual(subMethods)
    const base = { amount: 100, orderType: 'balance' as const, isMobile: false, isWechatBrowser: false }
    expect(buildCreateOrderPayload({ ...base, paymentType: 'stripe', paymentSubtype: 'wxpay' })).toMatchObject({
      payment_type: 'stripe', payment_subtype: 'wxpay',
    })
    expect(buildCreateOrderPayload({ ...base, paymentType: 'wxpay', paymentSubtype: 'card' })).not.toHaveProperty('payment_subtype')
  })
  it('normalizes provider aliases and keeps stripe as a top-level method', () => {
    const visible = getVisibleMethods({
      alipay_direct: methodLimit({ single_min: 5 }),
      wxpay: methodLimit({ single_max: 100 }),
      stripe: methodLimit({ fee_rate: 3 }),
      airwallex: methodLimit({ single_min: 10 }),
    })

    expect(visible).toEqual({
      alipay: methodLimit({ single_min: 5 }),
      wxpay: methodLimit({ single_max: 100 }),
      stripe: methodLimit({ fee_rate: 3 }),
      airwallex: methodLimit({ single_min: 10 }),
    })
  })

  it('prefers canonical visible methods over aliases when both exist', () => {
    const visible = getVisibleMethods({
      alipay: methodLimit({ single_min: 2 }),
      alipay_direct: methodLimit({ single_min: 9 }),
      wxpay_direct: methodLimit({ fee_rate: 1.2 }),
    })

    expect(visible.alipay.single_min).toBe(2)
    expect(visible.wxpay.fee_rate).toBe(1.2)
  })

  it('keeps custom EasyPay methods as visible methods', () => {
    const visible = getVisibleMethods({
      ldc: methodLimit({ single_min: 3 }),
      usdt_trc20: methodLimit({ fee_rate: 1 }),
    })

    expect(visible).toEqual({
      ldc: methodLimit({ single_min: 3 }),
      usdt_trc20: methodLimit({ fee_rate: 1 }),
    })
  })
})

describe('decidePaymentLaunch', () => {
  it.each(['COMPLETED', 'EXPIRED', 'CANCELLED', 'FAILED', 'PAID', 'RECHARGING'] as const)('routes a replayed %s order to its actual result without opening payment again', status => {
    const decision = decidePaymentLaunch(createOrderResult({ status, pay_url: 'https://ritelt.squarespace.com/pay-link/' }), { visibleMethod: 'squarespace', orderType: 'balance', isMobile: true })
    expect(decision.kind).toBe('order_result')
  })

  it('requires the locked GBP quote before showing Squarespace checkout instructions', () => {
    const retailQuote = { credited_amount_usd: 10, base_amount_gbp: 8, included_cost_gbp: 0.42, total_amount_gbp: 8.42,
      pay_amount: 8.42, currency: 'GBP', fx: { GBP: 1, USD: 1.25, CNY: 9 }, fx_source: 'manual', fx_asof: '2026-09-29T12:00:00Z',
      issued_at: '2026-09-29T12:00:00Z', expires_at: '2099-01-01T00:00:00Z', checkout_reference: 'RYNEX-topup-42', product_id: '0123456789abcdef01234567', payment_claim_mode: 'reference' as const }
    const result = createOrderResult({ amount: 10, pay_amount: 8.42, currency: 'GBP', pay_url: 'https://ritelt.squarespace.com/pay-link/', retail_quote: retailQuote })
    const context = { visibleMethod: 'squarespace', orderType: 'balance' as const, isMobile: true }
    const decision = decidePaymentLaunch(result, context)
    expect(decision.kind).toBe('checkout_instructions')
    expect(decision.recovery.retailQuote).toEqual(retailQuote)
    expect(readPaymentRecoverySnapshot(JSON.stringify(decision.recovery))?.retailQuote).toEqual(retailQuote)
    expect(decidePaymentLaunch({ ...result, retail_quote: undefined }, context).kind).toBe('unhandled')
    expect(decidePaymentLaunch({ ...result, retail_quote: { ...retailQuote, product_id: undefined } }, context).kind).toBe('unhandled')
    const dedicatedQuote = { ...retailQuote, product_id: undefined, order_scope_mode: 'dedicated_site_service' as const, expected_service_name: 'Pay', purpose: 'balance_topup_only' }
    expect(decidePaymentLaunch({ ...result, retail_quote: dedicatedQuote }, context).kind).toBe('checkout_instructions')
    expect(decidePaymentLaunch({ ...result, retail_quote: { ...dedicatedQuote, purpose: 'other-purpose' } }, context).kind).toBe('unhandled')
    expect(decidePaymentLaunch({ ...result, retail_quote: { ...dedicatedQuote, expected_service_name: 'Unrelated item' } }, context).kind).toBe('unhandled')
    expect(decidePaymentLaunch({ ...result, retail_quote: { ...retailQuote, currency: 'USD' } }, context).kind).toBe('unhandled')
  })


  const mobileAndQr = { pay_url: 'https://pay.example.com/mobile/session', qr_code: 'https://pay.example.com/qr/session' }

  it.each([
    ['uses Stripe popup waiting flow for desktop Alipay client secret',
      { client_secret: 'cs_test', resume_token: 'resume-1' }, { visibleMethod: 'alipay' },
      { kind: 'stripe_popup', paymentState: { paymentType: 'alipay' }, stripeMethod: 'alipay', recovery: { resumeToken: 'resume-1', outTradeNo: '' } }],
    ['uses Stripe route flow for mobile WeChat client secret',
      { client_secret: 'cs_test' }, { visibleMethod: 'wxpay', orderType: 'subscription', isMobile: true },
      { kind: 'stripe_route', stripeMethod: 'wechat_pay', paymentState: { orderType: 'subscription' } }],
    ['routes Airwallex client secrets through the hosted Airwallex page',
      { client_secret: 'awx_cs', intent_id: 'int_awx', currency: 'CNY', country_code: 'CN', payment_env: 'demo', out_trade_no: 'sub2_awx' },
      { visibleMethod: 'airwallex', airwallexRouteUrl: '/payment/airwallex?order_id=101' },
      { kind: 'airwallex_route', paymentState: { payUrl: '/payment/airwallex?order_id=101', intentId: 'int_awx', currency: 'CNY', countryCode: 'CN', paymentEnv: 'demo' } }],
    ['keeps hosted redirect metadata for recovery flows',
      { pay_url: 'https://pay.example.com/session/abc', payment_mode: 'popup', resume_token: 'resume-2', out_trade_no: 'sub2_abc' }, { visibleMethod: 'wxpay' },
      { kind: 'redirect_waiting', paymentState: { payUrl: 'https://pay.example.com/session/abc' }, recovery: { paymentMode: 'popup', outTradeNo: 'sub2_abc', resumeToken: 'resume-2' } }],
    ['prefers redirect on mobile when both pay_url and qr_code are present',
      mobileAndQr, { visibleMethod: 'alipay', isMobile: true },
      { kind: 'redirect_waiting', paymentState: { payUrl: mobileAndQr.pay_url, qrCode: mobileAndQr.qr_code } }],
    ['keeps QR flow on desktop when both pay_url and qr_code are present',
      mobileAndQr, { visibleMethod: 'wxpay' },
      { kind: 'qr_waiting', paymentState: { qrCode: mobileAndQr.qr_code } }],
    ['returns wechat oauth launch when backend requires in-app authorization',
      { result_type: 'oauth_required', payment_type: 'wxpay', oauth: { authorize_url: '/api/v1/auth/oauth/wechat/payment/start?payment_type=wxpay', appid: 'wx123', scope: 'snsapi_base', redirect_url: '/auth/wechat/payment/callback' } },
      { visibleMethod: 'wxpay', isMobile: true },
      { kind: 'wechat_oauth', oauth: { authorize_url: expect.stringContaining('/api/v1/auth/oauth/wechat/payment/start') }, paymentState: { paymentType: 'wxpay' } }],
    ['returns wechat jsapi launch when backend has a jsapi payload ready',
      { result_type: 'jsapi_ready', payment_type: 'wxpay', jsapi: { appId: 'wx123', timeStamp: '1712345678', nonceStr: 'nonce-123', package: 'prepay_id=wx123', signType: 'RSA', paySign: 'signed-payload' } },
      { visibleMethod: 'wxpay', orderType: 'subscription', isMobile: true },
      { kind: 'wechat_jsapi', jsapi: { appId: 'wx123' }, paymentState: { orderType: 'subscription' } }],
    ['forces qr_waiting for mobile alipay when forceQRCode is enabled',
      mobileAndQr, { visibleMethod: 'alipay', isMobile: true, forceQRCode: true },
      { kind: 'qr_waiting', paymentState: { qrCode: mobileAndQr.qr_code } }],
    ['launches the Alipay app for a mobile precreate order',
      { qr_code: 'https://qr.alipay.com/dynamic-order-101', alipay_mobile_precreate_deep_link: true }, { visibleMethod: 'alipay', isMobile: true },
      { kind: 'alipay_deep_link', paymentState: { qrCode: 'https://qr.alipay.com/dynamic-order-101', alipayMobilePrecreateDeepLink: true } }],
    ['keeps the desktop Alipay QR flow when a precreate marker is present',
      { qr_code: 'https://qr.alipay.com/dynamic-order-102', alipay_mobile_precreate_deep_link: true }, { visibleMethod: 'alipay' },
      { kind: 'qr_waiting' }],
    ['does not affect non-alipay methods when forceQRCode is enabled',
      mobileAndQr, { visibleMethod: 'wxpay', isMobile: true, forceQRCode: true },
      { kind: 'redirect_waiting' }],
  ] as const)('%s', (_title, result, context, expected) => {
    const decision = decidePaymentLaunch(createOrderResult(result), { orderType: 'balance', isMobile: false, ...context })
    expect(decision).toMatchObject(expected)
  })

  it('routes Stripe button click to the full Payment Element without a preselected sub-method', () => {
    const decision = decidePaymentLaunch(createOrderResult({
      client_secret: 'cs_test',
    }), {
      visibleMethod: 'stripe',
      orderType: 'balance',
      isMobile: false,
    })

    expect(decision.kind).toBe('stripe_route')
    expect(decision.stripeMethod).toBeUndefined()
  })
})

describe('buildCreateOrderPayload', () => {
  it('normalizes visible method aliases and attaches a canonical result URL', () => {
    expect(buildCreateOrderPayload({
      amount: 88,
      paymentType: 'alipay_direct',
      orderType: 'balance',
      origin: 'https://app.example.com/',
      isMobile: true,
      isWechatBrowser: false,
    })).toEqual({
      amount: 88,
      payment_type: 'alipay',
      order_type: 'balance',
      return_url: 'https://app.example.com/payment/result',
      is_mobile: true,
      payment_source: 'hosted_redirect',
    })
  })

  it('uses WeChat in-app resume source for visible WeChat payments in the WeChat browser', () => {
    expect(buildCreateOrderPayload({
      amount: 128,
      paymentType: 'wxpay',
      orderType: 'subscription',
      planId: 7,
      renewalMode: 'extend',
      origin: 'https://app.example.com',
      isMobile: false,
      isWechatBrowser: true,
    })).toEqual({
      amount: 128,
      payment_type: 'wxpay',
      order_type: 'subscription',
      plan_id: 7,
      renewal_mode: 'extend',
      return_url: 'https://app.example.com/payment/result',
      is_mobile: false,
      payment_source: 'wechat_in_app_resume',
    })
  })

  it('includes the default restart choice for subscription orders', () => {
    expect(buildCreateOrderPayload({
      amount: 128,
      paymentType: 'alipay',
      orderType: 'subscription',
      planId: 7,
      renewalMode: 'restart',
      origin: 'https://app.example.com',
      isMobile: false,
      isWechatBrowser: false,
    })).toMatchObject({
      order_type: 'subscription',
      plan_id: 7,
      renewal_mode: 'restart',
    })
  })

  it.each([
    ['alipay', false, false],
    ['alipay', true, true],
    ['wxpay', false, true],
  ])('with forceQRCode, %s (mobile precreate %s) sends is_mobile: %s', (paymentType, mobilePrecreateDeepLink, isMobile) => {
    expect(buildCreateOrderPayload({
      amount: 50,
      paymentType,
      orderType: 'balance',
      origin: 'https://app.example.com',
      isMobile: true,
      isWechatBrowser: false,
      forceQRCode: true,
      mobilePrecreateDeepLink,
    })).toMatchObject({
      is_mobile: isMobile,
    })
  })
})

describe('readPaymentRecoverySnapshot', () => {
  const now = Date.UTC(2099, 0, 1, 0, 1, 0)
  // Shaped like a snapshot written before outTradeNo and the Airwallex fields existed.
  const legacySnapshot = {
    orderId: 33,
    amount: 18,
    qrCode: '',
    expiresAt: '2099-01-01T00:10:00.000Z',
    paymentType: 'alipay',
    payUrl: 'https://pay.example.com/session/33',
    clientSecret: '',
    payAmount: 18,
    orderType: 'balance' as const,
    paymentMode: 'popup',
    resumeToken: 'resume-33',
    createdAt: Date.UTC(2099, 0, 1, 0, 0, 0),
  }
  const snapshot: PaymentRecoverySnapshot = {
    ...legacySnapshot,
    outTradeNo: 'sub2_33',
    intentId: '',
    currency: '',
    countryCode: '',
    paymentEnv: '',
  }
  const read = (value: object, resumeToken = 'resume-33', at = now) =>
    readPaymentRecoverySnapshot(JSON.stringify(value), { now: at, resumeToken })

  it('restores an unexpired snapshot when the resume token matches', () => {
    expect(read(snapshot)?.orderId).toBe(33)
  })

  it('keeps only order lookup data while confirming a payment, even after expiry', () => {
    const stored = { ...snapshot, expiresAt: '2000-01-01T00:00:00Z', confirmation: 'checking',
      clientSecret: 'synthetic', intentId: 'synthetic', qrCode: 'synthetic' }
    expect(read(stored)).toMatchObject({
      orderId: 33, confirmation: 'checking', payUrl: '', qrCode: '', intentId: '', clientSecret: '',
    })
    expect(read(stored, 'other-token')).toBeNull()
  })

  it('protects a newer checkout and never downgrades payment evidence from another tab', () => {
    const saved = () => localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)
    writePaymentRecoverySnapshot(localStorage, { ...snapshot, qrCode: 'test-qr', clientSecret: 'test-secret', intentId: 'test-id' })
    markPaymentConfirmation(localStorage, 33, 'paid')
    markPaymentConfirmation(localStorage, 33, 'checking')
    expect(JSON.parse(saved()!)).toMatchObject({ confirmation: 'paid', payUrl: '', qrCode: '', intentId: '', clientSecret: '' })
    writePaymentRecoverySnapshot(localStorage, { ...snapshot, orderId: 34, outTradeNo: 'sub2_34' })
    markPaymentConfirmation(localStorage, 33, 'checking')
    clearPaymentRecoverySnapshot(localStorage, { id: 33 })
    expect(readPaymentRecoverySnapshot(saved())).toMatchObject({ orderId: 34, payUrl: snapshot.payUrl })
    clearPaymentRecoverySnapshot(localStorage, { out_trade_no: 'sub2_34' })
    expect(saved()).toBeNull()
  })

  it('drops expired or mismatched recovery snapshots', () => {
    const expired = { ...snapshot, expiresAt: '2024-01-01T00:10:00.000Z', createdAt: Date.UTC(2024, 0, 1, 0, 0, 0) }
    expect(read(expired, 'resume-33', Date.UTC(2024, 0, 1, 0, 20, 0))).toBeNull()
    expect(read(snapshot, 'other-token')).toBeNull()
  })

  it('keeps backward compatibility with snapshots written before outTradeNo existed', () => {
    const restored = read(legacySnapshot)

    expect(restored?.orderId).toBe(33)
    expect(restored?.outTradeNo).toBe('')
  })

  it('keeps backward compatibility with snapshots written before Airwallex fields existed', () => {
    const restored = read({ ...legacySnapshot, paymentType: 'airwallex', clientSecret: 'awx_cs', outTradeNo: 'sub2_33', paymentMode: '' })

    expect(restored?.orderId).toBe(33)
    expect(restored?.intentId).toBe('')
    expect(restored?.currency).toBe('')
    expect(restored?.countryCode).toBe('')
    expect(restored?.paymentEnv).toBe('')
  })
})
