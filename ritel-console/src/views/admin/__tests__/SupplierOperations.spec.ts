import { reactive, type Ref } from 'vue'
import { centralSessionError, refreshCentralAccount } from '@/utils/centralAccount'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useNewFeatureNoticeStore } from '@/stores/newFeatureNotices'
import { createPinia } from 'pinia'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { i18n, loadLocaleScopes } from '@/i18n'
import { resolveRouteLocaleScopes } from '@/i18n/scopes'
import SuppliersView from '../SuppliersView.vue'

const { api, config, copy } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn() }, config: { central: false }, copy: vi.fn(),
}))
vi.mock('@/api/client', () => ({ default: api, apiClient: api }))
vi.mock('@/utils/accountConfig', async importOriginal => ({
  ...await importOriginal<typeof import('@/utils/accountConfig')>(), get centralAccountEnabled() { return config.central },
}))
vi.mock('@/utils/centralAccount', async importOriginal => {
  const { ref } = await import('vue')
  const centralSessionError = ref('')
  return {
    ...await importOriginal<typeof import('@/utils/centralAccount')>(), centralSessionError,
    refreshCentralAccount: vi.fn(async () => { centralSessionError.value = '' }),
  }
})
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: copy }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot name="actions" /><slot /></main>' } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
const auth = reactive({
  isAdmin: true, isAuthenticated: true, sessionIdentity: 'session', isSessionPending: false,
  user: { id: 1, role: 'admin', status: 'active', supplier_id: null as number | null }, refreshUserIfCurrent: vi.fn(),
})

const profile = { id: 7, status: 'active', name: 'North', source: 'invite', default_settlement_rate: 0 }
const account = { account_id: 10, account_name: 'Alpha', supplier_id: 7, supplier_name: 'North', platform: 'openai',
  status: 'active', supplier_paused: false, schedulable: true, effective_rate: 0 }
const invite = { token: 'one-secret', register_path: '/register?supplier_invite=one-secret' }
const settingsPath = '/admin/supplier-settings'
const invitePath = '/admin/supplier-invite'
const rotatePath = `${invitePath}/regenerate`
const boardPath = '/admin/supplier-board'
const switchPath = '/admin/settings'
const originalSettings = { rules: [{ platform: 'openai', model_pattern: 'gpt-', group_ids: [3] }], overrides: { 99: [], 77: [999] } }
let responses: Record<string, unknown>

beforeEach(async () => {
  config.central = false
  vi.mocked(refreshCentralAccount).mockClear()
  localStorage.clear()
  auth.sessionIdentity = 'session'
  auth.user = { id: 1, role: 'admin', status: 'active', supplier_id: null }
  auth.refreshUserIfCurrent.mockReset().mockImplementation(async () => auth.user)
  responses = {
    [switchPath]: { paofu_ops_enabled: true }, '/admin/suppliers': { items: [profile] },
    '/admin/supplier-groups': { items: [{ id: 3, name: 'General', platform: 'openai' }, { id: 4, name: 'Premium', platform: 'openai' }] },
    [settingsPath]: originalSettings, [invitePath]: invite,
    [boardPath]: {
      groups: [1, 2].map(id => ({ group_id: id, group_name: `Team ${id}`, accounts: [account] })),
      unbound: [{ ...account, account_id: 20, account_name: 'Beta', supplier_paused: true, effective_rate: null,
        reason: '3: supplier_binding_forbidden; 9: group_unavailable' }],
    },
  }
  api.get.mockReset().mockImplementation(async path => {
    const data = responses[path]
    if (typeof data === 'function') return data()
    if (!data) throw new Error('Unexpected request')
    return { data }
  })
  api.put.mockReset().mockImplementation(async (path, data) => { responses[path] = data; return { status: 204 } })
  api.post.mockReset().mockResolvedValue({ data: { verified: true } })
  copy.mockReset()
  await loadLocaleScopes(resolveRouteLocaleScopes('/admin/suppliers', true, true), 'en')
  i18n.global.locale.value = 'en'
})
enableAutoUnmount(afterEach)
async function open() {
  const wrapper = mount(SuppliersView, { global: { plugins: [createPinia(), i18n], stubs: { teleport: true } } })
  await flushPromises()
  return wrapper
}
async function click(view: VueWrapper, text: string, scope = '') {
  const button = view.findAll(`${scope} button`).find(item => item.text() === text)
  if (!button) throw new Error(`Missing ${text} in ${view.text()}`)
  await button.trigger('click')
  await flushPromises()
}
async function tab(view: VueWrapper, key: string) {
  await view.get(`#suppliers-tab-${key}`).trigger('click')
  await flushPromises()
}
async function submit(view: VueWrapper) {
  await view.get('[role="tabpanel"] form').trigger('submit')
  expect(view.get('[role="dialog"]').text()).toContain('Existing memberships stay unchanged')
  await click(view, 'Save and re-evaluate', '[role="dialog"]')
}

