import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory, RouterView } from 'vue-router'
import { createI18n } from 'vue-i18n'
import { createPinia } from 'pinia'
import core from '@/i18n/locales/en/core'
import personal from '@/i18n/locales/en/personal'
import KeysView from '../KeysView.vue'

const api = vi.hoisted(() => ({ groups: vi.fn(), create: vi.fn(), settings: vi.fn(), error: vi.fn() }))
vi.mock('@/api', () => ({
  keysAPI: { list: async () => ({ items: [], total: 0, pages: 1 }), create: api.create },
  userGroupsAPI: { getAvailable: api.groups, getUserGroupRates: async () => ({}) },
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: true, user: { id: 37 } }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ fetchPublicSettings: api.settings, showSuccess: vi.fn(), showError: api.error }) }))
enableAutoUnmount(afterEach)

const groups = [
  { id: 1, platform: 'anthropic', name: 'Writing' },
  { id: 5, platform: 'openai', name: 'Disabled', status: 'inactive' },
  { id: 6, platform: 'openai', name: 'Claude only', claude_code_only: true },
  { id: 7, platform: 'openai', name: 'Project A' },
  { id: 8, platform: 'openai', name: 'Project B' },
  { id: 9, platform: 'grok', name: 'Research' },
  { id: 10, platform: 'gemini', name: 'Translation' },
  { id: 11, platform: 'deepseek', name: 'Reasoning' },
].map(group => ({ status: 'active', rate_multiplier: 1, ...group }))
const link = '/keys?create=1&returnTo=connect'
const submit = '[data-testid="key-form-submit"]'
const missing = '[data-testid="key-group-unavailable"]'
const formName = '[data-testid="key-form-name"]'

// Exercise real query decoding, router.replace, Select, and the full create form. Only the API and unrelated panels are stubbed.
async function render(path: string) {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/keys', component: KeysView }, { path: '/connect', component: { template: '<main />' } },
  ] })
  await router.push(path)
  await router.isReady()
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en: { ...core, ...personal } } })
  const view = mount(RouterView, { attachTo: document.body, global: {
    plugins: [router, createPinia(), i18n],
    stubs: {
      AppLayout: { template: '<main><slot name="actions" /><slot /></main>' },
      TablePageLayout: { template: '<section><slot name="table" /></section>' },
      UserKeyRiskNotices: true, KeyWorkbench: true, KeyConnectionDialogs: true, BulkEditKeysModal: true,
      ApiKeyModelPolicyDialog: true, Teleport: true,
    },
  } })
  await flushPromises()
  const choose = async (name: string) => {
    await view.get('#key-form-group').trigger('click')
    await flushPromises()
    const option = view.findAll('[role="option"]').find(item => item.text().includes(name))
    if (!option) throw new Error(`Missing group option ${name}`)
    await option.trigger('click')
  }
  const save = async () => {
    await view.get(submit).trigger('click')
    await flushPromises()
    return router.currentRoute.value.query
  }
  return { view, router, choose, save }
}

beforeEach(() => {
  api.error.mockReset()
  api.settings.mockReset().mockResolvedValue({})
  api.groups.mockReset().mockResolvedValue(groups)
  api.create.mockReset().mockImplementation(async (name, group_id) => ({ id: 91, name, key: 'fixture-private', group_id, group: groups.find(group => group.id === group_id) }))
})

