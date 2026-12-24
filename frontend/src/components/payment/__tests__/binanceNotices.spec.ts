import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { nextTick } from 'vue'
import PaymentProviderDialog from '../PaymentProviderDialog.vue'
import RateSettings from '../BinanceUIDRateSettings.vue'
import { bepusdtAPI } from '@/api/admin/bepusdt'
import { getDefaultSupportedTypes, getProviderConfigFields } from '../providerConfig'

vi.mock('@/api/admin/bepusdt', () => ({ bepusdtAPI: { get: vi.fn(), saveSettings: vi.fn(), saveRatePolicy: vi.fn(), syncRates: vi.fn() } }))

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

enableAutoUnmount(afterEach)

describe('UID payment provider form', () => {
  it.each([
    ['binance_pay', ['apiKey', 'secretKey', 'proxyUrl'],
      ['orderTimeoutMinutes', 'currency', 'apiKey', 'secretKey', 'proxyUrl', 'receiverId', 'receiveLink']],
    ['okx_pay', ['apiKey', 'secretKey', 'passphrase', 'proxyUrl'],
      ['orderTimeoutMinutes', 'currency', 'apiKey', 'secretKey', 'passphrase', 'receiverId', 'proxyUrl']],
  ])('%s offers only its own method and keeps credentials and the optional proxy sensitive', (providerKey, sensitive, keys) => {
    expect(getDefaultSupportedTypes(providerKey)).toEqual([providerKey])
    const fields = getProviderConfigFields(providerKey, {})
    expect(fields.filter(f => f.sensitive).map(f => f.key)).toEqual(sensitive)
    expect(fields.find(f => f.key === 'proxyUrl')).toMatchObject({ optional: true, clearable: true })
    expect(fields.map(f => f.key)).toEqual(keys)
  })
})

describe('Binance proxy editing', () => {
  const provider = {
    id: 7, provider_key: 'binance_pay', name: 'Mock Binance',
    config: { receiverId: '123', currency: 'USD' }, supported_types: ['binance_pay'],
    enabled: true, payment_mode: '', refund_enabled: false, allow_user_refund: false, limits: '', sort_order: 0,
  }
  function open() {
    const view = mount(PaymentProviderDialog, { props: {
      userId: 41, show: true, saving: false, editing: provider,
      allKeyOptions: [{ value: 'binance_pay', label: 'Binance UID' }],
      enabledKeyOptions: [{ value: 'binance_pay', label: 'Binance UID' }],
      allPaymentTypes: [{ value: 'binance_pay', label: 'Binance UID' }], redirectLabel: 'Redirect',
    }, global: { plugins: [createPinia()], stubs: {
      BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' }, Select: true, ToggleSwitch: true,
    } } })
    ;(view.vm as unknown as { loadProvider: (value: typeof provider) => void }).loadProvider(provider)
    return view
  }
  it('omits a blank proxy to preserve it, submits replacements, and explicitly clears it', async () => {
    const view = open(); await nextTick()
    await view.get('form').trigger('submit')
    expect((view.emitted('save')![0][0] as { config: Record<string, string> }).config).not.toHaveProperty('proxyUrl')
    await view.get('input[aria-label="admin.settings.payment.field_proxyUrl"]').setValue('http://fixture:password@proxy.example:8080')
    await view.get('form').trigger('submit')
    expect((view.emitted('save')![1][0] as { config: Record<string, string> }).config.proxyUrl).toBe('http://fixture:password@proxy.example:8080')
    await view.get('[data-testid="clear-proxyUrl"]').setValue(true)
    await view.get('form').trigger('submit')
    expect((view.emitted('save')![2][0] as { config: Record<string, string> }).config.proxyUrl).toBe('')
  })
})

describe('Binance UID shared rate configuration', () => {
  it('loads the existing chain settings and saves the same API and policy endpoints', async () => {
    vi.mocked(bepusdtAPI.get).mockResolvedValue({ data: {
      settings: { rate_sync_coingecko_api_url: 'https://rates.example.invalid', rate_sync_interval: '600' },
      secret_configured: { rate_sync_coingecko_api_key: true }, rate_policies: [], wallets: [], rates: [], stats: {},
    } } as Awaited<ReturnType<typeof bepusdtAPI.get>>)
    const view = mount(RateSettings, { props: { userId: 41 }, global: {
      plugins: [createPinia()], stubs: { CryptoRateSettings: { template: '<button data-testid="rate-save" @click="$emit(\'save\', {crypto: \'USDT\', fiat: \'CNY\', source: \'manual\', fixed_rate: \'6.6\', adjustment: \'0\', trade_type: \'\'})">save</button>' } },
    } })
    const details = view.get('details')
    ;(details.element as HTMLDetailsElement).open = true
    await details.trigger('toggle'); await flushPromises()
    expect(view.get('#binance-rate-api').element).toHaveProperty('value', 'https://rates.example.invalid')
    await view.get('#binance-rate-api').setValue('https://new-rates.example.invalid')
    await view.get('button.btn-primary').trigger('click'); await flushPromises()
    expect(bepusdtAPI.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ rate_sync_coingecko_api_url: 'https://new-rates.example.invalid', rate_sync_coingecko_api_key: '' }))
    await view.get('[data-testid="rate-save"]').trigger('click'); await flushPromises()
    expect(bepusdtAPI.saveRatePolicy).toHaveBeenCalledWith(expect.objectContaining({ crypto: 'USDT', fiat: 'CNY', source: 'manual', fixed_rate: '6.6' }))
  })
})
