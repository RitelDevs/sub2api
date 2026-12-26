import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { mountDialog, providerFactory } from './paymentProviderDialogHarness'
import type { ProviderInstance } from '@/types/payment'

const messages: Record<string, string> = {
  'admin.settings.payment.customMethodDisplayNamePlaceholder': '信用卡',
  'admin.settings.payment.paymentGuideTrigger': 'View payment guide',
  'admin.settings.payment.alipayGuideSummary': 'Desktop prefers QR precreate and falls back to cashier; mobile prefers WAP checkout.',
  'admin.settings.payment.wxpayGuideSummary': 'Desktop prefers Native QR; mobile routes to JSAPI or H5 based on browser context.',
  'admin.settings.payment.airwallexGuideSummary': 'Use Payment Acceptance read/write only.',
  'squarespaceProvider.guideSummary': 'Use the hosted Pay Link and verify the receipt email.',
  'squarespaceProvider.guideReferenceSummary': 'Enter the top-up reference in the required configured Pay Link field.',
  'squarespaceProvider.field_referenceFieldLabel': 'Top-up reference field',
}

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => messages[key] ?? key }),
}))

vi.mock('@/stores', () => ({ useAppStore: () => ({ showError: vi.fn() }) }))
enableAutoUnmount(afterEach)

