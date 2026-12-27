import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import ResetPasswordView from '../ResetPasswordView.vue'

const { resetPassword, showError } = vi.hoisted(() => ({ resetPassword: vi.fn(), showError: vi.fn() }))
const query = reactive<Record<string, string>>({})
vi.mock('vue-router', () => ({ useRoute: () => ({ query }) }))
vi.mock('vue-i18n', async importOriginal => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/api/auth', () => ({ resetPassword }))
vi.mock('@/stores', () => ({ useAppStore: () => ({ showError, hideToast: vi.fn() }) }))

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.resetAllMocks()
  query.email = 'demo@example.test'
  query.token = 'first-link'
})

function openLink() {
  return mount(ResetPasswordView, {
    global: { stubs: { AuthLayout: { template: '<main><slot /></main>' }, RouterLink: RouterLinkStub, Icon: true } }
  })
}

async function submit(wrapper: ReturnType<typeof openLink>, confirmation = 'new-password') {
  await wrapper.get('#password').setValue('new-password')
  await wrapper.get('#confirmPassword').setValue(confirmation)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

describe('ResetPasswordView', () => {
  it.each(['missing', 'expired'])('offers a fresh link for a %s token without a duplicate toast', async state => {
    if (state === 'missing') delete query.token
    else resetPassword.mockRejectedValueOnce({ reason: 'INVALID_RESET_TOKEN', code: 400 })
    const wrapper = openLink()
    if (state === 'expired') await submit(wrapper)
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.get('[role="alert"]').text()).toContain('authEntry.invalidLink')
    expect(wrapper.getComponent(RouterLinkStub).props('to')).toBe('/forgot-password')
    expect(showError).not.toHaveBeenCalled()
  })

  it('checks confirmation, retains input after a transient failure and sends only the new password', async () => {
    const wrapper = openLink()
    await submit(wrapper, 'other-password')
    expect(wrapper.get('#confirmPassword').attributes('aria-describedby')).toBe('confirmPassword-error')
    expect(resetPassword).not.toHaveBeenCalled()
    resetPassword.mockRejectedValueOnce(new Error('offline'))
    await submit(wrapper)
    expect(showError).toHaveBeenLastCalledWith('offline')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(resetPassword).toHaveBeenCalledTimes(2)
    expect(resetPassword).toHaveBeenLastCalledWith({ ...query, new_password: 'new-password' })
    expect(wrapper.get('[role="status"]').text()).toContain('auth.passwordResetSuccess')
    expect(wrapper.getComponent(RouterLinkStub).props('to')).toBe('/login')
  })

  it('discards a stale response and clears both passwords when a different reset link opens', async () => {
    let finish!: () => void
    resetPassword.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
    const wrapper = openLink()
    await submit(wrapper)
    query.token = 'second-link'
    finish()
    await flushPromises()
    for (const field of ['#password', '#confirmPassword']) {
      expect(wrapper.get<HTMLInputElement>(field).element.value).toBe('')
    }
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })
})
