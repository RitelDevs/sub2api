import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import MatureProvidersPanel from '../MatureProvidersPanel.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1 } }) }))
vi.mock('@/api/admin/matureProviders', () => ({
  listProviders: async () => ({ items: [{ id: 1, name: 'Demo', metrics: {} }], total: 1 })
}))

enableAutoUnmount(afterEach)

it('applies the shared lift to both provider dialogs while keeping the list flat', async () => {
  const wrapper = mount(MatureProvidersPanel, {
    attachTo: document.body,
    props: { passive: true },
    global: { stubs: { RouterLink: true, NewFeatureBadge: true, Teleport: true } }
  })
  await flushPromises()
  const lift = '[box-shadow:var(--ritel-lift)]'
  expect(wrapper.get('article').classes()).not.toContain(lift)
  await wrapper.get('[data-testid="provider-1-edit"]').trigger('click')
  expect(wrapper.find('[aria-modal="true"] .modal-content').exists()).toBe(true)
  await wrapper.get('[role="dialog"]').trigger('keydown', { key: 'Escape' })
  expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  await wrapper.findAll('article button').find(button => button.text() === 'matureProviders.remove')!.trigger('click')
  expect(wrapper.find('[aria-modal="true"] .modal-content').exists()).toBe(true)
})
