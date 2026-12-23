import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, reactive, ref } from 'vue'
import ConsoleHeader from '../ConsoleHeader.vue'

const route = reactive({ path: '/dashboard' })
const auth = reactive({ user: { id: 1 } as { id: number } | null })
const nav = { searchItems: ref([]), workspace: ref('personal'), sections: ref([{ key: 'keys' }]), handleNavigate: vi.fn() }
const openDetail = vi.hoisted(() => vi.fn())
vi.mock('@/stores', () => ({ useAuthStore: () => auth }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('en') }) }))
vi.mock('vue-router', () => ({ useRoute: () => route }))
vi.mock('@/navigation/useConsoleNavSource', () => ({ useConsoleNav: () => nav }))
vi.mock('@/components/common/AnnouncementBell.vue', () => ({ default: { name: 'AnnouncementBell', methods: { openDetail }, template: '<span class="bell" />' } }))
vi.mock('../HeaderNotice.vue', () => ({ default: { name: 'HeaderNotice', emits: ['open'], template: '<span class="notice" />' } }))
vi.mock('../FeatureSearch.vue', () => ({ default: { name: 'FeatureSearch', template: '<span class="search" />' } }))

let wrapper: VueWrapper
function mountHeader(slots = {}, showTitle = true) {
  wrapper = mount(ConsoleHeader, { props: { title: 'Overview', showTitle }, slots, global: { stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } } })
  return wrapper
}
beforeEach(() => { route.path = '/dashboard'; auth.user = { id: 1 }; nav.workspace.value = 'personal'; nav.sections.value = [{ key: 'keys' }]; openDetail.mockClear() })
afterEach(() => { wrapper?.unmount() })

describe('console header', () => {
  it('renders the only page heading, unless the page brings its own', () => {
    expect(mountHeader().get('h1').text()).toBe('Overview')
    wrapper.unmount()
    expect(mountHeader({}, false).find('h1').exists()).toBe(false)
  })
  it('gives way to the page action instead of showing two primary buttons', () => {
    expect(mountHeader().find('a[href="/connect"]').exists()).toBe(true)
    wrapper.unmount()
    const view = mountHeader({ actions: '<button>Create</button>' })
    expect(view.get('button').text()).toBe('Create')
    expect(view.find('a[href="/connect"]').exists()).toBe(false)
  })
  it('offers connecting only where keys are available', async () => {
    const view = mountHeader()
    nav.workspace.value = 'management'
    await nextTick()
    expect(view.find('a[href="/connect"]').exists()).toBe(false)
    nav.workspace.value = 'personal'
    nav.sections.value = []
    await nextTick()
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
