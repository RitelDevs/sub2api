import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, reactive } from 'vue'
import { routeLocationKey } from 'vue-router'
import BaseDialog from '@/components/common/BaseDialog.vue'
import AccountsView from '../AccountsView.vue'

const { loaders, getById, list, listWithEtag } = vi.hoisted(() => ({
  loaders: { create: vi.fn(), edit: vi.fn(), bulk: vi.fn(), pools: vi.fn() },
  getById: vi.fn(), list: vi.fn(), listWithEtag: vi.fn()
}))
vi.mock('@/features/admin-accounts/accountEditorLoaders', () => ({ accountEditorLoaders: loaders }))
vi.mock('@/api/admin', () => ({ adminAPI: {
  accounts: {
    getById, list, listWithEtag, getManagementCapabilities: async () => ({}), getPerformance: async () => ({}),
    getUpstreamBillingProbeSettings: async () => ({ enabled: false }), getBatchTodayStats: async () => ({ stats: {} })
  },
  proxies: { getAllWithCount: async () => [] }, groups: { getAll: async () => [] }
} }))
const auth = reactive({ user: { id: 1 }, isAdmin: true })
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: vi.fn() }) }))
vi.mock('vue-i18n', async () => ({ ...await vi.importActual('vue-i18n'), useI18n: () => ({ t: (key: string) => key }) }))

const items = [41, 42].map(id => ({ id, name: `Row ${id}`, platform: 'anthropic', type: 'apikey', credentials: {} }))
const page = { items, total: 2, page: 1, pages: 1, page_size: 20 }
const mounted = vi.fn()
const seed = { kind: 'new_api', name: 'Draft', url: 'https://example.test', key: 'fixture', concurrency: 4, groups: [7], models: ['model-a'] }
const startImport = vi.fn()
const pools = { default: defineComponent({
  props: { userId: Number, inDialog: Boolean }, emits: ['changed'],
  methods: { startImport },
  template: `<button data-test="pools" @click="$emit('changed')">{{ userId }}|{{ inDialog }}</button>`
}) }
// Use the real modal lifecycle. Like the create editor, this form initializes
// only when the parent changes show from false to true after mounting.
function form(kind: 'create' | 'edit' | 'bulk') {
  return { default: defineComponent({
    components: { BaseDialog }, inheritAttrs: false,
    props: { show: Boolean, account: Object, accountIds: Array }, emits: ['close', 'updated', 'start-pool'],
    data: () => ({ draft: '', opens: 0, seed }),
    mounted() { mounted(kind, this.show) },
    watch: { show(value: boolean) { if (value) { this.opens++; this.draft = this.account?.name ?? '' } } },
    template: `<BaseDialog :show="show" title="${kind}" @close="$emit('close')">
      <input data-form="${kind}" v-model="draft" :data-opens="opens" :data-ids="accountIds?.join(',')" />
      <button @click="$emit('updated')">save</button>
      <button v-if="'${kind}' === 'create'" data-test="start-pool" @click="$emit('start-pool', { ...seed, name: draft })">pool</button>
    </BaseDialog>`
  }) }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}
const body = () => new DOMWrapper(document.body)
const dialogs = () => body().findAll('[role="dialog"]')
const create = '[data-test="create"]'
const edit = (id: number) => `[data-row="${id}"] button[aria-label="common.edit"]`
const filtered = '[data-test="edit-filtered"]'
let view: VueWrapper
async function activate(selector: string) {
  const trigger = view.get<HTMLButtonElement>(selector)
  trigger.element.focus()
  await trigger.trigger('click')
  await flushPromises()
  return trigger.element
}
async function key(key: string, shiftKey = false) {
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, cancelable: true, bubbles: true }))
  await flushPromises()
}

