import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Component } from 'vue'
import common from '@/i18n/locales/en/common'
import companySites from '@/i18n/locales/en/companySites'
import SubsiteConsoleView from '../SubsiteConsoleView.vue'
import SubsitePricingView from '../SubsitePricingView.vue'
import SubsiteCustomersView from '../SubsiteCustomersView.vue'

enableAutoUnmount(afterEach)
afterEach(() => vi.unstubAllGlobals())
const reset = vi.hoisted(() => vi.fn())
const client = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
const app = vi.hoisted(() => ({ fetchPublicSettings: vi.fn(), cachedPublicSettings: {}, showSuccess: vi.fn(), showError: vi.fn() }))
vi.mock('@/api/client', () => ({ apiClient: client }))
vi.mock('@/stores', () => ({ useAppStore: () => app, useAuthStore: () => ({ user: { balance: 25 } }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('@/components/CaptchaChallenge.vue', () => ({ default: { name: 'CaptchaChallenge', template: '<div />', methods: { reset, reportFailure: vi.fn() } } }))

const site = { id: 7, site_name: 'Demo', site_subtitle: '', logo_url: '', contact_url: '', footer_text: '', status: 'active' }
const config = {
  enabled: true, opening_fee: 2, platform_domain_suffixes: ['example.com'],
  platform_prefix_min_length: 4, platform_reserved_prefixes: ['admin']
}
const group = {
  group_id: 15, group_name: 'Channel One', floor: 1.2, effective_sell_multiplier: 1.56,
  markup_override: null, sell_multiplier: null, source: 'markup_rate'
}
const pendingEntry = {
  id: 81, user_id: 9, group_id: 15, created_at: '2026-01-02T12:05:00',
  actual_cost: 24, purchase_amount: 19, commission_amount: 5, settlement_status: 'pending',
}
let data: Record<string, unknown>

beforeEach(() => {
  vi.resetAllMocks()
  app.cachedPublicSettings = {}
  data = {
    '/my-sites': [site], '/my-sites/opening-config': config, '/my-sites/7/domains': [],
    '/my-sites/7/markup': { markup_rate: 0.3 }, '/my-sites/7/groups': [group],
    '/my-sites/7/commissions': { frozen: '2', available: '4.50', lifetime: '6.5', debt: '0', entries: [], more: false },
    '/my-sites/7/customers': [], '/my-sites/7/ledger': { totals: { commission: 0, pending: 0, settled: 0 }, entries: [] }
  }
  client.get.mockImplementation(async path => {
    if (!(path in data)) throw new Error(`Unexpected GET: ${path}`)
    if (data[path] instanceof Error) throw data[path]
    return { data: data[path] }
  })
  client.put.mockResolvedValue({ data: { updated: true } })
  client.delete.mockResolvedValue({ data: { updated: true } })
})

async function render(view: Component) {
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en: { ...common, companySites } } })
  const wrapper = mount(view, {
    global: { plugins: [createPinia(), i18n], stubs: { RouterLink: RouterLinkStub } }
  })
  await flushPromises()
  expect(wrapper.findAllComponents(RouterLinkStub).slice(0, 3).map(link => link.props('to')))
    .toEqual(['/my-sites', '/my-sites/pricing', '/my-sites/customers'])
  return wrapper
}

describe('Subsite opening and settings', () => {
  it('allows deferring a domain without sending hidden fields', async () => {
    data['/my-sites'] = []
    data['/my-sites/opening-config'] = { ...config, platform_domain_suffixes: [] }
    client.post.mockResolvedValue({ data: { site } })
    const wrapper = await render(SubsiteConsoleView)
    const modes = wrapper.findAll('[role=radio]')
    expect(modes.map(mode => mode.text())).toEqual([companySites.opening.domainCustom, companySites.opening.domainLater])
    await wrapper.get('#site-name').setValue('Demo')
    await wrapper.get('[name="custom_domain"]').setValue('invalid')
    await modes[1].trigger('click')
    expect(wrapper.find('[name=custom_domain]').exists()).toBe(false)
    for (const check of wrapper.findAll('input[type="checkbox"]')) await check.setValue(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(client.post).toHaveBeenCalledWith('/my-sites', { site_name: 'Demo', domain_mode: 'none' })
  })

  it('explains invalid fields and submits a password-free application with the selected prefix', async () => {
    data['/my-sites'] = []
    client.post.mockResolvedValue({ data: { site } })
    const wrapper = await render(SubsiteConsoleView)
    expect(wrapper.find('input[type="password"]').exists()).toBe(false)
    expect(wrapper.text()).toContain(companySites.opening.invalidName)
    expect(wrapper.text()).toContain(companySites.opening.agreeRequired)
    await wrapper.get('#site-name').setValue(' Demo ')
    await wrapper.get('#site-logo').setValue('http://example.com/logo.png')
    expect(wrapper.text()).toContain(companySites.opening.invalidLogo)
    await wrapper.get('#site-logo').setValue('')
    const prefix = wrapper.get('[name="platform_prefix"]')
    await prefix.setValue('abc')
    expect(wrapper.text()).toContain('at least 4')
    await prefix.setValue('admin')
    expect(wrapper.text()).toContain(companySites.opening.prefixReserved)
    await prefix.setValue('-bad')
    expect(wrapper.text()).toContain(companySites.opening.invalidPrefix)
    await wrapper.get('form').trigger('submit')
    expect(client.post).not.toHaveBeenCalled()
    await prefix.setValue('demo')
    for (const check of wrapper.findAll('input[type="checkbox"]')) await check.setValue(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(client.post).toHaveBeenCalledWith('/my-sites', {
      site_name: 'Demo', domain_mode: 'platform', platform_prefix: 'demo', platform_suffix: 'example.com'
    })
    expect(wrapper.text()).toContain(companySites.brand)
  })

  it('shows invalid and taken domains inline, resets CAPTCHA and preserves the one-time TXT receipt', async () => {
    data['/my-sites'] = []
    app.cachedPublicSettings = { turnstile_enabled: true, turnstile_site_key: 'public' }
    const domain = { id: 3, domain: 'new.example.com', kind: 'custom', status: 'pending', verification_token: 'proof' }
    client.post.mockRejectedValueOnce({ metadata: { custom_domain: 'DOMAIN_TAKEN' } }).mockResolvedValue({ data: { site, domain } })
    const wrapper = await render(SubsiteConsoleView)
    await wrapper.get('#site-name').setValue('Demo')
    await wrapper.findAll('[role=radio]').find(mode => mode.text() === companySites.opening.domainCustom)!.trigger('click')
    const input = wrapper.get('[name="custom_domain"]')
    await input.setValue('https://example.com')
    expect(wrapper.text()).toContain(companySites.opening.invalidDomain)
    for (const check of wrapper.findAll('input[type="checkbox"]')) await check.setValue(true)
    await input.setValue('old.example.com')
    const challenge = wrapper.getComponent({ name: 'CaptchaChallenge' })
    challenge.vm.$emit('verify', 'first')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(reset).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain(companySites.opening.domainUnavailable)
    expect(wrapper.text()).toContain(companySites.opening.captchaRequired)
    await input.setValue(domain.domain)
    challenge.vm.$emit('verify', 'second')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(client.post).toHaveBeenLastCalledWith('/my-sites', {
      site_name: 'Demo', domain_mode: 'custom', custom_domain: domain.domain, turnstile_token: 'second'
    })
    expect(wrapper.findAll('li dd code').map(field => field.text())).toEqual(['TXT', '_sub2api-verification.new.example.com', 'proof'])
  })

  it('saves only branding fields and adds and verifies a domain without fetching prices', async () => {
    const wrapper = await render(SubsiteConsoleView)
    const branding = wrapper.get('#subsite-console-panel-brand')
    await branding.get('input').setValue('Updated')
    await branding.trigger('submit')
    await flushPromises()
    expect(client.put).toHaveBeenCalledWith('/my-sites/7/brand', {
      site_name: 'Updated', site_subtitle: '', logo_url: '', contact_url: '', footer_text: ''
    })
    await wrapper.get('#subsite-console-tab-domains').trigger('click')
    const domains = wrapper.get('#subsite-console-panel-domains form')
    const domain = { id: 2, domain: 'demo.example.com', status: 'pending', kind: 'custom' }
    data['/my-sites/7/domains'] = [domain]
    client.post.mockResolvedValue({ data: { ...domain, verification_token: 'txt-proof' } })
    await domains.get('input').setValue(domain.domain)
    await domains.trigger('submit')
    await flushPromises()
    expect(wrapper.findAll('li dd code').map(field => field.text())).toEqual(['TXT', '_sub2api-verification.demo.example.com', 'txt-proof'])
    await wrapper.get('li button').trigger('click')
    await flushPromises()
    expect(client.post).toHaveBeenLastCalledWith('/my-sites/7/domains/2/verify')
    expect(wrapper.text()).not.toContain('txt-proof')
    expect(client.get).not.toHaveBeenCalledWith('/my-sites/7/groups')
    expect(client.get.mock.calls.map(([path]) => path)).toEqual(['/my-sites', '/my-sites/7/domains', '/my-sites/7/domains', '/my-sites/7/domains'])
  })
})

describe('Subsite channel pricing', () => {
  it('directs unopened accounts to settings without requesting pricing', async () => {
    data['/my-sites'] = []
    const wrapper = await render(SubsitePricingView)
    expect(wrapper.text()).toContain(companySites.openFirst)
    expect(client.get).toHaveBeenCalledTimes(1)
  })

  it('shows the alias and the server price without reapplying the global markup', async () => {
    data['/my-sites/7/groups'] = [{
      ...group, display_name: 'Local channel', floor: 0.1, effective_sell_multiplier: 0.125,
      markup_override: 0.25, source: 'markup_override'
    }]
    const wrapper = await render(SubsitePricingView)
    const row = wrapper.get('tbody tr')
    expect(row.attributes('data-row-id')).toBe('15')
    expect(row.text()).toContain('Local channel')
    expect(row.text()).toContain(group.group_name)
    expect(row.text()).toContain('0.1×')
    expect(row.text()).toContain('0.125×')
    expect(row.text()).toContain('Override · 25%')
    expect(client.put).not.toHaveBeenCalled()
  })

  it('keeps a zero override and retries a failed edit on the same channel on mobile', async () => {
    vi.stubGlobal('innerWidth', 390)
    const free = {
      ...group, group_id: 42, group_name: 'Trial', display_name: '', floor: 0,
      effective_sell_multiplier: 0, markup_override: 0, source: 'override',
    }
    data['/my-sites/7/groups'] = [group, free]
    const wrapper = await render(SubsitePricingView)
    expect(wrapper.get('[data-status="override"]').text()).toBe('Override · 0%')
    expect(wrapper.findAll('[data-field="floor"]')[1].text()).toContain('0×')
    expect(wrapper.findAll('[data-field="effective_sell_multiplier"]')[1].text()).toContain('0×')
    const actions = wrapper.findAll('[data-field="actions"]')[1]
    expect(actions.text()).toContain(companySites.restoreGlobal)
    await actions.get('button').trigger('click')
    const input = actions.get('input')
    expect(input.element.value).toBe('0')
    await input.setValue('12.3456')
    client.put.mockRejectedValueOnce(new Error('Offline'))
    await actions.get('form').trigger('submit')
    await flushPromises()
    expect(app.showError).toHaveBeenCalledWith('Offline')
    expect(actions.get('input').element.value).toBe('12.3456')
    data['/my-sites/7/groups'] = [group, { ...free, markup_override: 0.123456 }]
    await actions.get('form').trigger('submit')
    await flushPromises()
    const call = ['/my-sites/7/groups', { group_id: 42, markup_override: 0.123456 }]
    expect(client.put.mock.calls).toEqual([call, call])
    expect(wrapper.get('[data-status="override"]').text()).toBe('Override · 12.3456%')
  })

  it('uses server prices, converts percentages, supports a zero override and deletes it to inherit', async () => {
    const wrapper = await render(SubsitePricingView)
    const global = wrapper.get('form')
    const percent = global.get('input')
    expect(percent.element.value).toBe('30')
    expect(wrapper.text()).toContain('1.2×')
    expect(wrapper.text()).toContain('1.56×')
    for (const invalid of ['-1', '', '0.00001']) {
      await percent.setValue(invalid)
      expect(global.text()).toContain(companySites.invalidMarkup)
      await global.trigger('submit')
      expect(client.put).not.toHaveBeenCalled()
    }
    await percent.setValue('12.3456')
    await global.trigger('submit')
    await flushPromises()
    expect(client.put).toHaveBeenCalledWith('/my-sites/7/markup', { markup_rate: 0.123456 })
    await wrapper.get('tbody button').trigger('click')
    await wrapper.get('tbody input').setValue('0')
    data['/my-sites/7/groups'] = [{ ...group, markup_override: 0, effective_sell_multiplier: 1.2 }]
    await wrapper.get('tbody form').trigger('submit')
    await flushPromises()
    expect(client.put).toHaveBeenLastCalledWith('/my-sites/7/groups', { group_id: 15, markup_override: 0 })
    expect(wrapper.text()).toContain('Override · 0%')
    data['/my-sites/7/groups'] = [group]
    await wrapper.findAll('tbody button')[1].trigger('click')
    await flushPromises()
    expect(client.delete).toHaveBeenCalledWith('/my-sites/7/groups/15')
    expect(wrapper.get('tbody').text()).toContain(companySites.inherited)
  })

  it('distinguishes a pricing error from a genuine empty catalog and retries independently', async () => {
    data['/my-sites/7/groups'] = new Error('Unavailable')
    const wrapper = await render(SubsitePricingView)
    expect(wrapper.get('[role="alert"]').text()).toContain(companySites.groupsError)
    expect(wrapper.text()).not.toContain(companySites.noGroups)
    expect(wrapper.get('form input').element.value).toBe('30')
    data['/my-sites/7/groups'] = []
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(companySites.noGroupsHint)
  })

  it('shows inactive sites as read-only and recognizes fixed overrides', async () => {
    data['/my-sites'] = [{ ...site, status: 'pending' }]
    data['/my-sites/7/groups'] = [{ ...group, sell_multiplier: 2 }]
    const wrapper = await render(SubsitePricingView)
    expect(wrapper.text()).toContain(companySites.inactiveHint)
    expect(wrapper.text()).toContain(companySites.fixedPrice)
    expect(wrapper.get('form input').attributes('disabled')).toBeDefined()
    expect(wrapper.get('tbody button').attributes('disabled')).toBeDefined()
  })
})

describe('Subsite customers and settlements', () => {
  it('opens the owner wallet and reuses the operation ID after an interrupted redemption', async () => {
    const page = await render(SubsiteCustomersView)
    const wallet = page.get('[data-testid=commission-wallet]')
    expect(wallet.text()).toContain(companySites.wallet.title)
    expect(wallet.text()).toContain('$4.50')
    expect(wallet.find('[name=reason]').exists()).toBe(false)
    expect(wallet.find('[name=subsite_id]').exists()).toBe(false)
    await wallet.get('[name=action]').setValue('redeem_issue')
    const amount = wallet.get('[name=amount]')
    const submit = async () => { await wallet.findAll('form')[1].trigger('submit'); await flushPromises() }
    await amount.setValue('-1')
    await submit()
    expect(client.post).not.toHaveBeenCalled()
    await amount.setValue('1.25')
    client.post.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({ data: { code: 'demo-code' } })
    await submit()
    expect(wallet.get('[role=alert]').text()).toBe('Offline')
    await submit()
    const operation = client.post.mock.calls[0][1].operation_id
    expect(operation.length).toBeGreaterThanOrEqual(8)
    const call = ['/my-sites/7/commissions', { source: 'redeem_issue', amount: '1.25', reason: '', operation_id: operation }]
    expect(client.post.mock.calls).toEqual([call, call])
    expect(wallet.get('output').text()).toBe('demo-code')
  })

  it('shows customer balances, all totals and ledger details', async () => {
    data['/my-sites/7/customers'] = [
      { id: 9, username: 'Ava', email: 'ava@example.com', balance: 30, status: 'active' },
      { id: 23, username: '', email: 'lee@example.com', balance: 0.0035, status: 'disabled' },
    ]
    data['/my-sites/7/ledger'] = {
      totals: { commission: 15, pending: 5, settled: 10 },
      entries: [
        pendingEntry,
        { ...pendingEntry, id: 72, created_at: '2026-01-01T14:10:00', actual_cost: 20, purchase_amount: 10, commission_amount: 10, settlement_status: 'settled' },
      ]
    }
    const wrapper = await render(SubsiteCustomersView)
    const totals = wrapper.get('dl')
    expect(totals.findAll('dt').map(item => item.text())).toEqual([companySites.commission, companySites.pending, companySites.settled])
    expect(totals.findAll('dd').map(item => item.text())).toEqual(['$15.00', '$5.00', '$10.00'])
    for (const value of ['Ava', '$30.00', '$24.00', '$19.00', companySites.settlementHint]) expect(wrapper.text()).toContain(value)
    expect(wrapper.findAll('tbody')[1].text()).toContain(companySites.pending)
    const customer = wrapper.get('[data-row-id="9"]')
    expect(customer.text()).toContain('#9 · ava@example.com')
    expect(customer.get('[data-status="active"]').text()).toBe(common.common.active)
    const disabled = wrapper.get('[data-row-id="23"]')
    expect(disabled.text()).toContain('lee@example.com')
    expect(disabled.text()).toContain('#23')
    expect(disabled.get('[data-status="disabled"]').text()).toBe(common.common.disabled)
    expect(disabled.text()).toContain('$0.0035')
    expect(wrapper.get('[data-row-id="81"]').findAll('td').map(cell => cell.text()))
      .toEqual(['2026-01-02 12:05', '#9', '$24.00', '$19.00', '$5.00', companySites.pending])
    expect(wrapper.get('[data-row-id="72"] [data-status="settled"]').text()).toBe(companySites.settled)
  })

  it('does not treat a failed request as an unopened site and retries to empty tables', async () => {
    client.get.mockRejectedValueOnce(new Error('Offline'))
    const wrapper = await render(SubsiteCustomersView)
    expect(wrapper.get('[role="alert"]').text()).toContain('Offline')
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(companySites.noCustomers)
    expect(wrapper.text()).toContain(companySites.noEntries)
  })

  it('pages mobile customers independently of the current ledger and wallet', async () => {
    vi.stubGlobal('innerWidth', 390)
    const customer = { id: 51, username: 'Lee', email: 'lee@example.com', balance: -0.0025, status: 'active' }
    data['/my-sites/7/customers'] = Array.from({ length: 50 }, (_, i) => ({
      ...customer, id: i + 1, username: `User ${i}`, email: `user${i}@example.com`, balance: 0,
    }))
    data['/my-sites/7/ledger'] = { totals: { commission: 5, pending: 5, settled: 0 }, entries: [pendingEntry] }
    const wrapper = await render(SubsiteCustomersView)
    const next = wrapper.findAll('button').find(button => button.text() === common.common.next)!
    client.get.mockClear()
    data['/my-sites/7/customers'] = [customer]
    await next.trigger('click')
    await flushPromises()
    expect(client.get.mock.calls).toEqual([['/my-sites/7/customers', { params: { page: 2, page_size: 50 } }]])
    expect(next.element.disabled).toBe(true)
    expect(wrapper.get('[data-field="username"]').text()).toContain('#51 · lee@example.com')
    expect(wrapper.get('[data-field="balance"]').text()).toContain('-$0.0025')
    expect(wrapper.get('[data-field="user_id"]').text()).toContain('#9')
    expect(wrapper.get('[data-field="commission_amount"]').text()).toContain('$5.00')
    expect(wrapper.get('[data-testid=commission-wallet]').text()).toContain('$4.50')
  })
})
