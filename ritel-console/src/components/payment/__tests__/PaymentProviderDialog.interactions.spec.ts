import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { mountDialog, providerFactory } from './paymentProviderDialogHarness'
import type { ProviderInstance } from '@/types/payment'

const showError = vi.hoisted(() => vi.fn())
vi.mock('@/stores', () => ({ useAppStore: () => ({ showError }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({
  t: (key: string, params?: Record<string, string>) => params?.field ? `${key} ${params.field}` : key,
}) }))
enableAutoUnmount(afterEach)
afterEach(() => { showError.mockClear() })

const easyPay = providerFactory({
  provider_key: 'easypay', name: 'Test', supported_types: ['alipay', 'wxpay'],
  config: { pid: 'fixture', apiBase: 'https://pay.example', notifyUrl: 'https://notify.example/prefix/api/v1/payment/webhook/easypay' },
})

describe('PaymentProviderDialog lifecycle', () => {
  it('DFY checkout is disabled by default, fixes CNY redirect and omits an unchanged secret', async () => {
    const type = 'dfy_checkout'
    const { wrapper, loadProvider } = mountDialog()
    await nextTick()
    await wrapper.get('select[name="provider_key"]').setValue(type)
    await wrapper.get('input[name="name"]').setValue('Test')
    const field = '[data-config-field="partnerSecret"] input'
    expect(wrapper.get(field).attributes('type')).toBe('password')
    expect(wrapper.get('[aria-label="common.enabled"]').attributes('aria-checked')).toBe('false')
    expect(wrapper.find('[aria-label="admin.settings.payment.refundEnabled"]').exists()).toBe(false)
    await wrapper.get(field).setValue('short')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.emitted('save')).toBeUndefined()
    const key = 'synthetic'.repeat(6)
    await wrapper.get(field).setValue(key)
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0][0]).toMatchObject({
      provider_key: type, enabled: false, supported_types: [type], payment_mode: 'redirect',
      allow_user_refund: false, refund_enabled: false, config: { partnerSecret: key, currency: 'CNY' },
    })
    loadProvider(providerFactory({ provider_key: type, config: { partnerSecret: 'masked', currency: 'USD', apiBase: 'invalid' } }))
    await nextTick()
    expect(wrapper.get<HTMLInputElement>(field).element.value).toBe('')
    await wrapper.get('form').trigger('submit')
    expect((wrapper.emitted('save')?.[1][0] as ProviderInstance).config).toEqual({ currency: 'CNY' })
  })

  it('keeps name and enabled state on key changes but resets credentials, refunds, limits and fees', async () => {
    const { wrapper } = mountDialog()
    await nextTick()
    const key = wrapper.get('select[name="provider_key"]')
    expect(key.find('option[value="stripe"]').exists()).toBe(false)
    await wrapper.get('input[name="name"]').setValue('Test')
    await wrapper.get('[aria-label="common.enabled"]').trigger('click')
    await wrapper.get('[aria-label="admin.settings.payment.refundEnabled"]').trigger('click')
    await wrapper.get('[aria-label="admin.settings.payment.allowUserRefund"]').trigger('click')
    await wrapper.get('[data-config-field="pkey"] input').setValue('fixture')
    await wrapper.get('[data-testid="provider-fee-mode"]').setValue('custom')
    await wrapper.get('[data-limit-type="alipay"] input').setValue('12')
    await key.setValue('gelv')
    expect(wrapper.find('[aria-label="admin.settings.payment.refundEnabled"]').exists()).toBe(false)
    await key.setValue('easypay')
    expect(wrapper.get('[aria-label="admin.settings.payment.refundEnabled"]').attributes('aria-checked')).toBe('false')
    expect(wrapper.get('[data-config-field="pkey"] input').element).toHaveProperty('value', '')
    await key.setValue('bepusdt')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toEqual({
      provider_key: 'bepusdt', name: 'Test', enabled: false, payment_mode: '', supported_types: ['usdt.bep20'],
      refund_enabled: false, allow_user_refund: false, fee_rate: null, method_fee_rates: {}, limits: '',
      config: { mode: 'embedded', currency: 'CNY', notifyUrl: `${location.origin}/api/v1/payment/webhook/bepusdt`, returnUrl: `${location.origin}/payment/result` },
    })
  })

  it('does not save while busy and lets the parent close and reopen a clean editor', async () => {
    const { wrapper, saving, reset } = mountDialog({ editing: easyPay })
    saving.value = true
    await nextTick()
    expect(wrapper.get('[type="submit"]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    saving.value = false
    await nextTick()
    await wrapper.get('button.btn-secondary:not(.btn-sm)').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(wrapper.find('form').exists()).toBe(false)
    reset('easypay')
    await nextTick()
    expect(wrapper.get('input[name="name"]').element).toHaveProperty('value', '')
    expect(wrapper.get('input[name="notifyUrl"]').element).toHaveProperty('value', '')
  })

  it('restores scope-specific defaults and clears hidden Squarespace data on each change', async () => {
    const { wrapper } = mountDialog({ defaultKey: 'squarespace' })
    await nextTick()
    await wrapper.get('input[name="name"]').setValue('Test')
    await wrapper.get('[data-config-field="websiteId"] input').setValue('site')
    await wrapper.get('[data-config-field="payLinkUrl"] input').setValue('https://example.squarespace.com/pay-link/test')
    const scope = wrapper.get('[data-config-field="orderScopeMode"] select')
    const claim = wrapper.get('[data-config-field="paymentClaimMode"] select')
    await scope.setValue('fixed_product')
    await claim.setValue('reference')
    await wrapper.get('[data-config-field="productId"] input').setValue('0123456789abcdef01234567')
    expect(wrapper.get('[data-config-field="referenceFieldLabel"] input').element).toHaveProperty('value', 'RynexAI top-up reference')
    await scope.setValue('dedicated_site_service')
    await claim.setValue('receipt_otp')
    await wrapper.get('form').trigger('submit')
    const { config } = wrapper.emitted('save')![0][0] as ProviderInstance
    expect(config).toMatchObject({ productId: '', expectedServiceName: 'Pay', paymentPurpose: 'balance_topup_only' })
    expect(config).not.toHaveProperty('referenceFieldLabel')
  })
})

