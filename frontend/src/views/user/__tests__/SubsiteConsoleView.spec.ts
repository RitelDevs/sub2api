import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { defineComponent, nextTick } from 'vue'
import ImageUpload from '@/components/common/ImageUpload.vue'
import SubsiteConsoleView from '../SubsiteConsoleView.vue'

const api = vi.hoisted(() => ({
  list: vi.fn(), openingConfig: vi.fn(), create: vi.fn(), brand: vi.fn(), domains: vi.fn(),
  addDomain: vi.fn(), verify: vi.fn(), groups: vi.fn(), customers: vi.fn(), ledger: vi.fn(),
}))
const app = vi.hoisted(() => ({ cachedPublicSettings: {}, fetchPublicSettings: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@/api/subsites', () => ({ subsitesAPI: api }))
vi.mock('@/stores', () => ({ useAppStore: () => app, useAuthStore: () => ({ user: { balance: 50 } }) }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (key: string) => key } } }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot name="actions"/><slot/></main>' } }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
vi.mock('@/components/common/DataTable.vue', () => ({ default: { template: '<div />' } }))
enableAutoUnmount(afterEach)

const config = {
  enabled: true, opening_fee: 12.5, platform_domain_suffixes: ['one.example', 'two.example'],
  platform_prefix_min_length: 4, platform_reserved_prefixes: ['admin'],
}
const site = {
  id: 7, site_name: 'Example', status: 'pending', logo_url: '', site_subtitle: '', contact_url: '', footer_text: '',
  opening_fee_status: 'charged', opening_fee_amount: 12.5,
}
afterEach(() => vi.unstubAllGlobals())
const verify = vi.fn()
const reset = vi.fn()
const widget = defineComponent({ props: ['prefix'], template: '<div/>', methods: { verify, reset } })

beforeEach(() => {
  vi.resetAllMocks()
  app.cachedPublicSettings = {}
  api.list.mockResolvedValue([])
  api.openingConfig.mockResolvedValue(config)
  api.create.mockResolvedValue({ site: { ...site } })
  api.domains.mockResolvedValue([])
  api.customers.mockResolvedValue([])
  api.groups.mockResolvedValue([])
  api.ledger.mockResolvedValue({ totals: {}, entries: [] })
})

async function mountPage() {
  const wrapper = mount(SubsiteConsoleView, { global: { stubs: {
    RouterLink: RouterLinkStub, Icon: true, CaptchaBrowserNotice: true, TencentCaptchaGate: widget, AliyunCaptchaWidget: widget, TurnstileWidget: widget,
  } } })
  await flushPromises()
  return wrapper
}
async function fillOpening() {
  const page = await mountPage()
  await page.get('input[maxlength="100"]').setValue('  Example  ')
  expect(page.find('input[type=password]').exists()).toBe(false)
  for (const box of page.findAll('input[type=checkbox]')) await box.setValue(true)
  return page
}

describe('subsite opening', () => {
  it('previews the selected suffix and validates the prefix, Unicode site name and declarations before submitting', async () => {
    const page = await fillOpening()
    const submit = page.get<HTMLButtonElement>('button[type=submit]')
    const prefix = page.get('input[placeholder="my-site"]')
    expect(page.text()).toContain('$12.50')
    await prefix.setValue('abc')
    expect(page.text()).toContain('companySites.opening.prefixTooShort')
    await prefix.setValue('admin')
    expect(page.text()).toContain('companySites.opening.prefixReserved')
    for (const value of ['Admin', '-test', 'test-', 'a'.repeat(64)]) {
      await prefix.setValue(value)
      expect(submit.element.disabled).toBe(true)
    }
    await prefix.setValue('shop')
    await page.get('select').setValue('two.example')
    expect(page.text()).toContain('shop.two.example')
    const input = page.get('#site-name')
    for (const value of ['   ', '字'.repeat(101)]) {
      await input.setValue(value)
      expect(submit.element.disabled).toBe(true)
    }
    await input.setValue('字'.repeat(100))
    expect(submit.element.disabled).toBe(false)
    await input.setValue('  Example  ')
    const boxes = page.findAll('input[type=checkbox]')
    expect(boxes).toHaveLength(3)
    await boxes[2].setValue(false)
    await page.get('form').trigger('submit')
    expect(api.create).not.toHaveBeenCalled()
    await boxes[2].setValue(true)
    const image = { naturalWidth: 60, naturalHeight: 60, onload: () => {} }
    vi.stubGlobal('Image', class { constructor() { return image } })
    const logo = 'data:image/png;base64,AAAA'
    page.getComponent(ImageUpload).vm.$emit('update:modelValue', logo)
    await nextTick()
    expect(submit.element.disabled).toBe(true)
    image.onload()
    await nextTick()
    expect(page.get('section img').attributes('src')).toBe(logo)
    expect(page.get<HTMLInputElement>('input[type=url]').element.value).toBe('')
    expect(submit.element.disabled).toBe(false)
    await page.get('form').trigger('submit')
    await flushPromises()
    expect(api.create).toHaveBeenCalledWith({ site_name: 'Example', logo_url: logo,
      domain_mode: 'platform', platform_prefix: 'shop', platform_suffix: 'two.example' })
    expect(page.text()).toContain('companySites.feeStatus.charged')
    expect(page.find('input[type=password]').exists()).toBe(false)
    expect(page.find('#site-name').exists()).toBe(false)
    expect(api.create).toHaveBeenCalledOnce()
  })

  it('requires a fresh Turnstile proof after expiry or rejection and keeps the custom TXT receipt across list refreshes', async () => {
    app.cachedPublicSettings = { turnstile_enabled: true, turnstile_site_key: 'site-key' }
    const domain = { id: 3, domain: 'shop.example', kind: 'custom', status: 'pending' }
    api.create.mockRejectedValueOnce({ reason: 'SUBSITE_INSUFFICIENT_BALANCE' })
      .mockResolvedValueOnce({ site, domain: { ...domain, verification_token: 'first-proof' } })
    api.domains.mockResolvedValue([domain])
    const page = await fillOpening()
    await page.get('input[placeholder="my-site"]').setValue('draft')
    await page.findAll('[role=radio]')[1].trigger('click')
    await page.get('input[placeholder="ai.example.com"]').setValue(' shop.example ')
    const turnstile = page.getComponent(widget)
    turnstile.vm.$emit('verify', 'old')
    turnstile.vm.$emit('expire')
    const submit = async () => { await page.get('form').trigger('submit'); await flushPromises() }
    await submit()
    expect(page.get('[role=alert]').text()).toBe('companySites.opening.captchaRequired')
    expect(api.create).not.toHaveBeenCalled()
    turnstile.vm.$emit('verify', 'proof-1')
    await submit()
    expect(page.get('[role=alert]').text()).toBe('companySites.opening.insufficient')
    await submit()
    expect(api.create).toHaveBeenCalledOnce()
    turnstile.vm.$emit('verify', 'proof-2')
    await submit()
    expect(api.create).toHaveBeenLastCalledWith({ site_name: 'Example', domain_mode: 'custom',
      custom_domain: 'shop.example', turnstile_token: 'proof-2' })
    expect(page.text()).toContain('_sub2api-verification.shop.example')
    api.list.mockResolvedValueOnce([site])
    await page.get('.refresh-button').trigger('click')
    await flushPromises()
    expect(page.text()).toContain('first-proof')
    const second = { ...domain, id: 4, domain: 'second.example' }
    api.addDomain.mockResolvedValueOnce({ ...second, verification_token: 'second-proof' })
    api.domains.mockResolvedValueOnce([domain, second])
    await page.get('input[placeholder="ai.example.com"]').setValue(second.domain)
    await submit()
    expect(page.text()).toContain('first-proof')
    expect(page.text()).toContain('second-proof')
    api.domains.mockResolvedValueOnce([{ ...domain, status: 'verified' }, second])
    await page.get('li button.btn-secondary').trigger('click')
    await flushPromises()
    expect(page.text()).not.toContain('first-proof')
    expect(page.text()).toContain('second-proof')
  })

  it.each([
    [{ tencent_captcha_enabled: true, tencent_captcha_app_id: 'app' }, { ticket: 'ticket', randstr: 'rand' }, { tencent_ticket: 'ticket', tencent_randstr: 'rand' }],
    [{ aliyun_captcha_enabled: true, aliyun_captcha_scene_id: 'scene', aliyun_captcha_prefix: 'prefix' }, 'param', { turnstile_token: 'param' }],
  ])('handles canceled and successful action captchas with no domain (%o)', async (settings, proof, fields) => {
    app.cachedPublicSettings = settings
    api.openingConfig.mockResolvedValue({ ...config, platform_domain_suffixes: [], opening_fee: 0 })
    const page = await fillOpening()
    expect(page.text()).toContain('companySites.opening.feeFree')
    expect(page.find('select').exists()).toBe(false)
    await page.get('input[placeholder="ai.example.com"]').setValue('old.example')
    await page.findAll('[role=radio]')[1].trigger('click')
    verify.mockResolvedValueOnce(null).mockResolvedValueOnce(proof)
    await page.get('form').trigger('submit')
    await flushPromises()
    expect(api.create).not.toHaveBeenCalled()
    await page.get('form').trigger('submit')
    await flushPromises()
    expect(api.create).toHaveBeenCalledWith({ site_name: 'Example', domain_mode: 'none', ...fields })
  })

  it('keeps the draft but asks for consent again if a refresh changes the fee', async () => {
    const page = await fillOpening()
    await page.get('input[placeholder="my-site"]').setValue('shop')
    api.openingConfig.mockResolvedValueOnce({ ...config, opening_fee: 25, platform_domain_suffixes: ['new.example'] })
    await page.get('.refresh-button').trigger('click')
    await flushPromises()
    expect(page.text()).toContain('shop.new.example')
    expect(page.text()).toContain('$25.00')
    expect(page.findAll('input:checked')).toHaveLength(0)
    expect(page.get<HTMLButtonElement>('button[type=submit]').element.disabled).toBe(true)
  })

  it('retries failed configuration and does not reopen a paid application after a follow-up request fails', async () => {
    api.openingConfig.mockRejectedValueOnce(new Error('offline'))
    const page = await mountPage()
    expect(page.find('form').exists()).toBe(false)
    await page.get('[role=alert] button').trigger('click')
    await flushPromises()
    await page.get('input[maxlength="100"]').setValue('shop')
    expect(page.find('input[type=password]').exists()).toBe(false)
    await page.findAll('[role=radio]')[2].trigger('click')
    for (const box of page.findAll('input[type=checkbox]')) await box.setValue(true)
    api.domains.mockRejectedValueOnce(new Error('offline'))
    await page.get('form').trigger('submit')
    await flushPromises()
    expect(page.get('[role=alert]').text()).toContain('offline')
    expect(page.text()).toContain('companySites.feeStatus.charged')
    expect(page.find('input[type=password]').exists()).toBe(false)
    expect(page.find('#site-name').exists()).toBe(false)
    expect(api.create).toHaveBeenCalledOnce()
  })

  it('reuses logo editing on an existing site and distinguishes verified platform domains', async () => {
    api.list.mockResolvedValue([{ ...site, opening_fee_status: 'refunded' }])
    api.domains.mockResolvedValue([{ id: 2, domain: 'brand.one.example', status: 'verified', kind: 'platform' }])
    const page = await mountPage()
    expect(api.openingConfig).not.toHaveBeenCalled()
    expect(page.text()).toContain('companySites.feeStatus.refunded')
    await page.get('input[aria-label="companySites.logo"]').setValue('https://cdn.example/logo.png')
    expect(page.getComponent(ImageUpload).props('modelValue')).toBe('https://cdn.example/logo.png')
    await page.get('form').trigger('submit')
    await flushPromises()
    expect(api.brand).toHaveBeenCalledWith(7, expect.objectContaining({ logo_url: 'https://cdn.example/logo.png' }))
    await page.get('#subsite-console-tab-domains').trigger('click')
    expect(page.text()).toContain('companySites.opening.domainPlatform')
    expect(page.text()).not.toContain('companySites.tlsHint')
  })
})
