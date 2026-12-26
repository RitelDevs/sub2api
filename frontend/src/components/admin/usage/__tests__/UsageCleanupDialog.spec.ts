import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import type { AdminUsageQueryParams } from '@/api/admin/usage'
import UsageCleanupDialog from '../UsageCleanupDialog.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import UsageFilters from '../UsageFilters.vue'

const { listCleanupTasks, createCleanupTask, cancelCleanupTask, showError } = vi.hoisted(() => ({ listCleanupTasks: vi.fn(), createCleanupTask: vi.fn(), cancelCleanupTask: vi.fn(), showError: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { groups: { list: async () => ({ items: [] }) } } }))
vi.mock('@/api/observerUsage', () => ({ observerUsageAPI: { filterOptions: async () => [] } }))
vi.mock('@/api/admin/usage', () => ({ adminUsageAPI: { listCleanupTasks, createCleanupTask, cancelCleanupTask } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError, showSuccess: vi.fn() }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => { vi.clearAllMocks(); listCleanupTasks.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks() })
const page = (number: number) => ({ items: [{ id: number, status: 'succeeded', deleted_rows: number, filters: {} }], total: 15, page: number, page_size: 20 })
async function openDialog(filters: AdminUsageQueryParams = {}) {
  listCleanupTasks.mockResolvedValueOnce(page(1))
  const wrapper = mount(UsageCleanupDialog, {
    props: { show: false, filters, startDate: '2026-09-01', endDate: '2026-09-02' },
    global: {
      stubs: {
        BaseDialog: { props: ['show'], template: '<div v-if="show"><slot/><slot name="footer"/></div>' },
        Pagination: true
      }
    },
  })
  await wrapper.setProps({ show: true })
  await flushPromises()
  return wrapper
}

describe('cleanup filters', () => {
  const listOnly = { native_compaction_v2: true, billing_mode: 'image', upstream_model_mismatch: false }

  it('keeps list-only filters available on the usage list', () => {
    const wrapper = mount(UsageFilters, {
      props: { modelValue: { ...listOnly }, startDate: '2026-09-01', endDate: '2026-09-02', exporting: false }
    })
    const choices = wrapper.findAll('button[aria-haspopup]').map(button => button.text())
    expect(choices).toEqual(expect.arrayContaining([
      'usage.compactionOnly', 'admin.usage.billingModeImage', 'admin.usage.upstreamModelMatchedOnly'
    ]))
  })

  it('shows only filters that can constrain cleanup', async () => {
    const wrapper = await openDialog({ ...listOnly, request_type: 'sync', billing_type: 0 })
    expect(new Set(wrapper.findAll('label').map(label => label.text()))).toEqual(new Set([
      'admin.usage.userFilter', 'usage.apiKeyFilter', 'usage.model', 'admin.usage.account',
      'usage.type', 'admin.usage.billingType', 'admin.usage.group'
    ]))
    const choices = wrapper.findAll('button[aria-haspopup]').map(button => button.text())
    expect(choices).toHaveLength(4)
    expect(choices).toContain('usage.sync')
    expect(choices).toContain('admin.usage.billingTypeBalance')
  })

  it.each([
    { input: { request_type: 'sync' as const }, expected: { request_type: 'sync', stream: false } },
    { input: { stream: true }, expected: { stream: true } }
  ])('submits only supported conditions with $input', async ({ input, expected }) => {
    const supported = { user_id: 1, api_key_id: 2, account_id: 3, group_id: 4, model: 'example', billing_type: 0 }
    const wrapper = await openDialog({ ...supported, ...listOnly, ...input })
    createCleanupTask.mockResolvedValueOnce({ id: 9 })
    listCleanupTasks.mockResolvedValueOnce(page(1))
    await wrapper.findAll('button').find(button => button.text() === 'admin.usage.cleanup.submit')!.trigger('click')
    const confirmation = wrapper.findAllComponents(ConfirmDialog)[0]
    confirmation.vm.$emit('confirm')
    await flushPromises()
    expect(createCleanupTask).toHaveBeenCalledTimes(1)
    expect(createCleanupTask.mock.calls[0][0]).toStrictEqual({
      ...supported,
      ...expected,
      start_date: '2026-09-01',
      end_date: '2026-09-02',
      timezone: expect.any(String)
    })
  })
})

describe('continuous cleanup tasks', () => {
  it('appends tasks and refreshes the entire loaded range', async () => {
    const wrapper = await openDialog()
    listCleanupTasks.mockResolvedValueOnce(page(2))
    wrapper.getComponent(InfiniteListSentinel).vm.$emit('load-more')
    await flushPromises()
    expect(listCleanupTasks).toHaveBeenLastCalledWith({ page: 2, page_size: 20 })
    expect(wrapper.text()).toContain('#1')
    expect(wrapper.text()).toContain('#2')
    listCleanupTasks.mockResolvedValueOnce(page(1)).mockResolvedValueOnce(page(2))
    await wrapper.findAll('button').find(button => button.text() === 'common.refresh')!.trigger('click')
    await flushPromises()
    expect(listCleanupTasks.mock.calls.slice(-2).map(call => call[0].page)).toEqual([1, 2])
    expect(wrapper.text()).toContain('#1')
    expect(wrapper.text()).toContain('#2')
  })

  it.each(['success', 'failure'])('ignores a pending append completing with %s after close and reopen', async outcome => {
    const wrapper = await openDialog()
    let resolve!: (value: object) => void
    let reject!: (error: Error) => void
    listCleanupTasks.mockImplementationOnce(() => new Promise((res, rej) => { resolve = res; reject = rej }))
    wrapper.getComponent(InfiniteListSentinel).vm.$emit('load-more')
    await flushPromises()
    await wrapper.setProps({ show: false })
    listCleanupTasks.mockResolvedValueOnce(page(3))
    await wrapper.setProps({ show: true })
    await flushPromises()
    if (outcome === 'success') resolve(page(2))
    else reject(new Error('old failure'))
    await flushPromises()
    expect(wrapper.text()).toContain('#3')
    expect(wrapper.text()).not.toContain('#2')
    expect(showError).not.toHaveBeenCalled()
  })

  it('preserves loaded tasks after failure and retries the same batch', async () => {
    const wrapper = await openDialog()
    listCleanupTasks.mockRejectedValueOnce(new Error('unavailable'))
    wrapper.getComponent(InfiniteListSentinel).vm.$emit('load-more')
    await flushPromises()
    expect(wrapper.text()).toContain('#1')
    expect(showError).toHaveBeenCalledWith('admin.usage.cleanup.loadFailed')
    listCleanupTasks.mockResolvedValueOnce(page(2))
    wrapper.getComponent(InfiniteListSentinel).vm.$emit('retry')
    await flushPromises()
    expect(listCleanupTasks).toHaveBeenLastCalledWith({ page: 2, page_size: 20 })
    expect(wrapper.text()).toContain('#2')
  })

  it('does not create a cleanup task before explicit confirmation', async () => {
    const wrapper = await openDialog()
    await wrapper.findAll('button').find(button => button.text() === 'admin.usage.cleanup.submit')!.trigger('click')
    expect(createCleanupTask).not.toHaveBeenCalled()
    const confirmation = wrapper.findAllComponents(ConfirmDialog)[0]
    expect(confirmation.props('show')).toBe(true)
    createCleanupTask.mockResolvedValue({ id: 5 })
    listCleanupTasks.mockResolvedValueOnce(page(1))
    confirmation.vm.$emit('confirm')
    await flushPromises()
    expect(createCleanupTask).toHaveBeenCalledWith(expect.objectContaining({ start_date: '2026-09-01', end_date: '2026-09-02' }))
    expect(createCleanupTask).toHaveBeenCalledTimes(1)
  })
})


describe('cleanup confirmation lifecycle', () => {
  it('invalidates the cleanup request when filters change before acceptance', async () => {
    const wrapper = await openDialog()
    const vm = wrapper.vm as any
    vm.openConfirm()
    vm.localStartDate = '2026-10-01'
    await flushPromises()
    await vm.submitCleanup()
    expect(createCleanupTask).not.toHaveBeenCalled()
  })
  it('locks the submitted payload and ignores its late result after reopening', async () => {
    const wrapper = await openDialog()
    const vm = wrapper.vm as any
    let finish!: () => void
    createCleanupTask.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
    vm.openConfirm()
    const request = vm.submitCleanup()
    void vm.submitCleanup()
    expect(createCleanupTask).toHaveBeenCalledTimes(1)
    await wrapper.setProps({ show: false })
    listCleanupTasks.mockResolvedValueOnce(page(9))
    await wrapper.setProps({ show: true })
    await flushPromises()
    const reads = listCleanupTasks.mock.calls.length
    finish()
    await request
    expect(listCleanupTasks).toHaveBeenCalledTimes(reads)
  })
  it('snapshots cancellation target and blocks stale or duplicate acceptance', async () => {
    const wrapper = await openDialog()
    const vm = wrapper.vm as any
    let finish!: () => void
    cancelCleanupTask.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
    const task = { id: 7, status: 'pending' }
    vm.openCancelConfirm(task)
    task.id = 8
    const request = vm.cancelTask()
    void vm.cancelTask()
    expect(cancelCleanupTask.mock.calls).toEqual([[7]])
    await wrapper.setProps({ show: false })
    listCleanupTasks.mockResolvedValueOnce(page(9))
    await wrapper.setProps({ show: true })
    await flushPromises()
    const reads = listCleanupTasks.mock.calls.length
    finish()
    await request
    expect(listCleanupTasks).toHaveBeenCalledTimes(reads)
    await vm.cancelTask()
    expect(cancelCleanupTask).toHaveBeenCalledTimes(1)
  })
})

describe('cleanup scope preview', () => {
  beforeEach(() => listCleanupTasks.mockResolvedValue({ items: [] }))

  it('shows the active cleanup scope on open, after edits and on confirmation', async () => {
    const options = Intl.DateTimeFormat().resolvedOptions()
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    zone.mockReturnValue({ ...options, timeZone: 'Asia/Tokyo' })
    const wrapper = mount(UsageCleanupDialog, {
      props: {
        show: false, startDate: '2026-09-01', endDate: '2026-09-02',
        filters: { model: 'first-model', user_id: 11, api_key_id: 22, account_id: 33, group_id: 44 }
      },
      global: { stubs: { teleport: true } }
    })
    await wrapper.setProps({ show: true })
    const model = wrapper.get('.select-trigger')
    expect(model.text()).toBe('first-model')
    for (const id of ['#11', '#22', '#33', '#44']) expect(wrapper.text()).toContain(id)

    await wrapper.setProps({ modelOptions: ['second-model'] })
    expect(model.text()).toBe('first-model')
    await model.trigger('click')
    await wrapper.findAll('[role="option"]').find(option => option.text() === 'second-model')!.trigger('click')
    await wrapper.get('[data-testid="clear-user"]').trigger('click')
    expect(wrapper.text()).toContain('Asia/Tokyo')
    zone.mockReturnValue({ ...options, timeZone: 'Europe/Paris' })
    await wrapper.get('button.btn-danger').trigger('click')
    const confirmation = wrapper.findAll('[role="dialog"]')[1]
    for (const value of ['2026-09-01', '2026-09-02', 'Asia/Tokyo', 'second-model', '#33', '#44']) {
      expect(confirmation.text()).toContain(value)
    }
    expect(confirmation.text()).not.toMatch(/first-model|#11|#22/)
    await confirmation.findAll('button').find(button => button.text() === 'admin.usage.cleanup.confirmSubmit')!.trigger('click')
    expect(createCleanupTask).toHaveBeenNthCalledWith(1, {
      start_date: '2026-09-01', end_date: '2026-09-02', timezone: 'Asia/Tokyo',
      model: 'second-model', account_id: 33, group_id: 44
    })

    await wrapper.setProps({ show: false })
    await wrapper.setProps({
      show: true, startDate: '2026-08-31', endDate: '2026-09-03',
      filters: { user_id: 55, api_key_id: 66, account_id: 0, model: 'second-model' }
    })
    await wrapper.get('.select-trigger').trigger('click')
    await wrapper.findAll('[role="option"]').find(option => option.text() === 'admin.usage.allModels')!.trigger('click')
    await wrapper.get('button.btn-danger').trigger('click')
    const reopened = wrapper.findAll('[role="dialog"]')[1]
    for (const value of ['2026-08-31', '2026-09-03', 'Europe/Paris', 'admin.usage.allModels', '#55', '#66']) {
      expect(reopened.text()).toContain(value)
    }
    expect(reopened.text()).not.toMatch(/2026-09-0[12]|second-model|#0|#33|#44/)
    await reopened.findAll('button').find(button => button.text() === 'admin.usage.cleanup.confirmSubmit')!.trigger('click')
    expect(createCleanupTask).toHaveBeenCalledTimes(2)
    expect(createCleanupTask).toHaveBeenNthCalledWith(2, {
      start_date: '2026-08-31', end_date: '2026-09-03', timezone: 'Europe/Paris',
      user_id: 55, api_key_id: 66
    })
  })

  const sync = ' · usage.type: usage.sync'
  const stream = ' · usage.type: usage.stream'
  const balance = ' · admin.usage.billingType: admin.usage.billingTypeBalance'
  const subscription = ' · admin.usage.billingType: admin.usage.billingTypeSubscription'

  it.each<[AdminUsageQueryParams, string, boolean?]>([
    [{}, ''],
    [{ request_type: 'sync', billing_type: 0 }, sync + balance, false],
    [{ request_type: 'sync', billing_type: 1 }, sync + subscription, false],
    [{ request_type: 'stream', billing_type: 0 }, stream + balance, true],
    [{ request_type: 'stream', billing_type: 1 }, stream + subscription, true],
    [{ stream: false }, sync],
    [{ stream: true }, stream]
  ])('previews and submits cleanup filters %j', async (types, suffix, legacyStream) => {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
    const filters = { model: 'test-model', user_id: 11, group_id: 44, ...types }
    const wrapper = mount(UsageCleanupDialog, {
      props: { show: false, startDate: '2026-09-01', endDate: '2026-09-02', filters },
      global: { stubs: { teleport: true } }
    })
    await wrapper.setProps({ show: true })
    const scope = `admin.usage.cleanup.range: 2026-09-01 – 2026-09-02 (${timezone})` +
      ' · usage.model: test-model · admin.usage.userFilter #11 · admin.usage.group #44' + suffix
    await wrapper.get('button.btn-danger').trigger('click')
    const confirmation = wrapper.findAll('[role="dialog"]')[1]
    expect(confirmation.get('p.break-words').text()).toBe(scope)
    expect(wrapper.get('p.break-words').text()).toBe(scope)
    await confirmation.findAll('button').find(button => button.text() === 'admin.usage.cleanup.confirmSubmit')!.trigger('click')
    expect(createCleanupTask).toHaveBeenLastCalledWith({
      start_date: '2026-09-01', end_date: '2026-09-02', timezone, ...filters,
      ...(legacyStream === undefined ? {} : { stream: legacyStream })
    })
  })
})
