import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import InfiniteListSentinel from '../InfiniteListSentinel.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
afterEach(() => vi.unstubAllGlobals())

function mockIntersection() {
  let intersect!: IntersectionObserverCallback
  const observe = vi.fn()
  const disconnect = vi.fn()
  const takeRecords = vi.fn(() => [])
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { intersect = callback }
    observe = observe
    disconnect = disconnect
    takeRecords = takeRecords
  })
  const notify = (...states: boolean[]) => intersect(
    states.map(isIntersecting => ({ isIntersecting } as IntersectionObserverEntry)),
    {} as IntersectionObserver,
  )
  return { notify, observe, disconnect, takeRecords }
}

describe('InfiniteListSentinel', () => {
  it('loads near the viewport, pauses for errors, and only retries on user action', async () => {
    const { notify, observe, disconnect, takeRecords } = mockIntersection()
    const wrapper = mount(InfiniteListSentinel, { props: { hasMore: true } })
    notify(true)
    expect(wrapper.emitted('load-more')).toHaveLength(1)
    await wrapper.setProps({ loading: true })
    await flushPromises()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(takeRecords).toHaveBeenCalledOnce()
    expect(wrapper.emitted('load-more')).toHaveLength(1)
    await wrapper.setProps({ loading: false, error: new Error('offline') })
    await flushPromises()
    expect(wrapper.emitted('load-more')).toHaveLength(1)
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    expect(wrapper.emitted('load-more')).toHaveLength(1)
    await wrapper.setProps({ error: null, hasMore: false })
    await flushPromises()
    expect(wrapper.find('button').exists()).toBe(false)
    wrapper.unmount()
    expect(observe).toHaveBeenCalledOnce()
  })

  it('checks the new page at layout even when scrolling keeps the sentinel in view', async () => {
    const { notify, observe, disconnect } = mockIntersection()
    const wrapper = mount(InfiniteListSentinel, { props: { hasMore: true, progress: 50 } })
    notify(true)
    expect(wrapper.emitted('load-more')).toHaveLength(1)
    await wrapper.setProps({ loading: true })
    await wrapper.setProps({ loading: false, progress: 100 })
    expect(observe).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('load-more')).toHaveLength(1)
    notify(true, false)
    expect(wrapper.emitted('load-more')).toHaveLength(1)
    notify(false, true)
    expect(wrapper.emitted('load-more')).toHaveLength(2)

    // Locally paged lists can grow without entering the loading state.
    await wrapper.setProps({ progress: 150 })
    expect(observe).toHaveBeenCalledTimes(3)
    wrapper.unmount()
    expect(disconnect).toHaveBeenCalledTimes(3)
  })

  it('supports local prefix progress and a manual fallback without IntersectionObserver', async () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    const wrapper = mount(InfiniteListSentinel, { props: { hasMore: true, progress: 1 } })
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('load-more')).toHaveLength(1)
    wrapper.unmount()
  })
})