beforeEach(() => {
  localStorage.clear()
  auth.user.id = 1
  auth.isAdmin = true
  mounted.mockClear()
  startImport.mockReset().mockReturnValue(true)
  loaders.pools.mockReset().mockResolvedValue(pools)
  for (const kind of ['create', 'edit', 'bulk'] as const) loaders[kind].mockReset().mockResolvedValue(form(kind))
  getById.mockReset().mockImplementation(async id => ({ ...items.find(item => item.id === id), name: `Detail ${id}` }))
  list.mockReset().mockResolvedValue(page)
  listWithEtag.mockReset().mockResolvedValue({ notModified: true })
})
async function mountView(query: Record<string, string> = {}) {
  view = mount(AccountsView, {
    attachTo: document.body,
    global: { provide: { [routeLocationKey]: { query } }, stubs: {
      AppLayout: { template: '<main><slot name="actions" /><slot /></main>' },
      AccountTableActions: { template: `<div><slot name="after" /><button data-test="create" @click="$emit('create')">create</button></div>` },
      NewFeatureBadge: true, RouterLink: true,
      TablePageLayout: { template: '<div><slot name="filters" /><slot name="table" /></div>' },
      DataTable: { props: ['data'], emits: ['update:selectedKeys'], template: `<div>
        <div v-for="row in data" :key="row.id" :data-row="row.id">
          <button data-test="pick" @click="$emit('update:selectedKeys', [row.id])">pick</button>
          <slot name="cell-actions" :row="row" />
        </div></div>` },
      AccountTableFilters: true, ColumnSettings: true, OpenAIWeeklyQuotaSummary: true,
      InfiniteListSentinel: true, Icon: true, ConfirmDialog: true
    } }
  })
  await flushPromises()
}
afterEach(() => { view.unmount(); document.body.replaceChildren(); vi.useRealTimers() })

describe('upstream pools from the account list', () => {
  it('loads from the admin tools menu only on demand and refreshes the list on change', async () => {
    vi.useFakeTimers()
    localStorage.setItem('account-auto-refresh', JSON.stringify({ enabled: true, interval_seconds: 5 }))
    await mountView()
    const trigger = await activate('[data-testid="account-tools"]')
    expect(loaders.pools).not.toHaveBeenCalled()
    await body().get('[data-testid="open-upstream-pools"]').trigger('click')
    await flushPromises()
    expect(dialogs()).toHaveLength(1)
    expect(body().get('[data-test="pools"]').text()).toBe('1|true')
    expect(startImport).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(6000)
    expect(listWithEtag).not.toHaveBeenCalled()
    await body().get('[data-test="pools"]').trigger('click')
    await flushPromises()
    expect(list).toHaveBeenCalledTimes(2)
    await key('Escape')
    expect(dialogs()).toHaveLength(0)
    expect(document.activeElement).toBe(trigger)
    await vi.advanceTimersByTimeAsync(6000)
    expect(listWithEtag).toHaveBeenCalledOnce()
  })

  it.each(['account_id', 'pool_id'])('opens the admin pool dialog for a %s deep link', async field => {
    await mountView({ [field]: '41' })
    expect(body().get('[data-test="pools"]').text()).toBe('1|true')
    expect(startImport).not.toHaveBeenCalled()
  })

  it('blocks the menu, deep link and create-form handoff for non-admins', async () => {
    auth.isAdmin = false
    await mountView({ pool_id: '42' })
    await activate('[data-testid="account-tools"]')
    expect(body().find('[data-testid="open-upstream-pools"]').exists()).toBe(false)
    await activate(create)
    await body().get('[data-test="start-pool"]').trigger('click')
    expect(loaders.pools).not.toHaveBeenCalled()
    expect(body().find('[data-form="create"]').exists()).toBe(true)
  })

  it('passes the draft once after a failed import is retried and closes create only on acceptance', async () => {
    loaders.pools.mockRejectedValueOnce(new Error('offline'))
    await mountView()
    await activate(create)
    await body().get('[data-form="create"]').setValue(seed.name)
    await body().get('[data-test="start-pool"]').trigger('click')
    await flushPromises()
    expect(body().get('[role="alert"]').text()).toBe('errors.networkError')
    expect(body().get<HTMLInputElement>('[data-form="create"]').element.value).toBe(seed.name)
    expect(startImport).not.toHaveBeenCalled()
    await body().get('[role="dialog"] .btn-primary').trigger('click')
    await flushPromises()
    expect(loaders.pools).toHaveBeenCalledTimes(2)
    expect(startImport.mock.calls).toEqual([[seed]])
    expect(body().find('[data-form="create"]').exists()).toBe(false)
    expect(body().find('[data-test="pools"]').exists()).toBe(true)
    expect(dialogs()).toHaveLength(1)
  })

  it.each(['decline', 'cancel', 'identity'])('protects the draft during a delayed pool import on %s', async reason => {
    const pending = deferred<typeof pools>()
    loaders.pools.mockReturnValueOnce(pending.promise)
    startImport.mockReturnValue(false)
    await mountView()
    await activate(create)
    const input = body().get<HTMLInputElement>('[data-form="create"]')
    await input.setValue('unsaved')
    await body().get('[data-test="start-pool"]').trigger('click')
    await flushPromises()
    expect(body().get('[role="dialog"] [role="status"]').text()).toContain('common.loading')
    if (reason === 'cancel') await key('Escape')
    if (reason === 'identity') auth.user.id++
    pending.resolve(pools)
    await flushPromises()
    expect(startImport).toHaveBeenCalledTimes(reason === 'decline' ? 1 : 0)
    expect(body().find('[data-test="pools"]').exists()).toBe(false)
    if (reason === 'identity') expect(dialogs()).toHaveLength(0)
    else {
      expect(body().get('[data-form="create"]').element).toBe(input.element)
      expect(input.element.value).toBe('unsaved')
    }
  })
})

