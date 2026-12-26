import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoginAgreementPrompt from '@/components/auth/LoginAgreementPrompt.vue'
import LoginView from '@/views/auth/LoginView.vue'

const { getPublicSettingsMock, pushMock, loginMock, login2FA, loginQuery } = vi.hoisted(() => ({
  getPublicSettingsMock: vi.fn(),
  pushMock: vi.fn(),
  loginMock: vi.fn(),
  login2FA: vi.fn(),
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
  useRoute: () => ({ query: loginQuery }),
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
    login2FA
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
  isTotp2FARequired: (response: { requires_2fa?: boolean }) => response.requires_2fa === true,
  isWeChatWebOAuthEnabled: vi.fn(() => false),
  startOAuthLogin: vi.fn()
}))

function mountLogin() {
  return mount(LoginView, {
    global: {
      stubs: {
        AuthLayout: { template: '<div><slot /><slot name="footer" /></div>' },
        DingTalkOAuthSection: true,
        Icon: true,
        LinuxDoOAuthSection: true,
        LoginAgreementPrompt: true,
        RouterLink: { template: '<a><slot /></a>' },
        TotpLoginModal: {
          props: ['tempToken', 'userEmailMasked'],
          template: `<button data-testid="verify-otp" @click="$emit('verify', '123456')">{{ userEmailMasked }}</button>`,
          methods: { setVerifying: vi.fn(), setError: vi.fn() }
        },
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
    localStorage.clear()
    getPublicSettingsMock.mockReset()
    pushMock.mockReset()
    login2FA.mockReset()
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

  it('keeps sign-up, recovery and third-party methods out of backend mode', async () => {
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings, backend_mode_enabled: true, github_oauth_enabled: true, password_reset_enabled: true
    })
    const wrapper = mountLogin()
    await flushPromises()
    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.find('.provider-grid').exists()).toBe(false)
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('guards direct and folded providers with the current agreement revision', async () => {
    localStorage.setItem('sub2api_login_agreement_consent', JSON.stringify({ revision: 'old' }))
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings, github_oauth_enabled: true, google_oauth_enabled: true, oidc_oauth_enabled: true,
      login_agreement_enabled: true, login_agreement_revision: 'new',
      login_agreement_documents: [{ id: 'terms', title: 'Terms' }]
    })
    const wrapper = mountLogin()
    await flushPromises()
    expect(wrapper.get<HTMLDetailsElement>('details').element.open).toBe(false)
    const prompt = wrapper.getComponent(LoginAgreementPrompt)
    expect(prompt.props('visible')).toBe(true)
    const methods = ['#email', 'button[type="submit"]', '.provider-grid button', 'details .provider-grid button']
    for (const selector of methods) expect(wrapper.get(selector).attributes('disabled')).toBeDefined()
    prompt.vm.$emit('accept')
    await flushPromises()
    expect(prompt.props('visible')).toBe(false)
    expect(JSON.parse(localStorage.getItem('sub2api_login_agreement_consent')!).revision).toBe('new')
    for (const selector of methods) expect(wrapper.get(selector).attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('waits for the second factor before returning to the intended page', async () => {
    loginQuery.redirect = '/keys?create=1'
    loginMock.mockResolvedValueOnce({ requires_2fa: true, temp_token: 'step-two', user_email_masked: 'u***@example.org' })
    const wrapper = mountLogin()
    await flushPromises()
    await wrapper.get('#email').setValue('user@example.org')
    await wrapper.get('#password').setValue('synthetic-password')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(pushMock).not.toHaveBeenCalled()
    const otp = wrapper.get('[data-testid="verify-otp"]')
    expect(otp.text()).toBe('u***@example.org')
    await otp.trigger('click')
    await flushPromises()
    expect(login2FA).toHaveBeenCalledWith('step-two', '123456')
    expect(pushMock).toHaveBeenCalledWith(loginQuery.redirect)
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
