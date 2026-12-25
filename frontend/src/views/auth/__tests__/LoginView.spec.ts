import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoginView from '@/views/auth/LoginView.vue'

const { getPublicSettingsMock, pushMock, loginMock, loginQuery } = vi.hoisted(() => ({
  getPublicSettingsMock: vi.fn(),
  pushMock: vi.fn(),
  loginMock: vi.fn(),
  loginQuery: {} as Record<string, string>
}))

const publicSettings = {
  registration_enabled: true,
  turnstile_enabled: false,
  turnstile_site_key: '',
  tencent_captcha_enabled: false,
  tencent_captcha_app_id: '',
  aliyun_captcha_enabled: false,
  aliyun_captcha_scene_id: '',
  aliyun_captcha_prefix: '',
  linuxdo_oauth_enabled: false,
  dingtalk_oauth_enabled: false,
  wechat_oauth_enabled: false,
  backend_mode_enabled: false,
  oidc_oauth_enabled: false,
  oidc_oauth_provider_name: 'OIDC',
  github_oauth_enabled: false,
  google_oauth_enabled: false,
  password_reset_enabled: false,
  passkey_enabled: false,
  login_agreement_enabled: false,
  login_agreement_documents: []
}

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: pushMock,
    currentRoute: { value: { query: loginQuery } }
  })
}))

vi.mock('vue-i18n', () => ({
  createI18n: () => ({
    global: {
      t: (key: string) => key
    }
  }),
  useI18n: () => ({
    t: (key: string) => key
  })
}))

vi.mock('@/stores', () => ({
  useAuthStore: () => ({
    login: loginMock,
    loginWithPasskey: vi.fn(),
    login2FA: vi.fn()
  }),
  useAppStore: () => ({
    showError: vi.fn(),
    hideToast: vi.fn(),
    showSuccess: vi.fn(),
    showWarning: vi.fn()
  })
}))

vi.mock('@/api/auth', () => ({
  buildOAuthLoginStartURL: vi.fn(),
  getPublicSettings: (...args: unknown[]) => getPublicSettingsMock(...args),
  isTotp2FARequired: vi.fn(() => false),
  isWeChatWebOAuthEnabled: vi.fn(() => false),
  startOAuthLogin: vi.fn()
}))

function mountLogin() {
  return mount(LoginView, {
    global: {
      stubs: {
        AuthLayout: { template: '<div><slot /><slot name="footer" /></div>' },
        DingTalkOAuthSection: true,
        EmailOAuthButtons: true,
        Icon: true,
        LinuxDoOAuthSection: true,
        LoginAgreementPrompt: true,
        OidcOAuthSection: true,
        RouterLink: { template: '<a><slot /></a>' },
        TotpLoginModal: true,
        TurnstileWidget: {
          template: `<button type="button" data-testid="challenge" @click="$emit('verify', 'proof')" />`,
          methods: { reset: vi.fn(), reportFailure: vi.fn() }
        },
        WechatOAuthSection: true,
        transition: false
      }
    }
  })
}

describe('LoginView', () => {
  beforeEach(() => {
    getPublicSettingsMock.mockReset()
    pushMock.mockReset()
    loginMock.mockReset()
    loginMock.mockResolvedValue({})
    for (const key of Object.keys(loginQuery)) delete loginQuery[key]
    getPublicSettingsMock.mockResolvedValue(publicSettings)
  })

  it('prevents sign-in until the settings request succeeds on retry', async () => {
    getPublicSettingsMock.mockRejectedValueOnce(new Error('offline'))
    const wrapper = mountLogin()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('auth.settingsLoadFailed')
    expect(wrapper.find('form').exists()).toBe(false)
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.get('#email').attributes('disabled')).toBeUndefined()
    expect(getPublicSettingsMock).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it.each([true, false])('shows the registration entry only while registration is enabled (%s)', async (enabled) => {
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, registration_enabled: enabled })

    const wrapper = mountLogin()
    await flushPromises()

    expect(wrapper.text().includes('auth.signUp')).toBe(enabled)
  })

  it.each(['', 'proof'])('lets the server decide password login with Turnstile token "%s"', async token => {
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, turnstile_enabled: true, turnstile_site_key: 'site-key' })
    const wrapper = mountLogin()
    await flushPromises()
    await wrapper.get('#email').setValue('user@example.org')
    await wrapper.get('#password').setValue('synthetic-password')
    if (token) await wrapper.get('[data-testid="challenge"]').trigger('click')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(loginMock).toHaveBeenCalledWith(expect.objectContaining({ turnstile_token: token }))
    expect(pushMock).toHaveBeenCalledWith('/dashboard')
    wrapper.unmount()
  })

  it('submits normal login and returns the exact encoded error filters', async () => {
    const target = '/admin/usage?' + new URLSearchParams({ tab: 'errors', start_date: '2026-12-04T09:32:00Z', end_date: '2026-12-04T09:37:00Z', account_id: '42', model: 'model/a + 漢', error_code: 'rate_limit_exceeded', reason_key: 'b'.repeat(32), report_key: 'a'.repeat(32) }).toString()
    loginQuery.redirect = target
    const wrapper = mountLogin()
    await flushPromises()
    await wrapper.get('#email').setValue('admin@example.invalid')
    await wrapper.get('#password').setValue('synthetic-password')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(loginMock).toHaveBeenCalled()
    expect(pushMock).toHaveBeenLastCalledWith(target)
    wrapper.unmount()
  })
})
