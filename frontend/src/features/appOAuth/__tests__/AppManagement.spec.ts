import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import AppManagement from '../AppManagement.vue'
import { blank } from '../appForm'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
const verify = vi.hoisted(() => vi.fn())
vi.mock('@/api', () => ({ totpAPI: { stepUp: verify } }))
vi.mock('@/stores', () => ({ useAppStore: () => ({ showError: vi.fn() }) }))
vi.mock('@/api/client', () => ({ apiClient: api }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 41 } }) }))
vi.mock('@/components/common/NewFeatureBadge.vue', () => ({ default: { template: '<span />' } }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { props: ['title'], template: '<div><header><h1>{{ title }}</h1><slot name="actions" /></header><slot /></div>' } }))
enableAutoUnmount(afterEach)
const mountPage = (admin = true) => mount(AppManagement, {
  attachTo: document.body, props: { admin }, global: { stubs: { teleport: true } }
})
vi.mock('@/components/icons/Icon.vue', () => ({ default: { template: '<i />' } }))
afterEach(() => { vi.restoreAllMocks(); vi.resetAllMocks() })

it('creates a disabled client and clears the one-time secret when dismissed', async () => {
  api.get.mockResolvedValue({ data: { items: [], page: 1, total: 0 } })
  api.post.mockResolvedValue({ data: { client_secret: 'fixture-only' } })
  const page = mountPage()
  await flushPromises()
  expect(page.get('h1').text()).toBe('apps.title')
  expect(page.findAll('h1')).toHaveLength(1)
  expect(page.find('nav').exists()).toBe(false)
  expect(page.get('header button').text()).toBe('apps.create')
  await page.get('header button').trigger('click')
  await page.get('[name=client_id]').setValue('editor')
  await page.get('[name=name]').setValue('Editor')
  await page.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith('/admin/oauth-apps', expect.objectContaining({
    client_id: 'editor', name: 'Editor', status: 'disabled', consent_mode: 'confirm'
  }))
  expect(page.get('code').text()).toBe('fixture-only')
  await page.get('code + button').trigger('click')
  expect(page.text()).not.toContain('fixture-only')
})

async function createActive() {
  api.get.mockResolvedValue({ data: { items: [], page: 1, total: 0 } })
  const page = mountPage()
  await flushPromises()
  await page.get('header button').trigger('click')
  await page.get('[name=client_id]').setValue('editor')
  await page.get('[name=name]').setValue('Editor')
  await page.get('[name=status]').setValue(true)
  await page.get('[name=launch_url]').setValue('https://app.example.com')
  await page.get('#redirect_uris').setValue('https://app.example.com/callback')
  return page
}

it('removes both allowed and required permissions and returns to missing scopes', async () => {
  const page = await createActive()
  await page.findAll('nav button')[1].trigger('click')
  await page.get('[data-testid="scope-profile-off"]').trigger('click')
  expect(page.findAll('nav button')).toHaveLength(2)
  await page.get('form').trigger('submit')
  expect(page.get('[role="alert"]').text()).toBe('apps.scope_required')
  expect(api.post).not.toHaveBeenCalled()
  await page.get('[data-testid="scope-email-optional"]').trigger('click')
  api.post.mockResolvedValue({ data: { client_secret: 'fixture' } })
  await page.get('form').trigger('submit')
  expect(api.post).toHaveBeenCalledWith('/admin/oauth-apps', expect.objectContaining({
    allowed_scopes: ['email'], required_scopes: []
  }))
})