describe('PaymentProviderDialog provider rules', () => {
  it.each([
    ['alipay', 'popup', '', 'redirect'],
    ['easypay', 'redirect', 'qrcode', 'popup'],
  ])('corrects stale %s modes, supports keyboard selection and turns off dependent refunds', async (key, stale, initial, next) => {
    const editing = providerFactory({ ...easyPay, provider_key: key, payment_mode: stale,
      config: key === 'alipay' ? { appId: 'test' } : easyPay.config, refund_enabled: true, allow_user_refund: true })
    const { wrapper } = mountDialog({ editing })
    await nextTick()
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ payment_mode: initial, allow_user_refund: true })
    await wrapper.get('[role="radio"][aria-checked="true"]').trigger('keydown', { key: 'ArrowRight' })
    const refund = wrapper.get('[aria-label="admin.settings.payment.refundEnabled"]')
    await refund.trigger('click')
    expect(wrapper.find('[aria-label="admin.settings.payment.allowUserRefund"]').exists()).toBe(false)
    await refund.trigger('click')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[1]?.[0]).toMatchObject({ payment_mode: next, refund_enabled: true, allow_user_refund: false })
    expect(editing.allow_user_refund).toBe(true)
  })

  it('requires a new secret, allows retry, then forgets gateway credentials in embedded mode', async () => {
    const { wrapper } = mountDialog({ defaultKey: 'bepusdt' })
    await nextTick()
    await wrapper.get('input[name="name"]').setValue('Crypto')
    await wrapper.get('[data-testid="bepusdt-mode"]').setValue('external')
    await wrapper.get('[data-config-field="apiBase"] input').setValue('https://gateway.example')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(showError).toHaveBeenCalledWith('admin.settings.payment.validationFieldRequired API Token')
    await wrapper.get('[data-config-field="apiToken"] input').setValue('fixture')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ config: { apiToken: 'fixture' } })
    await wrapper.get('[data-testid="bepusdt-mode"]').setValue('embedded')
    await wrapper.get('form').trigger('submit')
    const { config } = wrapper.emitted('save')![1][0] as ProviderInstance
    expect(config).not.toHaveProperty('apiToken')
    expect(config).not.toHaveProperty('apiBase')
  })

  it('keeps GELV basis points distinct from percentage fees, including zero and explicit clearing', async () => {
    const editing = providerFactory({ provider_key: 'gelv', supported_types: ['gelv_alipay'],
      config: { partnerId: 'test', productIds: 'abc', alipayFeeRateBps: '20' }, refund_enabled: true, allow_user_refund: true })
    const { wrapper } = mountDialog({ editing })
    await nextTick()
    const field = wrapper.get('[data-config-field="alipayFeeRateBps"] input')
    await field.setValue('1.23')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('gelv.alipayFeeRateInvalid')
    expect(wrapper.emitted('save')).toBeUndefined()
    for (const value of ['0', '']) {
      await field.setValue(value)
      await wrapper.get('form').trigger('submit')
      expect(wrapper.emitted('save')?.at(-1)?.[0]).toMatchObject({
        refund_enabled: false, allow_user_refund: false, config: { alipayFeeRateBps: value },
      })
    }
  })
})

