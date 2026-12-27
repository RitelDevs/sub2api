import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { computed, nextTick, reactive, ref } from 'vue'
import ConsoleMobileNav from '../ConsoleMobileNav.vue'
import { arrangeConsoleSections, consoleNavigationText, resolveConsoleLocation } from '@/navigation/consoleNavigation'

const route = reactive({ path: '/dashboard', fullPath: '/dashboard' })
const app = reactive({ mobileOpen: false, docUrl: undefined as string | undefined, setMobileOpen: vi.fn((value: boolean) => { app.mobileOpen = value }) })
const pending = ref(103)
const item = (path: string, badge?: () => number) => ({ path, label: path, icon: null, badge })
const text = consoleNavigationText('en')
const sections = computed(() => arrangeConsoleSections([
  item('/dashboard'), item('/connect'), item('/model-plaza?embedded=1'), item('/usage?view=analysis'), item('/usage?view=records'), item('/keys'), item('/purchase'), item('/support-tickets', () => pending.value), item('/profile'),
], 'personal', text))
const nav = {
  navText: ref(text), sections, activeLocation: computed(() => resolveConsoleLocation(sections.value, route.path, {})),
  workspace: ref('personal'), workspaceOptions: ref([{ value: 'personal', label: 'Personal' }]), switchWorkspace: vi.fn(), handleNavigate: vi.fn(),
}
vi.mock('@/stores', () => ({ useAppStore: () => app, useAuthStore: () => ({ user: { id: 41 } }) }))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ afterEach: () => () => {} }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('en') }) }))
vi.mock('@/navigation/useConsoleNavSource', () => ({ useConsoleNav: () => nav }))
vi.mock('../ConsoleAccount.vue', () => ({ default: { template: '<span />' } }))
vi.mock('../customer/CustomerSidebarSummary.vue', () => ({ default: { template: '<span />' } }))

let wrapper: VueWrapper
beforeEach(() => {
  route.path = route.fullPath = '/dashboard'; app.mobileOpen = false; app.docUrl = undefined; pending.value = 103
  wrapper = mount(ConsoleMobileNav, { attachTo: document.body, global: { stubs: { transition: false, RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } } })
})
afterEach(() => { wrapper.unmount(); document.body.innerHTML = '' })
const sheet = () => document.querySelector<HTMLElement>('[role="dialog"]')

describe('mobile navigation', () => {
  it('docks the primary sections and marks the current one', () => {
    expect(wrapper.findAll('.dock a').map(link => link.attributes('href'))).toEqual(['/dashboard', '/connect', '/model-plaza?embedded=1', '/usage?view=analysis'])
    expect(wrapper.get('.dock a[aria-current="page"]').attributes('href')).toBe('/dashboard')
  })
  it('opens every other visible section in a dialog, with capped badges and full counts', async () => {
    const more = wrapper.get('.dock button')
    ;(more.element as HTMLElement).focus()
    await more.trigger('click')
    await nextTick()
    expect(more.attributes('aria-expanded')).toBe('true')
    const links = [...sheet()!.querySelectorAll('a')].map(link => link.getAttribute('href'))
    expect(links).toContain('/purchase')
    expect(links).toContain('/support-tickets')
    expect(links).not.toContain('/profile')
    const badge = sheet()!.querySelector('.nav-badge')!
    expect(badge.textContent).toBe('99+')
    expect(badge.getAttribute('aria-label')).toBe('103 pending')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await nextTick()
    expect(app.mobileOpen).toBe(false)
  })
  it('highlights “more” on a page that is not docked and closes after navigation', async () => {
    app.mobileOpen = true
    route.path = route.fullPath = '/purchase'
    await nextTick()
    expect(app.mobileOpen).toBe(false)
    expect(wrapper.get('.dock button').attributes('data-on')).toBe('true')
    expect(wrapper.find('.dock a[aria-current]').exists()).toBe(false)
  })
  it('links the configured guide and rejects unsafe schemes', async () => {
    app.mobileOpen = true
    app.docUrl = 'https://example.com/docs'
    await nextTick()
    expect(sheet()!.querySelector('a[href="https://example.com/docs"]')?.getAttribute('rel')).toBe('noopener noreferrer')
    app.docUrl = 'javascript:alert(1)'
    await nextTick()
    expect(sheet()!.innerHTML).not.toContain('javascript:')
  })
})
