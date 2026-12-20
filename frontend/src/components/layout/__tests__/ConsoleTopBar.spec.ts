import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount, type VueWrapper } from '@vue/test-utils'
import { computed, nextTick, reactive, ref } from 'vue'
import ConsoleTopBar from '../ConsoleTopBar.vue'
import { SETTINGS_LEAVE_GUARD } from '@/composables/useSettingsDrafts'
import { consoleNavigationText } from '@/navigation/consoleNavigation'

const locale = ref('en')
const app = reactive({ siteName: 'Ritel.SI API', mobileOpen: false, backendModeEnabled: false, docUrl: '', siteVersion: 'test', publicSettingsLoaded: true, contactInfo: '', toggleMobileSidebar: vi.fn() })
const auth = reactive({ logout: vi.fn().mockResolvedValue(undefined), isAdmin: false, isObserver: false, user: { username: 'Preview', email: 'preview@example.invalid', balance: 20, frozen_balance: 5, avatar_url: '' } })
const section = { key: 'support', label: 'Support', path: '/support-tickets', tabs: [], badge: () => 3 }
const nav = {
  navText: computed(() => consoleNavigationText(locale.value)), sections: ref([section]), activeLocation: ref(undefined),
  workspaceOptions: ref([]), workspace: ref('personal'), searchItems: ref([]), homePath: ref('/dashboard'),
  canPurchase: ref(true), switchWorkspace: vi.fn(), handleNavigate: vi.fn(),
}
vi.mock('@/stores', () => ({ useAppStore: () => app, useAuthStore: () => auth }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale }) }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/dashboard', fullPath: '/dashboard', query: {} }),
  useRouter: () => ({ currentRoute: ref({ fullPath: '/dashboard' }), push: vi.fn() }),
}))
vi.mock('@/navigation/useConsoleNavSource', () => ({ useConsoleNav: () => nav }))
vi.mock('@/utils/featureFlags', () => ({ FeatureFlags: { subscription: {} }, isFeatureFlagEnabled: () => false }))
vi.mock('@/components/common/VersionBadge.vue', () => ({ default: { template: '<span />' } }))
vi.mock('@/components/common/LocaleSwitcher.vue', () => ({ default: { template: '<span />' } }))
vi.mock('@/components/common/SubscriptionProgressMini.vue', () => ({ default: { template: '<span />' } }))
const openDetail = vi.hoisted(() => vi.fn())
vi.mock('@/components/common/AnnouncementBell.vue', () => ({ default: { name: 'AnnouncementBell', methods: { openDetail }, template: '<span />' } }))
vi.mock('@/components/common/AnnouncementTicker.vue', () => ({ default: { name: 'AnnouncementTicker', emits: ['open'], template: '<span />' } }))
vi.mock('../FeatureSearch.vue', () => ({ default: { name: 'FeatureSearch', template: '<span />' } }))

let wrapper: VueWrapper
beforeEach(() => { app.siteName = 'Ritel.SI API'; app.mobileOpen = false; app.toggleMobileSidebar.mockClear(); auth.logout.mockClear(); locale.value = 'en'; auth.isObserver = false; app.backendModeEnabled = false; auth.user.frozen_balance = 5; nav.canPurchase.value = true; section.badge = () => 3 })
afterEach(() => { wrapper?.unmount() })
function mountBar(guard?: () => Promise<boolean>) {
  wrapper = shallowMount(ConsoleTopBar, { attachTo: document.body, global: {
    provide: guard ? { [SETTINGS_LEAVE_GUARD as symbol]: guard } : {},
    stubs: { ConsoleUtilities: false, ConsoleWorkspaceMenu: false, RitelLockup: false, AnnouncementBell: false, AnnouncementTicker: false, transition: false,
      RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } },
  } })
  return wrapper
}
describe('console configured title', () => {
  it('opens ticker details in the active bell and reserves the preview shortcut for admins', async () => {
    const view = mountBar()
    const notice = { id: 41, title: 'Synthetic' }
    view.getComponent({ name: 'AnnouncementTicker' }).vm.$emit('open', notice)
    expect(openDetail).toHaveBeenCalledWith(notice)
    expect(view.find('a[href="/admin/public-transit"]').exists()).toBe(false)
    auth.isAdmin = true
    try {
      await nextTick()
      expect(view.find('a[href="/admin/public-transit"]').exists()).toBe(true)
    } finally {
      auth.isAdmin = false
    }
  })

  it('renders and reactively updates the saved site name and accessible label', async () => {
    const view = mountBar()
    expect(view.get('.ritel-lockup-name').text()).toBe('Ritel.SI API')
    expect(view.get('.console-wordmark').attributes('aria-label')).toBe('Ritel.SI API')
    app.siteName = 'Updated API Console'
    await nextTick()
    expect(view.get('.ritel-lockup-name').text()).toBe('Updated API Console')
    expect(view.get('.console-wordmark').attributes('aria-label')).toBe('Updated API Console')
  })

  it('uses the family brand when no site name is configured', () => {
    app.siteName = ''
    expect(mountBar().get('.ritel-lockup-name').text()).toBe('Ritel.SI')
  })
})

