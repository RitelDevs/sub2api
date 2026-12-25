import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { reactive, ref } from 'vue'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { ApiKey, Group } from '@/types'
import ConnectHubView from '../ConnectHubView.vue'
import UseKeyModal from '@/components/keys/UseKeyModal.vue'
import { APPLICATION_IDS } from '@/data/connectHub'
import { setupTools } from '@/data/setupTools'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useNewFeatureNoticeStore } from '@/stores/newFeatureNotices'

const mocks = vi.hoisted(() => ({ list: vi.fn(), getById: vi.fn(), settings: vi.fn(), auth: { user: { id: 41 } as { id: number } | null, isAdmin: false, isAuthenticated: true, isSessionPending: false, sessionIdentity: 1 } }))
vi.mock('@/api/keys', () => ({ keysAPI: { list: mocks.list, getById: mocks.getById } }))
vi.mock('@/api/auth', () => ({ authAPI: { getPublicSettings: mocks.settings } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mocks.auth }))
const locale = ref('en')
vi.mock('vue-i18n', async (original) => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key, locale }), I18nT: { template: '<p><slot name="command" /></p>' } }))
enableAutoUnmount(afterEach)
const key = (id: number, platform = 'anthropic', rest = {}): ApiKey => ({
  id, name: `Fictional Key ${id}`, key: `fixture-only-${id}`, user_id: 41,
  status: 'active', group: { id: 1, name: 'Fictional group', platform, status: 'active' } as Group,
  group_id: 1, quota: 0, quota_used: 0, expires_at: null, ...rest
} as ApiKey)
function groupedKey(id: number, primary: number, additional: number[] = []) {
  const record = key(id, 'openai')
  return { ...record, group_id: primary, group_ids: [primary, ...additional], group: { ...record.group!, id: primary, name: `Group ${primary}` } }
}
const result = (items: ApiKey[], total = items.length) => ({ items, total })
async function render(url = '/connect', pinia = createPinia()) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/connect', component: ConnectHubView }, { path: '/keys', component: { template: '<div />' } }] })
  await router.push(url)
  await router.isReady()
  const wrapper = mount(ConnectHubView, { global: { plugins: [pinia, router], stubs: { AppLayout: { template: '<main><slot name="actions" /><slot /></main>' }, UseKeyModal: true } } })
  await flushPromises()
  return { wrapper, router }
}
const pickClient = async (wrapper: Awaited<ReturnType<typeof render>>['wrapper'], id: string) => {
  await wrapper.get(`[data-testid="connect-agent-card-${id}"]`).trigger('click')
}
beforeEach(() => {
  localStorage.clear()
  locale.value = 'en'
  mocks.auth = reactive({ user: { id: 41 }, isAdmin: false, isAuthenticated: true, isSessionPending: false, sessionIdentity: 1 })
  mocks.list.mockReset().mockResolvedValue(result([key(1), key(2, 'openai'), key(3, 'gemini')]))
  mocks.getById.mockReset()
  mocks.settings.mockReset().mockResolvedValue({ api_base_url: 'https://gateway.example.invalid', site_name: 'Fictional site', hide_ccs_import_button: false })
})
afterEach(() => vi.restoreAllMocks())
describe('Connection hub (upstream SEC-3/5/11 scenarios adapted to native Key API)', () => {
  it('recommends Magpie first, with separate public downloads and no implicit selection', async () => {
    const { wrapper } = await render()
    const choices = wrapper.findAll('[data-testid^="connect-agent-card-"]')
    expect(choices.slice(0, 2).map(choice => choice.attributes('data-testid'))).toEqual([
      'connect-agent-card-magpie', 'connect-agent-card-ccswitch',
    ])
    expect(choices[0].text()).toContain('connectHub.recommended')
    expect(choices[1].text()).not.toContain('connectHub.recommended')
    expect(choices.slice(2).map(choice => choice.attributes('data-testid')).sort()).toEqual(
      APPLICATION_IDS.map(id => `connect-agent-card-${id}`).sort(),
    )
    expect(wrapper.findAll('.connect-choices a').map(link => link.attributes('href'))).toEqual([
      setupTools.magpie.download, setupTools.ccswitch.download,
    ])
    locale.value = 'zh-Hant-HK'
    await flushPromises()
    expect(wrapper.findAll('.connect-choices a').map(link => link.attributes('href'))).toEqual([
      setupTools.magpie.zh, setupTools.ccswitch.zh,
    ])
    expect(wrapper.find('#connect-key').exists()).toBe(false)
  })
  it('opens Magpie steps for the selected key’s native application without importing or exposing the key', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const { wrapper, router } = await render()
    await pickClient(wrapper, 'magpie')
    expect(wrapper.get('[data-testid=connect-create]').attributes('href')).toBe('/keys?create=1&returnTo=connect&client=magpie')
    expect(wrapper.find('[data-testid=connect-import]').exists()).toBe(false)
    for (const [id, initialClient] of [['1', 'claude'], ['2', 'codex'], ['3', 'gemini']]) {
      await wrapper.get('#connect-key').setValue(id)
      expect(wrapper.findComponent(UseKeyModal).exists()).toBe(false)
      expect(wrapper.html()).not.toContain('fixture-only')
      await wrapper.get('[data-testid=connect-manual]').trigger('click')
      expect(wrapper.getComponent(UseKeyModal).props()).toMatchObject({ apiKey: `fixture-only-${id}`, initialClient, preferImport: false })
    }
    expect(open).not.toHaveBeenCalled()
    expect(JSON.stringify([localStorage, sessionStorage, router.currentRoute.value.fullPath])).not.toContain('fixture-only')
  })
  it('preserves Magpie, the primary group and model when creating a key and returning from the editor', async () => {
    mocks.list.mockResolvedValue(result([groupedKey(1, 3, [7])]))
    mocks.settings.mockResolvedValue({ ccs_import_config: { profiles: [] } })
    const { wrapper, router } = await render('/connect?client=magpie&group_id=7&model=vendor%2FModel%2BX')
    expect(wrapper.find('[data-testid=connect-agent-card-ccswitch]').exists()).toBe(false)
    expect(wrapper.find(`a[href="${setupTools.ccswitch.download}"]`).exists()).toBe(false)
    expect(wrapper.find('[data-testid=connect-manual]').exists()).toBe(false)
    await wrapper.get('[data-testid=connect-create]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ create: '1', returnTo: 'connect', client: 'magpie', group_id: '7', model: 'vendor/Model+X' })
    mocks.getById.mockResolvedValue(groupedKey(99, 7))
    await router.replace('/connect?client=magpie&group_id=7&model=vendor%2FModel%2BX&key=99')
    await flushPromises()
    expect(wrapper.get<HTMLSelectElement>('#connect-key').element.value).toBe('99')
    await wrapper.get('[data-testid=connect-manual]').trigger('click')
    expect(wrapper.getComponent(UseKeyModal).props()).toMatchObject({ initialClient: 'codex', initialModel: 'vendor/Model+X', apiKey: 'fixture-only-99', preferImport: false })
  })
  it('does not offer Magpie setup for restricted or unusable keys', async () => {
    const restricted = key(1)
    restricted.group!.claude_code_only = true
    mocks.list.mockResolvedValue(result([restricted, key(2, 'typesafe'), key(3, 'openai', { status: 'inactive' }), key(4, 'gemini', { pelican_self_test: true })]))
    const { wrapper } = await render('/connect?client=magpie')
    expect(wrapper.findAll('#connect-key option:disabled')).toHaveLength(5)
    expect(wrapper.find('[data-testid=connect-manual]').exists()).toBe(false)
    expect(wrapper.find('[data-testid=connect-import]').exists()).toBe(false)
    expect(wrapper.findComponent(UseKeyModal).exists()).toBe(false)
  })
  it('keeps the chosen CC Switch target in its tutorial without triggering a direct import', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    mocks.list.mockResolvedValue(result([key(1, 'antigravity')]))
    const { wrapper } = await render('/connect?client=ccswitch')
    await wrapper.findAll('[role=radio]')[1].trigger('click')
    await wrapper.get('[data-testid=connect-manual]').trigger('click')
    expect(wrapper.getComponent(UseKeyModal).props()).toMatchObject({ initialClient: 'gemini', preferImport: true })
    expect(open).not.toHaveBeenCalled()
  })
  it('only offers Claude Code for a Claude-only CC Switch import', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const records = [key(1, 'openai'), key(2, 'antigravity')]
    for (const record of records) record.group!.claude_code_only = true
    mocks.list.mockResolvedValue(result(records))
    const { wrapper } = await render('/connect?client=ccswitch')
    expect(wrapper.get('#connect-key option[value="1"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[role=radio]').exists()).toBe(false)
    await wrapper.get('[data-testid=connect-import]').trigger('click')
    expect(new URL(String(open.mock.calls[0][0])).searchParams.get('app')).toBe('claude')
  })
  it('selects native configuration for the chosen client without exposing secrets in the page', async () => {
    const { wrapper } = await render()
    expect(wrapper.html()).not.toContain('fixture-only')
    expect(wrapper.find('#connect-key').exists()).toBe(false)
    expect(wrapper.find('[data-testid=connect-manual]').exists()).toBe(false)
    await pickClient(wrapper, 'codex')
    expect(wrapper.get<HTMLSelectElement>('#connect-key').element.value).toBe('2')
    await wrapper.get('select#connect-key').setValue('2')
    await wrapper.get('[data-testid="connect-manual"]').trigger('click')
    expect(wrapper.getComponent(UseKeyModal).props()).toMatchObject({ apiKey: 'fixture-only-2', platform: 'openai', initialClient: 'codex', baseUrl: 'https://gateway.example.invalid' })
    await pickClient(wrapper, 'gemini')
    expect(wrapper.findComponent(UseKeyModal).exists()).toBe(false)
    expect(wrapper.get<HTMLSelectElement>('#connect-key').element.value).toBe('3')
    await wrapper.get('[data-testid=connect-manual]').trigger('click')
    expect(wrapper.getComponent(UseKeyModal).props('apiKey')).toBe('fixture-only-3')
  })
  it('disables unavailable keys and incompatible protocols', async () => {
    mocks.list.mockResolvedValue(result([key(1, 'openai'), key(2, 'anthropic', { status: 'inactive' }), key(3, 'anthropic', { expires_at: '2000-01-01T00:00:00Z' }), key(4, 'anthropic', { quota: 1, quota_used: 1 }), key(5, 'anthropic', { group: undefined })]))
    const { wrapper } = await render()
    await pickClient(wrapper, 'claude')
    expect(wrapper.findAll('#connect-key option')).toHaveLength(6)
    for (const option of wrapper.findAll('#connect-key option').slice(1)) expect(option.attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="connect-manual"]').exists()).toBe(false)
  })
  it('allows Claude only when the OpenAI group enables Messages dispatch', async () => {
    mocks.list.mockResolvedValue(result([key(1, 'openai', { group: { id: 1, name: 'Dispatch', platform: 'openai', status: 'active', allow_messages_dispatch: true } })]))
    const { wrapper } = await render()
    await pickClient(wrapper, 'claude')
    await wrapper.get('select#connect-key').setValue('1')
    await wrapper.get('[data-testid="connect-manual"]').trigger('click')
    expect(wrapper.getComponent(UseKeyModal).props('allowMessagesDispatch')).toBe(true)
  })
  it('keeps a newly created Key selected even when outside page one (source #865)', async () => {
    mocks.getById.mockResolvedValue(key(99, 'openai'))
    const { wrapper } = await render('/connect?key=99')
    expect(mocks.getById).toHaveBeenCalledWith(99, { signal: expect.any(AbortSignal) })
    expect(wrapper.get('select').element.value).toBe('99')
    expect(wrapper.get('[data-testid="connect-agent-card-codex"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.html()).not.toContain('fixture-only')
  })
  it('keeps the requested compatible client and honors the import setting in manual configuration', async () => {
    mocks.getById.mockResolvedValue(key(99, 'anthropic'))
    mocks.settings.mockResolvedValue({ hide_ccs_import_button: true })
    const { wrapper } = await render('/connect?key=99&client=codex')
    expect(wrapper.get('[data-testid="connect-create"]').attributes('href')).toBe('/keys?create=1&returnTo=connect&client=codex')
    await wrapper.get('[data-testid="connect-manual"]').trigger('click')
    expect(wrapper.getComponent(UseKeyModal).props()).toMatchObject({ initialClient: 'codex', publicSettings: { hide_ccs_import_button: true } })
    await pickClient(wrapper, 'claude')
    await pickClient(wrapper, 'codex')
    expect(wrapper.get<HTMLSelectElement>('#connect-key').element.value).toBe('99')
  })
  it('keeps the chooser available when a linked key is no longer accessible', async () => {
    mocks.getById.mockRejectedValueOnce(Error('missing'))
    const { wrapper } = await render('/connect?key=99')
    expect(wrapper.get('[role=alert]').text()).toBe('connectHub.missingKey')
    expect(wrapper.findAll('#connect-key option')).toHaveLength(4)
    expect(wrapper.find('[data-testid="connect-manual"]').exists()).toBe(false)
  })
  it('imports only on an explicit click and clears help on key changes (source SEC-3)', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const { wrapper } = await render()
    await pickClient(wrapper, 'ccswitch')
    await wrapper.get('select#connect-key').setValue('2')
    expect(open).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="connect-import"]').trigger('click')
    const url = new URL(String(open.mock.calls[0][0]))
    expect(url.protocol).toBe('ccswitch:')
    expect(url.searchParams.get('apiKey')).toBe('fixture-only-2')
    expect(url.searchParams.get('app')).toBe('codex')
    expect(wrapper.find('[data-testid="connect-import-help"]').exists()).toBe(true)
    await wrapper.get('select#connect-key').setValue('1')
    expect(wrapper.find('[data-testid="connect-import-help"]').exists()).toBe(false)
  })
  it('honors the public CC Switch visibility setting (source SEC-11)', async () => {
    mocks.settings.mockResolvedValue({ hide_ccs_import_button: true })
    const { wrapper } = await render()
    expect(wrapper.find('[data-testid="connect-agent-card-ccswitch"]').exists()).toBe(false)
  })
  it('shows a retryable error and does not enable stale configuration', async () => {
    mocks.list.mockRejectedValueOnce(Error('offline'))
    const { wrapper } = await render()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    await pickClient(wrapper, 'codex')
    expect(wrapper.findAll('#connect-key option')).toHaveLength(4)
  })
  it('paginates and submits searches rather than fetching all customer Keys', async () => {
    mocks.list.mockResolvedValue(result([key(1)], 45))
    const { wrapper } = await render()
    await pickClient(wrapper, 'claude')
    await wrapper.findAll('button').find(button => button.text() === 'connectHub.next')!.trigger('click')
    await flushPromises()
    expect(mocks.list.mock.lastCall?.slice(0, 3)).toEqual([2, 20, { search: '' }])
    await wrapper.get('#connect-search').setValue('team')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.list.mock.lastCall?.slice(0, 3)).toEqual([1, 20, { search: 'team' }])
  })
  it('ignores stale key responses after account changes (source SEC-5)', async () => {
    let resolveOld!: (value: unknown) => void
    mocks.list.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
    const { wrapper } = await render()
    mocks.list.mockResolvedValueOnce(result([key(20)]))
    mocks.auth.user = { id: 42 }
    await flushPromises()
    resolveOld(result([key(1)]))
    await flushPromises()
    await pickClient(wrapper, 'claude')
    expect(wrapper.text()).toContain('Fictional Key 20')
    expect(wrapper.text()).not.toContain('Fictional Key 1')
    mocks.auth.user = null
    await flushPromises()
    expect(wrapper.text()).not.toContain('Fictional Key 20')
  })
  it('does not start a returned-Key lookup after the owning account logs out', async () => {
    let resolveOld!: (value: unknown) => void
    mocks.list.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
    const { wrapper } = await render('/connect?key=99')
    mocks.auth.user = null
    await flushPromises()
    resolveOld(result([key(1)]))
    await flushPromises()
    expect(mocks.getById).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="connect-manual"]').exists()).toBe(false)
    expect(wrapper.find('form').exists()).toBe(false)
    expect(mocks.list).toHaveBeenCalledTimes(1)
  })

  it('links to the existing create form with a fixed return target', async () => {
    const { wrapper } = await render()
    await pickClient(wrapper, 'claude')
    expect(wrapper.get('[data-testid="connect-create"]').attributes('href')).toBe('/keys?create=1&returnTo=connect')
  })
  it('keeps first-time users on the hub until they choose an app, then returns with the created key', async () => {
    mocks.list.mockResolvedValue(result([]))
    const { wrapper, router } = await render()
    expect(router.currentRoute.value.fullPath).toBe('/connect')
    expect(wrapper.find('[data-testid=connect-create]').exists()).toBe(false)
    await pickClient(wrapper, 'codex')
    const actions = wrapper.get('.connect-setup')
    expect(actions.findAll('a, button, select, summary')).toHaveLength(1)
    const create = actions.get('[data-testid=connect-create]')
    expect(create.classes()).toContain('btn-primary')
    await create.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/keys?create=1&returnTo=connect&client=codex')
    expect(mocks.list).toHaveBeenCalledTimes(1)
    mocks.getById.mockResolvedValue(key(99, 'openai'))
    await router.replace('/connect?key=99&client=codex')
    await flushPromises()
    await wrapper.get('[data-testid=connect-manual]').trigger('click')
    expect(wrapper.getComponent(UseKeyModal).props()).toMatchObject({ initialClient: 'codex', apiKey: 'fixture-only-99' })
  })
  it('restricts setup to the requested primary group across paging, search and app changes', async () => {
    mocks.list.mockResolvedValue(result([groupedKey(2, 4, [7]), groupedKey(3, 7)], 27))
    const { wrapper } = await render('/connect?client=codex&group_id=7&model=gpt-6-astra')
    expect(wrapper.get('[data-testid=connect-model]').text()).toContain('gpt-6-astra')
    expect(wrapper.get<HTMLSelectElement>('#connect-key').element.value).toBe('3')
    expect(wrapper.find('#connect-key option[value="2"]').exists()).toBe(false)
    await wrapper.get('[data-testid=connect-manual]').trigger('click')
    expect(wrapper.getComponent(UseKeyModal).props()).toMatchObject({ initialClient: 'codex', initialModel: 'gpt-6-astra', apiKey: 'fixture-only-3' })
    await pickClient(wrapper, 'opencode')
    expect(wrapper.get('[data-testid=connect-create]').attributes('href')).toBe('/keys?create=1&returnTo=connect&client=opencode&group_id=7&model=gpt-6-astra')
    await wrapper.findAll('button').find(button => button.text() === 'connectHub.next')!.trigger('click')
    await flushPromises()
    await wrapper.get('#connect-search').setValue('my key')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.list.mock.calls.map(call => call.slice(0, 3))).toEqual([
      [1, 20, { search: '', group_id: 7 }], [2, 20, { search: '', group_id: 7 }], [1, 20, { search: 'my key', group_id: 7 }],
    ])
  })
  it('does not use secondary groups or a wrong-group return ID and preserves context for creation', async () => {
    mocks.list.mockResolvedValue(result([groupedKey(4, 2, [7])]))
    mocks.getById.mockResolvedValue(groupedKey(8, 3, [7]))
    const { wrapper, router } = await render('/connect?client=codex&group_id=7&model=vendor%2FModel%2BX&key=8')
    expect(wrapper.find('#connect-key').exists()).toBe(false)
    expect(wrapper.find('[data-testid=connect-manual]').exists()).toBe(false)
    expect(wrapper.find('[data-testid=connect-group-empty]').exists()).toBe(true)
    await wrapper.get('[data-testid=connect-create]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ create: '1', returnTo: 'connect', client: 'codex', group_id: '7', model: 'vendor/Model+X' })
    mocks.getById.mockResolvedValue(groupedKey(9, 7))
    await router.replace('/connect?client=codex&group_id=7&model=vendor%2FModel%2BX&key=9')
    await flushPromises()
    await wrapper.get('[data-testid=connect-manual]').trigger('click')
    expect(wrapper.getComponent(UseKeyModal).props()).toMatchObject({ initialModel: 'vendor/Model+X', apiKey: 'fixture-only-9' })
  })
  it('resets an open setup on a new model or group and discards malformed hints', async () => {
    mocks.list.mockResolvedValue(result([groupedKey(1, 7), groupedKey(2, 8)]))
    const { wrapper, router } = await render('/connect?client=codex&group_id=7&model=gpt-6-astra')
    await wrapper.get('[data-testid=connect-manual]').trigger('click')
    await router.push('/connect?client=codex&group_id=7&model=gpt-6-luna')
    await flushPromises()
    expect(wrapper.findComponent(UseKeyModal).exists()).toBe(false)
    expect(wrapper.get('[data-testid=connect-model]').text()).toContain('gpt-6-luna')
    await router.push('/connect?client=codex&group_id=8&model=gpt-6-luna')
    await flushPromises()
    expect(wrapper.get<HTMLSelectElement>('#connect-key').element.value).toBe('2')
    for (const params of ['group_id=7&group_id=8&model=a&model=b', 'group_id=-1&model=bad%0Acommand', 'group_id=1e2&model=%3Cscript%3E']) {
      await router.push('/connect?client=codex&' + params)
      await flushPromises()
      expect(wrapper.find('[data-testid=connect-model]').exists()).toBe(false)
      expect(mocks.list.mock.lastCall?.[2].group_id).toBeUndefined()
      expect(wrapper.get('[data-testid=connect-create]').attributes('href')).toBe('/keys?create=1&returnTo=connect&client=codex')
    }
  })
  it('requires catalog validation before a CC Switch import with a model hint', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const { wrapper } = await render('/connect?client=ccswitch&model=gpt-6-astra')
    expect(wrapper.find('[data-testid=connect-import]').exists()).toBe(false)
    await wrapper.get('[data-testid=connect-manual]').trigger('click')
    expect(wrapper.getComponent(UseKeyModal).props()).toMatchObject({ initialModel: 'gpt-6-astra', preferImport: true })
    expect(open).not.toHaveBeenCalled()
  })
  it('distinguishes an empty search from having no keys and clears it explicitly', async () => {
    mocks.list.mockResolvedValueOnce(result([key(1)], 36)).mockResolvedValueOnce(result([]))
    const { wrapper, router } = await render('/connect?client=claude')
    await wrapper.get('#connect-search').setValue('none')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/connect')
    await wrapper.get('[data-testid=connect-empty] button').trigger('click')
    await flushPromises()
    expect(wrapper.get<HTMLSelectElement>('#connect-key').element.value).toBe('1')
  })
  it('waits for the authenticated session and closes setup on session replacement', async () => {
    mocks.auth.isSessionPending = true
    const { wrapper } = await render('/connect?client=opencode')
    expect(mocks.list).not.toHaveBeenCalled()
    mocks.auth.isSessionPending = false
    await flushPromises()
    await wrapper.get('[data-testid=connect-manual]').trigger('click')
    expect(wrapper.getComponent(UseKeyModal).props('initialClient')).toBe('opencode')
    mocks.auth.sessionIdentity++
    await flushPromises()
    expect(wrapper.findComponent(UseKeyModal).exists()).toBe(false)
    expect(mocks.list).toHaveBeenCalledTimes(2)
  })
  it('never substitutes a managed key, a different key ID or a hidden importer', async () => {
    mocks.list.mockResolvedValue(result([key(1, 'anthropic', { pelican_self_test: true }), key(2, 'anthropic')]))
    mocks.getById.mockResolvedValue(key(2, 'anthropic'))
    const { wrapper, router } = await render('/connect?key=1&client=claude')
    expect(wrapper.get('[role=alert]').text()).toBe('connectHub.missingKey')
    expect(wrapper.get('#connect-key option[value="1"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid=connect-manual]').exists()).toBe(false)
    mocks.settings.mockResolvedValue({ hide_ccs_import_button: true })
    await router.push('/connect?client=ccswitch')
    await flushPromises()
    expect(wrapper.find('[data-testid=connect-import]').exists()).toBe(false)
    expect(wrapper.find('[data-testid=connect-agent-card-ccswitch]').exists()).toBe(false)
  })
  it('handles a direct app link and a key ID change on an already mounted route', async () => {
    const { wrapper, router } = await render('/connect?client=codex')
    await wrapper.get('[data-testid=connect-manual]').trigger('click')
    mocks.getById.mockResolvedValue(key(87, 'gemini'))
    await router.push('/connect?client=gemini&key=87')
    await flushPromises()
    expect(wrapper.findComponent(UseKeyModal).exists()).toBe(false)
    expect(wrapper.get<HTMLSelectElement>('#connect-key').element.value).toBe('87')
    expect(wrapper.html()).not.toContain('fixture-only')
    expect(JSON.stringify([localStorage, sessionStorage, router.currentRoute.value.fullPath])).not.toContain('fixture-only')
  })
  it('lets administrators dismiss the notice without hiding other announcements', async () => {
    mocks.auth.isAdmin = true
    const pinia = createPinia()
    const notices = useNewFeatureNoticeStore(pinia)
    notices.dismiss(41, NEW_FEATURE_NOTICES.apiKeyModelPolicy)
    const { wrapper } = await render('/connect', pinia)
    await wrapper.get('[data-testid="new-feature-badge"]').trigger('click')
    expect(wrapper.find('[data-testid="new-feature-badge"]').exists()).toBe(false)
    expect(notices.isDismissed(41, NEW_FEATURE_NOTICES.connectHub)).toBe(true)
    expect(notices.isDismissed(41, 'future-connect-feature')).toBe(false)
    expect(notices.isDismissed(42, NEW_FEATURE_NOTICES.connectHub)).toBe(false)
  })
})