describe('PaymentProviderDialog method settings', () => {
  it('keeps Stripe limits shared while method overrides inherit the current effective fee', async () => {
    const editing = providerFactory({
      provider_key: 'stripe', supported_types: ['card', 'link'], config: { publishableKey: 'test' },
      payment_mode: 'popup', limits: '{"stripe":{"singleMin":5,"singleMax":0}}',
    })
    const { wrapper } = mountDialog({ editing, globalFeeRate: 2.55 })
    await nextTick()
    expect(wrapper.get('select[name=provider_key]').element).toMatchObject({ disabled: true, value: 'stripe' })
    expect(wrapper.get('[data-config-field=currency] [aria-haspopup="listbox"]').text()).toContain('CNY')
    expect(wrapper.get('code').text()).toBe(`${location.origin}/api/v1/payment/webhook/stripe`)
    expect(wrapper.findAll('[data-limit-type]')).toHaveLength(1)
    expect(wrapper.get('details').element.open).toBe(true)
    const limits = wrapper.get('[data-limit-type="stripe"]')
    const min = limits.get('input[name=singleMin]')
    const max = limits.get('input[name=singleMax]')
    expect(min.element).toHaveProperty('value', '5')
    expect(max.attributes('placeholder')).toBe('admin.settings.payment.limitsNoLimit')
    await min.setValue('')
    expect(max.attributes('placeholder')).toBe('admin.settings.payment.limitsUseGlobal')
    await wrapper.get('[data-testid=method-fee-mode-card]').setValue('custom')
    expect(wrapper.get('[data-testid=method-fee-rate-card]').element).toHaveProperty('value', '2.55')
    await wrapper.get('[data-testid=provider-fee-mode]').setValue('custom')
    await wrapper.get('[data-testid=provider-fee-rate]').setValue('0')
    await wrapper.get('[data-testid=method-fee-mode-link]').setValue('custom')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({
      limits: '', payment_mode: '', fee_rate: 0, method_fee_rates: { card: 2.55, link: 0 },
    })
    await max.setValue('14.95')
    await limits.get('input[name=dailyLimit]').setValue('20')
    await wrapper.get('form').trigger('submit')
    const payload = wrapper.emitted('save')![1][0] as ProviderInstance
    expect(JSON.parse(payload.limits)).toEqual({ stripe: { singleMax: 14.95, dailyLimit: 20 } })
    expect(payload.config).toEqual({ currency: 'CNY', publishableKey: 'test' })
    expect(editing.limits).toBe('{"stripe":{"singleMin":5,"singleMax":0}}')
  })

  it.each(['okx_pay', 'binance_pay'])('replaces a clear request on input and masks the next %s instance', async key => {
    const editing = providerFactory({ provider_key: key, supported_types: [key], config: { receiverId: '123' } })
    const { wrapper, loadProvider } = mountDialog({ editing })
    await nextTick()
    const proxy = wrapper.get('[data-config-field=proxyUrl]')
    const box = proxy.get('input[type=checkbox]')
    await box.setValue(true)
    await proxy.get('button').trigger('click')
    await proxy.get('input[type=text]').setValue('https://proxy.example')
    expect(box.element).toHaveProperty('checked', false)
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')?.[0]?.[0]).toMatchObject({ config: { proxyUrl: 'https://proxy.example' } })
    await box.setValue(true)
    loadProvider({ ...editing, id: 2 })
    await nextTick()
    expect(wrapper.get('[data-config-field=proxyUrl] input[type=password]').element).toHaveProperty('value', '')
    expect(wrapper.get('[data-testid=clear-proxyUrl]').element).toHaveProperty('checked', false)
    await wrapper.get('form').trigger('submit')
    const { config } = wrapper.emitted('save')![1][0] as ProviderInstance
    expect(config).toEqual({ receiverId: '123', currency: 'CNY', orderTimeoutMinutes: '5' })
  })

  it('validates normalized EasyPay rows, removes renamed overrides and keeps the original snapshot intact', async () => {
    const customMethods = JSON.stringify([{ type: 'old', upstreamType: 'epay', displayName: 'Old' }])
    const editing = providerFactory({ ...easyPay, supported_types: ['alipay', 'old'],
      config: { ...easyPay.config, customMethods }, method_fee_rates: { old: 3, wxpay: 0 } })
    const { wrapper } = mountDialog({ editing })
    await nextTick()
    expect(wrapper.get('input[name=notifyUrl]').element).toHaveProperty('value', 'https://notify.example/prefix')
    await wrapper.get('[data-custom-method] input[name=type]').setValue(' NEW ')
    await wrapper.get('[data-custom-method] input[name=upstreamType]').setValue(' USDT.TRC20 ')
    await wrapper.get('[data-testid=method-fee-mode-new]').setValue('custom')
    await wrapper.get('[data-testid=method-fee-rate-new]').setValue('1.1')
    expect(wrapper.find('[data-limit-type=old]').exists()).toBe(false)
    expect(wrapper.get('[data-limit-type=new] legend').text()).toBe('Old')
    await wrapper.get('button.btn-sm').trigger('click')
    const added = wrapper.findAll('[data-custom-method]')[1]
    await added.get('[name=type]').setValue('new')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(showError).toHaveBeenLastCalledWith('admin.settings.payment.validationEasyPayCustomMethodRequired')
    await added.get('[name=upstreamType]').setValue('other')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(showError).toHaveBeenLastCalledWith('admin.settings.payment.validationEasyPayCustomMethodDuplicate')
    expect(wrapper.emitted('save')).toBeUndefined()
    await added.get('button').trigger('click')
    await wrapper.get('form').trigger('submit')
    const payload = wrapper.emitted('save')![0][0] as ProviderInstance
    expect(payload.supported_types).toEqual(['alipay', 'new'])
    expect(payload.method_fee_rates).toEqual({ new: 1.1, wxpay: 0 })
    expect(JSON.parse(payload.config.customMethods)).toEqual([{ type: 'new', upstreamType: 'usdt.trc20', displayName: 'Old' }])
    expect(payload.config.notifyUrl).toBe(editing.config.notifyUrl)
    expect(editing.config.customMethods).toBe(customMethods)
    expect(editing.method_fee_rates).toEqual({ old: 3, wxpay: 0 })
    expect(editing.supported_types).toEqual(['alipay', 'old'])
  })

  it('preserves extra WeChat configuration, omits empty secrets and only supplies the notification callback', async () => {
    const editing = providerFactory({
      provider_key: 'wxpay', supported_types: ['wxpay_direct'], limits: 'invalid json',
      config: { appId: 'test', mchId: '123', certSerial: '456', publicKeyId: 'id', mpAppId: 'legacy', returnUrl: 'obsolete' },
    })
    const { wrapper } = mountDialog({ editing })
    await nextTick()
    expect(wrapper.find('input[name=returnUrl]').exists()).toBe(false)
    expect(wrapper.get('details').element.open).toBe(false)
    await wrapper.get('[data-config-field=privateKey] textarea').setValue('  replacement\n')
    await wrapper.get('form').trigger('submit')
    const payload = wrapper.emitted('save')![0][0] as ProviderInstance
    expect(payload.limits).toBe('')
    expect(payload.supported_types).toEqual(['wxpay_direct'])
    expect(payload.config).toEqual({
      appId: 'test', mchId: '123', certSerial: '456', publicKeyId: 'id', mpAppId: 'legacy',
      privateKey: '  replacement\n', notifyUrl: `${location.origin}/api/v1/payment/webhook/wxpay`,
    })
  })
})