describe('Create a personal key from a model or client link', () => {
  it('shows the target app without a model and returns the recommended key to Magpie', async () => {
    api.settings.mockResolvedValue({ quick_key_default_groups: { openai: 8 } })
    const { view, save, router } = await render(`${link}&client=magpie`)
    expect(view.get('.modal-title').text()).toContain('Magpie')
    expect(view.get('#key-form-group').text()).toContain('Project B')
    expect(view.find('[data-testid="key-form-copy"]').exists()).toBe(false)
    expect(await save()).toEqual({ client: 'magpie', key: '91' })
    expect(router.currentRoute.value.path).toBe('/connect')
    expect(api.create.mock.calls[0].slice(0, 2)).toEqual(['Magpie', 8])
  })

  it('does not bind a Claude-only group as the primary group for Magpie', async () => {
    api.settings.mockResolvedValue({ quick_key_default_groups: { openai: 7 } })
    const { view, choose, save } = await render(`${link}&client=magpie&group_id=6`)
    expect(view.get('#key-form-group').attributes('aria-invalid')).toBe('true')
    expect(view.get<HTMLButtonElement>(submit).element.disabled).toBe(true)
    await choose('Project A')
    expect(await save()).toEqual({ client: 'magpie', key: '91', group_id: '7' })
  })

  it('keeps Claude Code when the saved group would otherwise open Codex', async () => {
    api.groups.mockResolvedValue([{ ...groups.find(group => group.id === 7), allow_messages_dispatch: true }])
    api.create.mockResolvedValue({ id: 91, group_id: 7 })
    const { view, save } = await render(`${link}&group_id=7`)
    expect(view.get('.modal-title').text()).toContain('Claude Code')
    expect(await save()).toEqual({ key: '91', group_id: '7', client: 'claude' })
  })

  it('allows an import-only group for a linked CC Switch app without enabling manual setup', async () => {
    const { view, save } = await render(`${link}&client=claude&tool=ccswitch&group_id=7`)
    expect(view.get('#key-form-group').text()).toContain('Project A')
    expect(await save()).toEqual({ key: '91', client: 'claude', tool: 'ccswitch', group_id: '7' })
  })

  it('preserves an explicit CC Switch choice when creating a replacement key from a desktop link', async () => {
    const { save, router } = await render(`${link}&client=claude&tool=ccswitch&model=claude-sonnet-5-5`)
    expect(await save()).toEqual({ key: '91', client: 'claude', tool: 'ccswitch', model: 'claude-sonnet-5-5' })
    expect(router.currentRoute.value.path).toBe('/connect')
  })

  it.each(['manual', 'magpie'])('returns to the selected %s method with the new primary group', async tool => {
    const { choose, save } = await render(`${link}&client=codex&tool=${tool}&group_id=7&model=org%2Forg%2Bv2`)
    await choose('Project B')
    expect(await save()).toEqual({ key: '91', client: 'codex', tool, group_id: '8', model: 'org/org+v2' })
  })

  it('returns to setup without creating a key or carrying unrelated query parameters', async () => {
    const { view, router } = await render(`${link}&client=magpie&group_id=7&model=gpt-xxx&keep=yes`)
    await view.get('.key-back').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/connect')
    expect(router.currentRoute.value.query).toEqual({ client: 'magpie', group_id: '7', model: 'gpt-xxx' })
    expect(api.create).not.toHaveBeenCalled()
  })

  it('requires a fresh selection when leaving a replacement draft after changing groups', async () => {
    const { view, router, choose } = await render(`${link}&client=codex&key=81&tool=manual&group_id=7&model=org%2Fv1`)
    await choose('Project B')
    await view.get('.key-back').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ client: 'codex', tool: 'manual', group_id: '8', pick: '1' })
    expect(api.create).not.toHaveBeenCalled()
  })

  it('keeps the requested group ahead of site defaults, then returns the saved ID and decoded model only', async () => {
    api.settings.mockResolvedValue({ quick_key_default_groups: { openai: 8 } })
    const { view, router, save } = await render(`${link}&client=codex&group_id=7&model=org%2Fgpt%2Bv1%3A4&keep=yes#original`)
    expect(router.currentRoute.value.fullPath).toBe('/keys?keep=yes#original')
    expect(view.get('#key-form-group').text()).toContain('Project A')
    expect(view.get('[data-testid="key-creation-model"]').text()).toContain('org/gpt+v1:4')
    expect(api.create).not.toHaveBeenCalled()
    expect(await save()).toEqual({ key: '91', client: 'codex', group_id: '7', model: 'org/gpt+v1:4' })
    expect(router.currentRoute.value.path).toBe('/connect')
    expect(api.create.mock.calls[0].slice(0, 2)).toEqual(['Project A', 7])
    expect(api.create.mock.calls[0][9]).toEqual([7])
    expect(router.currentRoute.value.fullPath).not.toContain('fixture-private')
  })

  it.each(['5', '999'])('requires a manual selection for inaccessible group %s, even with a site default', async id => {
    api.settings.mockResolvedValue({ quick_key_default_groups: { openai: 7 } })
    const { view, choose, save } = await render(`${link}&client=codex&group_id=${id}&model=gpt-xxx`)
    expect(view.get(missing).text()).toContain('unavailable')
    expect(view.get<HTMLButtonElement>(submit).element.disabled).toBe(true)
    await view.get('#key-form').trigger('submit')
    expect(api.create).not.toHaveBeenCalled()
    await choose('Project B')
    expect(view.find(missing).exists()).toBe(false)
    expect(await save()).toEqual({ key: '91', client: 'codex', model: 'gpt-xxx', group_id: '8' })
    expect(api.create.mock.calls[0][1]).toBe(8)
  })

  it('retains the new primary group and typed name when the original is still a secondary group', async () => {
    const { view, choose, save } = await render(`${link}&client=codex&group_id=7&model=gpt-xxx`)
    await view.get(formName).setValue('Manual name')
    await choose('Project B')
    await view.get('[data-testid="key-additional-groups"] summary').trigger('click')
    await view.get('input[type="checkbox"][value="7"]').setValue(true)
    expect(await save()).toEqual({ key: '91', client: 'codex', model: 'gpt-xxx', group_id: '8' })
    expect(api.create.mock.calls[0].slice(0, 2)).toEqual(['Manual name', 8])
    expect(api.create.mock.calls[0][9]).toEqual([8, 7])
  })

  it.each([
    ['&client=codex', 'Project A', 'codex'], ['&client=gemini', 'Translation', 'gemini'],
    ['&client=dsh', 'Reasoning', 'dsh'], ['&client=claude', 'Writing', undefined], ['', 'Writing', undefined],
    ['&client=codex&group_id=7x&model=bad%20name', 'Project A', 'codex'],
    ['&client=codex&group_id=8&group_id=7&model=a&model=b', 'Project A', 'codex'],
    ['&client=bad&group_id=9007199254740992&model=%0A', 'Writing', undefined],
  ])('resolves the native client and discards malformed query values in %s', async (extra, expected, client) => {
    const { view, save } = await render(link + extra)
    expect(view.get('#key-form-group').text()).toContain(expected)
    expect(view.find('[data-testid="key-creation-model"]').exists()).toBe(false)
    expect(await save()).toEqual(client ? { key: '91', client } : { key: '91' })
  })

  it('keeps an explicit non-native group through a failed lookup and a retry without losing the draft', async () => {
    api.groups.mockRejectedValueOnce(new Error('Offline'))
    const { view, save } = await render(`${link}&client=codex&group_id=10&model=gemini-3-pro`)
    expect(view.find(missing).exists()).toBe(false)
    expect(view.get<HTMLButtonElement>(submit).element.disabled).toBe(true)
    await view.get(formName).setValue('Keep this name')
    await view.get('[data-test="retry-group-pricing"]').trigger('click')
    await flushPromises()
    expect(view.get('#key-form-group').text()).toContain('Translation')
    expect(await save()).toEqual({ key: '91', client: 'codex', model: 'gemini-3-pro', group_id: '10' })
    expect(api.create.mock.calls[0].slice(0, 2)).toEqual(['Keep this name', 10])
  })

  it('does not carry an unconfirmed group filter when the saved binding differs', async () => {
    api.create.mockResolvedValueOnce({ id: 92, group_id: 8 })
    const { save } = await render(`${link}&client=codex&group_id=7&model=gpt-xxx`)
    expect(await save()).toEqual({ key: '92', client: 'codex', model: 'gpt-xxx' })
  })

  it('keeps the name selection intact when pricing resolves between focus and typing', async () => {
    let resolve!: (rows: typeof groups) => void
    api.groups.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const { view, save } = await render(`${link}&client=codex&group_id=7`)
    const name = view.get<HTMLInputElement>(formName).element
    name.focus()
    name.select()
    resolve(groups)
    await flushPromises()
    name.setRangeText('My laptop')
    name.dispatchEvent(new Event('input', { bubbles: true }))
    await save()
    expect(api.create.mock.calls[0].slice(0, 2)).toEqual(['My laptop', 7])
  })

  it('does not let a previous catalog or late response restore a dismissed draft', async () => {
    let finish!: (rows: typeof groups) => void
    api.groups.mockResolvedValueOnce(groups).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const { view, router } = await render(`${link}&client=codex&group_id=7&model=gpt-xxx`)
    await view.get('.modal-close').trigger('click')
    await router.push(`${link}&client=codex&group_id=8&model=second`)
    await flushPromises()
    expect(view.get('#key-form-group').text()).not.toContain('Project B')
    expect(view.get<HTMLButtonElement>(submit).element.disabled).toBe(true)
    await view.get('.modal-close').trigger('click')
    expect(router.currentRoute.value.fullPath).toBe('/keys')
    await view.get('[data-testid="keys-create-btn"]').trigger('click')
    finish(groups.filter(group => group.id === 8))
    await flushPromises()
    expect(view.find('[data-testid="key-creation-model"]').exists()).toBe(false)
    expect(view.get('#key-form-group').text()).toContain('Writing')
    expect(view.find('[data-testid="key-form-copy"]').exists()).toBe(true)
    expect(api.create).not.toHaveBeenCalled()
  })
})
