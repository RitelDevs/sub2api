import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { reactive } from 'vue'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiClient } from '@/api/client'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import matureProviders from '@/i18n/locales/zh/matureProviders'
import MatureProvidersPanel from '../MatureProvidersPanel.vue'

vi.mock('@/i18n', () => ({ getLocale: () => 'zh' }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores', () => import('@/stores/auth'))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({}) }))

enableAutoUnmount(afterEach)
const auth = reactive({ user: { id: 1 }, isAdmin: true })
const original = apiClient.defaults.adapter
const provider = {
  id: 7, revision: 4, name: 'Relay', site_type: 'sub2api', base_url: 'https://relay.example.test',
  status: 'connected', metrics: { balance: 5, currency: 'USD' }, max_concurrency: 6,
}
const member = { id: 31, platform: 'openai', name: 'North', status: 'active', schedulable: true, concurrency: 5, in_use: 1 }
const usage = { provider_id: 7, in_use: 3, accounts: [member] }
const page = { items: [provider], page: 1, total: 1 }
const catalog = vi.fn()
const readings = vi.fn()
const additions = vi.fn()
const writes = vi.fn()
const requests: string[] = []
const reject = (status: number) => ({ response: { status, data: { message: 'private-detail' } } })

beforeEach(() => {
  auth.user.id = 1
  catalog.mockReset().mockResolvedValue(page)
  readings.mockReset().mockResolvedValue({ items: [usage] })
  additions.mockReset()
  writes.mockReset().mockResolvedValue(provider)
  requests.length = 0
  // Keep request serialization, the response envelope and the real error interceptor.
  apiClient.defaults.adapter = async config => {
    const url = new URL(apiClient.getUri(config), location.origin)
    const path = `${config.method} ${url.pathname.replace('/api/v1/admin/', '')}`
    requests.push(path)
    let data: unknown
    if (path === 'get providers') data = await catalog()
    else if (path === 'get providers/usage') data = await readings(url.searchParams.get('ids'), config.signal)
    else if (path === 'get groups/all') data = [{ id: 8, name: 'Standard', platform: 'openai' }]
    else if (path === 'post providers/7/accounts') data = await additions(JSON.parse(config.data), config.headers.get('Idempotency-Key'), url.href)
    else data = await writes(path, config.data && JSON.parse(config.data))
    return { config, status: 200, statusText: 'OK', headers: {}, data: { code: 0, data } }
  }
})
afterEach(() => {
  apiClient.defaults.adapter = original
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function open(realBadges = false) {
  const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh: { matureProviders } }, missingWarn: false, fallbackWarn: false })
  const panel = mount(MatureProvidersPanel, {
    props: { passive: true }, global: { plugins: [i18n, createPinia()], stubs: { RouterLink: true, NewFeatureBadge: !realBadges, Teleport: true } },
  })
  await flushPromises()
  return panel
}
type Panel = Awaited<ReturnType<typeof open>>
async function dialog(panel: Panel, action: string, form: string) {
  await panel.get(`[data-testid="provider-${action}"]`).trigger('click')
  const selector = `[data-testid="provider-${form}"]`
  await vi.waitFor(() => expect(panel.find(selector).exists()).toBe(true))
  await flushPromises()
  return panel.get(selector)
}
async function expand(panel: Panel) {
  const details = panel.get<HTMLDetailsElement>('article details')
  details.element.open = true
  await details.trigger('toggle')
  await flushPromises()
}

it('reads only capable rows in one request and keeps an unknown aggregate distinct from zero and an empty membership', async () => {
  catalog.mockResolvedValue({ ...page, items: [provider, { ...provider, id: 8, max_concurrency: null }, { ...provider, id: 9, max_concurrency: undefined }] })
  const accounts = [member, { ...member, id: 32, name: 'South', in_use: 0 }]
  readings.mockResolvedValue({ items: [{ provider_id: 8, in_use: 0, accounts: [] }, { ...usage, in_use: null, accounts }] })
  const panel = await open()
  expect(requests).toEqual(['get providers', 'get providers/usage'])
  expect(readings.mock.calls[0][0]).toBe('7,8')
  expect(panel.get('[data-testid="provider-7-usage"]').text()).toBe('未知 / 6')
  expect(panel.get('[data-testid="provider-8-usage"]').text()).toBe('0 / 不限')
  expect(panel.find('[data-testid="provider-9-add"]').exists()).toBe(false)
  await expand(panel)
  expect(panel.text()).toContain('North')
  expect(panel.text()).toContain('1 / 5')
  expect(panel.text()).toContain('未知 / 5')
  expect(panel.find('[role="progressbar"]').exists()).toBe(false)
})

it('keeps the old catalog functional if the optional endpoint is absent and never sends the new field', async () => {
  readings.mockRejectedValue(reject(404))
  const panel = await open()
  expect(panel.text()).toContain(matureProviders.usageUnavailable)
  expect(panel.find('[data-testid="provider-7-add"]').exists()).toBe(false)
  const edit = await dialog(panel, '7-edit', 'save')
  expect(edit.find('[data-testid="provider-limit"]').exists()).toBe(false)
  await edit.trigger('submit')
  await flushPromises()
  expect(writes.mock.calls[0][1]).not.toHaveProperty('max_concurrency')
})

it('keeps the server total when unlimited accounts have no individual counter and distinguishes idle accounts', async () => {
  readings.mockResolvedValue({ items: [{ ...usage, accounts: [
    { ...member, in_use: 0, concurrency: 0 }, { ...member, id: 32, name: 'Idle', in_use: 0 },
  ] }] })
  const panel = await open()
  await expand(panel)
  expect(panel.get('[data-testid="provider-7-usage"]').text()).toBe('3 / 6')
  expect(panel.text()).toContain('未单独计量 / 不限')
  expect(panel.text()).toContain('0 / 5')
  expect(panel.text()).not.toContain('0 / 不限')
})

it('keeps confirmed create support across an empty search only for the same administrator', async () => {
  catalog.mockResolvedValueOnce(page).mockResolvedValue({ ...page, items: [], total: 0 })
  const panel = await open()
  await panel.get('input[maxlength="120"]').setValue('no matches')
  await panel.get('form').trigger('submit')
  await flushPromises()
  expect(panel.find('article').exists()).toBe(false)
  const create = await dialog(panel, 'add', 'save')
  await create.get('[data-testid="provider-limit"]').setValue('8')
  await create.trigger('submit')
  await flushPromises()
  expect(writes).toHaveBeenCalledWith('post providers', expect.objectContaining({ max_concurrency: 8 }))
  auth.user.id = 2
  await flushPromises()
  expect((await dialog(panel, 'add', 'save')).find('[data-testid="provider-limit"]').exists()).toBe(false)
  expect(readings).toHaveBeenCalledTimes(1)
})

it('preserves confirmed support through a temporary error but revokes it on a missing endpoint', async () => {
  const panel = await open()
  readings.mockRejectedValueOnce(reject(503)).mockRejectedValueOnce(reject(404))
  await panel.get('form').trigger('submit')
  await flushPromises()
  const create = await dialog(panel, 'add', 'save')
  expect(create.find('[data-testid="provider-limit"]').exists()).toBe(true)
  await panel.get('[role="dialog"] .modal-close').trigger('click')
  await panel.get('form').trigger('submit')
  await flushPromises()
  expect(panel.text()).toContain(matureProviders.usageUnavailable)
  expect((await dialog(panel, 'add', 'save')).find('[data-testid="provider-limit"]').exists()).toBe(false)
})

it('shows a single sharing notice in the list and dismisses its editor counterpart for this admin only', async () => {
  const key = 'sub2api:new-feature-notices:v1:1'
  localStorage.setItem(key, JSON.stringify([NEW_FEATURE_NOTICES.matureProviders]))
  catalog.mockResolvedValue({ ...page, items: [provider, { ...provider, id: 8 }], total: 2 })
  readings.mockResolvedValue({ items: [usage, { ...usage, provider_id: 8 }] })
  try {
    const panel = await open(true)
    const badge = 'article [data-testid="new-feature-badge"]'
    expect(panel.findAll(badge)).toHaveLength(1)
    const edit = await dialog(panel, '7-edit', 'save')
    await edit.get('[data-testid="new-feature-badge"]').trigger('click')
    expect(panel.find(badge).exists()).toBe(false)
    expect(edit.find('[data-testid="new-feature-badge"]').exists()).toBe(false)
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual([NEW_FEATURE_NOTICES.matureProviders, NEW_FEATURE_NOTICES.providerSharing])
    auth.user.id = 2
    await flushPromises()
    expect(panel.findAll(badge)).toHaveLength(1)
    expect(panel.find('[data-testid="provider-save"]').exists()).toBe(false)
  } finally { localStorage.removeItem(key) }
})

it('cancels the old page, preserves a partial usage response and polls only the visible page', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  let resolveOld!: (result: unknown) => void
  readings.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
    .mockResolvedValueOnce({ items: [{ ...usage, provider_id: 8 }] })
    .mockResolvedValue({ items: [8, 9].map(provider_id => ({ ...usage, provider_id })) })
  catalog.mockResolvedValueOnce({ ...page, total: 22 })
    .mockResolvedValueOnce({ page: 2, total: 22, items: [8, 9].map(id => ({ ...provider, id })) })
  const panel = await open()
  await panel.findAll('button').find(button => button.text() === matureProviders.next)!.trigger('click')
  await flushPromises()
  expect(readings.mock.calls[0][1].aborted).toBe(true)
  resolveOld({ items: [usage] })
  await flushPromises()
  expect(panel.text()).toContain(matureProviders.usageFailed)
  expect(panel.get('[data-testid="provider-8-usage"]').text()).toBe('3 / 6')
  expect(panel.find('[data-testid="provider-9-add"]').exists()).toBe(false)
  hidden.mockReturnValue(true)
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(10000)
  expect(readings).toHaveBeenCalledTimes(2)
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(panel.find('[data-testid="provider-9-add"]').exists()).toBe(true)
  await vi.advanceTimersByTimeAsync(5000)
  expect(readings.mock.calls.map(([ids]) => ids)).toEqual(['7', '8,9', '8,9', '8,9'])
  expect(writes).not.toHaveBeenCalled()
})

