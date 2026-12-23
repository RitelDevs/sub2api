import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { ConfirmationSessionKey } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import SubscriptionsView from '../SubscriptionsView.vue'
import ColumnSettings from '@/components/common/ColumnSettings.vue'

const routeState = reactive({ query: {} as Record<string, string> })
vi.mock('vue-router', () => ({ useRoute: () => routeState }))
vi.mock('@/components/admin/ConsoleObjectLinks.vue', () => ({ default: { template: '<nav />' } }))
const { list, bulkAction, bulkAssign, listUsers, getById, showError, showSuccess, extend, revoke, restore, resetQuota } = vi.hoisted(() => ({
  list: vi.fn(), bulkAction: vi.fn(), bulkAssign: vi.fn(), listUsers: vi.fn(), getById: vi.fn(),
  showError: vi.fn(), showSuccess: vi.fn(), extend: vi.fn(), revoke: vi.fn(), restore: vi.fn(), resetQuota: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    subscriptions: { list, bulkAction, bulkAssign, extend, revoke, restore, resetQuota },
    groups: { getAll: vi.fn().mockResolvedValue([]) },
    users: { list: listUsers, getById }
  }
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError, showSuccess }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string, params?: { user?: string }) => params?.user ? `${key} ${params.user}` : key })
}))

const rows = [
  { id: 1, user_id: 11, group_id: 1, status: 'active', user: { email: 'active@example.com' } },
  { id: 2, user_id: 22, group_id: 1, status: 'expired', user: { email: 'expired@example.com' } },
  { id: 3, user_id: 33, group_id: 1, status: 'revoked', user: { email: 'revoked@example.com' } },
  { id: 4, user_id: 44, group_id: 1, status: 'suspended' }
]

