import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UserErrorDetailModal from '../UserErrorDetailModal.vue'

const { getDetail } = vi.hoisted(() => ({ getDetail: vi.fn() }))
vi.mock('@/api/usage', () => ({ getMyErrorDetail: getDetail }))
vi.mock('@/utils/format', () => ({ formatDateTime: (value: string) => value }))
vi.mock('vue-i18n', async () => ({ ...await vi.importActual('vue-i18n'), useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => { getDetail.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => vi.restoreAllMocks())
function deferred() {
  let resolve!: (value: unknown) => void
  let reject!: (error: Error) => void
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
const detail = (model: string, id = 1) => ({ id, model, status_code: 500, category: 'upstream', created_at: '2026-09-20' })
async function open() {
  const wrapper = mount(UserErrorDetailModal, {
    props: { show: false, errorId: 1 },
    global: { stubs: { UsageTroubleshooting: true, BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /></div>' } } },
  })
  await wrapper.setProps({ show: true })
  return wrapper
}

describe('user error detail requests', () => {
  it('aborts closed, superseded and unmounted requests including pending retries', async () => {
    const old = deferred()
    const retry = deferred()
    const current = deferred()
    getDetail.mockReturnValueOnce(old.promise).mockRejectedValueOnce(new Error('temporary'))
      .mockReturnValueOnce(retry.promise).mockReturnValueOnce(current.promise)
    const wrapper = await open()
    const signal = (index: number) => getDetail.mock.calls[index][1].signal as AbortSignal
    expect(signal(0).aborted).toBe(false)
    await wrapper.setProps({ show: false })
    expect(signal(0).aborted).toBe(true)
    await wrapper.setProps({ show: true })
    await flushPromises()
    const button = wrapper.get('button')
    await Promise.all([button.trigger('click'), button.trigger('click')])
    expect(getDetail).toHaveBeenCalledTimes(3)
    expect(signal(2).aborted).toBe(false)
    await wrapper.setProps({ errorId: 2 })
    expect(signal(2).aborted).toBe(true)
    expect(signal(3).aborted).toBe(false)
    wrapper.unmount()
    expect(signal(3).aborted).toBe(true)
    vi.mocked(console.error).mockClear()
    old.reject(new Error('closed'))
    retry.reject(new Error('superseded'))
    current.reject(new Error('unmounted'))
    await flushPromises()
    expect(console.error).not.toHaveBeenCalled()
  })

  it('clears a loaded detail if the selection is removed while the dialog is open', async () => {
    getDetail.mockResolvedValueOnce(detail('previous-selection'))
    const wrapper = await open()
    await flushPromises()
    expect(wrapper.text()).toContain('previous-selection')
    await wrapper.setProps({ errorId: null })
    expect(wrapper.text()).not.toContain('previous-selection')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(getDetail).toHaveBeenCalledOnce()
  })

  it('loads an initially open detail and retries a failed request', async () => {
    getDetail.mockRejectedValueOnce(new Error('temporary')).mockResolvedValueOnce(detail('retry-model', 42))
    const wrapper = mount(UserErrorDetailModal, {
      props: { show: true, errorId: 42 },
      global: { stubs: { UsageTroubleshooting: true, BaseDialog: { template: '<div><slot /></div>' } } },
    })
    await flushPromises()
    await wrapper.get('button').trigger('click'); await flushPromises()
    expect(wrapper.text()).toContain('retry-model')
    expect(getDetail).toHaveBeenCalledTimes(2)
  })

  it('keeps the newer detail when an earlier request finishes last', async () => {
    const old = deferred(); const current = deferred()
    getDetail.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
    const wrapper = await open()
    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true, errorId: 2 })
    current.resolve(detail('current-model', 2)); await flushPromises()
    old.resolve(detail('old-model')); await flushPromises()
    expect(wrapper.text()).toContain('current-model')
    expect(wrapper.text()).not.toContain('old-model')
  })

  it('keeps loading until the current request settles', async () => {
    const old = deferred(); const current = deferred()
    getDetail.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
    const wrapper = await open()
    await wrapper.setProps({ errorId: 2 })
    old.resolve(detail('old-model')); await flushPromises()
    expect(wrapper.find('[role="status"]').exists()).toBe(true)
    current.resolve(detail('current-model', 2)); await flushPromises()
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('current-model')
  })

  it('ignores an obsolete failure, including when reopening the same record', async () => {
    const old = deferred()
    getDetail.mockReturnValueOnce(old.promise).mockResolvedValueOnce(detail('current-model'))
    const wrapper = await open()
    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true }); await flushPromises()
    old.reject(new Error('obsolete')); await flushPromises()
    expect(wrapper.text()).toContain('current-model')
    expect(wrapper.text()).not.toContain('usage.errors.detail.loadFailed')
  })

  it('never offers a diagnosis or a ticket for a different request', async () => {
    getDetail.mockResolvedValueOnce(detail('unrelated', 2)).mockResolvedValueOnce(detail('matched'))
    const wrapper = await open(); await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('usage.errors.detail.loadFailed')
    expect(wrapper.find('usage-troubleshooting-stub').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('unrelated')
    await wrapper.get('button').trigger('click'); await flushPromises()
    expect(wrapper.text()).toContain('matched')
  })

  it('still reports a failure for the current record', async () => {
    getDetail.mockRejectedValueOnce(new Error('current failure'))
    const wrapper = await open(); await flushPromises()
    expect(wrapper.text()).toContain('usage.errors.detail.loadFailed')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })
})
