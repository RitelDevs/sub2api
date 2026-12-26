import { createPinia } from 'pinia'
import { nextTick } from 'vue'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChannelMonitor } from '@/api/admin/channelMonitor'
import MonitorFormDialog from '../MonitorFormDialog.vue'

const { create, update, accounts, getById, templates, keys, rates, showError, showSuccess } = vi.hoisted(() => ({
  create: vi.fn(), update: vi.fn(), accounts: vi.fn(), getById: vi.fn(), templates: vi.fn(),
  keys: vi.fn(), rates: vi.fn(), showError: vi.fn(), showSuccess: vi.fn(),
}))
vi.mock('@/api/admin', () => ({ adminAPI: {
  channelMonitor: { create, update }, channelMonitorTemplate: { list: templates },
  accounts: { list: accounts, getById },
} }))
vi.mock('@/api/keys', () => ({ keysAPI: { list: keys } }))
vi.mock('@/api/groups', () => ({ userGroupsAPI: { getUserGroupRates: rates } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: null }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({
  cachedPublicSettings: { channel_monitor_default_interval_seconds: 90 }, showError, showSuccess,
}) }))
vi.mock('vue-i18n', async (original) => ({
  ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }),
}))

const monitor = (overrides: Partial<ChannelMonitor> = {}): ChannelMonitor => ({
  id: 12, name: 'My monitor', provider: 'openai', api_mode: 'responses', check_mode: 'probe',
  account_id: null, endpoint: 'https://example.test', api_key_masked: 'sk-***', stream: true,
  primary_model: 'primary', extra_models: ['secondary'], group_name: 'Production',
  interval_seconds: 45, jitter_seconds: 10, enabled: false, template_id: null,
  extra_headers: {}, body_override_mode: 'off', body_override: null,
  last_checked_at: null, created_by: 1, created_at: '', updated_at: '', primary_status: '',
  primary_latency_ms: null, availability_7d: 0, extra_models_status: [], ...overrides,
})

function openDialog(value: ChannelMonitor | null = null) {
  return mount(MonitorFormDialog, {
    attachTo: document.body,
    props: { show: true, monitor: value },
    global: { plugins: [createPinia()], stubs: {
      BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
      ProviderIcon: true, GroupBadge: true,
    } },
  })
}
const account = '[data-testid="monitor-linked-account"] button'
const mode = (name: string) => `[data-testid="monitor-check-mode-${name}"]`
const provider = (name: string) => `[data-testid="monitor-provider-${name}"]`
const submit = async (wrapper: VueWrapper) => {
  await wrapper.get('#channel-monitor-form').trigger('submit')
  await flushPromises()
}
async function selectOption(wrapper: VueWrapper, selector: string, label: string) {
  await wrapper.get(selector).trigger('click')
  const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')]
  const option = options.find(item => item.textContent?.includes(label))
  expect(option, `available options: ${options.map(item => item.textContent)}`).toBeDefined()
  option!.click()
  await nextTick()
}

enableAutoUnmount(afterEach)
afterEach(() => { document.body.replaceChildren() })
beforeEach(() => {
  vi.resetAllMocks()
  templates.mockResolvedValue({ items: [] })
  accounts.mockResolvedValue({ items: [] })
  create.mockResolvedValue({})
  update.mockResolvedValue({})
})