function mountView() {
  return mount(SubscriptionsView, {
    global: {
      provide: { [ConfirmationSessionKey]: () => ({ active: true, identity: routeState.query.user_id }) },
      stubs: {
        AppLayout: { template: '<div><slot name="actions" /><slot /></div>' },
        TablePageLayout: { template: '<div><slot name="actions" /><slot name="filters" /><slot name="table" /><slot name="pagination" /></div>' },
        DataTable: {
          name: 'DataTable', props: ['columns', 'data', 'selectedKeys'], emits: ['update:selectedKeys', 'sort', 'column-reorder'],
          template: `<div><div v-for="row in data" :key="row.id" :data-row="row.id"><slot name="cell-actions" :row="row" /></div></div>`
        },
        BaseDialog: { name: 'BaseDialog', props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
        Pagination: true, Select: true, Icon: true,
        GroupBadge: true, GroupOptionItem: true, EmptyState: true, Teleport: true, RouterLink: true
      }
    }
  })
}

let wrapper: ReturnType<typeof mountView>

beforeEach(async () => {
  vi.clearAllMocks()
  Object.keys(routeState.query).forEach(key => delete routeState.query[key])
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('auth_user', JSON.stringify({ id: 777 }))
  list.mockResolvedValue({ items: rows, total: 60, pages: 3 })
  wrapper = mountView()
  await flushPromises()
})
afterEach(() => {
  wrapper.unmount()
  vi.useRealTimers()
})

async function select(ids: number[]) {
  wrapper.getComponent({ name: 'DataTable' }).vm.$emit('update:selectedKeys', ids)
  await flushPromises()
}

describe('subscription bulk operations', () => {
  it('retains every field and persists main-row placement independently of free ordering and reset', async () => {
    wrapper.unmount()
    localStorage.setItem('subscription-hidden-columns', JSON.stringify(['usage', 'group']))
    wrapper = mountView()
    await flushPromises()
    const keys = () => wrapper.getComponent({ name: 'DataTable' }).props('columns').map((column: { key: string }) => column.key)
    const defaults = ['user', 'status', 'usage', 'expires_at', 'group', 'actions']
    expect(keys()).toEqual(defaults)
    const order = ['actions', 'group', 'user', 'status', 'usage', 'expires_at']
    wrapper.getComponent({ name: 'DataTable' }).vm.$emit('column-reorder', order)
    wrapper.getComponent(ColumnSettings).vm.$emit('toggle', 'usage')
    await flushPromises()
    expect(keys()).toEqual([...order.filter(key => key !== 'actions'), 'actions'])
    expect(wrapper.getComponent({ name: 'DataTable' }).props('columns').find((column: { key: string }) => column.key === 'usage').primary).toBe(false)
    wrapper.unmount()
    wrapper = mountView()
    await flushPromises()
    expect(keys()).toEqual([...order.filter(key => key !== 'actions'), 'actions'])
    expect(wrapper.getComponent({ name: 'DataTable' }).props('columns').find((column: { key: string }) => column.key === 'usage').primary).toBe(false)
    wrapper.getComponent(ColumnSettings).vm.$emit('reset')
    await flushPromises()
    expect(keys()).toEqual(defaults)
    expect(wrapper.getComponent({ name: 'DataTable' }).props('columns').find((column: { key: string }) => column.key === 'usage').primary).toBe(true)
  })

  it('loads all statuses with an exact routed user, including an unavailable user label', async () => {
    wrapper.unmount()
    getById.mockRejectedValueOnce(new Error('deleted'))
    routeState.query.user_id = '42'
    wrapper = mountView()
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith(1, expect.any(Number), expect.objectContaining({ user_id: 42, status: undefined }), expect.anything())
    expect(wrapper.get<HTMLInputElement>('[data-filter-user-search] input').element.value).toBe('#42')
  })

  it('changes routed users immediately and ignores a late label for an earlier visit to the same ID', async () => {
    let resolveFirst!: (value: { email: string }) => void
    getById.mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve }))
      .mockResolvedValueOnce({ email: 'second@example.com' })
      .mockResolvedValueOnce({ email: 'current@example.com' })
    await select([1])
    routeState.query.user_id = '42'
    await flushPromises()
    expect(getById).toHaveBeenCalledWith(42, true)
    expect(list).toHaveBeenLastCalledWith(1, 50, expect.objectContaining({ user_id: 42, status: undefined }), expect.anything())
    expect(wrapper.getComponent({ name: 'DataTable' }).props('selectedKeys')).toEqual([])
    routeState.query.user_id = '77'
    await flushPromises()
    routeState.query.user_id = '42'
    await flushPromises()
    resolveFirst({ email: 'outdated@example.com' })
    await flushPromises()
    expect(wrapper.get<HTMLInputElement>('[data-filter-user-search] input').element.value).toBe('current@example.com')
    await wrapper.get('[data-filter-user-search] button').trigger('click')
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith(1, 50, expect.objectContaining({ user_id: undefined }), expect.anything())
  })

  it('uses eligible selected rows and retains failures and untouched selections after a partial result', async () => {
    bulkAction.mockResolvedValue({ success_count: 1, failed_count: 1, results: [
      { subscription_id: 1, success: true },
      { subscription_id: 2, success: false, error: 'Cannot adjust this subscription' }
    ] })
    await select([1, 2, 3])
    await wrapper.get('[data-test="bulk-extend"]').trigger('click')
    const form = wrapper.get('#bulk-subscription-action-form')
    expect(form.text()).toContain('active@example.com')
    expect(form.text()).toContain('expired@example.com')
    expect(form.text()).not.toContain('revoked@example.com')
    await form.trigger('submit')
    await flushPromises()

    expect(bulkAction).toHaveBeenCalledWith({ subscription_ids: [1, 2], action: 'extend', days: 30 }, expect.any(String))
    expect(wrapper.getComponent({ name: 'DataTable' }).props('selectedKeys')).toEqual([2, 3])
    expect(form.text()).toContain('Cannot adjust this subscription')
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('disables operations that do not apply to the selected status', async () => {
    await select([3])
    for (const action of ['extend', 'reset_quota', 'revoke']) {
      expect(wrapper.get(`[data-test="bulk-${action}"]`).attributes('disabled')).toBeDefined()
    }
    expect(wrapper.get('[data-test="bulk-restore"]').attributes('disabled')).toBeUndefined()
  })

  it('retains selection on append, clears on sorting and filters, and rejects unloaded IDs', async () => {
    await select([1, 1, 999])
    expect(wrapper.getComponent({ name: 'DataTable' }).props('selectedKeys')).toEqual([1])
    wrapper.getComponent({ name: 'InfiniteListSentinel' }).vm.$emit('load-more')
    await flushPromises()
    expect(wrapper.getComponent({ name: 'DataTable' }).props('selectedKeys')).toEqual([1])
    await select([2])
    wrapper.getComponent({ name: 'DataTable' }).vm.$emit('sort', 'status', 'asc')
    await flushPromises()
    expect(wrapper.getComponent({ name: 'DataTable' }).props('selectedKeys')).toEqual([])
    await select([3])
    await wrapper.get('select[aria-label="common.status"]').setValue('revoked')
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith(1, 50, expect.objectContaining({ status: 'revoked', sort_by: 'status', sort_order: 'asc' }), expect.anything())
    expect(wrapper.getComponent({ name: 'DataTable' }).props('selectedKeys')).toEqual([])
  })

  it('caps selection at the existing 100-ID mutation contract after multiple batches', async () => {
    const loaded = Array.from({ length: 125 }, (_, index) => ({ ...rows[0], id: index + 1 }))
    list.mockResolvedValueOnce({ items: loaded, total: 125, pages: 1 })
    await wrapper.get('button[aria-label="common.refresh"]').trigger('click')
    await flushPromises()
    await select(loaded.map(row => row.id))
    expect(wrapper.getComponent({ name: 'DataTable' }).props('selectedKeys')).toEqual(loaded.slice(0, 100).map(row => row.id))
  })

  it('assigns multiple users once and retries only failed users', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await wrapper.findAll('button').find(button => button.text() === 'admin.subscriptions.assignSubscription')!.trigger('click')
    const form = wrapper.get('#assign-subscription-form')
    await form.get('input[type="checkbox"]').setValue(true)
    form.getComponent({ name: 'Select' }).vm.$emit('update:modelValue', 7)
    const search = form.get('[data-assign-user-search] input')
    for (const id of [11, 22]) {
      listUsers.mockResolvedValue({ items: [{ id, email: `user${id}@example.com` }] })
      await search.trigger('focus')
      await search.setValue(`user${id}`)
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      await form.get('[data-assign-user-search] button').trigger('click')
    }
    expect(form.get('[data-test="assign-users"]').text()).toContain('user11@example.com')
    expect(form.get('[data-test="assign-users"]').text()).toContain('user22@example.com')
    let resolveAssign!: (result: unknown) => void
    bulkAssign.mockReturnValueOnce(new Promise(resolve => { resolveAssign = resolve }))
    await form.trigger('submit')
    await form.trigger('submit')
    expect(bulkAssign).toHaveBeenCalledTimes(1)
    expect(bulkAssign).toHaveBeenCalledWith({ user_ids: [11, 22], group_id: 7, validity_days: 30 })
    resolveAssign({ success_count: 1, failed_count: 1, subscriptions: [{ user_id: 11 }], errors: ['User 22: conflict'] })
    await flushPromises()
    expect(form.get('[data-test="assign-users"]').text()).not.toContain('user11@example.com')
    expect(form.get('[data-test="assign-users"]').text()).toContain('user22@example.com')
    expect(form.get('[data-test="batch-assign-result"]').text()).toContain('User 22: conflict')
    bulkAssign.mockResolvedValueOnce({ success_count: 1, failed_count: 0, subscriptions: [{ user_id: 22 }], errors: [] })
    await form.trigger('submit')
    await flushPromises()
    expect(bulkAssign).toHaveBeenLastCalledWith({ user_ids: [22], group_id: 7, validity_days: 30 })
    expect(form.find('[data-test="assign-users"]').exists()).toBe(false)
  })
})