describe('PaymentProviderDialog fees', () => {
  function openFeeDialog(overrides: Partial<ProviderInstance> = {}) {
    const provider = providerFactory({
      provider_key: 'bepusdt', name: 'Crypto', config: { mode: 'embedded' },
      supported_types: ['usdt.bep20', 'usdt.trc20'], ...overrides,
    })
    return mountDialog({ editing: provider, globalFeeRate: 2.5 })
  }

  it.each(['gelv', 'squarespace'])('keeps signed-quote fees separate for %s', async (providerKey) => {
    const { wrapper } = openFeeDialog({ provider_key: providerKey, config: {}, supported_types: [providerKey] })
    await nextTick()
    expect(wrapper.find('[data-testid="provider-fee-settings"]').exists()).toBe(false)
    if (providerKey === 'gelv') {
      expect(wrapper.find('[data-config-field="alipayFeeRateBps"]').exists()).toBe(true)
    }
  })

  it.each([undefined, null, 0, 1.25, 100])('round-trips default fee %s without confusing zero and inheritance', async (rate) => {
    const { wrapper } = openFeeDialog({ fee_rate: rate })
    await nextTick()
    expect((wrapper.get('[data-testid="provider-fee-mode"]').element as HTMLSelectElement).value).toBe(rate == null ? 'inherit' : 'custom')
    await wrapper.get('#provider-form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ fee_rate: rate ?? null, method_fee_rates: {} })
  })

  it('saves distinct method fees, including free payments, and explicitly clears inheritance overrides', async () => {
    const { wrapper } = openFeeDialog({ fee_rate: 2, method_fee_rates: { 'usdt.bep20': 0, 'usdt.trc20': 1.2 } })
    await nextTick()
    expect((wrapper.get('[data-testid="method-fee-rate-usdt.bep20"]').element as HTMLInputElement).value).toBe('0')
    await wrapper.get('[data-testid="method-fee-rate-usdt.trc20"]').setValue('3.45')
    await wrapper.get('#provider-form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ fee_rate: 2, method_fee_rates: { 'usdt.bep20': 0, 'usdt.trc20': 3.45 } })
    await wrapper.get('[data-testid="provider-fee-mode"]').setValue('inherit')
    await wrapper.get('[data-testid="method-fee-mode-usdt.bep20"]').setValue('inherit')
    await wrapper.get('[data-testid="method-fee-mode-usdt.trc20"]').setValue('inherit')
    await wrapper.get('#provider-form').trigger('submit')
    expect(wrapper.emitted('save')?.[1]?.[0]).toMatchObject({ fee_rate: null, method_fee_rates: {} })
  })

  it.each(['', '-1', '100.01', '1.234'])('rejects invalid default and method fee %s', async (value) => {
    const { wrapper } = openFeeDialog()
    await nextTick()
    await wrapper.get('[data-testid="provider-fee-mode"]').setValue('custom')
    await wrapper.get('[data-testid="provider-fee-rate"]').setValue(value)
    await wrapper.get('#provider-form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.get('[role="alert"]').text()).toBe('admin.settings.payment.feeValidation')
    await wrapper.get('[data-testid="provider-fee-mode"]').setValue('inherit')
    await wrapper.get('[data-testid="method-fee-mode-usdt.bep20"]').setValue('custom')
    await wrapper.get('[data-testid="method-fee-rate-usdt.bep20"]').setValue(value)
    await wrapper.get('#provider-form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
  })

  it('clears fee drafts when opening another provider or creating a new one', async () => {
    const { wrapper, reset } = openFeeDialog({ fee_rate: 5, method_fee_rates: { 'usdt.bep20': 4 } })
    await nextTick()
    reset('bepusdt')
    await nextTick()
    expect((wrapper.get('[data-testid="provider-fee-mode"]').element as HTMLSelectElement).value).toBe('inherit')
    expect(wrapper.find('[data-testid="method-fee-rate-usdt.bep20"]').exists()).toBe(false)
  })

  it('preserves disabled method fees through editing and restores them on re-enablement', async () => {
    const { wrapper } = openFeeDialog({ fee_rate: 2, method_fee_rates: { 'usdt.trc20': 1.25 } })
    await nextTick()
    await wrapper.get('input[type=checkbox][value="usdt.trc20"]').setValue(false)
    await wrapper.get('[data-testid="provider-fee-rate"]').setValue('3')
    await wrapper.get('#provider-form').trigger('submit')
    const first = wrapper.emitted('save')?.[0]?.[0] as Partial<ProviderInstance>
    expect(first.supported_types).toEqual(['usdt.bep20'])
    expect(first.method_fee_rates).toEqual({ 'usdt.trc20': 1.25 })

    const { wrapper: reopened } = openFeeDialog(first)
    await nextTick()
    expect(reopened.find('[data-testid="method-fee-rate-usdt.trc20"]').exists()).toBe(false)
    await reopened.get('input[name=name]').setValue('Renamed provider')
    await reopened.get('#provider-form').trigger('submit')
    expect(reopened.emitted('save')?.[0]?.[0]).toMatchObject({ method_fee_rates: { 'usdt.trc20': 1.25 } })
    await reopened.get('input[type=checkbox][value="usdt.trc20"]').setValue(true)
    expect((reopened.get('[data-testid="method-fee-rate-usdt.trc20"]').element as HTMLInputElement).value).toBe('1.25')
    await reopened.get('#provider-form').trigger('submit')
    expect(reopened.emitted('save')?.[1]?.[0]).toMatchObject({ supported_types: ['usdt.bep20', 'usdt.trc20'], method_fee_rates: { 'usdt.trc20': 1.25 } })
  })

  it('clears the override when its custom EasyPay method is deleted', async () => {
    const { wrapper } = openFeeDialog({ provider_key: 'easypay', supported_types: ['alipay', 'ldc'],
      config: { pid: 'test', apiBase: 'https://pay.example.com', customMethods: JSON.stringify([{ type: 'ldc', upstreamType: 'ldc', displayName: 'LDC Pay' }]) },
      method_fee_rates: { alipay: 0, ldc: 1.25 },
    })
    await nextTick()
    await wrapper.findAll('button').find(button => button.text() === 'common.delete')!.trigger('click')
    await wrapper.get('#provider-form').trigger('submit')
    const payload = wrapper.emitted('save')![0][0] as ProviderInstance
    expect(payload.supported_types).toEqual(['alipay'])
    expect(payload.method_fee_rates).toEqual({ alipay: 0 })
    expect(payload.config.customMethods).toBe('')
  })

  it.each([
    ['stripe', ['card', 'link', 'alipay', 'wxpay']],
    ['airwallex', ['airwallex']],
    ['easypay', ['alipay', 'ldc']],
  ])('shows each configured %s method separately from shared limits', async (providerKey, types) => {
    const { wrapper } = openFeeDialog({
      provider_key: providerKey, supported_types: types,
      config: providerKey === 'easypay' ? { customMethods: JSON.stringify([{ type: 'ldc', upstreamType: 'ldc', displayName: 'LDC Pay' }]) } : {},
    })
    await nextTick()
    const selectors = wrapper.findAll('[data-testid^="method-fee-mode-"]')
    expect(selectors.map(selector => selector.attributes('data-testid'))).toEqual(types.map(type => `method-fee-mode-${type}`))
    expect(wrapper.find('[data-testid="method-fee-mode-stripe"]').exists()).toBe(false)
  })

  it.each([
    ['alipay', ['alipay_direct', 'alipay']],
    ['wxpay', ['wxpay_direct']],
    ['alipay', []],
    ['wxpay', []],
  ])('normalizes legacy %s method aliases and empty official configurations', async (providerKey, types) => {
    const { wrapper } = openFeeDialog({ provider_key: providerKey, supported_types: types })
    await nextTick()
    expect(wrapper.findAll('[data-testid^="method-fee-mode-"]').map(selector => selector.attributes('data-testid'))).toEqual([`method-fee-mode-${providerKey}`])
  })
})

describe('PaymentProviderDialog Qufu', () => {
  const merchant = { apiBase: 'https://pay.example.test/pay/gateway', mchId: 'example-merchant' }
  const qufu = providerFactory({ provider_key: 'qufu', name: 'Wanfubao', supported_types: ['alipay', 'wxpay'] })

  it('creates a merchant with a masked key, QR channels and generated callbacks', async () => {
    const { wrapper } = mountDialog()
    await nextTick()
    await wrapper.get('[aria-label="admin.settings.payment.refundEnabled"]').trigger('click')
    await wrapper.get('select[name=provider_key]').setValue('qufu')
    await wrapper.get('input[name=name]').setValue(qufu.name)
    const gateway = wrapper.get('[data-testid="provider-config-apiBase"]')
    expect(gateway.element).toMatchObject({ value: '', placeholder: 'https://gateway.example.com/pay/gateway' })
    await gateway.setValue(merchant.apiBase)
    await wrapper.get('[data-testid="provider-config-mchId"]').setValue(merchant.mchId)
    const secret = wrapper.get('[data-testid="provider-config-merchantKey"]')
    expect(secret.attributes('type')).toBe('password')
    expect(secret.attributes('aria-required')).toBe('true')
    await secret.setValue('fixture-signing-key')
    expect(wrapper.find('[aria-label="admin.settings.payment.refundEnabled"]').exists()).toBe(false)
    const site = wrapper.get('[data-testid="wanfubao-website"]')
    expect(site.attributes('href')).toBe('https://www.5fbao.com/')
    expect(site.attributes('rel')).toContain('noreferrer')
    expect(wrapper.get('[data-testid="qufu-split-hint"]').text()).toContain('admin.settings.payment.qufuHint')
    expect(wrapper.text()).toContain('admin.settings.payment.qufuAlipayChannelHint')
    expect(wrapper.text()).toContain('admin.settings.payment.qufuWxpayChannelHint')
    expect(wrapper.get('input[name=returnUrl]').element.closest('label')?.textContent).toContain('common.optional')
    await wrapper.get('#provider-form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({
      provider_key: 'qufu', supported_types: ['alipay', 'wxpay'], refund_enabled: false, allow_user_refund: false,
      config: {
        ...merchant, merchantKey: 'fixture-signing-key', alipayChannel: '10', wxpayChannel: '11', ipv6Compatibility: 'native',
        notifyUrl: `${location.origin}/api/v1/payment/webhook/5fbao`, returnUrl: `${location.origin}/payment/result`,
      },
    })
  })

  it('keeps the legacy callback, H5 channels and stored key while clearing stale refund flags', async () => {
    const config = {
      ...merchant, notifyUrl: 'https://merchant.example.test/store/api/v1/payment/webhook/qufu',
      alipayChannel: '20', wxpayChannel: '21',
    }
    const { wrapper, reset } = mountDialog({ editing: { ...qufu, config, refund_enabled: true, allow_user_refund: true } })
    await nextTick()
    expect(wrapper.get('[data-testid="provider-config-merchantKey"]').element).toHaveProperty('value', '')
    expect(wrapper.find('[aria-label="admin.settings.payment.refundEnabled"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="admin.settings.payment.allowUserRefund"]').exists()).toBe(false)
    await wrapper.get('#provider-form').trigger('submit')
    const saved = wrapper.emitted('save')?.[0]?.[0] as ProviderInstance
    expect(saved).toMatchObject({ config, refund_enabled: false, allow_user_refund: false })
    expect(saved.config).not.toHaveProperty('merchantKey')
    reset('qufu')
    await nextTick()
    expect(wrapper.get('input[name=notifyUrl]').element).toHaveProperty('value', '')
    expect(wrapper.text()).toContain('/api/v1/payment/webhook/5fbao')
  })

  it.each([undefined, 'native', 'pseudo_ipv4'])('loads and explicitly changes IPv6 compatibility from %s', async stored => {
    const config: Record<string, string> = { ...merchant }
    if (stored) config.ipv6Compatibility = stored
    const { wrapper } = mountDialog({ editing: { ...qufu, config } })
    await nextTick()
    const selector = wrapper.get('[data-testid="provider-config-ipv6Compatibility"]')
    expect(selector.element).toHaveProperty('value', stored ?? 'native')
    await wrapper.get('#provider-form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ config: { ipv6Compatibility: stored ?? 'native' } })
    const next = stored === 'pseudo_ipv4' ? 'native' : 'pseudo_ipv4'
    await selector.setValue(next)
    await wrapper.get('#provider-form').trigger('submit')
    const changed = wrapper.emitted('save')?.[1]?.[0] as ProviderInstance
    expect(changed.config.ipv6Compatibility).toBe(next)
    expect(changed.config).not.toHaveProperty('merchantKey')
  })
})

describe('PaymentProviderDialog callback URLs', () => {
  it('defaults to built-in collection and saves without gateway credentials', async () => {
    const { wrapper } = mountDialog({ defaultKey: 'bepusdt' })
    await nextTick()
    expect((wrapper.get('[data-testid="bepusdt-mode"]').element as HTMLSelectElement).value).toBe('embedded')
    expect(wrapper.text()).not.toContain('API Token')
    await wrapper.get('input[name=name]').setValue('Built-in Crypto')
    await wrapper.get('#provider-form').trigger('submit')
    const payload = wrapper.emitted('save')?.[0]?.[0] as { config: Record<string, string>; supported_types: string[] }
    expect(payload.config.mode).toBe('embedded')
    expect(payload.config.currency).toBe('CNY')
    expect(payload.supported_types).toEqual(['usdt.bep20'])
    expect(payload.config).not.toHaveProperty('apiToken')
    expect(payload.config).not.toHaveProperty('apiBase')
  })

  it('preserves external mode when editing legacy BEpusdt providers', async () => {
    const provider = providerFactory({ provider_key: 'bepusdt', config: { apiBase: 'https://gateway.example', currency: 'CNY' } })
    const { wrapper } = mountDialog({ editing: provider })
    await nextTick()
    expect((wrapper.get('[data-testid="bepusdt-mode"]').element as HTMLSelectElement).value).toBe('external')
    expect(wrapper.text()).toContain('API Token')
  })

  it('saves a BEpusdt instance with selected networks and generated callback URLs', async () => {
    const { wrapper } = mountDialog({ defaultKey: 'bepusdt' })
    await nextTick()
    await wrapper.get('[data-testid="bepusdt-mode"]').setValue('external')
    expect(wrapper.text()).toContain('USDT (TRC20)')
    expect(wrapper.text()).toContain('USDT (BEP20)')
    expect(wrapper.text()).toContain('USDC (Base)')
    await wrapper.get('input[name=name]').setValue('Crypto')
    await wrapper.get('[data-config-field="apiBase"] input').setValue('https://gateway.example')
    await wrapper.get('[data-config-field="apiToken"] input').setValue('test-token')
    await wrapper.get('input[type=checkbox][value="usdt.trc20"]').setValue(true)
    await wrapper.get('#provider-form').trigger('submit')
    const payload = wrapper.emitted('save')?.[0]?.[0] as Record<string, unknown>
    expect(payload.provider_key).toBe('bepusdt')
    expect(payload.supported_types).toEqual(['usdt.bep20', 'usdt.trc20'])
    expect(payload.refund_enabled).toBe(false)
    expect(payload.config).toMatchObject({ apiBase: 'https://gateway.example', apiToken: 'test-token', currency: 'CNY' })
    expect((payload.config as Record<string, string>).notifyUrl).toContain('/api/v1/payment/webhook/bepusdt')
    expect((payload.config as Record<string, string>).returnUrl).toContain('/payment/result')
  })

  it.each([
    ['https://notify.example.com/', 'https://return.example.com///', 'https://notify.example.com', 'https://return.example.com'],
    [' https://notify.example.com/sub/ ', ' https://return.example.com/site/ ', 'https://notify.example.com/sub', 'https://return.example.com/site'],
    ['https://notify.example.com', 'https://return.example.com', 'https://notify.example.com', 'https://return.example.com'],
    ['', '', window.location.origin, window.location.origin],
  ])('joins callback paths to %s and %s', async (notify, returnUrl, expectedNotify, expectedReturn) => {
    const provider = providerFactory({
      provider_key: 'easypay', name: 'EasyPay',
      config: { pid: 'pid-1', apiBase: 'https://pay.example.com' },
      supported_types: ['alipay'], payment_mode: 'qrcode',
    })
    const { wrapper } = mountDialog({ editing: provider })
    await nextTick()
    await wrapper.get('input[name="notifyUrl"]').setValue(notify)
    await wrapper.get('input[name="returnUrl"]').setValue(returnUrl)
    await wrapper.find('form').trigger('submit')
    const payload = wrapper.emitted('save')?.[0]?.[0] as { config: Record<string, string> }
    expect(payload.config.notifyUrl).toBe(expectedNotify + '/api/v1/payment/webhook/easypay')
    expect(payload.config.returnUrl).toBe(expectedReturn + '/payment/result')
  })
})

describe('PaymentProviderDialog EasyPay refund protocol', () => {
  it.each([undefined, '1', '0'])('loads and saves the refund success code %s', async (storedCode) => {
    const provider = providerFactory({
      provider_key: 'easypay', name: 'EasyPay', supported_types: ['alipay'],
      config: {
        pid: 'pid-1', apiBase: 'https://pay.example.com',
        ...(storedCode === undefined ? {} : { refundSuccessCode: storedCode }),
      },
    })
    const { wrapper } = mountDialog({ editing: provider })
    await nextTick()

    const selector = wrapper.get('[data-config-field="refundSuccessCode"] select')
    expect(selector.findAll('option').map(option => option.attributes('value'))).toEqual(['1', '0'])
    expect(selector.element).toHaveProperty('value', storedCode ?? '1')
    const selectedCode = storedCode === '0' ? '1' : '0'
    await selector.setValue(selectedCode)
    await wrapper.find('form').trigger('submit')

    const payload = wrapper.emitted('save')?.[0]?.[0] as { config: Record<string, string> }
    expect(payload.config.refundSuccessCode).toBe(selectedCode)
  })
})

describe('PaymentProviderDialog payment guide', () => {
  it.each([
    ['alipay', 'admin.settings.payment.alipayGuideSummary'],
    ['wxpay', 'admin.settings.payment.wxpayGuideSummary'],
    ['airwallex', 'admin.settings.payment.airwallexGuideSummary'],
    ['squarespace', 'squarespaceProvider.guideSummary'],
  ])('shows the payment guide summary for %s', async (providerKey, summaryKey) => {
    const { wrapper } = mountDialog({ defaultKey: providerKey })
    await nextTick()

    expect(wrapper.text()).toContain(messages[summaryKey])
    expect(wrapper.find('button[title="View payment guide"]').exists()).toBe(true)
  })

  it('emits an empty Airwallex accountId when the admin clears it, defaulting a missing currency to CNY', async () => {
    const provider = providerFactory({
      config: {
        clientId: 'cid_123',
        apiBase: 'https://api.airwallex.com/api/v1',
        countryCode: 'CN',
        accountId: 'acct_123',
      },
    })
    const { wrapper } = mountDialog({ editing: provider })
    await nextTick()

    const accountIdInput = wrapper.get('[data-config-field="accountId"] input')
    expect(accountIdInput.element).toHaveProperty('value', 'acct_123')

    await accountIdInput.setValue('')
    await wrapper.find('form').trigger('submit.prevent')

    const payload = wrapper.emitted('save')?.[0]?.[0] as { config: Record<string, string> }
    expect(payload.config.accountId).toBe('')
    expect(payload.config.currency).toBe('CNY')
  })
})

describe('PaymentProviderDialog EasyPay mappings', () => {
  async function submitMapping(type: string, upstreamType: string, displayName: string) {
    const provider = providerFactory({
      provider_key: 'easypay',
      name: 'EasyPay',
      config: {
        pid: 'pid-1',
        apiBase: 'https://pay.example.com',
        notifyUrl: 'https://example.com/api/v1/payment/webhook/easypay',
        returnUrl: 'https://example.com/payment/result',
      },
      supported_types: ['alipay', 'wxpay'],
      payment_mode: 'qrcode',
    })
    const { wrapper } = mountDialog({ editing: provider })
    await nextTick()
    await wrapper.find('button.btn-sm').trigger('click')

    const row = wrapper.get('[data-custom-method]')
    const local = row.get('input[name=type]')
    const upstream = row.get('input[name=upstreamType]')
    const display = row.get('input[name=displayName]')
    expect(local.attributes('placeholder')).toBe('credit_card')
    expect(upstream.attributes('placeholder')).toBe('credit_card')
    expect(display.attributes('placeholder')).toBe('信用卡')
    await local.setValue(type)
    await upstream.setValue(upstreamType)
    await display.setValue(displayName)
    await wrapper.get('form').trigger('submit')
    return wrapper
  }

  it.each(['epay', 'usdt.trc20'])('serializes EasyPay upstream type %s and adds the local type to supported_types', async (upstreamType) => {
    const wrapper = await submitMapping('ldc', upstreamType, 'LDC')
    const payload = wrapper.emitted('save')?.[0]?.[0] as {
      config: Record<string, string>
      supported_types: string[]
    }
    expect(JSON.parse(payload.config.customMethods)).toEqual([{ type: 'ldc', upstreamType, displayName: 'LDC' }])
    expect(payload.supported_types).toEqual(['alipay', 'wxpay', 'ldc'])
  })

  it.each([
    ['alipay_hk', 'hkpay'],
    [' WXPAY ', 'wechat'],
    ['WXPay_custom', 'custom'],
    ['usdt.trc20', 'usdt.trc20'],
    ['usdt_trc20', 'usdt/trc20'],
  ])('rejects invalid EasyPay mapping %s to %s', async (type, upstreamType) => {
    const wrapper = await submitMapping(type, upstreamType, 'Custom payment')
    expect(wrapper.emitted('save')).toBeUndefined()
  })
})

describe('PaymentProviderDialog Squarespace', () => {
  it('saves GBP public metadata without refund flags, OAuth credentials, or callbacks', async () => {
    const provider = providerFactory({
      provider_key: 'squarespace',
      name: 'Card / Squarespace',
      supported_types: ['squarespace'],
      refund_enabled: true,
      allow_user_refund: true,
      config: {
        websiteId: 'site_123',
        productId: ' 0123456789ABCDEF01234567 ',
        payLinkUrl: 'https://merchant.squarespace.com/pay-link/123',
        currency: 'CNY',
        referenceFieldLabel: 'RynexAI top-up reference',
        accessToken: 'must-not-submit',
        notifyUrl: 'https://site.example/api/v1/payment/webhook/squarespace',
      },
    })
    const { wrapper } = mountDialog({ editing: provider })
    await nextTick()
    expect(wrapper.text()).not.toContain('admin.settings.payment.refundEnabled')
    expect(wrapper.text()).not.toContain('admin.settings.payment.allowUserRefund')
    expect(wrapper.findAll('textarea')).toHaveLength(0)
    expect(wrapper.text()).not.toContain(messages['squarespaceProvider.field_referenceFieldLabel'])
    expect(wrapper.text()).toContain(messages['squarespaceProvider.guideSummary'])
    expect(wrapper.text()).not.toContain('/api/v1/payment/webhook/squarespace')
    await wrapper.find('form').trigger('submit.prevent')

    const payload = wrapper.emitted('save')?.[0]?.[0] as {
      provider_key: string
      config: Record<string, string>
      supported_types: string[]
      refund_enabled: boolean
      allow_user_refund: boolean
      payment_mode: string
    }
    expect(payload.provider_key).toBe('squarespace')
    expect(payload.supported_types).toEqual(['squarespace'])
    expect(payload.refund_enabled).toBe(false)
    expect(payload.allow_user_refund).toBe(false)
    expect(payload.payment_mode).toBe('')
    expect(payload.config).toEqual({
      websiteId: 'site_123',
      productId: '0123456789abcdef01234567',
      orderScopeMode: 'fixed_product',
      paymentPurpose: '',
      expectedServiceName: '',
      payLinkUrl: 'https://merchant.squarespace.com/pay-link/123',
      currency: 'GBP',
      paymentClaimMode: 'receipt_otp',
    })
  })

  it('creates an explicit dedicated-site service scope without a product ID or public approval flag', async () => {
    const { wrapper } = mountDialog({ defaultKey: 'squarespace' })
    await nextTick()
    await wrapper.find('form input[type="text"]').setValue('Card / Squarespace')
    await wrapper.get('[data-config-field="websiteId"] input').setValue('site_123')
    await wrapper.get('[data-config-field="payLinkUrl"] input').setValue('https://merchant.squarespace.com/pay-link/')
    expect(wrapper.find('[data-config-field="productId"]').exists()).toBe(false)
    expect(wrapper.find('[data-config-field="paymentPurpose"]').exists()).toBe(true)
    expect(wrapper.find('[data-config-field="expectedServiceName"]').exists()).toBe(true)
    await wrapper.find('form').trigger('submit.prevent')
    const payload = wrapper.emitted('save')?.[0]?.[0] as { config: Record<string, string> }
    expect(payload.config).toMatchObject({
      orderScopeMode: 'dedicated_site_service',
      paymentPurpose: 'balance_topup_only',
      expectedServiceName: 'Pay',
      productId: '',
      paymentClaimMode: 'receipt_otp',
      currency: 'GBP',
    })
    expect(payload.config).not.toHaveProperty('productionApproved')
  })

  it('requires an explicit scope change to move a legacy fixed product into dedicated-site service mode', async () => {
    const provider = providerFactory({
      provider_key: 'squarespace',
      config: {
        websiteId: 'site_123',
        productId: '0123456789abcdef01234567',
        payLinkUrl: 'https://merchant.squarespace.com/pay-link/',
        currency: 'GBP',
        productionApproved: 'false',
      },
    })
    const { wrapper } = mountDialog({ editing: provider })
    await nextTick()
    expect(wrapper.find('[data-config-field="productId"]').exists()).toBe(true)
    expect(wrapper.find('[data-config-field="paymentPurpose"]').exists()).toBe(false)
    const selector = wrapper.get('[data-config-field="orderScopeMode"] select')
    expect(selector.element).toHaveProperty('value', 'fixed_product')
    await selector.setValue('dedicated_site_service')
    expect(wrapper.find('[data-config-field="productId"]').exists()).toBe(false)
    expect(wrapper.find('[data-config-field="paymentPurpose"]').exists()).toBe(true)
    await wrapper.find('form').trigger('submit.prevent')
    const payload = wrapper.emitted('save')?.[0]?.[0] as { config: Record<string, string> }
    expect(payload.config.orderScopeMode).toBe('dedicated_site_service')
    expect(payload.config.productId).toBe('')
    expect(payload.config.paymentPurpose).toBe('balance_topup_only')
    expect(payload.config.expectedServiceName).toBe('Pay')
    expect(payload.config).not.toHaveProperty('productionApproved')
  })

  it('retains the future reference mode and its exact form field when explicitly configured', async () => {
    const provider = providerFactory({
      provider_key: 'squarespace',
      supported_types: ['squarespace'],
      config: {
        websiteId: 'site_123',
        productId: '0123456789abcdef01234567',
        payLinkUrl: 'https://merchant.squarespace.com/pay-link/',
        currency: 'GBP',
        paymentClaimMode: 'reference',
        referenceFieldLabel: 'Configured top-up reference',
      },
    })
    const { wrapper } = mountDialog({ editing: provider })
    await nextTick()
    expect(wrapper.text()).toContain(messages['squarespaceProvider.field_referenceFieldLabel'])
    expect(wrapper.text()).toContain(messages['squarespaceProvider.guideReferenceSummary'])
    expect(wrapper.text()).not.toContain(messages['squarespaceProvider.guideSummary'])
    await wrapper.find('form').trigger('submit.prevent')
    const payload = wrapper.emitted('save')?.[0]?.[0] as { config: Record<string, string> }
    expect(payload.config.paymentClaimMode).toBe('reference')
    expect(payload.config.referenceFieldLabel).toBe('Configured top-up reference')
  })

  it.each([
    { productId: '', orderScopeMode: 'whole_store' },
    { productId: '', orderScopeMode: 'dedicated_site_service', paymentPurpose: 'general_goods', expectedServiceName: 'Pay' },
    { productId: '', orderScopeMode: 'dedicated_site_service', paymentPurpose: 'balance_topup_only', expectedServiceName: 'Other service' },
    { productId: '', paymentClaimMode: 'receipt_otp' },
    { productId: 'another-product', paymentClaimMode: 'receipt_otp' },
    { productId: '0123456789abcdef0123456', paymentClaimMode: 'receipt_otp' },
    { payLinkUrl: 'https://evil.example/pay-link/123', referenceFieldLabel: 'RynexAI top-up reference' },
  ])('blocks an unsupported scope, product ID or Pay Link before saving %j', async overrides => {
    const provider = providerFactory({
      provider_key: 'squarespace',
      config: {
        websiteId: 'site_123',
        productId: '0123456789abcdef01234567',
        payLinkUrl: 'https://merchant.squarespace.com/pay-link/',
        currency: 'GBP',
        ...overrides,
      },
    })
    const { wrapper } = mountDialog({ editing: provider })
    await nextTick()
    await wrapper.find('form').trigger('submit.prevent')
    expect(wrapper.emitted('save')).toBeUndefined()
  })
})