it('saves the catalog revision, omits unchanged limits and clears a saved limit with zero', async () => {
  const panel = await open()
  expect(panel.get('[data-testid="provider-7-usage"]').text()).toBe('3 / 6')
  const edit = await dialog(panel, '7-edit', 'save')
  await edit.trigger('submit')
  await flushPromises()
  expect(writes.mock.calls[0][1]).not.toHaveProperty('max_concurrency')
  const clear = await dialog(panel, '7-edit', 'save')
  await clear.get('[data-testid="provider-limit"]').setValue('')
  catalog.mockRejectedValueOnce(reject(503))
  await clear.trigger('submit')
  await flushPromises()
  expect(writes).toHaveBeenCalledWith('put providers/7', expect.objectContaining({ revision: 4, max_concurrency: 0 }))
  expect(panel.text()).toContain(matureProviders.savedReadFailed)
  await panel.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(writes).toHaveBeenCalledTimes(2)
  const create = await dialog(panel, 'add', 'save')
  await create.get('[data-testid="provider-name"]').setValue('Test')
  await create.get('[data-testid="provider-url"]').setValue('https://example.test')
  await create.get('[data-testid="provider-limit"]').setValue('1.5')
  await create.trigger('submit')
  expect(create.text()).toContain(matureProviders.invalidLimit)
  expect(writes).toHaveBeenCalledTimes(2)
  await create.get('[data-testid="provider-limit"]').setValue('12')
  await create.trigger('submit')
  await flushPromises()
  expect(writes).toHaveBeenCalledWith('post providers', expect.objectContaining({ max_concurrency: 12 }))
})

