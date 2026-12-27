import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, reactive } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SmartOpsNav from '../SmartOpsNav.vue'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import { useNewFeatureNoticeStore } from '@/stores/newFeatureNotices'
import { SMART_OPS_MENU_ITEMS } from '@/constants/smartOpsMenu'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { User } from '@/types'

const authFixture = vi.hoisted(() => ({ store: null as any }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => authFixture.store }))

const smartOpsPaths = ['/admin/lottery', '/admin/auto-config', '/admin/priority-scheduling',
  '/admin/qqbot/overview', '/admin/channel-config', '/admin/profit-operations', '/admin/account-quality', '/admin/controlled-experiments', '/admin/pelican-tests', '/admin/group-cache-tests', '/admin/token-guard-v2']
const withCapture = [...smartOpsPaths.slice(0, -1), '/admin/request-captures', '/admin/token-guard-v2']
const adminTabs = ['/admin/ai-ops', '/admin/usage-discount', '/admin/load-balancer', '/admin/collaboration', '/admin/oauth-apps']

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [...withCapture, ...adminTabs].map(route => ({ path: route, component: { template: '<div />' } }))
  })
  await router.push(path)
  await router.isReady()
  const i18n = createI18n({ legacy: false, locale: 'zh', missingWarn: false, fallbackWarn: false, messages: { zh: {} } })
  return mount(SmartOpsNav, { global: { plugins: [router, i18n] } })
}

const hrefs = (wrapper: Awaited<ReturnType<typeof mountAt>>) => wrapper.findAll('a').map(link => link.attributes('href'))