it('requires an allowed parent origin for embedded apps', async () => {
  const page = await createActive()
  await page.get('[data-testid=display-mode-iframe]').trigger('click')
  await page.get('#allowed_parent_origins').setValue('  \n')
  await page.get('form').trigger('submit')
  expect(page.get('[role="alert"]').text()).toBe('apps.parent_origin_required')
  await page.get('#allowed_parent_origins').setValue('https://app.example.com')
  await page.get('form').trigger('submit')
  expect(page.get('[role="alert"]').text()).toBe('apps.allowed_parent_origins_help')
  await page.get('#redirect_uris').setValue('https://another.example.com/callback')
  await page.get('form').trigger('submit')
  expect(page.get('[role="alert"]').text()).toBe('apps.sameOrigin')
  await page.get('#allowed_parent_origins').setValue('https://console.example.com')
  await page.get('#redirect_uris').setValue('https://app.example.com/callback')
  api.post.mockResolvedValue({ data: { client_secret: 'fixture' } })
  await page.get('form').trigger('submit')
  expect(api.post).toHaveBeenCalledWith('/admin/oauth-apps', expect.objectContaining({
    display_mode: 'iframe', allowed_parent_origins: ['https://console.example.com']
  }))
  expect(api.post).toHaveBeenCalledTimes(1)
})

it('returns to billing when activating model access without a group', async () => {
  const page = await createActive()
  await page.findAll('nav button')[1].trigger('click')
  await page.get('[data-testid="scope-models:read-required"]').trigger('click')
  await page.get('form').trigger('submit')
  expect(page.get('[role=alert]').text()).toBe('apps.chooseGroup')
  expect(api.post).not.toHaveBeenCalled()
})

it('generates a valid client ID without overwriting it on tab changes', async () => {
  api.get.mockResolvedValue({ data: { items: [], page: 1, total: 0 } })
  const page = mountPage()
  await flushPromises()
  await page.get('header button').trigger('click')
  await page.get('#oauth-client-id + button').trigger('click')
  const id = page.get<HTMLInputElement>('#oauth-client-id').element.value
  expect(id).toMatch(/^app_[0-9a-f]{20}$/)
  await page.findAll('nav button')[1].trigger('click')
  await page.findAll('nav button')[0].trigger('click')
  expect(page.get<HTMLInputElement>('#oauth-client-id').element.value).toBe(id)
  expect(page.find('#oauth-client-id + button').exists()).toBe(false)
})

it('edits an existing client without changing its ID or losing settings between tabs', async () => {
  const app = { ...blank(), client_id: 'test', name: 'Editor', allowed_scopes: ['models:read'], status: 'active',
    launch_url: 'https://example.com', redirect_uris: ['https://example.com/callback'] }
  api.get.mockResolvedValueOnce({ data: { items: [{ app }], page: 1, total: 1 } }).mockResolvedValueOnce({ data: [{ id: 7, name: 'Team' }] })
    .mockResolvedValueOnce({ data: { models: ['alpha'] } }).mockResolvedValue({ data: { items: [], page: 1, total: 0 } })
  const page = mountPage()
  await flushPromises()
  await page.get('[title="common.edit"]').trigger('click')
  await flushPromises()
  expect(page.get('[name=client_id]').attributes()).toHaveProperty('disabled')
  await page.findAll('nav button')[2].trigger('click')
  await page.get('select').setValue('7')
  await flushPromises()
  expect(page.get('datalist option').attributes('value')).toBe('alpha')
  await page.get('[name=model]').setValue('alpha')
  await page.get('textarea').setValue('beta')
  await page.get('form').trigger('submit')
  expect(page.get('[role=alert]').text()).toBe('apps.invalidModel')
  await page.get('textarea').setValue('alpha\nbeta')
  await page.findAll('nav button')[0].trigger('click')
  await page.get('form').trigger('submit')
  expect(api.put).toHaveBeenCalledWith('/admin/oauth-apps/test', expect.objectContaining({
    group_id: 7, default_model: 'alpha', allowed_models: ['alpha', 'beta']
  }))
})

it.each([false, true])('only sends the icon when other settings are untouched (mixed=%s)', async mixed => {
  const app = { ...blank(), client_id: 'test', name: 'Editor', icon: 'builtin:chat:#2563eb', allowed_models: [' alpha '] }
  api.get.mockResolvedValueOnce({ data: { items: [{ app }], page: 1, total: 1 } }).mockResolvedValue({ data: { items: [], page: 1, total: 0 } })
  const page = mountPage()
  await flushPromises()
  await page.get('[title="common.edit"]').trigger('click')
  await page.get('[title="common.remove"]').trigger('click')
  if (mixed) await page.get('[name=name]').setValue('Notes')
  expect(page.text()).toContain(mixed ? 'apps.change' : 'apps.iconSafe')
  await page.get('form').trigger('submit')
  expect(api.put).toHaveBeenCalledWith(mixed ? '/admin/oauth-apps/test' : '/admin/oauth-apps/test/icon',
    mixed ? expect.objectContaining({ name: 'Notes', icon: '' }) : { icon: '' })
})

