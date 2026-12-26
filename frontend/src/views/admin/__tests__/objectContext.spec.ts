import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { objectQueryId } from '../objectContext'
import ConsoleObjectLinks from '@/components/admin/ConsoleObjectLinks.vue'
const flags = reactive({ public: { payment_enabled: true, subscription_enabled: true }, admin: { paymentEnabled: true }, pilot: { value: false } })
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: flags.public }) }))
vi.mock('@/stores/adminSettings', () => ({ useAdminSettingsStore: () => flags.admin }))
vi.mock('@/composables/useMerchantTestPaymentAccess', () => ({ useMerchantTestPaymentAccess: () => ({ merchantTestPaymentAccess: flags.pilot }) }))
const auth = reactive({ isAdmin: true, isSimpleMode: false })
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

function routerFixture() {
  return createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }] })
}

describe('exact object context', () => {
  beforeEach(() => {
    auth.isAdmin = true
    auth.isSimpleMode = false
    flags.public.payment_enabled = true
    flags.public.subscription_enabled = true
    flags.admin.paymentEnabled = true
    flags.pilot.value = false
  })

  it.each(['0','-1','1.5','12extra','Infinity','9007199254740993',''])('rejects invalid identifiers %s', value => {
    expect(objectQueryId(value)).toBeUndefined()
  })
  it('takes one safe positive identifier without broad numeric coercion', () => {
    expect(objectQueryId('42')).toBe(42)
    expect(objectQueryId(['84','99'])).toBe(84)
  })
  it('preserves unrelated query and hash when removing account scope', async () => {
    const router = routerFixture()
    await router.push('/admin/usage?account_id=42&start_date=2026-10-01#errors')
    const wrapper = mount(ConsoleObjectLinks, { props: { kind: 'account', id: 42, context: true, proxyId: 84 }, global: { plugins: [router] } })
    expect(wrapper.findAll('a').map(link => [link.attributes('href'), link.text()])).toEqual([
      ['/admin/account-quality?account_id=42', 'qualityOps.title'],
      ['/admin/priority-scheduling?account_id=42', 'priorityScheduling.title'],
      ['/admin/account-ops?account_id=42', 'accountOps.title'],
      ['/admin/proxies?proxy_id=84', 'nav.proxies'],
    ])
    await wrapper.get('button').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ start_date: '2026-10-01' })
    expect(router.currentRoute.value.hash).toBe('#errors')
    wrapper.unmount()
  })
  it('uses the user-specific order label and excludes the current page after navigation', async () => {
    const router = routerFixture()
    await router.push('/admin/users')
    const wrapper = mount(ConsoleObjectLinks, { props: { kind: 'user', id: 42, proxyId: 84 }, global: { plugins: [router] } })
    expect(wrapper.findAll('a').map(link => [link.attributes('href'), link.text()])).toEqual([
      ['/admin/usage?user_id=42', 'nav.usage'],
      ['/admin/subscriptions?user_id=42', 'nav.subscriptions'],
      ['/admin/orders?user_id=42', 'payment.admin.orders'],
    ])
    await wrapper.get('a[href="/admin/orders?user_id=42"]').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('navigate')).toHaveLength(1)
    expect(router.currentRoute.value.fullPath).toBe('/admin/orders?user_id=42')
    expect(wrapper.findAll('a').map(link => link.text())).toEqual(['nav.usage', 'nav.subscriptions'])
    wrapper.unmount()
  })
  it('updates link and clear targets together when the object kind changes', async () => {
    const router = routerFixture()
    await router.push('/admin/usage?account_id=42&user_id=7#details')
    const wrapper = mount(ConsoleObjectLinks, { props: { kind: 'account', id: 42, context: true, proxyId: 84 }, global: { plugins: [router] } })
    expect(wrapper.get('nav').attributes('aria-label')).toBe('priorityScheduling.account #42')
    await wrapper.setProps({ kind: 'user', id: 7 })
    expect(wrapper.get('nav').attributes('aria-label')).toBe('admin.users.columns.user #7')
    expect(wrapper.get('span').text()).toBe('admin.users.columns.user #7')
    expect(wrapper.findAll('a').map(link => link.attributes('href'))).toEqual([
      '/admin/subscriptions?user_id=7', '/admin/orders?user_id=7',
    ])
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/admin/usage?account_id=42#details')
    wrapper.unmount()
  })
  it('honors global subscription/payment closure even with stale admin cache and allows authorized merchant pilot', async () => {
    const router = routerFixture()
    await router.push('/admin/users')
    flags.public.payment_enabled = false; flags.public.subscription_enabled = false
    const wrapper = mount(ConsoleObjectLinks, { props: { kind: 'user', id: 42 }, global: { plugins: [router] } })
    expect(wrapper.findAll('a').map(link => link.attributes('href'))).toEqual(['/admin/usage?user_id=42'])
    flags.pilot.value = true
    await nextTick()
    expect(wrapper.find('a[href="/admin/orders?user_id=42"]').exists()).toBe(true)
    flags.pilot.value = false
    flags.public.payment_enabled = true
    flags.admin.paymentEnabled = false
    await nextTick()
    expect(wrapper.find('a[href="/admin/orders?user_id=42"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('hides unavailable subscription and privileged destinations', async () => {
    const router = routerFixture()
    await router.push('/admin/users')
    auth.isSimpleMode = true
    const wrapper = mount(ConsoleObjectLinks, { props: { kind: 'user', id: 42 }, global: { plugins: [router] } })
    expect(wrapper.findAll('a').map(link => link.attributes('href'))).toEqual(['/admin/usage?user_id=42','/admin/orders?user_id=42'])
    wrapper.unmount(); auth.isAdmin = false
    const observer = mount(ConsoleObjectLinks, { props: { kind: 'account', id: 42, proxyId: 84 }, global: { plugins: [router] } })
    expect(observer.findAll('a')).toHaveLength(0)
    observer.unmount()
  })
})
