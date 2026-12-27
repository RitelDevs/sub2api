import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount, type VueWrapper } from '@vue/test-utils'

import AccountsView from '../AccountsView.vue'

function editorStub(name: string) {
  return {
    name, props: ['show', 'account', 'proxies', 'groups', 'proxiesLoading', 'proxiesLoadError'],
    emits: ['retry-proxies', 'close', 'created', 'updated'], template: '<div />'
  }
}
const CreateAccountModal = editorStub('CreateAccountModal')
const EditAccountModal = editorStub('EditAccountModal')

const { getAllProxies, getAllGroups, listAccounts, getById } = vi.hoisted(() => ({
  getById: vi.fn(),
  getAllProxies: vi.fn(),
  getAllGroups: vi.fn(),
  listAccounts: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    accounts: {
      list: listAccounts,
      getById,
      getManagementCapabilities: async () => ({ concurrency_upgrade_enabled: false }),
      getUpstreamBillingProbeSettings: async () => ({ enabled: false }),
      getBatchTodayStats: async () => ({ stats: {} })
    },
    proxies: { getAllWithCount: getAllProxies },
    groups: { getAll: getAllGroups }
  }
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ showError: vi.fn(), showWarning: vi.fn(), showSuccess: vi.fn(), showInfo: vi.fn() })
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ token: 'test-token', isSimpleMode: false })
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return { ...actual, useI18n: () => ({ t: (key: string) => key }) }
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

const proxyCatalog = [{
  id: 11, name: 'primary', protocol: 'http', host: 'proxy.example.com', port: 8080, status: 'active'
}]
const groups = [{ id: 7, name: 'codex', platform: 'openai' }]
const wrappers: VueWrapper[] = []

function mountView() {
  const wrapper = shallowMount(AccountsView, {
    global: {
      stubs: {
        AccountEditorHost: false, CreateAccountModal, EditAccountModal,
        AccountManagementToolbar: { template: '<button data-test="create" @click="$emit(\'create\')" />' },
        DataTable: { inheritAttrs: false, template: '<slot name="cell-actions" :row="{ id: 42, name: \'Fixture\' }" />' },
        AppLayout: { template: '<div><slot name="actions" /><slot /></div>' },
        TablePageLayout: { template: '<div><slot name="filters" /><slot name="table" /></div>' }
      }
    }
  })
  wrappers.push(wrapper)
  return wrapper
}

const editors = [
  { kind: 'create', selector: '[data-test="create"]', component: CreateAccountModal },
  { kind: 'edit', selector: 'button[aria-label="common.edit"]', component: EditAccountModal }
]

// Exercise the page and the lazy host together with the public form props and events.
describe.each(editors)('admin AccountsView $kind proxy catalog', ({ selector, component }) => {
  async function openEditor() {
    const wrapper = mountView()
    await flushPromises()
    for (const editor of editors) expect(wrapper.findComponent(editor.component).exists()).toBe(false)
    await wrapper.get(selector).trigger('click')
    await flushPromises()
    const modal = () => wrapper.getComponent(component)
    expect(modal().props('show')).toBe(true)
    return modal
  }

  beforeEach(() => {
    localStorage.clear()
    getById.mockReset().mockResolvedValue({ id: 42, name: 'Fixture' })
    getAllProxies.mockReset().mockResolvedValue(proxyCatalog)
    getAllGroups.mockReset().mockResolvedValue(groups)
    listAccounts.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20, pages: 0 })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    wrappers.splice(0).forEach(wrapper => wrapper.unmount())
    vi.restoreAllMocks()
  })

  it('keeps the active draft mounted while the proxy catalog resolves', async () => {
    const pending = deferred<typeof proxyCatalog>()
    getAllProxies.mockResolvedValueOnce([]).mockReturnValueOnce(pending.promise)
    const modal = await openEditor()
    const initial = modal()
    expect(initial.props()).toMatchObject({ proxies: [], proxiesLoading: true, proxiesLoadError: false, groups })

    pending.resolve(proxyCatalog)
    await flushPromises()
    expect(modal().vm).toBe(initial.vm)
    expect(modal().props()).toMatchObject({ proxies: proxyCatalog, proxiesLoading: false, proxiesLoadError: false, groups })
  })

  it('reports catalog failure without losing the independently loaded group catalog', async () => {
    getAllProxies.mockRejectedValue(new Error('proxy catalog unavailable'))
    const modal = await openEditor()
    expect(getAllGroups).toHaveBeenCalledTimes(1)
    expect(modal().props()).toMatchObject({ proxies: [], proxiesLoading: false, proxiesLoadError: true, groups })
  })

  it('coalesces repeated retries and clears the error after recovery', async () => {
    const retry = deferred<typeof proxyCatalog>()
    getAllProxies.mockRejectedValue(new Error('proxy catalog unavailable'))
    const modal = await openEditor()
    const initial = modal()
    expect(initial.props('proxiesLoadError')).toBe(true)
    getAllProxies.mockReturnValueOnce(retry.promise)
    initial.vm.$emit('retry-proxies')
    initial.vm.$emit('retry-proxies')
    initial.vm.$emit('retry-proxies')
    await flushPromises()
    expect(getAllProxies).toHaveBeenCalledTimes(3)
    expect(getAllGroups).toHaveBeenCalledTimes(1)
    expect(modal().props()).toMatchObject({ proxies: [], proxiesLoading: true, proxiesLoadError: false, groups })

    retry.resolve(proxyCatalog)
    await flushPromises()
    expect(modal().vm).toBe(initial.vm)
    expect(modal().props()).toMatchObject({ proxies: proxyCatalog, proxiesLoading: false, proxiesLoadError: false, groups })
  })

  it('does not let a retry in the previous editor block a new one', async () => {
    const slow = deferred<typeof proxyCatalog>()
    getAllProxies.mockRejectedValue(new Error('offline'))
    const wrapper = mountView()
    await flushPromises()
    const other = editors.find(editor => editor.component !== component)!
    await wrapper.get(other.selector).trigger('click')
    await flushPromises()
    getAllProxies.mockReturnValueOnce(slow.promise)
    wrapper.getComponent(other.component).vm.$emit('retry-proxies')
    await wrapper.get(selector).trigger('click')
    await flushPromises()
    const active = wrapper.getComponent(component)
    expect(active.props('proxiesLoadError')).toBe(true)
    getAllProxies.mockResolvedValueOnce(proxyCatalog)
    active.vm.$emit('retry-proxies')
    await flushPromises()
    expect(active.props()).toMatchObject({ proxies: proxyCatalog, proxiesLoading: false, proxiesLoadError: false })
    slow.resolve([])
    await flushPromises()
    expect(active.props('proxies')).toEqual(proxyCatalog)
  })

  it('retains the previous catalog and draft during a failed refresh', async () => {
    const refresh = deferred<typeof proxyCatalog>()
    const modal = await openEditor()
    const initial = modal()
    getAllProxies.mockReturnValueOnce(refresh.promise)
    initial.vm.$emit('retry-proxies')
    await flushPromises()
    expect(modal().props()).toMatchObject({ proxies: proxyCatalog, proxiesLoading: true, proxiesLoadError: false, groups })

    refresh.reject(new Error('refresh unavailable'))
    await flushPromises()
    expect(modal().vm).toBe(initial.vm)
    expect(modal().props()).toMatchObject({ proxies: proxyCatalog, proxiesLoading: false, proxiesLoadError: true, groups })
  })
})