it('shows the key suffix and revokes only the selected user grant', async () => {
  api.get.mockResolvedValueOnce({ data: { items: [{
    id: 9, name: 'Editor', icon: 'https://example.com/icon.png', user_id: 1, scope: 'profile', key_name: 'Editor-1', key_last4: 'abcd'
  }], page: 1, total: 1 } }).mockResolvedValueOnce({ data: { items: [], page: 1, total: 0 } })
  const page = mountPage(false)
  await flushPromises()
  expect(page.get('h1').text()).toBe('apps.grants')
  expect(page.find('nav').exists()).toBe(false)
  const details = page.get<HTMLDetailsElement>('article details')
  expect(details.element.open).toBe(false)
  await details.get('summary').trigger('click')
  expect(details.element.open).toBe(true)
  expect(details.text()).toContain('apps.scopes.profile')
  expect(page.text()).toContain('****abcd')
  expect(page.get('article img').attributes('src')).toBe('https://example.com/icon.png')
  await page.get('article button').trigger('click')
  expect(api.delete).not.toHaveBeenCalled()
  expect(page.get('[role=dialog]').text()).toContain('mcp.revokeConfirm')
  expect(page.get('[role=dialog]').text()).toContain('****abcd')
  await page.get('[data-testid="revoke-grant"]').trigger('click')
  await flushPromises()
  expect(api.delete).toHaveBeenCalledWith('/user/app-grants/9')
  expect(page.find('article').exists()).toBe(false)
})

it('keeps long-lived key and billing risks visible with permissions closed and cancels without revoking', async () => {
  api.get.mockResolvedValue({ data: [
    { id: 3, name: 'Channel', client_id: 'channel', scope: 'profile channel:read offline_access' },
    { id: 4, name: 'Report', client_id: 'report', scope: 'profile usage:read' }
  ] })
  const page = mountPage(false)
  await flushPromises()
  const [channel, report] = page.findAll('article')
  expect(channel.get<HTMLDetailsElement>('details').element.open).toBe(false)
  expect(channel.get('.channel-warning').text()).toBe('apps.scopes.channel:read')
  expect(channel.get('[data-status=warning]').exists()).toBe(true)
  expect(channel.get('[data-status=offline]').text()).toBe('apps.scopes.offline_access')
  expect(report.find('[data-status=warning]').exists()).toBe(false)
  await channel.get('button').trigger('click')
  await page.get('[role=dialog] .btn-secondary').trigger('click')
  expect(page.find('[role=dialog]').exists()).toBe(false)
  expect(api.delete).not.toHaveBeenCalled()
})

it('keeps failed revocations retryable and never shows the admin user ID in a personal grant', async () => {
  api.get.mockResolvedValueOnce({ data: [{ id: 2, user_id: 41, name: 'Notes', scope: 'profile' }] }).mockResolvedValueOnce({ data: [] })
  api.delete.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({})
  const page = mountPage(false)
  await flushPromises()
  await page.get('article button').trigger('click')
  expect(page.text()).not.toContain('#41')
  await page.get('[data-testid="revoke-grant"]').trigger('click')
  await flushPromises()
  expect(page.get('[role=alert]').text()).toBe('offline')
  expect(page.get('article').text()).toContain('Notes')
  await page.get('[data-testid="revoke-grant"]').trigger('click')
  await flushPromises()
  expect(api.delete).toHaveBeenLastCalledWith('/user/app-grants/2')
  expect(page.text()).toContain('apps.emptyGrants')
})

