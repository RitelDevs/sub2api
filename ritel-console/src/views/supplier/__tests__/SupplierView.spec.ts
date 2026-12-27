import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { i18n, loadLocaleScopes } from '@/i18n'
import { resolveRouteLocaleScopes } from '@/i18n/scopes'
import SupplierView from '../SupplierView.vue'

const { get, post, put } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('@/api/client', () => ({ default: { get, post, put, defaults: {} } }))
vi.mock('@/stores', () => ({
  useAuthStore: () => auth,
  useAppStore: () => ({ mobileOpen: false, setMobileOpen: vi.fn() }),
  useSupportTicketStore: () => ({}), useAdminSettingsStore: () => ({}),
}))
vi.mock('@/composables/useBatchImageAccess', () => ({ useBatchImageAccess: () => ({}) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({}) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
const auth = reactive({ user: { id: 5, role: 'user', supplier_id: 7 }, isAuthenticated: true, sessionIdentity: 'native:1', token: 'test-session' })

const received = (items: unknown[]) => ({ data: { items } })
const report = (name: string) => received([{ account_name: name, day: '2026-12-26', requests: 1, accrued_amount: 2 }])
enableAutoUnmount(afterEach)
beforeEach(() => {
  auth.sessionIdentity = 'native:1'
  auth.user = { id: 5, role: 'user', supplier_id: 7 }
  localStorage.setItem('auth_token', auth.token)
  localStorage.setItem('auth_user', JSON.stringify(auth.user))
  post.mockReset().mockResolvedValue({ status: 201, data: { id: 77, review_status: 'pending', schedulable: false } })
  put.mockReset().mockResolvedValue({})
  get.mockReset().mockImplementation(async (path: string) => {
    if (path === '/supplier/overview') return { data: { profile: { name: 'Supplier A', today: { requests: 5, accrued_amount: 3 }, counts: { pending: 1 } }, items: [] } }
    if (path === '/supplier/rate-changes') return received([{ account_name: 'Rate A', old_rate: 1, new_rate: 1.5 }])
    if (path === '/supplier/billing') return report('Billing A')
    return received([])
  })
})
afterEach(() => {
  localStorage.removeItem('auth_token')
  localStorage.removeItem('auth_user')
})
async function open(path: string, locale: 'zh' | 'zh-Hant-HK' | 'en' = 'en') {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/supplier/:section?', name: 'SupplierPortal', component: SupplierView, meta: { titleKey: 'supplierPortal.title' } },
  ] })
  await router.push(path)
  await loadLocaleScopes(resolveRouteLocaleScopes(path, true, false), locale)
  i18n.global.locale.value = locale
  const view = mount(SupplierView, { global: { plugins: [createPinia(), router, i18n] } })
  await flushPromises()
  return { view, router }
}

async function openImport(capability?: unknown, locale: 'zh' | 'zh-Hant-HK' | 'en' = 'en', version?: string) {
  get.mockResolvedValueOnce({ data: capability === undefined ? { items: [] } : { items: [], supports_batch_import: capability } })
  if (version) get.mockResolvedValueOnce({ data: { version } })
  const portal = await open('/supplier/accounts', locale)
  await portal.view.get('.filter-bar .btn-primary').trigger('click')
  const form = portal.view.get('form:not(.filter-bar)')
  await form.get('input[maxlength="100"]').setValue('Edge')
  const paste = async (text: string, index = 0) => {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } })
    form.findAll('input[type=password]')[index].element.dispatchEvent(event)
    await flushPromises()
    expect(event.defaultPrevented).toBe(true)
  }
  return { ...portal, form, paste }
}