describe('Supplier operations', () => {
  it('shares the new feature notice between board and settings for one administrator only', async () => {
    const view = await open()
    useNewFeatureNoticeStore().dismiss(1, NEW_FEATURE_NOTICES.supplierPortal)
    const badge = '[data-testid="new-feature-badge"]'
    await tab(view, 'board')
    await view.get(badge).trigger('click')
    expect(useNewFeatureNoticeStore().isDismissed(1, NEW_FEATURE_NOTICES.supplierOperations)).toBe(true)
    await tab(view, 'settings')
    expect(view.find(badge).exists()).toBe(false)
    view.unmount()
    const restored = await open()
    await tab(restored, 'settings')
    expect(restored.find(badge).exists()).toBe(false)
    auth.user.id = 2
    await flushPromises()
    await tab(restored, 'settings')
    expect(restored.find(badge).exists()).toBe(true)
  })

  it('keeps the old directory without the opt-in or when a new endpoint returns 404', async () => {
    responses[switchPath] = { paofu_ops_enabled: false }
    const view = await open()
    expect(view.text()).toContain('North')
    expect(view.findAll('[role="tab"]')).toHaveLength(3)
    expect(api.get.mock.calls.map(([path]) => path)).toEqual(['/admin/suppliers', switchPath])
    responses[switchPath] = { paofu_ops_enabled: true }
    responses[boardPath] = () => Promise.reject({ status: 404 })
    await view.get('button[aria-label="Refresh"]').trigger('click')
    await flushPromises()
    await tab(view, 'board')
    expect(view.find('#suppliers-tab-board').exists()).toBe(false)
    expect(view.text()).toContain('North')
    responses[settingsPath] = () => Promise.reject({ status: 404 })
    await tab(view, 'settings')
    expect(view.findAll('[role="tab"]')).toHaveLength(3)
    expect(view.find('[role="alert"]').exists()).toBe(false)
  })

  it('drops the open invitation immediately when the same administrator disables the menu', async () => {
    const view = await open()
    const menu = useAdminSettingsStore()
    menu.paofuOpsEnabled = true
    await tab(view, 'settings')
    await click(view, 'Show invite link')
    expect(view.find('input[readonly]').exists()).toBe(true)
    menu.paofuOpsEnabled = false
    await flushPromises()
    expect(view.find('input[readonly]').exists()).toBe(false)
    expect(view.findAll('[role="tab"]')).toHaveLength(3)
    expect(view.text()).toContain('North')
  })

  it('hides new tools when the setting is absent or unavailable on an older node', async () => {
    responses[switchPath] = {}
    const view = await open()
    expect(view.findAll('[role="tab"]')).toHaveLength(3)
    responses[switchPath] = () => Promise.reject({ status: 404 })
    await view.get('button[aria-label="Refresh"]').trigger('click')
    await flushPromises()
    expect(view.find('[role="alert"]').exists()).toBe(false)
    expect(view.findAll('[role="tab"]')).toHaveLength(3)
    expect(api.get.mock.calls.every(([path]) => ['/admin/suppliers', switchPath].includes(path))).toBe(true)
  })

  it('isolates group memberships, counts distinct accounts and separates a null rate from zero', async () => {
    const view = await open()
    expect(view.text()).toContain('By invitation')
    expect(view.text()).toContain('New accounts auto-approved')
    await tab(view, 'board')
    expect(view.text()).toContain('Unique accounts across groups · 2')
    expect(view.findAll('tbody tr')).toHaveLength(3)
    expect(view.findAll('tbody tr')[1].findAll('td').some(cell => cell.text() === '0')).toBe(true)
    await view.get('select').setValue('0')
    expect(view.text()).not.toContain('Alpha')
    expect(view.text()).toContain('Paused by supplier')
    expect(view.text()).toContain('#3 · Blocked by supply policy / #9 · Group unavailable')
    expect(view.get('tbody').text()).toContain('—')
    expect(api.put).not.toHaveBeenCalled()
  })

  it('does not fetch or copy an invitation until asked, confirms rotation and never reveals the replacement automatically', async () => {
    const view = await open()
    await tab(view, 'settings')
    expect(api.get.mock.calls.some(([path]) => path === invitePath)).toBe(false)
    await click(view, 'Show invite link')
    expect(copy).not.toHaveBeenCalled()
    await click(view, 'Copy')
    expect(copy).toHaveBeenCalledWith(location.origin + invite.register_path)
    await click(view, 'Reset invite link')
    expect(api.post).not.toHaveBeenCalled()
    await click(view, 'Cancel', '[role="dialog"]')
    expect(api.post).not.toHaveBeenCalled()
    api.post.mockRejectedValueOnce({ status: 403, reason: 'STEP_UP_REQUIRED' }).mockResolvedValueOnce({ data: { verified: true } })
      .mockResolvedValueOnce({ data: { token: 'secret-two', register_path: '/register?supplier_invite=secret-two' } })
    await click(view, 'Reset invite link')
    await click(view, 'Reset invite link', '[role="dialog"]')
    expect(view.find('input[readonly]').exists()).toBe(false)
    await view.get('input[autocomplete="one-time-code"]').setValue('123456')
    await flushPromises()
    expect(api.post.mock.calls.map(([path]) => path)).toEqual([rotatePath, '/user/totp/step-up', rotatePath])
    expect(view.text()).toContain('Link reset')
    expect(view.find('input[readonly]').exists()).toBe(false)
    expect(copy).toHaveBeenCalledTimes(1)
  })

  it('rejects foreign registration URLs and removes a revealed link on same-account revocation', async () => {
    const view = await open()
    await tab(view, 'settings')
    responses[invitePath] = { ...invite, register_path: '//example.test/register?supplier_invite=one-secret' }
    await click(view, 'Show invite link')
    expect(view.find('input[readonly]').exists()).toBe(false)
    responses[invitePath] = invite
    await click(view, 'Retry')
    expect(view.get<HTMLInputElement>('input[readonly]').element.value).toContain(invite.token)
    auth.user.role = 'observer'
    await flushPromises()
    expect(view.find('input[readonly]').exists()).toBe(false)
    expect(view.find('[role="tab"]').exists()).toBe(false)
    auth.user.role = 'admin'
    await flushPromises()
    expect(view.get('[aria-selected="true"]').text()).toBe('Suppliers')
    expect(api.get.mock.calls.filter(([path]) => path === invitePath)).toHaveLength(2)
  })

  it('blocks supplier identities even with an admin role and discards a late invitation after a session round trip', async () => {
    auth.user.supplier_id = 7
    const view = await open()
    expect(api.get).not.toHaveBeenCalled()
    auth.user.supplier_id = null
    await flushPromises()
    await tab(view, 'settings')
    let resolve!: (value: unknown) => void
    responses[invitePath] = () => new Promise(done => { resolve = done })
    await click(view, 'Show invite link')
    auth.sessionIdentity = 'replacement'
    auth.sessionIdentity = 'session'
    await flushPromises()
    resolve({ data: invite })
    await flushPromises()
    await tab(view, 'settings')
    expect(view.find('input[readonly]').exists()).toBe(false)
  })

  it('disables native invitations and automatic step-up replay in central mode', async () => {
    config.central = true
    const view = await open()
    await tab(view, 'settings')
    expect(view.text()).toContain('Central accounts cannot use')
    expect(view.text()).not.toContain('Show invite link')
    expect(api.get.mock.calls.some(([path]) => path === invitePath)).toBe(false)
    await view.get('input[placeholder="All models"]').setValue('o3')
    api.put.mockRejectedValueOnce({ reason: 'STEP_UP_REQUIRED', status: 403 })
    await submit(view)
    expect(view.find('[role="dialog"] a').exists()).toBe(true)
    await click(view, 'Cancel', '[role="dialog"]')
    expect(api.put).toHaveBeenCalledTimes(1)
    expect(api.post).not.toHaveBeenCalled()
  })

  it('preserves empty and unavailable overrides, verifies a lost response by reading only', async () => {
    const view = await open()
    await tab(view, 'settings')
    await view.get('select').setValue('7')
    await click(view, 'Add override')
    await view.get('ul input[value="4"]').setValue(true)
    expect(api.put).not.toHaveBeenCalled()
    api.put.mockImplementationOnce(async (path, data) => {
      responses[path] = () => Promise.reject({ status: 503 })
      throw { status: 0, data }
    })
    await submit(view)
    const saved = { rules: originalSettings.rules, overrides: { 7: [4], 99: [], 77: [999] } }
    expect(api.put).toHaveBeenCalledWith(settingsPath, saved)
    expect(view.text()).toContain('save is unconfirmed')
    responses[settingsPath] = saved
    await click(view, 'Check saved settings')
    expect(view.text()).toContain('Saved successfully')
    expect(api.put).toHaveBeenCalledTimes(1)
  })

  it('prevents overwriting a concurrent edit made during second-factor verification', async () => {
    const view = await open()
    await tab(view, 'settings')
    await view.get('input[placeholder="All models"]').setValue('o4')
    api.put.mockRejectedValueOnce({ reason: 'STEP_UP_REQUIRED', status: 403 })
    await submit(view)
    responses[settingsPath] = { rules: [], overrides: { 8: [3] } }
    await view.get('input[autocomplete="one-time-code"]').setValue('123456')
    await flushPromises()
    expect(view.text()).toContain('Server settings differ')
    expect(api.put).toHaveBeenCalledTimes(1)
    expect(api.put.mock.calls[0][1].rules[0].model_pattern).toBe('o4')
  })

  it('freezes the edited rules after a failed menu preflight and retries without replaying the save', async () => {
    const view = await open()
    await tab(view, 'settings')
    await click(view, 'Show invite link')
    const prefix = 'input[placeholder="All models"]'
    await view.get(prefix).setValue('edited-prefix')
    responses[switchPath] = () => Promise.reject({ status: 503 })
    await submit(view)
    expect(view.text()).toContain('Editing is paused')
    expect(view.find('input[readonly]').exists()).toBe(false)
    expect(view.get<HTMLInputElement>(prefix).element.value).toBe('edited-prefix')
    expect(view.get('[role="tabpanel"] fieldset').attributes('disabled')).toBeDefined()
    expect(view.get('[role="tabpanel"] button[type="submit"]').attributes('disabled')).toBeDefined()
    await click(view, 'Retry')
    expect(view.get('[role="tabpanel"] fieldset').attributes('disabled')).toBeDefined()
    responses[switchPath] = { paofu_ops_enabled: true }
    await click(view, 'Retry')
    expect(api.put).not.toHaveBeenCalled()
    expect(view.find('input[readonly]').exists()).toBe(false)
    expect(view.get<HTMLInputElement>(prefix).element.value).toBe('edited-prefix')
    expect(view.get('[role="tabpanel"] fieldset').attributes('disabled')).toBeUndefined()
    await submit(view)
    expect(api.put).toHaveBeenCalledTimes(1)
    expect(api.put.mock.calls[0][1].rules[0].model_pattern).toBe('edited-prefix')
  })

  it('preserves a central draft across a session outage and failed profile recheck, then clears it on a different login', async () => {
    config.central = true
    const view = await open()
    await tab(view, 'settings')
    const prefix = 'input[placeholder="All models"]'
    await view.get(prefix).setValue('hold-this')
    const sessionError = centralSessionError as Ref<string>
    sessionError.value = 'offline'
    await flushPromises()
    expect(view.get('[role="tabpanel"] fieldset').attributes('disabled')).toBeDefined()
    expect(view.get<HTMLInputElement>(prefix).element.value).toBe('hold-this')
    auth.refreshUserIfCurrent.mockRejectedValueOnce({ status: 0 })
    await click(view, 'Retry')
    expect(refreshCentralAccount).toHaveBeenCalledOnce()
    expect(view.get('[role="tabpanel"] fieldset').attributes('disabled')).toBeDefined()
    await click(view, 'Retry')
    expect(view.get('[role="tabpanel"] fieldset').attributes('disabled')).toBeUndefined()
    expect(view.get<HTMLInputElement>(prefix).element.value).toBe('hold-this')
    expect(api.put).not.toHaveBeenCalled()
    auth.user.id = 2
    await flushPromises()
    expect(view.find(prefix).exists()).toBe(false)
    await tab(view, 'settings')
    expect(view.get<HTMLInputElement>(prefix).element.value).toBe('gpt-')
  })

  it.each([401, 403])('clears the draft and invitation on a confirmed %i even during recovery', async status => {
    const view = await open()
    await tab(view, 'settings')
    const prefix = 'input[placeholder="All models"]'
    await view.get(prefix).setValue('do-not-restore')
    await click(view, 'Show invite link')
    responses[switchPath] = () => Promise.reject({ status })
    await submit(view)
    expect(view.find(prefix).exists()).toBe(false)
    expect(view.find('input[readonly]').exists()).toBe(false)
    expect(view.find('[role="tab"]').exists()).toBe(false)
    responses[switchPath] = { paofu_ops_enabled: true }
    await click(view, 'Retry')
    await tab(view, 'settings')
    expect(view.get<HTMLInputElement>(prefix).element.value).toBe('gpt-')
    expect(api.put).not.toHaveBeenCalled()
  })

  it('clears the editor when the central gateway starts recovery before rejecting a write', async () => {
    config.central = true
    const view = await open()
    await tab(view, 'settings')
    await view.get('input[placeholder="All models"]').setValue('do-not-replay')
    const sessionError = centralSessionError as Ref<string>
    api.put.mockImplementationOnce(async () => {
      sessionError.value = 'checking'
      throw { status: 401 }
    })
    await submit(view)
    expect(view.find('[role="tabpanel"]').exists()).toBe(false)
    await click(view, 'Retry')
    await tab(view, 'settings')
    expect(view.get<HTMLInputElement>('input[placeholder="All models"]').element.value).toBe('gpt-')
    expect(api.put).toHaveBeenCalledTimes(1)
  })

  it('distinguishes lost access from an unsupported endpoint and clears a previously revealed link', async () => {
    const view = await open()
    await tab(view, 'settings')
    await click(view, 'Show invite link')
    responses[settingsPath] = () => Promise.reject({ status: 403 })
    await view.get('button[aria-label="Reload group settings"]').trigger('click')
    await flushPromises()
    expect(view.text()).toContain('Could not verify administrator access')
    expect(view.find('input[readonly]').exists()).toBe(false)
    expect(view.find('[role="tab"]').exists()).toBe(false)
  })

  it('does not keep stale data or act on a restored session without admin access', async () => {
    const view = await open()
    await tab(view, 'settings')
    await click(view, 'Show invite link')
    auth.refreshUserIfCurrent.mockResolvedValueOnce({ ...auth.user, role: 'observer' })
    window.dispatchEvent(new Event('online'))
    await flushPromises()
    expect(view.find('input[readonly]').exists()).toBe(false)
    expect(view.find('[role="tab"]').exists()).toBe(false)
    expect(api.post).not.toHaveBeenCalled()
    await click(view, 'Retry')
    expect(view.get('[aria-selected="true"]').text()).toBe('Suppliers')
  })

  it('closes verification on resume and rechecks the menu flag for the same administrator', async () => {
    const view = await open()
    await tab(view, 'settings')
    await view.get('input[placeholder="All models"]').setValue('o4')
    api.put.mockRejectedValueOnce({ reason: 'STEP_UP_REQUIRED', status: 403 })
    await submit(view)
    expect(view.find('[role="dialog"]').exists()).toBe(true)
    responses[switchPath] = { paofu_ops_enabled: false }
    window.dispatchEvent(new Event('pageshow'))
    await flushPromises()
    expect(auth.refreshUserIfCurrent).toHaveBeenCalledWith(1)
    expect(view.find('[role="dialog"]').exists()).toBe(false)
    expect(view.find('#suppliers-tab-settings').exists()).toBe(false)
    expect(api.put).toHaveBeenCalledTimes(1)
  })
})
