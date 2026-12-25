import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount, RouterLinkStub } from '@vue/test-utils'
import { h, nextTick, reactive } from 'vue'
import { createPinia } from 'pinia'
import AppSidebar from '../AppSidebar.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { provideConsoleNav, type ConsoleNavSource } from '@/navigation/useConsoleNavSource'
import { buildFeatureSearchEntries } from '@/utils/featureSearch'

const auth = reactive({ isAdmin: true, isObserver: false, isSimpleMode: true })
const route = reactive({ path: '/admin/channels/monitor', query: {} })
const app = reactive({
  backendModeEnabled: false,
  sidebarScrollTop: 0,
  publicSettingsLoaded: true,
  cachedPublicSettings: {
    available_channels_enabled: true,
    channel_monitor_enabled: true
  }
})

vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores', () => ({
  useAppStore: () => app,
  useAuthStore: () => auth,
  useSupportTicketStore: () => ({ unreadCount: 0 }),
  useOnboardingStore: () => ({}),
  useAdminSettingsStore: () => ({ customMenuItems: [], smartOpsHiddenMenuItems: [], fetch: vi.fn() })
}))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ getRoutes: () => [] })
}))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } })
}))
vi.mock('@/composables/useBatchImageAccess', () => ({
  useBatchImageAccess: () => ({ canUseBatchImage: { value: false }, refreshBatchImageAccess: vi.fn() })
}))
vi.mock('@/components/common/VersionBadge.vue', () => ({ default: { template: '<span />' } }))

enableAutoUnmount(afterEach)

function renderNavigation() {
  let source!: ConsoleNavSource
  const wrapper = mount({
    setup() {
      source = provideConsoleNav()
      return () => h(AppSidebar)
    },
  }, { global: { plugins: [createPinia()], stubs: { RouterLink: RouterLinkStub } } })
  const links = () => wrapper.findAllComponents(RouterLinkStub).map(link => link.props('to'))
  const search = () => buildFeatureSearchEntries(source.searchItems.value).map(entry => entry.path)
  return { links, search, source }
}

describe('channel navigation', () => {
  beforeEach(() => {
    auth.isAdmin = true
    auth.isObserver = false
    auth.isSimpleMode = true
    route.path = '/admin/channels/monitor'
    app.backendModeEnabled = false
    app.cachedPublicSettings = { available_channels_enabled: true, channel_monitor_enabled: true }
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([true, false])('honors both public switches independently in simple mode (admin=%s)', async (isAdmin) => {
    auth.isAdmin = isAdmin
    route.path = isAdmin ? '/admin/channels/monitor' : '/monitor'
    const { links, search, source } = renderNavigation()
    expect(source.activeLocation.value?.tab.path).toBe(route.path)
    for (const paths of [links(), search()]) {
      expect(paths).toContain('/available-channels')
      expect(paths).toContain('/monitor')
      expect(paths.includes('/admin/channels/monitor')).toBe(isAdmin)
      expect(paths).not.toContain('/admin/channels/pricing')
      expect(paths).not.toContain('/admin/price-catalog')
      expect(paths).not.toContain('/admin/subscriptions')
      expect(paths).not.toContain('/subscriptions')
    }

    app.cachedPublicSettings.channel_monitor_enabled = false
    await nextTick()
    expect(source.activeLocation.value).toBeUndefined()
    for (const paths of [links(), search()]) {
      expect(paths).toContain('/available-channels')
      expect(paths).not.toContain('/monitor')
      expect(paths).not.toContain('/admin/channels/monitor')
    }

    app.cachedPublicSettings = { available_channels_enabled: false, channel_monitor_enabled: true }
    await nextTick()
    expect(source.activeLocation.value?.tab.path).toBe(route.path)
    for (const paths of [links(), search()]) {
      expect(paths).not.toContain('/available-channels')
      expect(paths).toContain('/monitor')
      expect(paths.includes('/admin/channels/monitor')).toBe(isAdmin)
    }
  })

  it('keeps one copy of each link in the full admin sidebar', () => {
    auth.isSimpleMode = false
    const { links, search } = renderNavigation()
    for (const paths of [links(), search()]) {
      for (const path of ['/available-channels', '/monitor', '/admin/channels/monitor', '/admin/channels/pricing']) {
        expect(paths.filter(link => link === path)).toHaveLength(1)
      }
      expect(paths).not.toContain('/admin/pelican-tests')
    }
  })

  it('limits backend-only observers to account management and their usage', () => {
    auth.isAdmin = false
    auth.isObserver = true
    app.backendModeEnabled = true
    route.path = '/admin/accounts'
    const { links, search } = renderNavigation()
    for (const paths of [links(), search()]) {
      expect(paths).toEqual(['/admin/accounts', '/usage?view=records'])
    }
  })

  it('keeps the review notice scoped to the enabled management ticket entry', async () => {
    Object.assign(app.cachedPublicSettings, { support_ticket_enabled: true })
    route.path = '/admin/support-tickets'
    const { source, search } = renderNavigation()
    expect(source.activeLocation.value?.tab.item.noticeId).toBe(NEW_FEATURE_NOTICES.supportTicketAIReview)
    Object.assign(app.cachedPublicSettings, { support_ticket_enabled: false })
    await nextTick()
    expect(search()).not.toContain('/admin/support-tickets')
    expect(source.activeLocation.value).toBeUndefined()

    auth.isAdmin = false
    route.path = '/support-tickets'
    Object.assign(app.cachedPublicSettings, { support_ticket_enabled: true })
    await nextTick()
    expect(source.activeLocation.value?.tab.path).toBe('/support-tickets')
    expect(source.activeLocation.value?.tab.item.noticeId).toBeUndefined()
  })
})
