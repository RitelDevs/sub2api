import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { i18n, loadLocaleScopes } from '@/i18n'
import { resolveRouteLocaleScopes } from '@/i18n/scopes'
import SuppliersView from '../SuppliersView.vue'

const { get, post, put } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({
  isAuthenticated: true, isAdmin: true, sessionIdentity: 'test', user: { id: 1, role: 'admin', status: 'active' },
}) }))
vi.mock('@/api/client', () => ({ default: { get, post, put } }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><h1>Suppliers</h1><slot name="actions" /><slot /></main>' } }))

enableAutoUnmount(afterEach)
beforeEach(async () => {
  get.mockReset().mockResolvedValue({ data: { items: [{ id: 1, name: 'Supplier A', status: 'active' }] } })
  post.mockReset()
  put.mockReset()
  await loadLocaleScopes(resolveRouteLocaleScopes('/admin/suppliers', true, true), 'en')
  i18n.global.locale.value = 'en'
})
async function open() {
  const view = mount(SuppliersView, { global: { plugins: [createPinia(), i18n] } })
  await flushPromises()
  return view
}

describe('SuppliersView', () => {
  it('uses one layout heading and switches from the list to the review queue', async () => {
    const view = await open()
    expect(view.findAll('h1')).toHaveLength(1)
    expect(view.findAll('main')).toHaveLength(1)
    expect(view.text()).toContain('Supplier A')
    expect(view.text()).toContain('Review queue')
    expect(view.text()).not.toContain('supplierPortal.')
    get.mockResolvedValueOnce({ data: { items: [{ id: 8, name: 'Account B', supplier_name: 'Supplier A', declared_rate: 2 }] } })
    await view.get('#suppliers-tab-review').trigger('click')
    await flushPromises()
    expect(get).toHaveBeenLastCalledWith('/admin/supplier-accounts/pending', expect.anything())
    expect(view.text()).toContain('Account B')
    await view.get('input[type="number"]').setValue('0')
    await view.get('form:not(.filter-bar)').trigger('submit')
    expect(post).toHaveBeenCalledWith('/admin/supplier-accounts/8/review', { action: 'approve', rate: 0 })
  })

  it('retries login creation without duplicating a supplier after a partial success', async () => {
    post.mockResolvedValueOnce({ data: { id: 5 } }).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({})
    const view = await open()
    await view.get('button[aria-expanded]').trigger('click')
    await view.get('input[maxlength="255"]').setValue('New Supplier')
    await view.get('input[type="email"]').setValue('demo@example.test')
    await view.get('input[type="password"]').setValue('sample-login')
    const form = view.get('form:not(.filter-bar)')
    await form.trigger('submit')
    await flushPromises()
    expect(view.get('[role="alert"]').exists()).toBe(true)
    expect(form.text()).toContain('Create login')
    await form.trigger('submit')
    await flushPromises()
    expect(post.mock.calls.map(([path]) => path)).toEqual(['/admin/suppliers', '/admin/suppliers/5/login', '/admin/suppliers/5/login'])
    expect(view.find('input[type="password"]').exists()).toBe(false)
  })

  it('preserves the other group flag and rolls back a failed save', async () => {
    const view = await open()
    get.mockResolvedValueOnce({ data: { items: [{ id: 3, name: 'Group', supply_coding_annotation: true, supply_distillation: false }] } })
    put.mockRejectedValueOnce(new Error('offline'))
    await view.get('#suppliers-tab-groups').trigger('click')
    await flushPromises()
    const box = view.get('input[type="checkbox"]')
    await box.setValue(true)
    await flushPromises()
    expect(put).toHaveBeenCalledWith('/admin/supplier-groups/3', { supply_coding_annotation: true, supply_distillation: true })
    expect((box.element as HTMLInputElement).checked).toBe(false)
    expect(view.find('[role="alert"]').exists()).toBe(true)
  })
})
