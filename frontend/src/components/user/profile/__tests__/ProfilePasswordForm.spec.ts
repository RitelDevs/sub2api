import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ProfilePasswordForm from '@/components/user/profile/ProfilePasswordForm.vue'

const { changePasswordMock, showSuccessMock, showErrorMock } = vi.hoisted(() => ({
  changePasswordMock: vi.fn(),
  showSuccessMock: vi.fn(),
  showErrorMock: vi.fn()
}))

vi.mock('@/api', () => ({
  userAPI: {
    changePassword: changePasswordMock
  }
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showSuccess: showSuccessMock,
    showError: showErrorMock
  })
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key })
}))

describe('ProfilePasswordForm', () => {
  it('shows validation failures as toast messages', async () => {
    const wrapper = mount(ProfilePasswordForm)

    await wrapper.get('#old_password').setValue('old-password')
    await wrapper.get('#new_password').setValue('new-password')
    await wrapper.get('#confirm_password').setValue('different-password')
    await wrapper.get('form').trigger('submit.prevent')

    expect(changePasswordMock).not.toHaveBeenCalled()
    expect(showErrorMock).toHaveBeenCalledWith('profile.passwordsNotMatch')
  })

  it('locks a pending change, preserves the failed draft and clears it on success', async () => {
    let reject!: (error: Error) => void
    changePasswordMock.mockReset().mockImplementationOnce(() => new Promise((_, fail) => { reject = fail })).mockResolvedValueOnce({})
    const wrapper = mount(ProfilePasswordForm)
    await wrapper.get('#old_password').setValue('current-password')
    await wrapper.get('#new_password').setValue('next-password')
    await wrapper.get('#confirm_password').setValue('next-password')
    await wrapper.get('form').trigger('submit')
    await wrapper.get('form').trigger('submit')
    expect(changePasswordMock).toHaveBeenCalledOnce()
    expect(wrapper.get('#old_password').attributes('disabled')).toBeDefined()
    reject(new Error('offline'))
    await flushPromises()
    expect(wrapper.get<HTMLInputElement>('#new_password').element.value).toBe('next-password')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(changePasswordMock).toHaveBeenLastCalledWith('current-password', 'next-password')
    expect(wrapper.emitted('success')).toHaveLength(1)
    expect(wrapper.get<HTMLInputElement>('#new_password').element.value).toBe('')
  })

  it.each([
    [{ status: 400, code: 'PASSWORD_INCORRECT', message: 'current password is incorrect' }, 'current password is incorrect'],
    [{ response: { data: { detail: 'backend failure' } } }, 'backend failure'],
    [{}, 'profile.passwordChangeFailed'],
  ])('shows API failure %j as a toast', async (error, expectedMessage) => {
    changePasswordMock.mockRejectedValue(error)

    const wrapper = mount(ProfilePasswordForm)

    await wrapper.get('#old_password').setValue('old-password')
    await wrapper.get('#new_password').setValue('new-password')
    await wrapper.get('#confirm_password').setValue('new-password')
    await wrapper.get('form').trigger('submit.prevent')

    expect(changePasswordMock).toHaveBeenCalledWith('old-password', 'new-password')
    expect(showErrorMock).toHaveBeenLastCalledWith(expectedMessage)
  })
})
