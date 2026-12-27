import { createPinia } from 'pinia'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UserBalanceModal from '../UserBalanceModal.vue'
import type { AdminUser } from '@/types'
const mocks = vi.hoisted(() => ({ updateBalance: vi.fn(), showError: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { users: mocks } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => mocks }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 9 } }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => vi.restoreAllMocks())
const mountModal = (user: AdminUser, operation: 'add' | 'subtract' = 'add') => mount(UserBalanceModal, {
  props: { show: true, operation, user },
  global: { plugins: [createPinia()], stubs: { BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' }, RouterLink: true } }
})

describe('refund rebate reversal', () => {
  const user = { id: 1, email: 'a@example.com', balance: 5 } as AdminUser
  const toggle = '[role="switch"][name="reverse_affiliate_rebate"]'

  it.each([true, false])('submits the refund with reversal set to %s', async reverse => {
    mocks.updateBalance.mockResolvedValueOnce(user)
    const wrapper = mountModal(user, 'subtract')
    expect(wrapper.get(toggle).attributes('aria-checked')).toBe('true')
    if (!reverse) await wrapper.get(toggle).trigger('click')
    await wrapper.get('input[type="number"]').setValue('2')
    await wrapper.get('textarea').setValue('correction')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.updateBalance).toHaveBeenCalledWith(1, 2, 'subtract', 'correction', reverse)
  })

  it('retains the choice on failure, resets it on reopen and remembers notice dismissal', async () => {
    mocks.updateBalance.mockRejectedValueOnce(new Error('offline'))
    const wrapper = mountModal(user, 'subtract')
    await wrapper.get('[data-testid="new-feature-badge"]').trigger('click')
    await wrapper.get(toggle).trigger('click')
    await wrapper.get('input[type="number"]').setValue('1')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get(toggle).attributes('aria-checked')).toBe('false')
    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true })
    expect(wrapper.get(toggle).attributes('aria-checked')).toBe('true')
    wrapper.unmount()
    expect(mountModal(user, 'subtract').find('[data-testid="new-feature-badge"]').exists()).toBe(false)
  })
})

describe('balance operation error feedback', () => {
  it('emits the server balance and prevents duplicate submissions while a deposit is pending', async () => {
    const committed = { id: 1, email: 'a@example.com', balance: 5.75 } as AdminUser
    let finish!: (user: AdminUser) => void
    mocks.updateBalance.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const w = mountModal({ ...committed, balance: 5 })
    expect(w.find('[name="reverse_affiliate_rebate"]').exists()).toBe(false)
    await w.get('input[type="number"]').setValue('1')
    await w.get('form').trigger('submit')
    await w.get('form').trigger('submit')
    expect(mocks.updateBalance).toHaveBeenCalledOnce()
    expect(mocks.updateBalance).toHaveBeenCalledWith(1, 1, 'add', '')
    finish(committed)
    await flushPromises()
    expect(w.emitted('success')).toEqual([[committed]])
    expect(w.emitted('close')).toHaveLength(1)
  })
  it.each([
    [{ message: 'User balance changed; retry' }, 'User balance changed; retry'],
    [{ response: { data: { detail: 'Legacy detail' } } }, 'Legacy detail'],
    [{}, 'common.error'],
  ])('shows the available API error and keeps the dialog open', async (error, message) => {
    mocks.updateBalance.mockRejectedValueOnce(error)
    const w = mountModal({ id: 1, email: 'a@example.com', balance: 5 } as AdminUser)
    await w.get('input[type="number"]').setValue('1')
    await w.get('form').trigger('submit'); await flushPromises()
    expect(mocks.showError).toHaveBeenCalledWith(message)
    expect(w.emitted('success')).toBeUndefined(); expect(w.emitted('close')).toBeUndefined()
    expect(w.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })
})
