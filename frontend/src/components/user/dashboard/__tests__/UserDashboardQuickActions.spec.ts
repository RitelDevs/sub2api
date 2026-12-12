import { afterEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import type { ApiKey, Group } from '@/types'
import UserDashboardQuickActions from '../UserDashboardQuickActions.vue'

const create = vi.hoisted(() => vi.fn())
vi.mock('@/api/keys', () => ({ keysAPI: { create } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1 } }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: {} }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'en' }, t: (key: string) => key }) }))
vi.mock('@/components/keys/UseKeyModal.vue', () => ({ default: { template: '<div data-test="configuration" />' } }))
enableAutoUnmount(afterEach)

it('updates the key list after dismissal without reopening configuration or creating twice', async () => {
  const group = { id: 12, name: 'OpenAI', status: 'active', platform: 'openai' } as Group
  const key = { id: 8, name: 'New key', status: 'active', group } as ApiKey
  let finish!: (key: ApiKey) => void
  create.mockReturnValueOnce(new Promise<ApiKey>(resolve => { finish = resolve }))
  const wrapper = mount(UserDashboardQuickActions, {
    props: { prism: true, recentKeys: [], groups: [group], loading: false, error: false, groupsLoading: false, groupsError: false },
    global: { stubs: { RouterLink: true, Icon: true } },
  })
  await wrapper.get('.connect-launch').trigger('click')
  await wrapper.get('.connect-action').trigger('click')
  await wrapper.get('.close-connect').trigger('click')
  await wrapper.get('.connect-launch').trigger('click')
  expect(wrapper.get('.connect-action').attributes('disabled')).toBeDefined()
  finish(key)
  await flushPromises()
  expect(wrapper.emitted('created')).toEqual([[key]])
  expect(wrapper.find('[data-test="configuration"]').exists()).toBe(false)
  await wrapper.setProps({ recentKeys: [key] })
  await wrapper.get('.connect-action').trigger('click')
  expect(wrapper.find('[data-test="configuration"]').exists()).toBe(true)
  expect(create).toHaveBeenCalledOnce()
})