describe('Supplier portal', () => {
  it('clears the overview if a sibling read denies access after a transient failure', async () => {
    const { view } = await open('/supplier')
    let rejectRates!: (reason: unknown) => void
    get.mockRejectedValueOnce({ status: 503 })
    get.mockReturnValueOnce(new Promise((_, reject) => { rejectRates = reject }))
    await view.get('main button[aria-label="Refresh"]').trigger('click')
    await flushPromises()
    rejectRates({ status: 403 })
    await flushPromises()
    expect(view.text()).not.toContain('Supplier A')
    expect(view.text()).not.toContain('Rate A')
  })

  it('clears the draft on supplier reassignment even if the user and session stay the same', async () => {
    const { view, form, paste } = await openImport(true)
    await paste('first\nsecond')
    await form.trigger('submit')
    auth.user.supplier_id = 9
    auth.user.supplier_id = 7
    await flushPromises()
    expect(document.querySelector('[role=dialog]')).toBeNull()
    expect(view.find('input[type=password]').exists()).toBe(false)
    expect(post).not.toHaveBeenCalled()
  })

  it.each(['refresh', 'import', 'update', 'receipt reload'])('clears supplier data after 403 on %s and unlocks only after a successful list retry', async stage => {
    const active = { id: 50, review_status: 'approved', name: 'Private account', schedulable: true }
    get.mockResolvedValueOnce(received([active]))
    const { view } = await open('/supplier/accounts')
    expect(view.text()).toContain('Private account')
    await view.get('.filter-bar .btn-primary').trigger('click')
    await view.get('input[maxlength="100"]').setValue('Private draft')
    await view.get('input[type=password]').setValue('only-for-first-supplier')
    const denied = { status: 403, message: 'only-for-first-supplier' }
    if (stage === 'update') {
      put.mockRejectedValueOnce(denied)
      await view.findAll('button').find(button => button.text() === 'Stop')!.trigger('click')
    } else if (stage === 'refresh') {
      get.mockRejectedValueOnce(denied)
      await view.get('.filter-bar button[aria-label="Refresh"]').trigger('click')
    } else {
      if (stage === 'import') post.mockRejectedValueOnce(denied)
      else get.mockRejectedValueOnce(denied)
      await view.get('form:not(.filter-bar)').trigger('submit')
    }
    await flushPromises()
    expect(view.text()).not.toMatch(/Private account|Private draft|only-for-first-supplier/)
    expect(view.find('input[type=password]').exists()).toBe(false)
    expect(view.find('.filter-bar .btn-primary:enabled').exists()).toBe(false)
    expect(view.find('[role=status] li').exists()).toBe(false)
    get.mockRejectedValueOnce({ status: 503 })
    await view.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(view.find('.filter-bar .btn-primary:enabled').exists()).toBe(false)
    get.mockResolvedValueOnce(received([{ ...active, name: 'Restored account' }]))
    await view.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(view.text()).toContain('Restored account')
    await view.get('.filter-bar .btn-primary').trigger('click')
    expect((view.get('input[type=password]').element as HTMLInputElement).value).toBe('')
    expect(post).toHaveBeenCalledTimes(['import', 'receipt reload'].includes(stage) ? 1 : 0)
  })

  it('drops previous billing after access is denied and rechecks only the selected section', async () => {
    const { view } = await open('/supplier/billing')
    expect(view.text()).toContain('Billing A')
    get.mockRejectedValueOnce({ status: 403 })
    await view.get('.filter-bar button[aria-label="Refresh"]').trigger('click')
    await flushPromises()
    expect(view.text()).not.toContain('Billing A')
    await view.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(view.text()).toContain('Billing A')
    expect(get.mock.calls.map(([path]) => path)).toEqual(Array(3).fill('/supplier/billing'))
  })

  it.each(['single', 'preview', 'confirm'])('discards a draft if another tab switches before %s, even before the storage event', async stage => {
    const { form, paste, view } = await openImport(true)
    if (stage === 'single') await form.get('input[type=password]').setValue('only-this-user')
    else await paste('first\nsecond')
    if (stage === 'confirm') await form.trigger('submit')
    if (stage === 'single') localStorage.setItem('auth_user', JSON.stringify({ id: 9, supplier_id: 7 }))
    if (stage === 'preview') localStorage.setItem('auth_user', JSON.stringify({ id: 5, supplier_id: 10 }))
    if (stage === 'confirm') localStorage.setItem('auth_token', 'different-session')
    if (stage === 'confirm') document.querySelector<HTMLButtonElement>('[role=dialog] .btn-primary')!.click()
    else await form.trigger('submit')
    await flushPromises()
    expect(post).not.toHaveBeenCalled()
    expect(document.querySelector('[role=dialog]')).toBeNull()
    expect(view.find('input[type=password]').exists()).toBe(false)
    expect(view.find('[role=alert]').exists()).toBe(true)
  })

  it('clears an open preview on a cross-tab logout and ignores stale confirmation', async () => {
    const { view, paste, form } = await openImport(true)
    await paste('first\nsecond')
    await form.trigger('submit')
    const confirm = document.querySelector<HTMLButtonElement>('[role=dialog] .btn-primary')!
    localStorage.removeItem('auth_token')
    window.dispatchEvent(new StorageEvent('storage', { key: 'auth_token', oldValue: auth.token }))
    await flushPromises()
    expect(view.find('input[type=password]').exists()).toBe(false)
    expect(document.querySelector('[role=dialog]')).toBeNull()
    confirm.click()
    expect(post).not.toHaveBeenCalled()
  })

  it('drops late receipts after a session changes away and back in the same tick', async () => {
    const { view, form } = await openImport(true)
    let finish!: (response: unknown) => void
    post.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await form.get('input[type=password]').setValue('first')
    await form.trigger('submit')
    auth.sessionIdentity = 'native:2'
    auth.sessionIdentity = 'native:1'
    finish({ data: { id: 11, review_status: 'approved', schedulable: true } })
    await flushPromises()
    expect(view.text()).not.toContain('Edge')
    expect(get).toHaveBeenCalledTimes(1)
    expect(view.find('input[type=password]').exists()).toBe(false)
  })

  it('enables the unmodified Ranxi 2.32.6 account list using the public backend version', async () => {
    const { form, paste } = await openImport(undefined, 'en', '2.32.6')
    expect(get.mock.calls.map(([path]) => path)).toEqual(['/supplier/accounts', '/settings/public'])
    expect(form.text()).toContain('Add key')
    await paste('first\nsecond')
    await form.trigger('submit')
    expect(document.querySelector('[role=dialog]')?.textContent).toContain('Edge-2')
    expect(post).not.toHaveBeenCalled()
  })

  it('rejects an over-limit paste intact, previews 100 Unicode names and cancels without writing', async () => {
    const { view, form, paste } = await openImport(true, 'zh-Hant-HK')
    await form.get('input[maxlength="100"]').setValue('界'.repeat(95) + '🪶abcd')
    await form.get('input[type=password]').setValue('keep')
    await form.get('button[type=button]').trigger('click')
    const keys = Array.from({ length: 100 }, (_, index) => `test-${index}`)
    await paste(keys.join('\n'), 1)
    expect(form.get('[role=alert]').text()).toContain('最多 100 個密鑰')
    expect(form.findAll('input[type=password]').map(input => (input.element as HTMLInputElement).value)).toEqual(['keep', ''])
    await paste(keys.slice(1).join('\n'), 1)
    await form.trigger('submit')
    const names = document.querySelectorAll('[role=dialog] li')
    expect(names).toHaveLength(100)
    expect(names[99].textContent).toBe('界'.repeat(95) + '🪶-100')
    document.querySelector<HTMLButtonElement>('[role=dialog] .btn-secondary')!.click()
    await flushPromises()
    await view.get('.filter-bar .btn-primary').trigger('click')
    await view.get('.filter-bar .btn-primary').trigger('click')
    expect(view.findAll('input[type=password]').map(input => (input.element as HTMLInputElement).value)).toEqual([''])
    expect(post).not.toHaveBeenCalled()
  })

  it('disables a stale batch after a list refresh loses support and leaves single entry available', async () => {
    const { view, form, paste } = await openImport(true)
    await paste('first\nsecond')
    await view.get('.filter-bar button[aria-label="Refresh"]').trigger('click')
    await flushPromises()
    expect(form.text()).not.toContain('Add key')
    expect(form.get('[role=alert]').text()).toContain('one key')
    await form.trigger('submit')
    expect(document.querySelector('[role=dialog]')).toBeNull()
    expect(post).not.toHaveBeenCalled()
    await form.get('button[aria-label="Remove key 2"]').trigger('click')
    await form.trigger('submit')
    expect(post.mock.calls[0].slice(0, 2)).toEqual(['/supplier/accounts', expect.objectContaining({ name: 'Edge', credentials: { api_key: 'first', base_url: '' } })])
  })

  it('keeps a confirmed receipt when list reload fails and retries only the read', async () => {
    const { view, form, paste } = await openImport(true)
    await paste('first\nsecond')
    await form.trigger('submit')
    post.mockResolvedValueOnce(received([1, 2].map(id => ({ id, review_status: 'pending', schedulable: false }))))
    get.mockRejectedValueOnce(new Error('offline'))
    document.querySelector<HTMLButtonElement>('[role=dialog] .btn-primary')!.click()
    await flushPromises()
    expect(view.findAll('[role=status] li')).toHaveLength(2)
    expect(view.find('input[type=password]').exists()).toBe(false)
    await view.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(view.find('[role=alert]').exists()).toBe(false)
    expect(view.findAll('[role=status] li')).toHaveLength(2)
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('requires a successful read before acknowledging a lost batch response', async () => {
    const { view, form, paste } = await openImport(true)
    await paste('first\nsecond')
    await form.trigger('submit')
    post.mockRejectedValueOnce({ status: 0 })
    get.mockRejectedValueOnce(new Error('offline'))
    document.querySelector<HTMLButtonElement>('[role=dialog] .btn-primary')!.click()
    await flushPromises()
    const acknowledge = form.get('[role=alert] button')
    expect(acknowledge.attributes('disabled')).toBeDefined()
    get.mockResolvedValueOnce({ data: { items: [], supports_batch_import: true } })
    await view.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(acknowledge.attributes('disabled')).toBeUndefined()
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('blocks a duplicate key, invalidates an edited preview and never replays a rejected batch as singles', async () => {
    const { view, form, paste } = await openImport(true, 'zh')
    await paste(' secret-a\r\nsecret-a\n')
    await form.trigger('submit')
    expect(document.querySelector('[role=dialog]')).toBeNull()
    expect(form.get('[role=alert]').text()).toContain('重复')
    await form.findAll('input[type=password]')[1].setValue('secret-b')
    await form.trigger('submit')
    expect(document.querySelector('[role=dialog]')?.textContent).toContain('预览 2 个账号')
    await form.get('input[maxlength="100"]').setValue('Edited')
    expect(document.querySelector('[role=dialog]')).toBeNull()
    await form.trigger('submit')
    expect(document.querySelector('[role=dialog]')?.textContent).toContain('Edited-1')
    post.mockRejectedValueOnce({ status: 422, message: 'secret-a', metadata: { key: 'secret-b' } })
    document.querySelector<HTMLButtonElement>('[role=dialog] .btn-primary')!.click()
    await flushPromises()
    expect(form.get('[role=alert]').text()).toContain('提交未通过')
    expect(view.html()).not.toContain('secret-')
    expect(post).toHaveBeenCalledTimes(1)
    await form.get('button[aria-label="移除第 1 个密钥"]').trigger('click')
    await form.trigger('submit')
    expect(post.mock.calls.at(-1)!.slice(0, 2)).toEqual(['/supplier/accounts', expect.objectContaining({
      name: 'Edited', credentials: { api_key: 'secret-b', base_url: '' },
    })])
  })

  it.each(['timeout', 'short receipt', 'invalid status'])('blocks replay and refreshes the list on %s', async problem => {
    const { view, form, paste } = await openImport(true)
    await paste('secret-a\nsecret-b')
    await form.trigger('submit')
    const row = { id: 1, review_status: 'approved', schedulable: true }
    if (problem === 'timeout') post.mockRejectedValueOnce({ status: 0, message: 'secret-b' })
    else post.mockResolvedValueOnce({ status: 201, data: { items: problem === 'short receipt'
      ? [row] : [row, { ...row, id: 2, review_status: 'secret-b' }] } })
    get.mockResolvedValueOnce({ data: { items: [], supports_batch_import: true } })
    document.querySelector<HTMLButtonElement>('[role=dialog] .btn-primary')!.click()
    await flushPromises()
    expect(view.find('[role=status] li').exists()).toBe(false)
    expect(view.text()).not.toContain('secret-b')
    expect(form.get('[role=alert]').text()).toContain('Check the account list')
    expect(get).toHaveBeenCalledTimes(2)
    await form.trigger('submit')
    expect(document.querySelector('[role=dialog]')).toBeNull()
    expect(post).toHaveBeenCalledTimes(1)
    await form.get('[role=alert] button').trigger('click')
    await form.trigger('submit')
    expect(document.querySelector('[role=dialog]')?.textContent).toContain('Edge-2')
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('previews numbered accounts without credentials, confirms once and shows each returned decision in order', async () => {
    const { view, form, paste, router } = await openImport(true)
    await form.get('select').setValue('anthropic')
    await form.get('input[type=url]').setValue('https://edge.example.test/v1')
    await form.get('input[type=number]').setValue('0')
    await form.findAll('input[type=checkbox]')[1].setValue(true)
    await paste(' test-secret-a \r\n\n test-secret-b\n')
    expect(form.findAll('input[type=password]')).toHaveLength(2)
    await form.trigger('submit')
    await flushPromises()
    expect(post).not.toHaveBeenCalled()
    const dialog = document.querySelector('[role=dialog]')!
    expect(dialog.textContent).toContain('Edge-1')
    expect(dialog.textContent).toContain('Edge-2')
    expect(dialog.textContent).toContain('Anthropic')
    expect(dialog.textContent).not.toMatch(/test-secret|edge\.example/)
    let finish!: (response: unknown) => void
    post.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const confirm = dialog.querySelector<HTMLButtonElement>('button.btn-primary')!
    confirm.click()
    confirm.click()
    await form.trigger('submit')
    expect(post).toHaveBeenCalledTimes(1)
    const shared = {
      platform: 'anthropic', type: 'apikey', declared_rate: 0, supply_allow_distillation_group: false,
      supply_forbid_distillation: true, supply_forbid_coding_annotation: false,
    }
    expect(post.mock.calls[0].slice(0, 2)).toEqual(['/supplier/accounts', { items: [
      { ...shared, name: 'Edge-1', credentials: { api_key: 'test-secret-a', base_url: 'https://edge.example.test/v1' } },
      { ...shared, name: 'Edge-2', credentials: { api_key: 'test-secret-b', base_url: 'https://edge.example.test/v1' } },
    ] }])
    get.mockResolvedValueOnce({ data: { items: [], supports_batch_import: true } })
    finish({ status: 201, data: { items: [
      { id: 71, review_status: 'approved', schedulable: true },
      { id: 74, review_status: 'pending', schedulable: false },
    ] } })
    await flushPromises()
    expect(view.find('input[type=password]').exists()).toBe(false)
    const rows = view.findAll('[role=status] li').map(row => row.text())
    expect(rows).toEqual([expect.stringMatching(/Edge-1.*71.*Approved.*Schedulable/), expect.stringMatching(/Edge-2.*74.*Pending review.*Not schedulable/)])
    expect(view.html()).not.toContain('test-secret')
    expect(router.currentRoute.value.fullPath).toBe('/supplier/accounts')
    expect(get.mock.calls.map(([path]) => path)).toEqual(['/supplier/accounts', '/supplier/accounts'])
  })

  it.each([undefined, false, 'true'])('keeps single entry when batch support is %s and never joins pasted keys', async flag => {
    const { form, paste } = await openImport(flag, 'en', flag === undefined ? '2.32.5' : '2.32.6')
    expect(form.text()).not.toContain('Add key')
    await form.get('input[type=password]').setValue('previous')
    await paste('first\r\nsecond')
    expect(form.get('[role=alert]').text()).toContain('one key')
    await form.trigger('submit')
    expect(post).not.toHaveBeenCalled()
    await form.get('input[type=password]').setValue('replacement')
    await form.trigger('submit')
    expect(post.mock.calls[0].slice(0, 2)).toEqual(['/supplier/accounts', {
      name: 'Edge', platform: 'openai', type: 'apikey', credentials: { api_key: 'replacement', base_url: '' },
      declared_rate: 1, supply_allow_distillation_group: false, supply_forbid_distillation: false,
      supply_forbid_coding_annotation: false,
    }])
  })

  it.each(['en', 'zh', 'zh-Hant-HK'] as const)('loads the overview and rate history on first visit in %s', async locale => {
    const { view } = await open('/supplier', locale)
    expect(view.findAll('main')).toHaveLength(1)
    expect(view.findAll('h1')).toHaveLength(1)
    expect(view.text()).toContain('Supplier A')
    expect(view.text()).toContain('Rate A')
    expect(view.text()).not.toMatch(/supplierPortal\.|common\./)
    expect(get.mock.calls.map(([path]) => path)).toEqual(['/supplier/overview', '/supplier/rate-changes'])
  })

  it('navigates to accounts, keeps failed input and clears the write-only key after success', async () => {
    const { view, router } = await open('/supplier')
    await view.get('.rail a[href="/supplier/accounts"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/supplier/accounts')
    expect(view.text()).toContain('Submit account')
    await view.get('.filter-bar .btn-primary').trigger('click')
    const key = view.get('input[type="password"]')
    await key.setValue('sample-key')
    await view.get('input[maxlength="100"]').setValue('Demo')
    await view.get('input[type="number"]').setValue('0')
    post.mockRejectedValueOnce(new Error('offline'))
    await view.get('form:not(.filter-bar)').trigger('submit')
    await flushPromises()
    expect(view.find('[role="alert"]').exists()).toBe(true)
    expect((key.element as HTMLInputElement).value).toBe('sample-key')
    await view.get('form:not(.filter-bar)').trigger('submit')
    expect(post).toHaveBeenCalledTimes(1)
    await view.get('form:not(.filter-bar) [role=alert] button').trigger('click')
    await view.get('form:not(.filter-bar)').trigger('submit')
    await flushPromises()
    expect(post).toHaveBeenCalledTimes(2)
    expect(post.mock.calls.at(-1)!.slice(0, 2)).toEqual(['/supplier/accounts', expect.objectContaining({
      name: 'Demo', credentials: { api_key: 'sample-key', base_url: '' }, declared_rate: 0,
    })])
    await view.get('.filter-bar .btn-primary').trigger('click')
    expect((view.get('input[type="password"]').element as HTMLInputElement).value).toBe('')
  })

  it('loads each history destination once and discards a late response from usage', async () => {
    let finish!: (value: ReturnType<typeof report>) => void
    get.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const { view, router } = await open('/supplier/usage')
    await router.push('/supplier/billing')
    await flushPromises()
    finish(report('Old usage'))
    await flushPromises()
    expect(view.text()).toContain('Billing A')
    expect(view.text()).not.toContain('Old usage')
    router.back()
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/supplier/usage'))
    expect(get.mock.calls.map(([path]) => path)).toEqual(['/supplier/usage', '/supplier/billing', '/supplier/usage'])
    expect(view.text()).not.toContain('Billing A')
  })

  it('retries the submitted range without applying a new draft', async () => {
    get.mockRejectedValueOnce(new Error('offline'))
    const { view } = await open('/supplier/billing')
    const original = get.mock.calls[0][1].params
    await view.get('input[type="date"]').setValue('2026-01-01')
    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(get.mock.calls[1][1].params).toEqual(original)
    expect(view.text()).toContain('Billing A')
    await view.get('.filter-bar').trigger('submit')
    expect(get.mock.calls[2][1].params.from).toBe('2026-01-01')
  })
})