describe('account editor loading from the list', () => {
  beforeEach(() => mountView())

  it('loads only the requested editor, initializes on first show and discards a closed draft', async () => {
    for (const load of Object.values(loaders)) expect(load).not.toHaveBeenCalled()
    expect(mounted).not.toHaveBeenCalled()
    const trigger = await activate(create)
    expect(loaders.create).toHaveBeenCalledTimes(1)
    expect(loaders.edit).not.toHaveBeenCalled()
    expect(loaders.bulk).not.toHaveBeenCalled()
    expect(mounted).toHaveBeenCalledWith('create', false)
    const field = body().get('[data-form="create"]')
    expect(field.attributes('data-opens')).toBe('1')
    await field.setValue('draft')
    await key('Escape')
    expect(dialogs()).toHaveLength(0)
    expect(document.activeElement).toBe(trigger)
    await activate(create)
    expect(body().get<HTMLInputElement>('[data-form="create"]').element.value).toBe('')
    expect(mounted).toHaveBeenCalledTimes(2)
  })

  it.each([['create', create], ['edit', edit(41)], ['bulk', filtered]] as const)(
    'retries only the failed %s import with the original input and returns keyboard focus', async (kind, selector) => {
      loaders[kind].mockRejectedValueOnce(new Error('offline'))
      const trigger = await activate(selector)
      expect(dialogs()).toHaveLength(1)
      expect(body().get('[role="alert"]').text()).toBe('errors.networkError')
      expect(mounted).not.toHaveBeenCalled()
      const retry = body().get('[role="dialog"] .btn-primary')
      await key('Tab', true)
      expect(document.activeElement).toBe(retry.element)
      await retry.trigger('click')
      await flushPromises()
      expect(dialogs()).toHaveLength(1)
      const field = body().get<HTMLInputElement>(`[data-form="${kind}"]`)
      expect(field.attributes('data-opens')).toBe('1')
      expect(loaders[kind]).toHaveBeenCalledTimes(2)
      expect(getById).toHaveBeenCalledTimes(kind === 'edit' ? 1 : 0)
      expect(list).toHaveBeenCalledTimes(kind === 'bulk' ? 2 : 1)
      if (kind === 'edit') expect(field.element.value).toBe('Detail 41')
      if (kind === 'bulk') expect(field.attributes('data-ids')).toBe('41,42')
      await key('Escape')
      expect(document.activeElement).toBe(trigger)
      expect(dialogs()).toHaveLength(0)
    })

  it('traps Tab while loading, cancels with Escape and drops a late import', async () => {
    const pending = deferred<ReturnType<typeof form>>()
    loaders.create.mockReturnValueOnce(pending.promise)
    const trigger = await activate(create)
    const modal = body().get('[role="dialog"]')
    expect(modal.get('[role="status"]').text()).toContain('common.loading')
    expect(document.activeElement).toBe(modal.get('.modal-close').element)
    await key('Tab')
    expect(document.activeElement?.textContent).toBe('common.cancel')
    await key('Escape')
    expect(document.activeElement).toBe(trigger)
    pending.resolve(form('create'))
    await flushPromises()
    expect(dialogs()).toHaveLength(0)
    expect(mounted).not.toHaveBeenCalled()
    expect(document.body.classList.contains('modal-open')).toBe(false)
  })

  it('ignores an old chunk failure after switching accounts and a stale detail after switching to bulk edit', async () => {
    const oldImport = deferred<ReturnType<typeof form>>()
    loaders.edit.mockReturnValueOnce(oldImport.promise)
    await activate(edit(41))
    await activate(edit(42))
    oldImport.reject(new Error('offline'))
    await flushPromises()
    expect(dialogs()).toHaveLength(1)
    expect(body().get<HTMLInputElement>('[data-form="edit"]').element.value).toBe('Detail 42')
    const detail = deferred<object>()
    getById.mockReturnValueOnce(detail.promise)
    await activate(edit(41))
    await activate(filtered)
    detail.resolve(items[0])
    await flushPromises()
    expect(dialogs()).toHaveLength(1)
    expect(body().get('[data-form="bulk"]').attributes('data-ids')).toBe('41,42')
    expect(mounted.mock.calls.map(([kind]) => kind)).toEqual(['edit', 'bulk'])
  })

  it('drops an unresolved bulk import when the administrator changes and lets the new user start over', async () => {
    const pending = deferred<ReturnType<typeof form>>()
    loaders.bulk.mockReturnValueOnce(pending.promise)
    await activate('[data-row="41"] [data-test="pick"]')
    await activate('.batch-actions > button')
    expect(loaders.bulk).toHaveBeenCalledOnce()
    auth.user.id++
    await flushPromises()
    expect(view.find('.batch').exists()).toBe(false)
    expect(dialogs()).toHaveLength(0)
    await activate(filtered)
    pending.resolve(form('bulk'))
    await flushPromises()
    expect(mounted).toHaveBeenCalledOnce()
    expect(body().get('[data-form="bulk"]').attributes('data-ids')).toBe('41,42')
  })

  it('releases an idle bulk form on cancel and uses the next selection on reopen', async () => {
    await activate('[data-row="41"] [data-test="pick"]')
    await activate('.batch-actions > button')
    await body().get('[data-form="bulk"]').setValue('discard me')
    await key('Escape')
    expect(view.find('.batch').exists()).toBe(true)
    await activate('[data-row="42"] [data-test="pick"]')
    await activate('.batch-actions > button')
    expect(mounted).toHaveBeenCalledTimes(2)
    const field = body().get<HTMLInputElement>('[data-form="bulk"]')
    expect(field.element.value).toBe('')
    expect(field.attributes('data-ids')).toBe('42')
  })

  it.each(['cancel', 'switch', 'identity'])('discards an unfinished filtered selection on %s', async reason => {
    const preview = deferred<typeof page>()
    list.mockReturnValueOnce(preview.promise)
    const trigger = await activate(filtered)
    expect(loaders.bulk).not.toHaveBeenCalled()
    if (reason === 'cancel') await key('Escape')
    else if (reason === 'switch') await activate(create)
    else auth.user.id++
    preview.resolve(page)
    await flushPromises()
    expect(loaders.bulk).not.toHaveBeenCalled()
    expect(dialogs()).toHaveLength(reason === 'switch' ? 1 : 0)
    if (reason === 'switch') expect(body().find('[data-form="create"]').exists()).toBe(true)
    if (reason === 'cancel') expect(document.activeElement).toBe(trigger)
  })

  it('keeps the selected IDs across a retry and clears selection only after a successful bulk update', async () => {
    loaders.bulk.mockRejectedValueOnce(new Error('offline'))
    await activate('[data-row="41"] [data-test="pick"]')
    await activate('.batch-actions > button')
    await activate('[data-row="42"] [data-test="pick"]')
    await body().get('[role="dialog"] .btn-primary').trigger('click')
    await flushPromises()
    expect(body().get('[data-form="bulk"]').attributes('data-ids')).toBe('41')
    await body().get('.modal-body button').trigger('click')
    await flushPromises()
    expect(dialogs()).toHaveLength(0)
    expect(view.find('.batch').exists()).toBe(false)
    expect(list).toHaveBeenCalledTimes(2)
  })
})