describe('console utility access and balance semantics', () => {
  it.each([false, true])('asks the settings guard before ending the session (approved=%s)', async approved => {
    const guard = vi.fn().mockResolvedValue(approved); const view = mountBar(guard);
    await view.get('.console-avatar-btn').trigger('click')
    await view.get('button.dropdown-item').trigger('click')
    expect(guard).toHaveBeenCalledTimes(1);
    expect(auth.logout).toHaveBeenCalledTimes(approved ? 1 : 0);
  });
  it('caps the visible badge while retaining the full accessible count', () => {
    section.badge = () => 103
    const view = mountBar()
    expect(view.find('.console-nav-badge').text()).toBe('99+')
    expect(view.find('.console-nav-badge').attributes('aria-label')).toBe('103 pending')
  })
  it('keeps compact feature search mounted on every viewport', () => {
    const view = mountBar()
    expect(view.find('feature-search-stub').exists()).toBe(true)
    expect(view.find('feature-search-stub').classes()).not.toContain('hidden')
  })
  it('opens navigation in the header and restores keyboard focus without a sidebar', async () => {
    const view = mountBar()
    const toggle = view.get('.workspace-more')
    expect(view.find('[aria-controls="console-sidebar"]').exists()).toBe(false)
    expect(view.find('.workspace-panel').exists()).toBe(false)
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(view.get('.workspace-panel').attributes('id')).toBe(toggle.attributes('aria-controls'))
    await view.get('.workspace-panel a').trigger('keydown', { key: 'Escape' })
    expect(view.find('.workspace-panel').exists()).toBe(false)
    expect(document.activeElement).toBe(toggle.element)
    expect(app.toggleMobileSidebar).not.toHaveBeenCalled()
  })
  it('lets an inner popover handle Escape before closing the navigation', async () => {
    const view = mountBar()
    const toggle = view.get('.workspace-more')
    await toggle.trigger('click')
    const inner = view.get('.workspace-panel a')
    document.addEventListener('keydown', event => event.preventDefault(), { once: true })
    await inner.trigger('keydown', { key: 'Escape' })
    expect(toggle.attributes('aria-expanded')).toBe('true')
    await inner.trigger('keydown', { key: 'Escape', isComposing: true })
    expect(toggle.attributes('aria-expanded')).toBe('true')
    await inner.trigger('keydown', { key: 'Escape' })
    expect(document.activeElement).toBe(toggle.element)
    expect(toggle.attributes('aria-expanded')).toBe('false')
  })
  it('shows available and frozen funds on the recharge link', async () => {
    const view = mountBar()
    await view.find('.console-avatar-btn').trigger('click')
    expect(view.get('.console-balance').attributes('href')).toBe('/purchase')
    expect(view.get('.console-balance-amount').attributes('aria-label')).toBe('Available balance: $20.00')
    expect(view.get('.console-balance-frozen').text()).toBe('Frozen balance $5.00')
  })
  it('renders balance without a purchase link when purchase is unavailable', () => {
    nav.canPurchase.value = false
    const view = mountBar()
    expect(view.get('.console-balance').attributes('href')).toBeUndefined()
    expect(view.get('.console-balance-amount').text()).toBe('$20.00')
    expect(view.get('.console-balance-frozen').text()).toBe('Frozen balance $5.00')
  })
  it.each(['observer', 'backend'])('omits financial details in %s mode', async mode => {
    auth.isObserver = mode === 'observer'; app.backendModeEnabled = mode === 'backend'
    const view = mountBar()
    await view.find('.console-avatar-btn').trigger('click')
    expect(view.find('.console-balance').exists()).toBe(false)
  })
  it('does not present a frozen amount when none exists', async () => {
    auth.user.frozen_balance = 0
    const view = mountBar()
    await view.find('.console-avatar-btn').trigger('click')
    expect(view.get('.console-balance-amount').text()).toBe('$20.00')
    expect(view.find('.console-balance-frozen').exists()).toBe(false)
  })
  it('uses translated numeric badge names and Hong Kong balance terms', async () => {
    locale.value = 'zh-Hant-HK'
    const view = mountBar()
    expect(view.find('.console-nav-badge').attributes('aria-label')).toBe('3 項待處理')
    await view.find('.console-avatar-btn').trigger('click')
    expect(view.get('.console-balance-amount').attributes('aria-label')).toBe('可用餘額: $20.00')
    expect(view.get('.console-balance-frozen').text()).toBe('凍結金額 $5.00')
  })
})
