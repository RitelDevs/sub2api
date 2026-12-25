import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CatalogChange, PriceCard, PriceRow } from '@/api/admin/priceCatalog'
import common from '@/i18n/locales/en/common'
import consoleFields from '@/i18n/locales/en/consoleFields'
import en from '@/i18n/locales/en/priceCatalog'
import PriceCatalogView from '../PriceCatalogView.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), apply: vi.fn(), edit: vi.fn(), quote: vi.fn(), reset: vi.fn() }))
vi.mock('@/api/admin/priceCatalog', () => ({ priceCatalogAPI: api }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1 } }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<div><slot name="actions" /><slot /></div>' } }))

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())

const card: PriceCard = {
  source: 'synced', litellm_provider: 'demo', input_cost_per_token: 1e-6, output_cost_per_token: 2e-6,
  cache_read_input_token_cost: 0, cache_creation_input_token_cost: 0,
}
const referenceURL = 'https://models.dev/api.json'

async function mountCatalog(rows: PriceRow[] = [], revision = 4, changes: CatalogChange[] = []) {
  api.get.mockResolvedValue({
    managed: true, rows, changes, reference_sources: [],
    status: { revision, url: '', hash: '', pending_hash: changes.length ? 'snapshot' : '', minutes: 0, result: '' },
  })
  const wrapper = mount(PriceCatalogView, {
    attachTo: document.body,
    global: {
      plugins: [createI18n({ legacy: false, locale: 'en', messages: { en: { ...common, consoleFields, priceCatalog: en } } })],
      stubs: {
        NewFeatureBadge: true,
        BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
      },
    },
  })
  await flushPromises()
  return wrapper
}

async function clickButton(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAll('button').find(item => item.text() === text)
  if (!button) throw new Error(`Missing button ${text}`)
  await button.trigger('click')
}

async function openEditor(wrapper: VueWrapper, model?: string) {
  if (model) await wrapper.get(`[data-model="${model}"] button`).trigger('click')
  else await clickButton(wrapper, en.add)
  await vi.dynamicImportSettled()
  return wrapper.get('#global-price-edit')
}

const tab = (wrapper: VueWrapper, section: 'profile' | 'tariff' | 'quote') =>
  wrapper.get(`[data-testid="catalog-tab-${section}Title"]`).trigger('click')
const toggle = (wrapper: VueWrapper, section: 'profile' | 'tariff') =>
  wrapper.get(`[data-testid="catalog-${section}-editor"] [role="switch"]`).trigger('click')

async function addWithTariff(model: string) {
  const wrapper = await mountCatalog()
  const form = await openEditor(wrapper)
  await form.get('input').setValue(model)
  await tab(wrapper, 'tariff')
  await toggle(wrapper, 'tariff')
  return wrapper
}

async function runQuote(wrapper: VueWrapper) {
  await tab(wrapper, 'quote')
  await clickButton(wrapper, en.quoteButton)
  await flushPromises()
}

