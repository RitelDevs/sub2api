import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import type { AdminGroup } from '@/types'
import GroupRPMOverridesModal from '../GroupRPMOverridesModal.vue'
import GroupRateMultipliersModal from '../GroupRateMultipliersModal.vue'

const mocks = vi.hoisted(() => ({
  list: vi.fn(), showError: vi.fn(),
  getGroupRPMOverrides: vi.fn(), batchSetGroupRPMOverrides: vi.fn(),
  getGroupRateMultipliers: vi.fn(), batchSetGroupRateMultipliers: vi.fn()
}))
vi.mock('@/api/admin', () => ({ adminAPI: { users: mocks, groups: mocks } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: mocks.showError, showSuccess: vi.fn() }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.resetAllMocks()
  mocks.list.mockResolvedValue({ items: [] })
  mocks.getGroupRPMOverrides.mockResolvedValue([])
  mocks.getGroupRateMultipliers.mockResolvedValue([])
})
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

function deferred() {
  let resolve!: (value: unknown) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const group = (id: number) => ({ id, name: `Group ${id}`, platform: 'openai', rpm_limit: 100, rate_multiplier: 1 } as AdminGroup)
const user = (id: number) => ({ user_id: id, user_name: '', user_email: `user${id}@example.com`, user_status: 'active' })

describe.each([
  {
    name: 'RPM override', component: GroupRPMOverridesModal, load: mocks.getGroupRPMOverrides, save: mocks.batchSetGroupRPMOverrides,
    entries: (id: number) => [{ ...user(id), rpm_override: 100 }], draft: '200', saved: { user_id: 2, rpm_override: 200 }
  },
  {
    name: 'rate multiplier', component: GroupRateMultipliersModal, load: mocks.getGroupRateMultipliers, save: mocks.batchSetGroupRateMultipliers,
    entries: (id: number) => [{ ...user(id), rate_multiplier: 2, rpm_override: null }], draft: '3', saved: { user_id: 2, rate_multiplier: 3 }
  }
])('group $name modal request ownership and cleanup', ({ component, load, save, entries, draft, saved }) => {
  const open = (show: boolean) => mount(component, {
    props: { show, group: group(1) },
    global: { stubs: {
      BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /></div>' },
      Icon: true, PlatformIcon: true, Pagination: true
    } }
  })

  async function openClosed() {
    const wrapper = open(false)
    await wrapper.setProps({ show: true })
    return wrapper
  }

  it('keeps the reopened group data when an older response finishes last', async () => {
    const old = deferred()
    load.mockReturnValueOnce(old.promise).mockResolvedValueOnce(entries(2))
    const wrapper = await openClosed()
    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true, group: group(2) })
    await flushPromises()
    old.resolve(entries(1))
    await flushPromises()
    expect(wrapper.get('tbody').text()).toContain('user2@example.com')
    expect(wrapper.get('tbody').text()).not.toContain('user1@example.com')
    await wrapper.get('tbody input[type="number"]').setValue(draft)
    await wrapper.findAll('button').find(button => button.text() === 'common.save')!.trigger('click')
    expect(save).toHaveBeenCalledWith(2, [saved])
  })

  it('does not end the new load or report an error when an old request fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const old = deferred()
    const current = deferred()
    load.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
    const wrapper = await openClosed()
    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true, group: group(2) })
    old.reject(new Error('old request failed'))
    await flushPromises()
    expect(mocks.showError).not.toHaveBeenCalled()
    expect(wrapper.find('svg.animate-spin').exists()).toBe(true)
    current.resolve(entries(2))
    await flushPromises()
    expect(wrapper.get('tbody').text()).toContain('user2@example.com')
  })

  it('loads a different group while the dialog remains open', async () => {
    load.mockResolvedValueOnce(entries(1)).mockResolvedValueOnce(entries(2))
    const wrapper = await openClosed()
    await flushPromises()
    await wrapper.setProps({ group: group(2) })
    await flushPromises()
    expect(load).toHaveBeenLastCalledWith(2)
    expect(wrapper.get('tbody').text()).toContain('user2@example.com')
  })

  it('discards the previous group draft before loading the next group', async () => {
    load.mockResolvedValueOnce(entries(1)).mockReturnValueOnce(deferred().promise)
    const wrapper = await openClosed()
    await flushPromises()
    await wrapper.get('tbody input[type="number"]').setValue(draft)
    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true, group: group(2) })
    expect(wrapper.findAll('button').some(button => button.text() === 'common.save')).toBe(false)
  })

  it('ignores a request failure after unmounting', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const request = deferred()
    load.mockReturnValue(request.promise)
    const wrapper = await openClosed()
    wrapper.unmount()
    request.reject(new Error('offline'))
    await flushPromises()
    expect(mocks.showError).not.toHaveBeenCalled()
  })

  it('removes its document click listener on unmount', () => {
    const add = vi.spyOn(document, 'addEventListener'); const remove = vi.spyOn(document, 'removeEventListener')
    const w = open(true)
    const handlers = add.mock.calls.filter(([event]) => event === 'click').map(([, handler]) => handler)
    expect(handlers.length).toBeGreaterThan(0)
    w.unmount()
    for (const handler of handlers) expect(remove).toHaveBeenCalledWith('click', handler)
  })

  it('cancels a queued search when navigating away', async () => {
    vi.useFakeTimers()
    const w = open(true); await w.get('input[type="text"]').setValue('alice')
    w.unmount(); await vi.advanceTimersByTimeAsync(300); await flushPromises()
    expect(mocks.list).not.toHaveBeenCalled()
  })
})