describe('monitor editor lifecycle', () => {
  it('replaces a quota draft on the same platform and ignores a late failed lookup', async () => {
    let reject!: (error: Error) => void
    getById.mockReturnValueOnce(new Promise((_, fail) => { reject = fail }))
    const quota = monitor({ check_mode: 'quota', account_id: 9 })
    const wrapper = openDialog(quota)
    await flushPromises()
    expect(getById).toHaveBeenCalledWith(9)
    accounts.mockResolvedValue({ items: [{ id: 9, name: 'Current account' }] })
    await wrapper.setProps({ monitor: { ...quota, id: 13 } })
    await flushPromises()
    reject(new Error('obsolete lookup'))
    await flushPromises()
    expect(wrapper.get(account).text()).toContain('Current account (#9)')
    expect(wrapper.text()).not.toContain('linkedAccountMissing')
    await submit(wrapper)
    expect(update).toHaveBeenCalledWith(13, expect.objectContaining({ account_id: 9 }))
  })

  it('cancels obsolete requests and recovers from a failed account list without losing the draft', async () => {
    accounts.mockReturnValueOnce(new Promise(() => {})).mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: [{ id: 5, name: 'Available' }] })
    const wrapper = openDialog()
    await wrapper.get(mode('quota')).trigger('click')
    const signal = accounts.mock.calls[0][3].signal
    await wrapper.get(provider('openai')).trigger('click')
    await flushPromises()
    expect(signal.aborted).toBe(true)
    expect(wrapper.text()).toContain('admin.accounts.failedToLoad')
    expect(wrapper.text()).not.toContain('linkedAccountEmpty')
    await wrapper.get('[data-testid="monitor-linked-account"] [role="alert"] button').trigger('click')
    await flushPromises()
    await selectOption(wrapper, account, 'Available')
    await wrapper.get(mode('probe')).trigger('click')
    expect(accounts.mock.calls[2][3].signal.aborted).toBe(true)
    expect(wrapper.find(account).exists()).toBe(false)
  })

  it('retries after validation and save errors, blocks duplicate submits, and emits saved before close', async () => {
    const events: string[] = []
    const wrapper = openDialog(monitor())
    await wrapper.setProps({ onSaved: () => events.push('saved'), onClose: () => events.push('close') })
    const name = wrapper.get<HTMLInputElement>('input[type="text"]')
    await name.setValue('   ')
    await submit(wrapper)
    expect(showError).toHaveBeenCalledWith('admin.channelMonitor.nameRequired')
    expect(document.activeElement).toBe(name.element)
    expect(update).not.toHaveBeenCalled()
    await name.setValue('  Edited  ')
    update.mockRejectedValueOnce({ message: 'Save failed' })
    await submit(wrapper)
    expect(showError).toHaveBeenLastCalledWith('Save failed')
    expect(name.element.value).toBe('  Edited  ')
    expect(events).toEqual([])
    let finish!: () => void
    update.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
    await submit(wrapper)
    await submit(wrapper)
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    expect(update).toHaveBeenCalledTimes(2)
    expect(update.mock.calls[1][1]).toEqual(expect.objectContaining({ name: 'Edited', clear_template: true, account_id: 0 }))
    expect(update.mock.calls[1][1]).not.toHaveProperty('api_key')
    expect(update.mock.calls[1][1]).not.toHaveProperty('template_id')
    finish()
    await flushPromises()
    expect(events).toEqual(['saved', 'close'])
  })

  it('does not close a newly opened editor when a previous save completes', async () => {
    let finish!: () => void
    update.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
    const wrapper = openDialog(monitor())
    await submit(wrapper)
    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true, monitor: null })
    finish()
    await flushPromises()
    expect(wrapper.emitted('saved')).toEqual([[]])
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(wrapper.get<HTMLInputElement>('input[type="number"]').element.value).toBe('90')
    expect(wrapper.get<HTMLInputElement>('input[type="password"]').element.required).toBe(true)
    expect(wrapper.text()).not.toContain('sk-***')
  })
})

