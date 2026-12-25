import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { reactive, ref } from 'vue'
import ConsoleAccount from '../ConsoleAccount.vue'
import { SETTINGS_LEAVE_GUARD } from '@/composables/useSettingsDrafts'

const locale = ref('en')
const push = vi.hoisted(() => vi.fn())
const app = reactive({ backendModeEnabled: false, siteVersion: 'test', contactInfo: '', showError: vi.fn() })
const auth = reactive({ logout: vi.fn(), isAdmin: false, isObserver: false, user: { username: 'Preview', email: 'preview@example.invalid', balance: 20, frozen_balance: 5, avatar_url: '' } })
const nav = { workspace: ref('personal'), sections: ref([]), canPurchase: ref(true) }
vi.mock('@/stores', () => ({ useAppStore: () => app, useAuthStore: () => auth }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ currentRoute: ref({ fullPath: '/dashboard' }), push }) }))
vi.mock('@/navigation/useConsoleNavSource', () => ({ useConsoleNav: () => nav }))
vi.mock('@/composables/useTheme', () => ({ useTheme: () => ({ preference: ref('system'), setTheme: vi.fn() }) }))
vi.mock('@/components/common/VersionBadge.vue', () => ({ default: { template: '<span class="version" />' } }))
vi.mock('@/components/common/LocaleSwitcher.vue', () => ({ default: { template: '<span />' } }))

let wrapper: VueWrapper
async function openMenu(guard?: () => Promise<boolean>) {
  wrapper = mount(ConsoleAccount, { attachTo: document.body, global: {
    provide: guard ? { [SETTINGS_LEAVE_GUARD as symbol]: guard } : {},
    stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } },
  } })
  await wrapper.get('.account-pill').trigger('click')
  return wrapper
}
const logoutButton = () => wrapper.findAll('button').find(button => button.text() === 'nav.logout')!
beforeEach(() => {
  vi.clearAllMocks()
  auth.logout.mockResolvedValue(undefined)
  locale.value = 'en'; auth.isAdmin = false; auth.isObserver = false; app.backendModeEnabled = false
  auth.user.frozen_balance = 5; nav.canPurchase.value = true; nav.workspace.value = 'personal'
})
afterEach(() => { wrapper?.unmount() })

describe('account menu', () => {
  it('opens from the keyboard target it names and returns focus on Escape', async () => {
    const view = await openMenu()
    const trigger = view.get('.account-pill')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(view.get('.account-menu').attributes('id')).toBe(trigger.attributes('aria-controls'))
    await view.get('.account-menu a').trigger('keydown', { key: 'Escape' })
    expect(view.find('.account-menu').exists()).toBe(false)
    expect(document.activeElement).toBe(trigger.element)
  })
  it.each([false, true])('asks the settings guard before ending the session (approved=%s)', async approved => {
    const guard = vi.fn().mockResolvedValue(approved)
    await openMenu(guard)
    await logoutButton().trigger('click')
    await flushPromises()
    expect(guard).toHaveBeenCalledTimes(1)
    expect(auth.logout).toHaveBeenCalledTimes(approved ? 1 : 0)
  })
  it('reports a failed logout and allows another attempt', async () => {
    auth.logout.mockRejectedValueOnce(new Error('offline'))
    await openMenu()
    await logoutButton().trigger('click')
    await flushPromises()
    expect(app.showError).toHaveBeenCalledWith('offline')
    await wrapper.get('.account-pill').trigger('click')
    expect(logoutButton().attributes('disabled')).toBeUndefined()
  })
  it('shows available and frozen funds on the recharge link', async () => {
    const balance = (await openMenu()).get('.account-balance')
    expect(balance.attributes('href')).toBe('/purchase')
    expect(balance.text()).toContain('$20.00')
    expect(balance.get('small').text()).toBe('Frozen balance $5.00')
  })
  it('shows funds without a link when purchase is unavailable', async () => {
    nav.canPurchase.value = false
    const balance = (await openMenu()).get('.account-balance')
    expect(balance.attributes('href')).toBeUndefined()
    expect(balance.text()).toContain('$20.00')
  })
  it('does not present a frozen amount when none exists', async () => {
    auth.user.frozen_balance = 0
    expect((await openMenu()).find('.account-balance small').exists()).toBe(false)
  })
  it.each(['observer', 'backend', 'management'])('omits financial details in %s mode', async mode => {
    auth.isObserver = mode === 'observer'; app.backendModeEnabled = mode === 'backend'
    if (mode === 'management') nav.workspace.value = 'management'
    expect((await openMenu()).find('.account-balance').exists()).toBe(false)
  })
  it('lets the child popover handle Escape before the account menu', async () => {
    const view = await openMenu()
    const nested = view.get('.account-menu button')
    nested.element.setAttribute('aria-expanded', 'true')
    await nested.trigger('keydown', { key: 'Escape' })
    expect(view.find('.account-menu').exists()).toBe(true)
    nested.element.setAttribute('aria-expanded', 'false')
    await nested.trigger('keydown', { key: 'Escape' })
    expect(view.find('.account-menu').exists()).toBe(false)
  })
  it('shows the build version to administrators only', async () => {
    expect((await openMenu()).find('.version').exists()).toBe(false)
    wrapper.unmount()
    auth.isAdmin = true
    expect((await openMenu()).find('.version').exists()).toBe(true)
  })
  it('uses Hong Kong balance terms', async () => {
    locale.value = 'zh-Hant-HK'
    const text = (await openMenu()).get('.account-balance').text()
    expect(text).toContain('可用餘額')
    expect(text).toContain('凍結金額 $5.00')
  })
})