it('maps results by index and retries only explicit failures, with secrets confined to POST bodies and password inputs', async () => {
  additions.mockResolvedValueOnce({ items: [
    { index: 2, status: 'member', account_id: 31 }, { index: 3, status: 'linked', account_id: 54 },
    { index: 0, status: 'created', account_id: 43 },
    { index: 1, status: 'failed', reason: 'PROVIDER_ACCOUNT_ELSEWHERE', message: 'private-detail' },
  ] }).mockResolvedValueOnce({ items: [{ index: 0, status: 'created', account_id: 52 }] })
  const panel = await open()
  const form = await dialog(panel, '7-add', 'accounts-form')
  await form.get('input[type="checkbox"]').setValue(true)
  const stored = vi.spyOn(Storage.prototype, 'setItem')
  for (let i = 0; i < 4; i++) {
    if (i) await form.get('[data-testid="member-add-row"]').trigger('click')
    await form.findAll('[data-testid="member-name"]')[i].setValue(`User ${i}`)
    await form.findAll('input[type="password"]')[i].setValue(` demo-secret-${i} `)
  }
  await form.findAll('input[type="number"]')[1].setValue(2)
  await form.trigger('submit')
  await flushPromises()
  const [input, operation, url] = additions.mock.calls[0]
  expect(input).toEqual({ platform: 'openai', group_ids: [8], items: [0, 1, 2, 3].map(i => ({ name: `User ${i}`, api_key: `demo-secret-${i}`, concurrency: i === 1 ? 2 : 0 })) })
  expect(operation).toBeTruthy()
  expect(url).not.toContain('demo-secret')
  expect(panel.text()).not.toMatch(/demo-secret|private-detail/)
  expect(panel.text()).toContain('已确认 3 个，失败 1 个')
  expect(panel.text()).toContain(matureProviders.keyElsewhere)
  expect(panel.findAll('li').map(row => row.text())).toEqual(expect.arrayContaining(['已新建并绑定User 0#43', '原已绑定User 2#31', '已关联已有账号User 3#54']))
  const retry = panel.get('[data-testid="provider-accounts-form"]')
  expect(panel.findAll('input[type="password"]')).toHaveLength(1)
  expect(retry.get<HTMLInputElement>('input[type="password"]').element.value).toBe(' demo-secret-1 ')
  await retry.get('select').setValue('grok')
  await retry.get('input[type="password"]').setValue('demo-secret-new')
  await retry.trigger('submit')
  await flushPromises()
  expect(additions.mock.calls[1][0]).toEqual({ platform: 'grok', group_ids: [], items: [{ name: 'User 1', api_key: 'demo-secret-new', concurrency: 2 }] })
  expect(additions.mock.calls[1][1]).not.toBe(operation)
  expect(panel.find('input[type="password"]').exists()).toBe(false)
  expect(readings).toHaveBeenCalledTimes(3)
  expect(JSON.stringify(stored.mock.calls)).not.toContain('demo-secret')
  expect(writes).not.toHaveBeenCalled()
})