it('prompts for verification and retries only the rejected creation once', async () => {
  const page = await createActive()
  api.post.mockRejectedValueOnce({ reason: 'STEP_UP_REQUIRED' })
    .mockResolvedValueOnce({ data: { client_secret: 'verified-secret' } })
  await page.get('form').trigger('submit')
  await flushPromises()
  expect(document.body.textContent).toContain('stepUp.title')
  await page.get('input[autocomplete="one-time-code"]').setValue('123456')
  await flushPromises()
  expect(verify).toHaveBeenCalledWith('123456')
  expect(api.post).toHaveBeenCalledTimes(2)
  expect(api.post.mock.calls[1]).toEqual(api.post.mock.calls[0])
  expect(page.get('code').text()).toBe('verified-secret')
})

it('keeps the editor and does not retry after cancelling verification', async () => {
  const page = await createActive()
  api.post.mockRejectedValueOnce({ code: 'STEP_UP_REQUIRED' })
  await page.get('form').trigger('submit')
  await flushPromises()
  const first = page.get('input[maxlength="1"]').element
  expect(document.activeElement).toBe(first)
  const tab = (shiftKey: boolean) => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, cancelable: true }))
  tab(true)
  expect(document.activeElement?.textContent?.trim()).toBe('common.cancel')
  tab(false)
  expect(document.activeElement).toBe(first)
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
  await flushPromises()
  expect(api.post).toHaveBeenCalledTimes(1)
  expect((page.get('[name=client_id]').element as HTMLInputElement).value).toBe('editor')
  expect(page.find('[role="alert"]').exists()).toBe(false)
})

it('keeps sign-in independent of groups and only shows applicable access settings', async () => {
  const page = await createActive()
  api.get.mockResolvedValue({ data: [] })
  const tabs = () => page.findAll('nav button')
  expect(tabs()).toHaveLength(2)
  await tabs()[1].trigger('click')
  await page.get('[data-testid="scope-offline_access-required"]').trigger('click')
  expect(page.text()).toContain('apps.loginOnly')
  expect(api.get).toHaveBeenCalledTimes(1)
  await page.get('[data-testid="scope-balance:read-optional"]').trigger('click')
  await tabs()[2].trigger('click')
  expect(page.find('[name=group]').exists()).toBe(true)
  expect(page.find('[name=model]').exists()).toBe(false)
  expect(page.find('[name=quota]').exists()).toBe(false)
  await tabs()[1].trigger('click')
  await page.get('[data-testid="scope-models:read-optional"]').trigger('click')
  await tabs()[2].trigger('click')
  expect(page.find('[name=model]').exists()).toBe(true)
  expect(page.find('[name=quota]').exists()).toBe(false)
  expect(page.text()).not.toContain('apps.auto_create_key')
})

it('keeps the saved quota when disabling inference despite an invalid draft', async () => {
  const app = { ...blank(), client_id: 'demo', name: 'Demo', group_id: 7, default_model: 'alpha',
    allowed_models: ['alpha'], auto_create_key: true, quota: 9, allowed_scopes: ['profile', 'inference:invoke'] }
  api.get.mockResolvedValueOnce({ data: { items: [{ app }], page: 1, total: 1 } }).mockImplementation(async (path: string) => ({ data: path === '/admin/oauth-apps' ? { items: [], page: 1, total: 0 } : [] }))
  const page = mountPage()
  await flushPromises()
  await page.get('[title="common.edit"]').trigger('click')
  await page.findAll('nav button')[1].trigger('click')
  await page.get('[data-testid="scope-inference:invoke-off"]').trigger('click')
  expect(page.findAll('nav button')).toHaveLength(2)
  await page.get('[data-testid="scope-inference:invoke-required"]').trigger('click')
  await page.findAll('nav button')[2].trigger('click')
  expect(page.get<HTMLInputElement>('[name=quota]').element.value).toBe('9')
  await page.get('[name=quota]').setValue('-1')
  await page.findAll('nav button')[1].trigger('click')
  await page.get('[data-testid="scope-inference:invoke-off"]').trigger('click')
  await page.get('form').trigger('submit')
  expect(api.put).toHaveBeenCalledWith('/admin/oauth-apps/demo', expect.objectContaining({
    group_id: 0, default_model: '', allowed_models: [], auto_create_key: false, quota: 9
  }))
})