describe('SmartOpsNav', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    useAdminSettingsStore().smartOpsHiddenMenuItems = []
    vi.spyOn(useAdminSettingsStore(), 'fetch').mockResolvedValue()
    authFixture.store = reactive({ user: { id: 41, role: 'admin' } as User, isAdmin: true, isSimpleMode: false })
  })

  it('keeps the current tab visible when the list changes on a narrow screen', async () => {
    const wrapper = await mountAt('/admin/oauth-apps/')
    const strip = wrapper.get('nav').element
    const tab = wrapper.get('a[aria-current="page"]').element
    expect(tab.getAttribute('href')).toBe('/admin/oauth-apps')
    Object.defineProperties(strip, { clientWidth: { value: 320 }, scrollWidth: { value: 1200 } })
    strip.getBoundingClientRect = () => new DOMRect(20, 0, 320, 44)
    tab.getBoundingClientRect = () => new DOMRect(720, 0, 100, 36)
    useAdminSettingsStore().setRequestCaptureEnabledLocal(true)
    await nextTick()
    expect(strip.scrollLeft).toBeGreaterThan(0)
    const left = strip.scrollLeft
    tab.getBoundingClientRect = () => new DOMRect(130, 0, 100, 36)
    useAdminSettingsStore().setRequestCaptureEnabledLocal(false)
    await nextTick()
    expect(strip.scrollLeft).toBe(left)
    wrapper.unmount()
  })

  it('keeps credential operations and hides request capture while the feature is off', async () => {
    const wrapper = await mountAt('/admin/token-guard-v2')
    expect(hrefs(wrapper)).toEqual([...smartOpsPaths, ...adminTabs])
    expect(wrapper.find('[aria-current="page"]').text()).toBe('tokenGuardV2.title')
  })

  it('lists request capture before the admin tabs when the feature is on', async () => {
    useAdminSettingsStore().setRequestCaptureEnabledLocal(true)
    const wrapper = await mountAt('/admin/request-captures')
    expect(hrefs(wrapper)).toEqual([...withCapture, ...adminTabs])
    expect(wrapper.find('[aria-current="page"]').text()).toBe('admin.requestCapture.title')
  })

  it('uses the same translations, visibility and role filters as the console', async () => {
    const settings = useAdminSettingsStore()
    settings.setRequestCaptureEnabledLocal(true)
    const wrapper = await mountAt('/admin/account-quality')
    for (const { path, label } of SMART_OPS_MENU_ITEMS) {
      expect(wrapper.get(`a[href="${path}"]`).text()).toBe(label)
    }
    expect(hrefs(wrapper)).toEqual([...withCapture, ...adminTabs])
    for (const path of ['/admin/load-balancer', '/admin/collaboration']) {
      expect(wrapper.find(`a[href="${path}"] + [data-testid="new-feature-badge"]`).exists()).toBe(true)
    }
    settings.smartOpsHiddenMenuItems = ['/admin/channel-config', '/admin/profit-operations']
    await nextTick()
    expect(hrefs(wrapper)).toEqual([...withCapture, ...adminTabs].filter(path => !settings.smartOpsHiddenMenuItems.includes(path)))
    wrapper.unmount()
  })

  it('follows the feature switch without remounting', async () => {
    const wrapper = await mountAt('/admin/pelican-tests')
    expect(hrefs(wrapper)).not.toContain('/admin/request-captures')
    useAdminSettingsStore().setRequestCaptureEnabledLocal(true)
    await nextTick()
    expect(hrefs(wrapper)).toContain('/admin/request-captures')
  })

  it.each([
    ['/admin/lottery', 'lottery.adminTitle'],
    ['/admin/load-balancer', 'loadBalancer.title'],
    ['/admin/collaboration', 'companySites.adminTitle'],
    ['/admin/usage-discount', 'usageDiscount.title'],
    ['/admin/oauth-apps', 'apps.title'],
  ])('marks the current tab at %s', async (path, label) => {
    const wrapper = await mountAt(path)
    expect(wrapper.get('a[aria-current="page"]').attributes('href')).toBe(path)
    expect(wrapper.get('a[aria-current="page"]').text()).toBe(label)
  })

  it('hides administrator-only entries from observers', async () => {
    authFixture.store.user = { id: 42, role: 'observer' } as User
    authFixture.store.isAdmin = false
    const wrapper = await mountAt('/admin/pelican-tests')
    for (const path of adminTabs) expect(hrefs(wrapper)).not.toContain(path)
    expect(hrefs(wrapper)).not.toContain('/admin/qqbot/overview')
    expect(hrefs(wrapper)).toEqual([])
  })

  it('hides discount preview and collaboration in simple mode', async () => {
    authFixture.store.isSimpleMode = true
    const wrapper = await mountAt('/admin/load-balancer')
    expect(hrefs(wrapper)).not.toContain('/admin/usage-discount')
    expect(hrefs(wrapper)).not.toContain('/admin/collaboration')
    expect(hrefs(wrapper)).toContain('/admin/ai-ops')
    expect(hrefs(wrapper)).toContain('/admin/load-balancer')
    wrapper.unmount()
  })

  it.each([
    ['/admin/ai-ops', NEW_FEATURE_NOTICES.aiOpsCodex],
    ['/admin/usage-discount', NEW_FEATURE_NOTICES.usageDiscountPreview],
    ['/admin/profit-operations', NEW_FEATURE_NOTICES.providerProfit],
    ['/admin/account-quality', NEW_FEATURE_NOTICES.qualityRetestRest],
    ['/admin/pelican-tests', NEW_FEATURE_NOTICES.pelicanSelfTests],
  ])('dismisses only the notice of %s across mounted navs and after reload', async (path, id) => {
    const first = await mountAt(path)
    const second = await mountAt('/admin/auto-config')
    const selector = `a[href="${path}"] + [data-testid="new-feature-badge"]`
    expect(second.find(selector).exists()).toBe(true)
    await first.get(selector).trigger('click')
    expect(second.find(selector).exists()).toBe(false)
    expect(second.find('a[href="/admin/load-balancer"] + [data-testid="new-feature-badge"]').exists()).toBe(true)
    expect(useNewFeatureNoticeStore().isDismissed(41, id)).toBe(true)
    first.unmount(); second.unmount()
    setActivePinia(createPinia())
    useAdminSettingsStore().smartOpsHiddenMenuItems = []
    vi.spyOn(useAdminSettingsStore(), 'fetch').mockResolvedValue()
    const reloaded = await mountAt(path)
    expect(reloaded.find(selector).exists()).toBe(false)
    reloaded.unmount()
  })
})
