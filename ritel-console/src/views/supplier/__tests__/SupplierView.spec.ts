import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { i18n, loadLocaleScopes } from '@/i18n'
import { resolveRouteLocaleScopes } from '@/i18n/scopes'
import SupplierView from '../SupplierView.vue'

const { get, post, put } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('@/api/client', () => ({ default: { get, post, put } }))
vi.mock('@/stores', () => ({
  useAuthStore: () => ({ user: { id: 5, role: 'user', supplier_id: 7 }, isAuthenticated: true }),
  useAppStore: () => ({ mobileOpen: false, setMobileOpen: vi.fn() }),
  useSupportTicketStore: () => ({}), useAdminSettingsStore: () => ({}),
}))
vi.mock('@/composables/useBatchImageAccess', () => ({ useBatchImageAccess: () => ({}) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({}) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 5, supplier_id: 7 } }) }))

const received = (items: unknown[]) => ({ data: { items } })
const report = (name: string) => received([{ account_name: name, day: '2026-12-26', requests: 1, accrued_amount: 2 }])
enableAutoUnmount(afterEach)
beforeEach(() => {
  post.mockReset().mockResolvedValue({})
  put.mockReset().mockResolvedValue({})
  get.mockReset().mockImplementation(async (path: string) => {
    if (path === '/supplier/overview') return { data: { profile: { name: 'Supplier A', today: { requests: 5, accrued_amount: 3 }, counts: { pending: 1 } }, items: [] } }
    if (path === '/supplier/rate-changes') return received([{ account_name: 'Rate A', old_rate: 1, new_rate: 1.5 }])
    if (path === '/supplier/billing') return report('Billing A')
    return received([])
  })
})
async function open(path: string, locale: 'zh' | 'zh-Hant-HK' | 'en' = 'en') {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/supplier/:section?', name: 'SupplierPortal', component: SupplierView, meta: { titleKey: 'supplierPortal.title' } },
  ] })
  await router.push(path)
  await loadLocaleScopes(resolveRouteLocaleScopes(path, true, false), locale)
  i18n.global.locale.value = locale
  const view = mount(SupplierView, { global: { plugins: [createPinia(), router, i18n] } })
  await flushPromises()
  return { view, router }
}

describe('Supplier portal', () => {
  it.each(['en', 'zh', 'zh-Hant-HK'] as const)('loads the overview and rate history on first visit in %s', async locale => {
    const { view } = await open('/supplier', locale)
    expect(view.findAll('main')).toHaveLength(1)
    expect(view.findAll('h1')).toHaveLength(1)
    expect(view.text()).toContain('Supplier A')
    expect(view.text()).toContain('Rate A')
    expect(view.text()).not.toMatch(/supplierPortal\.|common\./)
    expect(get.mock.calls.map(([path]) => path)).toEqual(['/supplier/overview', '/supplier/rate-changes'])
  })

  it('navigates to accounts, keeps failed input and clears the write-only key after success', async () => {
    const { view, router } = await open('/supplier')
    await view.get('.rail a[href="/supplier/accounts"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/supplier/accounts')
    expect(view.text()).toContain('Submit account')
    await view.get('.filter-bar .btn-primary').trigger('click')
    const key = view.get('input[type="password"]')
    await key.setValue('sample-key')
    await view.get('input[maxlength="100"]').setValue('Demo')
    await view.get('input[type="number"]').setValue('0')
    post.mockRejectedValueOnce(new Error('offline'))
    await view.get('form:not(.filter-bar)').trigger('submit')
    await flushPromises()
    expect(view.find('[role="alert"]').exists()).toBe(true)
    expect((key.element as HTMLInputElement).value).toBe('sample-key')
    await view.get('form:not(.filter-bar)').trigger('submit')
    await flushPromises()
    expect(post).toHaveBeenLastCalledWith('/supplier/accounts', expect.objectContaining({
      name: 'Demo', credentials: { api_key: 'sample-key', base_url: '' }, declared_rate: 0,
    }))
    await view.get('.filter-bar .btn-primary').trigger('click')
    expect((view.get('input[type="password"]').element as HTMLInputElement).value).toBe('')
  })

  it('loads each history destination once and discards a late response from usage', async () => {
    let finish!: (value: ReturnType<typeof report>) => void
    get.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const { view, router } = await open('/supplier/usage')
    await router.push('/supplier/billing')
    await flushPromises()
    finish(report('Old usage'))
    await flushPromises()
    expect(view.text()).toContain('Billing A')
    expect(view.text()).not.toContain('Old usage')
    router.back()
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/supplier/usage'))
    expect(get.mock.calls.map(([path]) => path)).toEqual(['/supplier/usage', '/supplier/billing', '/supplier/usage'])
    expect(view.text()).not.toContain('Billing A')
  })

  it('retries the submitted range without applying a new draft', async () => {
    get.mockRejectedValueOnce(new Error('offline'))
    const { view } = await open('/supplier/billing')
    const original = get.mock.calls[0][1].params
    await view.get('input[type="date"]').setValue('2026-01-01')
    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(get.mock.calls[1][1].params).toEqual(original)
    expect(view.text()).toContain('Billing A')
    await view.get('.filter-bar').trigger('submit')
    expect(get.mock.calls[2][1].params.from).toBe('2026-01-01')
  })
})