it('pages grants without reloading application statistics', async () => {
  const app = { ...blank(), client_id: 'demo' }
  api.get.mockResolvedValueOnce({ data: { items: [{ app }], page: 1, total: 1 } })
    .mockResolvedValueOnce({ data: { items: [], page: 1, total: 21 } })
    .mockResolvedValueOnce({ data: { items: [], page: 2, total: 21 } })
  const page = mountPage()
  await flushPromises()
  expect(page.text()).toContain('apps.retention')
  await page.get('.grant-count').trigger('click')
  await flushPromises()
  page.getComponent({ name: 'Pagination' }).vm.$emit('update:page', 2)
  await flushPromises()
  expect(api.get).toHaveBeenCalledTimes(3)
  expect(api.get).toHaveBeenLastCalledWith('/admin/oauth-apps/demo/grants', { params: { page: 2, page_size: 20 } })
})

it('keeps older array responses navigable during rolling upgrades', async () => {
  api.get.mockResolvedValue({ data: Array.from({ length: 21 }, (_, id) => ({
    app: { ...blank(), client_id: `client-${id}`, name: `Application ${id}` }
  })) })
  const page = mountPage()
  await flushPromises()
  expect(page.findAll('.app-row')).toHaveLength(20)
  page.getComponent({ name: 'Pagination' }).vm.$emit('update:page', 2)
  await flushPromises()
  expect(page.findAll('.app-row')).toHaveLength(1)
  expect(page.text()).toContain('Application 20')
})

it('requires automatic key creation and exclusive model access for channel grants', async () => {
  const page = await createActive()
  api.get.mockResolvedValueOnce({ data: [{ id: 7, name: 'Team' }] }).mockResolvedValueOnce({ data: { models: ['alpha'] } })
  api.post.mockResolvedValueOnce({ data: { client_secret: 'fixture' } })
  await page.findAll('nav button')[1].trigger('click')
  await page.get('[data-testid="scope-channel:read-required"]').trigger('click')
  await page.get('form').trigger('submit')
  expect(page.get('[role=alert]').text()).toBe('apps.channelRequirements')
  await page.findAll('nav button')[2].trigger('click')
  await page.get('[name=group]').setValue('7')
  expect(page.find('textarea').exists()).toBe(false)
  expect(page.text()).toContain('apps.modelPreference')
  await page.get('form [role=switch]').trigger('click')
  await page.findAll('nav button')[1].trigger('click')
  for (const scope of ['models:read', 'inference:invoke']) {
    await page.get(`[data-testid="scope-${scope}-optional"]`).trigger('click')
    await page.get('form').trigger('submit')
    expect(page.get('[role=alert]').text()).toBe('apps.channelRequirements')
    await page.get(`[data-testid="scope-${scope}-off"]`).trigger('click')
  }
  expect(api.post).not.toHaveBeenCalled()
  await page.get('form').trigger('submit')
  expect(api.post).toHaveBeenCalledWith('/admin/oauth-apps', expect.objectContaining({
    required_scopes: ['profile', 'channel:read'], group_id: 7, allowed_models: [], default_model: '', auto_create_key: true
  }))
})

it.each([
  ['STEP_UP_ADMIN_API_KEY_FORBIDDEN', 'stepUp.adminApiKeyForbidden'],
  ['STEP_UP_TOTP_NOT_ENABLED', 'stepUp.notEnabled']
])('keeps blocked edits visible for %s', async (reason, message) => {
  const page = await createActive()
  api.post.mockRejectedValueOnce({ reason })
  await page.get('form').trigger('submit')
  await flushPromises()
  expect(page.get('[role=alert]').text()).toBe(message)
  expect(page.find('input[autocomplete="one-time-code"]').exists()).toBe(false)
  expect(api.post).toHaveBeenCalledOnce()
})

