import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import SetupWizardView from '../SetupWizardView.vue'

const api = vi.hoisted(() => ({ testDatabase: vi.fn(), testRedis: vi.fn(), install: vi.fn() }))
vi.mock('@/api/setup', () => api)
vi.mock('@/api/client', () => ({ buildGatewayUrl: (path: string) => path }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/components/layout/PublicHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/components/common/Select.vue', () => ({ default: { props: ['options'], template: '<select />' } }))

describe('SetupWizardView', () => {
  it('retests changed connections and rejects an invalid administrator email', async () => {
    let finish!: () => void
    api.testDatabase.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
    const wrapper = mount(SetupWizardView, { global: { stubs: { Icon: true, Toggle: true } } })
    const submit = async () => {
      await wrapper.get('form').trigger('submit')
      await flushPromises()
    }
    await wrapper.get('#setup-token').setValue('fixture')
    await submit()
    await wrapper.get('#setup-db-host').setValue('database.local')
    finish()
    await flushPromises()
    expect(wrapper.find('#setup-redis-host').exists()).toBe(false)
    await submit()
    expect(api.testDatabase).toHaveBeenCalledTimes(2)
    expect(api.testDatabase).toHaveBeenLastCalledWith(expect.objectContaining({ host: 'database.local' }), 'fixture')
    await submit()
    await wrapper.get('#setup-admin-email').setValue('wrong')
    await wrapper.get('#setup-admin-password').setValue('password-fixture')
    await wrapper.get('#setup-admin-confirm').setValue('password-fixture')
    await submit()
    expect(wrapper.get('[role="alert"]').text()).toBe('auth.invalidEmail')
    await wrapper.get('#setup-admin-email').setValue('test@example.test')
    await submit()
    expect(wrapper.get('dl').text()).toContain('test@example.test')
    expect(wrapper.get('dl').text()).not.toContain('password-fixture')
    expect(api.install).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
