import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, reactive, ref } from 'vue'
import ConsoleHeader from '../ConsoleHeader.vue'

const auth = reactive({ user: { id: 1 } as { id: number } | null })
const nav = { searchItems: ref([{ path: '/keys' }]), handleNavigate: vi.fn() }
const openDetail = vi.hoisted(() => vi.fn())
vi.mock('@/stores', () => ({ useAuthStore: () => auth }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('en') }) }))
vi.mock('@/navigation/useConsoleNavSource', () => ({ useConsoleNav: () => nav }))
vi.mock('@/components/common/AnnouncementBell.vue', () => ({ default: { name: 'AnnouncementBell', methods: { openDetail }, template: '<span class="bell" />' } }))
vi.mock('../HeaderNotice.vue', () => ({ default: { name: 'HeaderNotice', emits: ['open'], template: '<span class="notice" />' } }))
vi.mock('../FeatureSearch.vue', () => ({ default: { name: 'FeatureSearch', props: ['items'], emits: ['navigate'], template: '<span class="search" />' } }))

let wrapper: VueWrapper
function mountHeader(slots = {}, showTitle = true) {
  wrapper = mount(ConsoleHeader, { props: { title: 'Overview', showTitle }, slots, global: { stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } } })
  return wrapper
}
beforeEach(() => { auth.user = { id: 1 }; nav.searchItems.value = [{ path: '/keys' }]; nav.handleNavigate.mockClear(); openDetail.mockClear() })
afterEach(() => { wrapper?.unmount() })

describe('console header', () => {
  it('renders the only page heading, unless the page brings its own', () => {
    expect(mountHeader().get('h1').text()).toBe('Overview')
    wrapper.unmount()
    expect(mountHeader({}, false).find('h1').exists()).toBe(false)
  })
  it('keeps the header focused on the current page action, even when no action is needed', () => {
    expect(mountHeader().find('a[href="/connect"]').exists()).toBe(false)
    expect(wrapper.find('.console-actions').exists()).toBe(false)
    wrapper.unmount()
    const view = mountHeader({ actions: '<button>Create</button>' })
    expect(view.get('button').text()).toBe('Create')
    expect(view.find('a[href="/connect"]').exists()).toBe(false)
  })
  it('forwards the permitted destinations to search as access changes', async () => {
    const view = mountHeader()
    const search = view.getComponent({ name: 'FeatureSearch' })
    expect(search.props('items')).toEqual([{ path: '/keys' }])
    search.vm.$emit('navigate', '/keys')
    expect(nav.handleNavigate).toHaveBeenCalledWith('/keys')
    nav.searchItems.value = []
    await nextTick()
    expect(view.find('.search').exists()).toBe(false)
    expect(view.find('a[href="/connect"]').exists()).toBe(false)
  })
  it('opens a header notice in the bell and hides both without a user', async () => {
    const view = mountHeader()
    const notice = { id: 41 }
    view.getComponent({ name: 'HeaderNotice' }).vm.$emit('open', notice)
    expect(openDetail).toHaveBeenCalledWith(notice)
    auth.user = null
    await nextTick()
    expect(view.find('.bell').exists() || view.find('.notice').exists()).toBe(false)
    expect(view.find('.search').exists()).toBe(true)
  })
})