it('retries the failed grants page without refreshing stats or repeating a write', async () => {
  const app = { ...blank(), client_id: 'demo', name: 'Demo' }
  api.get.mockResolvedValueOnce({ data: { items: [{ app }], page: 1, total: 1 } })
    .mockResolvedValueOnce({ data: { items: [], page: 1, total: 21, pages: 2 } })
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce({ data: { items: [{ id: 21, name: 'Notes', scope: 'profile' }], page: 2, total: 21, pages: 2 } })
  const page = mountPage()
  await flushPromises()
  await page.get('.grant-count').trigger('click')
  await flushPromises()
  page.getComponent({ name: 'Pagination' }).vm.$emit('update:page', 2)
  await flushPromises()
  await page.get('[role=alert] button').trigger('click')
  await flushPromises()
  expect(api.get).toHaveBeenCalledTimes(4)
  expect(api.get).toHaveBeenLastCalledWith('/admin/oauth-apps/demo/grants', { params: { page: 2, page_size: 20 } })
  expect(page.get('article').text()).toContain('Notes')
  await page.get('.grant-count').trigger('click')
  expect(page.find('article').exists()).toBe(false)
  expect(page.findComponent({ name: 'Pagination' }).exists()).toBe(false)
})

it('confirms the admin grant, verifies once and returns from a now-empty final page', async () => {
  const app = { ...blank(), client_id: 'demo', name: 'Demo' }
  const apps = { data: { items: [{ app }], page: 1, total: 1, pages: 1 } }
  const grant = { id: 21, user_id: 17, client_id: 'demo', name: 'Demo', scope: 'profile' }
  api.get.mockResolvedValueOnce(apps)
    .mockResolvedValueOnce({ data: { items: [], page: 1, total: 21, pages: 2 } })
    .mockResolvedValueOnce({ data: { items: [grant], page: 2, total: 21, pages: 2 } })
    .mockResolvedValueOnce(apps)
    .mockResolvedValueOnce({ data: { items: [], page: 2, total: 20, pages: 1 } })
    .mockResolvedValueOnce({ data: { items: [{ ...grant, id: 20, user_id: 16 }], page: 1, total: 20, pages: 1 } })
  api.delete.mockRejectedValueOnce({ code: 'STEP_UP_REQUIRED' }).mockResolvedValueOnce({})
  const page = mountPage()
  await flushPromises()
  await page.get('.grant-count').trigger('click')
  await flushPromises()
  page.getComponent({ name: 'Pagination' }).vm.$emit('update:page', 2)
  await flushPromises()
  await page.get('article button').trigger('click')
  expect(page.get('[role=dialog]').text()).toContain('#17')
  expect(api.delete).not.toHaveBeenCalled()
  await page.get('[data-testid="revoke-grant"]').trigger('click')
  await flushPromises()
  await page.get('input[autocomplete="one-time-code"]').setValue('123456')
  await flushPromises()
  expect(verify).toHaveBeenCalledOnce()
  expect(api.delete.mock.calls).toEqual(Array(2).fill(['/admin/oauth-apps/demo/grants/21']))
  expect(api.get).toHaveBeenLastCalledWith('/admin/oauth-apps/demo/grants', { params: { page: 1, page_size: 20 } })
  expect(page.get('article').text()).toContain('#16')
  expect(page.find('[role=dialog]').exists()).toBe(false)
})

it('confirms rotation and retries only the list read after the secret was issued', async () => {
  const app = { ...blank(), client_id: 'demo', name: 'Demo' }
  const apps = { data: { items: [{ app }], page: 1, total: 1 } }
  api.get.mockResolvedValueOnce(apps).mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(apps)
  api.post.mockResolvedValueOnce({ data: { client_secret: 'rotated-once' } })
  const page = mountPage()
  await flushPromises()
  await page.get('[title="apps.rotate"]').trigger('click')
  expect(api.post).not.toHaveBeenCalled()
  await page.get('[role=dialog] .btn-danger').trigger('click')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith('/admin/oauth-apps/demo/rotate')
  expect(page.get('[role=dialog] code').text()).toBe('rotated-once')
  await page.get('[role=dialog] code + button').trigger('click')
  await page.get('[role=alert] button').trigger('click')
  await flushPromises()
  expect(api.post).toHaveBeenCalledOnce()
  expect(page.find('[role=alert]').exists()).toBe(false)
  expect(page.text()).not.toContain('rotated-once')
})