describe('subscription row actions', () => {
  const button = (id: number, action: string) => wrapper.get(`[data-row="${id}"] button[aria-label="admin.subscriptions.${action}"]`)

  it.each([
    [1, ['adjust', 'resetQuota', 'revoke'], ['extend', 'reset_quota', 'revoke']],
    [2, ['adjust'], ['extend']],
    [3, ['restore'], ['restore']],
    [4, [], []]
  ] as const)('offers the same eligible operations for row %i and its bulk selection', async (id, single, bulk) => {
    expect(wrapper.findAll(`[data-row="${id}"] button`).map(item => item.attributes('aria-label')))
      .toEqual(single.map(action => `admin.subscriptions.${action}`))
    await select([id])
    expect(wrapper.findAll('[data-test^="bulk-"]:enabled').map(item => item.attributes('data-test')))
      .toEqual(bulk.map(action => `bulk-${action}`))
  })

  it.each([
    ['revoke', 1, revoke, true, 'subscriptionRevoked'],
    ['restore', 3, restore, false, 'subscriptionRestored'],
    ['resetQuota', 1, resetQuota, false, 'quotaResetSuccess']
  ] as const)('confirms %s once, targets the right subscription, and refreshes on success', async (action, id, request, danger, success) => {
    let finish!: () => void
    request.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
    await button(id, action).trigger('click')
    const dialog = wrapper.getComponent(ConfirmDialog)
    expect(dialog.props('danger')).toBe(danger)
    expect(dialog.text()).toContain(`${action}Confirm ${rows[id - 1].user?.email}`)
    const confirm = dialog.get(danger ? '.btn-danger' : '.btn-primary')
    await Promise.all([confirm.trigger('click'), confirm.trigger('click')])
    expect(dialog.props('busy')).toBe(true)
    expect(button(id, action).attributes('disabled')).toBeDefined()
    expect(request).toHaveBeenCalledTimes(1)
    if (action === 'resetQuota') expect(request).toHaveBeenCalledWith(id, { daily: true, weekly: true, monthly: true })
    else expect(request).toHaveBeenCalledWith(id)
    expect(list).toHaveBeenCalledTimes(1)
    finish()
    await flushPromises()
    expect(showSuccess).toHaveBeenCalledWith(`admin.subscriptions.${success}`)
    expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false)
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('dismisses a stale confirmation and ignores its response when the route changes', async () => {
    let finish!: () => void
    resetQuota.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
    await button(1, 'resetQuota').trigger('click')
    await wrapper.getComponent(ConfirmDialog).get('.btn-primary').trigger('click')
    expect(resetQuota).toHaveBeenCalledTimes(1)
    routeState.query.user_id = '77'
    await flushPromises()
    expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false)
    finish()
    await flushPromises()
    expect(showSuccess).not.toHaveBeenCalled()
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('keeps the confirmation available after a failure and allows retry', async () => {
    revoke.mockRejectedValueOnce({ response: { data: { detail: 'Revoke failed' } } }).mockResolvedValueOnce({})
    await button(1, 'revoke').trigger('click')
    const confirm = wrapper.getComponent(ConfirmDialog).get('.btn-danger')
    await confirm.trigger('click')
    await flushPromises()
    expect(showError).toHaveBeenCalledWith('Revoke failed')
    expect(list).toHaveBeenCalledTimes(1)
    await confirm.trigger('click')
    await flushPromises()
    expect(revoke).toHaveBeenCalledTimes(2)
    expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false)
  })

  it('prevents shortening past expiry, then submits a valid negative adjustment only once', async () => {
    const expires_at = new Date(Date.now() + 2 * 86400000).toISOString()
    list.mockResolvedValueOnce({ items: [{ ...rows[0], expires_at }], pages: 1 })
    await wrapper.get('button[aria-label="common.refresh"]').trigger('click')
    await flushPromises()
    await button(1, 'adjust').trigger('click')
    const form = wrapper.get('#extend-subscription-form')
    expect(form.get<HTMLInputElement>('input').element.value).toBe('30')
    await form.get('input').setValue(-2)
    await form.trigger('submit')
    expect(showError).toHaveBeenCalledWith('admin.subscriptions.adjustWouldExpire')
    expect(extend).not.toHaveBeenCalled()
    await form.get('input').setValue(-1)
    await Promise.all([form.trigger('submit'), form.trigger('submit')])
    await flushPromises()
    expect(extend).toHaveBeenCalledTimes(1)
    expect(extend).toHaveBeenCalledWith(1, { days: -1 })
    expect(wrapper.find('#extend-subscription-form').exists()).toBe(false)
  })
})