describe('PriceCatalogView', () => {
  it('can save one disputed reference price and a sole primary quote while leaving other rows untouched', async () => {
    const changes: CatalogChange[] = ['a', 'b', 'c'].map((model, i) => ({
      model, kind: 'added', before: null, after: card, conflict: false,
      verification: i === 0 ? 'different' : 'unverified',
      evidence: i === 0
        ? [{ url: referenceURL, status: 'different', price: { ...card, output_cost_per_token: 3e-6 } }]
        : [],
    }))
    const wrapper = await mountCatalog([], 7, changes)
    await wrapper.get('[data-testid="diff-tab"]').trigger('click')
    const button = wrapper.get('[data-testid="apply-prices"]')
    expect(button.attributes('disabled')).toBeDefined()
    await wrapper.get('[data-model="a"] select').setValue(referenceURL)
    await wrapper.get('[data-model="b"] select').setValue('primary')
    expect(button.attributes('disabled')).toBeUndefined()
    await button.trigger('click')
    await flushPromises()
    expect(api.apply).toHaveBeenCalledWith(7, 'snapshot', { a: referenceURL, b: 'primary' })
  })

  it('compares profile and tariff contents across all sources, including zero versus inherited rates', async () => {
    const before: PriceCard = { ...card, profile: { status: 'active', tags: ['image'] }, tariff: { mode: 'token' } }
    const after: PriceCard = { ...card, profile: { tags: ['image'], status: 'active' }, tariff: { mode: 'token' } }
    const wrapper = await mountCatalog([], 8, [{
      model: 'model', kind: 'changed', before, after, conflict: false, verification: 'different',
      evidence: [{ url: referenceURL, status: 'different', price: { ...before, tariff: { mode: 'token', image_input: 0 } } }],
    }])
    await wrapper.get('[data-testid="diff-tab"]').trigger('click')
    expect(wrapper.findAll('details dt').map(el => el.text())).toEqual(['tariff'])
    expect(wrapper.get('details').text()).toContain('image_input')
  })

  it('preserves explicit free tariff values and quotes without saving', async () => {
    api.quote.mockResolvedValue({ amount: 0.5, base: 1, currency: 'USD' })
    const wrapper = await addWithTariff('example-model')
    await wrapper.get('[data-testid="tariff-write_5m"]').setValue('0')
    await wrapper.get('[data-testid="tariff-write_30m"]').setValue('0.1')
    await wrapper.get('[data-testid="tariff-write_12h"]').setValue('0.2')
    await tab(wrapper, 'profile')
    await toggle(wrapper, 'profile')
    await wrapper.get('[data-testid="profile-icon"]').setValue('https://example.test/icon.svg')
    await tab(wrapper, 'quote')
    await wrapper.get('[data-testid="usage-p"]').setValue('1000')
    await wrapper.get('[data-testid="usage-cc30m"]').setValue('3')
    await runQuote(wrapper)
    expect(api.quote).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain(en.invalidIcon)
    await tab(wrapper, 'profile')
    await wrapper.get('[data-testid="profile-icon"]').setValue('openai')
    await runQuote(wrapper)
    const tariff = { mode: 'token', write_5m: 0, write_30m: 0.1, write_12h: 0.2 }
    expect(api.quote).toHaveBeenCalledWith(expect.objectContaining({
      model: 'example-model', tariff, usage: expect.objectContaining({ p: 1000, c: 0, cc30m: 3, requests: 1 }),
    }))
    expect(api.edit).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('USD 0.5')
    await clickButton(wrapper, en.save)
    await flushPromises()
    expect(api.edit).toHaveBeenCalledWith(4, expect.objectContaining({ model: 'example-model', tariff }))
    expect(api.edit.mock.calls[0][1]).not.toHaveProperty('usage')
  })

  it('validates an expression with an explicit time without saving', async () => {
    api.quote.mockResolvedValue({ amount: 0.1, base: 0.2, currency: 'CNY' })
    const wrapper = await addWithTariff('expression-model')
    await wrapper.get('[data-testid="tariff-mode"]').setValue('expression')
    await wrapper.get('[data-testid="tariff-timezone"]').setValue('Invalid/Timezone')
    await clickButton(wrapper, en.peakTemplate)
    await runQuote(wrapper)
    expect(api.quote).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain(en.invalidExpression)
    await tab(wrapper, 'tariff')
    await wrapper.get('[data-testid="tariff-timezone"]').setValue('Asia/Shanghai')
    await tab(wrapper, 'quote')
    await wrapper.get('[data-testid="usage-cc12h"]').setValue('7')
    await wrapper.get('[data-testid="quote-at"]').setValue('2026-12-21T08:30')
    await runQuote(wrapper)
    expect(api.quote).toHaveBeenCalledWith(expect.objectContaining({
      tariff: { mode: 'expression', timezone: 'Asia/Shanghai', expression: 'choose(hour<8,base*0.5,base)' },
      usage: expect.objectContaining({ cc12h: 7, requests: 1 }), at: new Date('2026-12-21T08:30').toISOString(),
    }))
    expect(api.edit).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('CNY 0.1')
    await wrapper.get('[data-testid="usage-cc12h"]').setValue('8')
    expect(wrapper.text()).not.toContain('CNY 0.1')
  })

  it('sends explicit clear flags when both existing profile and tariff are turned off', async () => {
    const wrapper = await mountCatalog([{
      ...card, model: 'saved-model', source: 'manual', profile: { display_name: 'Saved' },
      tariff: { mode: 'per_request', per_request: 0.1 },
    }])
    const form = await openEditor(wrapper, 'saved-model')
    await toggle(wrapper, 'profile')
    await tab(wrapper, 'tariff')
    await toggle(wrapper, 'tariff')
    await form.trigger('submit')
    await flushPromises()
    expect(api.edit).toHaveBeenCalledWith(4, expect.objectContaining({
      model: 'saved-model', input: 1, output: 2, clear_profile: true, clear_tariff: true,
    }))
    expect(api.edit.mock.calls[0][1]).not.toHaveProperty('profile')
    expect(api.edit.mock.calls[0][1]).not.toHaveProperty('tariff')
  })

  it('quotes fixed per-request pricing with zero token prices and default request count', async () => {
    api.quote.mockResolvedValue({ amount: 0.2, base: 0.2, currency: 'CNY' })
    const wrapper = await addWithTariff('fixed-model')
    await wrapper.get('[data-testid="tariff-mode"]').setValue('per_request')
    await wrapper.get('[data-testid="tariff-per_request"]').setValue('0.2')
    await runQuote(wrapper)
    expect(api.quote).toHaveBeenCalledWith(expect.objectContaining({
      input: 0, output: 0, tariff: { mode: 'per_request', per_request: 0.2 }, usage: { requests: 1 },
    }))
    expect(wrapper.text()).toContain('CNY 0.2')
    expect(api.edit).not.toHaveBeenCalled()
  })

  it.each([1440, 390])('shows distinct billing modes and filters on profile metadata at %ipx', async width => {
    vi.stubGlobal('innerWidth', width)
    const wrapper = await mountCatalog([
      { ...card, model: 'fixed', domestic: 'model', tariff: { mode: 'per_request', per_request: 2.5 },
        profile: { display_name: 'Public name', provider: 'Vendor', tags: ['vision'], endpoints: ['/v1/responses'], status: 'preview' } },
      { ...card, model: 'scheduled', tariff: { mode: 'expression', timezone: 'Asia/Shanghai', expression: 'secret' } },
      { ...card, model: 'tokens', tariff: { mode: 'token' } },
    ])
    const field = (model: string, key: string) => {
      const row = wrapper.get(`[data-model="${model}"]`)
      return row.get(width === 390 ? `[data-field="${key}"] .table-record-value` : `td[data-column-key="${key}"]`).text()
    }
    expect(field('fixed', 'model')).toContain(en.profilePreview)
    expect(field('fixed', 'model')).toContain('Public name · Vendor')
    expect(field('fixed', 'tariffMode')).toContain('CNY 2.5 / request')
    expect(field('scheduled', 'tariffMode')).toContain('Asia/Shanghai')
    expect(field('scheduled', 'tariffMode')).toContain(en.expressionMode)
    expect(wrapper.get('[data-model="scheduled"]').text()).not.toContain('secret')
    for (const key of ['input', 'output', 'read', 'write']) {
      expect(field('fixed', key)).toBe('—')
      expect(field('scheduled', key)).toBe('—')
    }
    expect(field('tokens', 'tariffMode')).toContain('USD')
    if (width === 390) expect(field('tokens', 'tariffMode')).toContain(en.tokenUnit)
    else expect(wrapper.get('th[data-column-key="input"]').text()).toContain(en.tokenUnit)
    expect(field('tokens', 'input')).toBe('1')
    for (const query of ['Public name', 'vendor', 'VISION', '/v1/responses']) {
      await wrapper.get('input[type="search"]').setValue(query)
      expect(wrapper.findAll('[data-model]')).toHaveLength(1)
      expect(wrapper.get('[data-model]').attributes('data-model')).toBe('fixed')
    }
  })

  it('saves profile edits on a synced image model without a price override', async () => {
    const wrapper = await mountCatalog([{ ...card, model: 'only-images', image_only: true }], 12)
    const form = await openEditor(wrapper, 'only-images')
    await toggle(wrapper, 'profile')
    await wrapper.get('[data-testid="profile-name"]').setValue('Test vision')
    await wrapper.get('[data-testid="profile-provider"]').setValue('Demo provider')
    expect(wrapper.find('[data-testid="catalog-profile-only"]').exists()).toBe(true)
    await form.trigger('submit')
    await flushPromises()
    expect(api.edit).toHaveBeenCalledWith(12, {
      model: 'only-images', profile_only: true,
      profile: { display_name: 'Test vision', provider: 'Demo provider', status: 'active' },
    })
  })

  it('retains a failed profile-only clear for retry without turning inactive rates into an override', async () => {
    api.edit.mockRejectedValueOnce(new Error('Try again')).mockResolvedValueOnce({})
    const wrapper = await mountCatalog([{
      ...card, model: 'synced', profile: { display_name: 'Old' }, tariff: { mode: 'token', write_5m: 0 },
    }], 15)
    await openEditor(wrapper, 'synced')
    await toggle(wrapper, 'profile')
    await tab(wrapper, 'tariff')
    await wrapper.get('[data-testid="tariff-mode"]').setValue('per_request')
    await wrapper.get('[data-testid="tariff-per_request"]').setValue('0.5')
    await wrapper.get('[data-testid="tariff-mode"]').setValue('token')
    await clickButton(wrapper, en.saveProfile)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe('Try again')
    await tab(wrapper, 'profile')
    expect(wrapper.get('[data-testid="catalog-profile-editor"] [role="switch"]').attributes('aria-checked')).toBe('false')
    await clickButton(wrapper, en.saveProfile)
    await flushPromises()
    const edit = { model: 'synced', profile_only: true, clear_profile: true }
    expect(api.edit.mock.calls).toEqual([[15, edit], [15, edit]])
    expect(wrapper.find('#global-price-edit').exists()).toBe(false)
  })

  it('only sends applicable fields after switching modes and keeps storage separate in previews', async () => {
    api.quote.mockResolvedValue({ amount: 3, base: 1, storage: 2, currency: 'USD' })
    const wrapper = await addWithTariff('demo-model')
    await wrapper.get('[data-testid="tariff-audio_input"]').setValue('1')
    await wrapper.get('[data-testid="tariff-storage_per_hour"]').setValue('2')
    await tab(wrapper, 'quote')
    await wrapper.get('[data-testid="usage-storage"]').setValue('1000000')
    await wrapper.get('[data-testid="usage-ai"]').setValue('1000000')
    await tab(wrapper, 'tariff')
    await wrapper.get('[data-testid="tariff-mode"]').setValue('per_request')
    expect(wrapper.find('[data-testid="tariff-audio_input"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="usage-ai"]').exists()).toBe(false)
    await runQuote(wrapper)
    expect(api.quote).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain(en.invalidFixed)
    await tab(wrapper, 'tariff')
    await wrapper.get('[data-testid="tariff-per_request"]').setValue('0.05')
    await runQuote(wrapper)
    expect(api.quote.mock.calls[0][0].tariff).toEqual({ mode: 'per_request', per_request: 0.05 })
    expect(api.quote.mock.calls[0][0].usage).toEqual({ requests: 1 })
    expect(api.quote.mock.calls[0][0]).not.toHaveProperty('storage_token_hours')
    await tab(wrapper, 'tariff')
    await wrapper.get('[data-testid="tariff-mode"]').setValue('token')
    await runQuote(wrapper)
    expect(api.quote.mock.calls[1][0].tariff).toEqual({ mode: 'token', audio_input: 1, storage_per_hour: 2 })
    expect(api.quote.mock.calls[1][0].storage_token_hours).toBe(1000000)
    expect(wrapper.text()).toContain(`${en.storageSubtotal} · USD 2`)
  })

  it('discards in-flight results if the draft changes before the quote arrives', async () => {
    let finish!: (value: unknown) => void
    api.quote.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const wrapper = await addWithTariff('race')
    await runQuote(wrapper)
    expect(api.quote).toHaveBeenCalledOnce()
    await wrapper.get('[data-testid="usage-p"]').setValue('2000')
    finish({ amount: 42, base: 1, currency: 'USD' })
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe(en.quoteStale)
    expect(wrapper.text()).not.toContain('USD 42')
    expect(api.edit).not.toHaveBeenCalled()
  })

  it('keeps the draft on reset cancellation and only restores the selected model after confirmation', async () => {
    const wrapper = await mountCatalog([{ ...card, model: 'manual', source: 'manual', profile: { display_name: 'Old' } }], 11)
    await openEditor(wrapper, 'manual')
    await wrapper.get('[data-testid="profile-name"]').setValue('Draft')
    await clickButton(wrapper, en.reset)
    expect(wrapper.text()).toContain(en.confirmReset)
    await clickButton(wrapper, en.cancel)
    expect(api.reset).not.toHaveBeenCalled()
    expect(wrapper.get<HTMLInputElement>('[data-testid="profile-name"]').element.value).toBe('Draft')
    await clickButton(wrapper, en.reset)
    await wrapper.get('button.btn-danger').trigger('click')
    await flushPromises()
    expect(api.reset).toHaveBeenCalledWith(11, 'manual')
    expect(api.edit).not.toHaveBeenCalled()
    expect(wrapper.find('#global-price-edit').exists()).toBe(false)
  })
})