describe('monitor settings and save contracts', () => {
  it('keeps the real footer associated with native probe requirements and interval bounds', async () => {
    const wrapper = openDialog()
    const form = wrapper.get<HTMLFormElement>('form').element
    const button = wrapper.get<HTMLButtonElement>('button[type="submit"]').element
    expect(button.form).toBe(form)
    const [interval, jitter] = wrapper.findAll<HTMLInputElement>('input[type="number"]')
    expect(interval.element.value).toBe('90')
    expect(interval.element.min).toBe('15')
    expect(interval.element.max).toBe('3600')
    await interval.setValue(27)
    await jitter.setValue(13)
    expect(jitter.element.max).toBe('12')
    expect(jitter.element.validity.rangeOverflow).toBe(true)
    await jitter.setValue(12)
    expect(jitter.element.checkValidity()).toBe(true)
    await wrapper.get('input[type="text"]').setValue('Test')
    await wrapper.get('[data-testid="monitor-primary-model"]').setValue('model')
    expect(form.checkValidity()).toBe(false)
    await wrapper.get('[data-testid="monitor-endpoint"]').setValue('https://service.test')
    expect(form.checkValidity()).toBe(false)
    await wrapper.get('input[type="password"]').setValue('test-only')
    expect(form.checkValidity()).toBe(true)
    await jitter.setValue('')
    button.click()
    await flushPromises()
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ interval_seconds: 27, jitter_seconds: 0 }))
  })

  it('navigates modes by keyboard and clears probe values in a quota-only request', async () => {
    accounts.mockResolvedValue({ items: [{ id: 81, name: 'Quota source' }] })
    const wrapper = openDialog()
    await wrapper.get('input[type="text"]').setValue('  Quota  ')
    await wrapper.get(provider('grok')).trigger('click')
    await wrapper.get('input[type="password"]').setValue('unused')
    await wrapper.get('[data-testid="monitor-stream-probe"]').setValue(true)
    await wrapper.get(mode('probe')).trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(wrapper.get(mode('quota')).attributes('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(wrapper.get(mode('quota')).element)
    expect(wrapper.find('input[type="password"]').exists()).toBe(false)
    await submit(wrapper)
    expect(create).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalledWith('admin.channelMonitor.linkedAccountRequired')
    expect(document.activeElement).toBe(wrapper.get(account).element)
    await selectOption(wrapper, account, 'Quota source')
    await submit(wrapper)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Quota', account_id: 81, check_mode: 'quota', endpoint: '', api_key: '', stream: false,
      primary_model: 'quota', extra_models: [], template_id: null, enabled: true,
    }))
    expect(showSuccess).toHaveBeenCalledWith('admin.channelMonitor.createSuccess')
    expect(wrapper.emitted('saved')).toEqual([[]])
    expect(wrapper.emitted('close')).toEqual([[]])
  })

  it('keeps a quota binding when adding probes and never uses the stored quota placeholder as a model', async () => {
    accounts.mockResolvedValue({ items: [{ id: 8, name: 'Source' }] })
    const wrapper = openDialog(monitor({ check_mode: 'quota', account_id: 8, primary_model: 'quota' }))
    await flushPromises()
    await wrapper.get(mode('quota_probe')).trigger('click')
    const primary = wrapper.get<HTMLInputElement>('[data-testid="monitor-primary-model"]')
    expect(primary.element.value).toBe('')
    await primary.setValue('  ')
    await submit(wrapper)
    expect(showError).toHaveBeenCalledWith('admin.channelMonitor.primaryModelRequired')
    expect(document.activeElement).toBe(primary.element)
    expect(update).not.toHaveBeenCalled()
    await primary.setValue('  new-primary ')
    await wrapper.get('input[type="password"]').setValue('  replacement  ')
    await submit(wrapper)
    expect(update).toHaveBeenCalledWith(12, expect.objectContaining({
      account_id: 8, check_mode: 'quota_probe', primary_model: 'new-primary', api_key: 'replacement',
    }))
  })

  it('excludes incompatible templates and removes only the link when choosing no template', async () => {
    const template = {
      id: 13, name: 'response-template', provider: 'openai', api_mode: 'responses',
      extra_headers: { 'X-A': 'value' }, body_override_mode: 'merge', body_override: { count: 20 },
    }
    templates.mockResolvedValue({ items: [
      template, { ...template, id: 14, name: 'other-api', api_mode: 'chat_completions' },
      { ...template, id: 15, name: 'other-platform', provider: 'grok' },
    ] })
    const wrapper = openDialog(monitor())
    await flushPromises()
    const picker = 'details button[aria-haspopup="listbox"]'
    await wrapper.get(picker).trigger('click')
    const options = document.querySelectorAll<HTMLElement>('[role="option"]')
    expect(options).toHaveLength(2)
    expect(options[1].textContent).toContain('response-template · admin.channelMonitor.form.apiModeResponses')
    options[1].click()
    await nextTick()
    await submit(wrapper)
    expect(update).toHaveBeenCalledWith(12, expect.objectContaining({
      template_id: 13, extra_headers: template.extra_headers, body_override: { count: 20 }, body_override_mode: 'merge',
    }))
    expect(update.mock.calls[0][1]).not.toHaveProperty('clear_template')
    await selectOption(wrapper, picker, 'templateField.none')
    const body = wrapper.get('details textarea')
    await body.setValue('{"count":30}')
    await body.trigger('blur')
    await submit(wrapper)
    expect(update).toHaveBeenLastCalledWith(12, expect.objectContaining({
      clear_template: true, extra_headers: template.extra_headers, body_override: { count: 30 },
    }))
    expect(update.mock.calls[1][1]).not.toHaveProperty('template_id')
    expect(template.body_override.count).toBe(20)
  })

  it('resets the request snapshot only on protocol or provider changes, keeping custom probe inputs', async () => {
    const source = monitor({ template_id: 13, extra_headers: { 'X-Old': 'value' }, body_override_mode: 'merge', body_override: { count: 20 } })
    const wrapper = openDialog(source)
    await wrapper.get('input[type="password"]').setValue('custom')
    await wrapper.get(provider('openai')).trigger('click')
    await submit(wrapper)
    expect(update).toHaveBeenCalledWith(12, expect.objectContaining({
      template_id: 13, extra_headers: source.extra_headers, body_override: source.body_override, api_key: 'custom',
    }))
    await wrapper.get('[data-testid="monitor-api-mode-responses"]').trigger('keydown', { key: 'Home' })
    await submit(wrapper)
    expect(update).toHaveBeenLastCalledWith(12, expect.objectContaining({
      api_mode: 'chat_completions', clear_template: true, extra_headers: {}, body_override_mode: 'off', body_override: null, api_key: 'custom',
    }))
    await wrapper.setProps({ monitor: { ...source, id: 14 } })
    await wrapper.get('input[type="password"]').setValue('other')
    await wrapper.get(provider('gemini')).trigger('click')
    await submit(wrapper)
    expect(update).toHaveBeenLastCalledWith(14, expect.objectContaining({
      provider: 'gemini', endpoint: source.endpoint, primary_model: source.primary_model, stream: false,
      clear_template: true, extra_headers: {}, body_override: null, api_mode: 'chat_completions',
    }))
    expect(update.mock.calls[2][1]).not.toHaveProperty('api_key')
    expect(source.extra_headers).toEqual({ 'X-Old': 'value' })
  })

  it('fills the current domain, filters the key picker, and adds extra models without submitting on Enter', async () => {
    const key = { id: 1, status: 'active', group: { id: 2, platform: 'anthropic', name: 'Group' }, key: 'synthetic', name: 'Usable' }
    keys.mockResolvedValue({ items: [
      key, { ...key, id: 2, status: 'inactive' }, { ...key, id: 3, expires_at: '2000-01-01' },
      { ...key, id: 4, group: { platform: 'openai' } },
    ] })
    rates.mockResolvedValue({ 2: 1.5 })
    const wrapper = openDialog()
    await wrapper.get('input[type="text"]').setValue('Probe')
    await wrapper.get('[data-testid="monitor-primary-model"]').setValue('primary')
    const action = (name: string) => wrapper.findAll('form button').find(b => b.text() === `admin.channelMonitor.form.${name}`)!
    await action('useCurrentDomain').trigger('click')
    const input = wrapper.get('fieldset input[type="text"]')
    await input.setValue('extra')
    await input.trigger('keydown', { key: 'Enter' })
    await action('useMyKey').trigger('click')
    await flushPromises()
    expect(keys).toHaveBeenCalledWith(1, 100, { status: 'active' })
    expect(rates).toHaveBeenCalledOnce()
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    await wrapper.get('button[aria-label="Usable (#1)"]').trigger('click')
    expect(create).not.toHaveBeenCalled()
    expect(wrapper.find('tbody').exists()).toBe(false)
    await submit(wrapper)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      endpoint: window.location.origin, api_key: 'synthetic', extra_models: ['extra'],
    }))
  })
})