it('does not resend an unconfirmed batch after a transport failure', async () => {
  additions.mockRejectedValue(new Error('private-detail'))
  const panel = await open()
  const form = await dialog(panel, '7-add', 'accounts-form')
  await form.get('[data-testid="member-name"]').setValue('Test')
  await form.get('input[type="password"]').setValue('demo-secret')
  await form.trigger('submit')
  await flushPromises()
  expect(panel.text()).toContain(matureProviders.uncertainNote)
  expect(panel.text()).not.toMatch(/private-detail|demo-secret/)
  expect(panel.find('[data-testid="provider-accounts-submit"]').exists()).toBe(false)
  expect(additions).toHaveBeenCalledTimes(1)
  expect(readings).toHaveBeenCalledTimes(2)
})

it('confirms unlinking a specific member and retries only the read when the follow-up fails', async () => {
  const panel = await open()
  await expand(panel)
  const detach = panel.get('[data-testid="provider-7-detach-31"]')
  await detach.trigger('click')
  expect(panel.get('[role="dialog"]').text()).toContain('North #31')
  await panel.get('[role="dialog"]').trigger('keydown', { key: 'Escape' })
  expect(writes).not.toHaveBeenCalled()
  await detach.trigger('click')
  writes.mockResolvedValueOnce({ removed: 31 })
  readings.mockRejectedValueOnce(reject(503)).mockResolvedValue({ items: [{ ...usage, accounts: [] }] })
  await panel.get('[role="dialog"] .btn-danger').trigger('click')
  await flushPromises()
  expect(panel.text()).toContain(matureProviders.usageFailed)
  expect(panel.text()).not.toContain(matureProviders.noMembers)
  await panel.get('[role="status"] button').trigger('click')
  await flushPromises()
  expect(panel.text()).toContain(matureProviders.noMembers)
  expect(writes.mock.calls).toEqual([['delete providers/7/accounts/31', undefined]])
  expect(requests).not.toContain('get providers/7/accounts')
})
