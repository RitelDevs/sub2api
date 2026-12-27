import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import EmailVerifyView from '@/views/auth/EmailVerifyView.vue'
import { loadAffiliateReferralCode, storeAffiliateReferralCode } from '@/utils/oauthAffiliate'

const {
  pushMock,
  showSuccessMock,
  showErrorMock,
  registerMock,
  setTokenMock,
  setPendingAuthSessionMock,
  clearPendingAuthSessionMock,
  getPublicSettingsMock,
  sendVerifyCodeMock,
  sendPendingOAuthVerifyCodeMock,
  persistOAuthTokenContextMock,
  apiClientPostMock,
  authStoreState,
  createTurnstileResetMock,
  verifyActionMock,
  reportFailureMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  showSuccessMock: vi.fn(),
  showErrorMock: vi.fn(),
  registerMock: vi.fn(),
  setTokenMock: vi.fn(),
  setPendingAuthSessionMock: vi.fn(),
  clearPendingAuthSessionMock: vi.fn(),
  getPublicSettingsMock: vi.fn(),
  sendVerifyCodeMock: vi.fn(),
  sendPendingOAuthVerifyCodeMock: vi.fn(),
  persistOAuthTokenContextMock: vi.fn(),
  apiClientPostMock: vi.fn(),
  createTurnstileResetMock: vi.fn(),
  verifyActionMock: vi.fn(),
  reportFailureMock: vi.fn(),
  authStoreState: {
    registrationPrefill: null as Record<string, string> | null,
    pendingAuthSession: null as null | {
      token: string
      token_field: 'pending_auth_token' | 'pending_oauth_token'
      provider: string
      redirect?: string
      adoption_required?: boolean
      suggested_display_name?: string
      suggested_avatar_url?: string
    }
  },
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}))

vi.mock('vue-i18n', () => ({
  createI18n: () => ({
    global: {
      t: (key: string) => key,
    },
  }),
  useI18n: () => ({
    t: (key: string, params?: Record<string, string | number>) => {
      if (key === 'auth.accountCreatedSuccess') {
        return `Account created for ${params?.siteName ?? 'Sub2API'}`
      }
      if (key === 'auth.emailAliasNotAllowed') {
        return '不支持使用邮箱别名注册，请去掉 Gmail 用户名中的点号、+标签或域名末尾的点号后重试。'
      }
      if (key === 'auth.emailDomainRegistrationLimit') {
        return '该邮箱域名无法注册新账户。请使用主流邮箱注册；如需使用企业邮箱，请联系客服添加域名白名单。'
      }
      return key
    },
    locale: { value: 'en' },
  }),
}))

vi.mock('@/stores', () => ({
  useAuthStore: () => ({
    set registrationPrefill(value) { authStoreState.registrationPrefill = value },
    pendingAuthSession: authStoreState.pendingAuthSession,
    register: (...args: any[]) => registerMock(...args),
    setToken: (...args: any[]) => setTokenMock(...args),
    setPendingAuthSession: (...args: any[]) => setPendingAuthSessionMock(...args),
    clearPendingAuthSession: (...args: any[]) => clearPendingAuthSessionMock(...args),
  }),
  useAppStore: () => ({
    showSuccess: (...args: any[]) => showSuccessMock(...args),
    showError: (...args: any[]) => showErrorMock(...args),
    hideToast: vi.fn(),
  }),
}))

vi.mock('@/api/auth', async () => {
  const actual = await vi.importActual<typeof import('@/api/auth')>('@/api/auth')
  return {
    ...actual,
    getPublicSettings: (...args: any[]) => getPublicSettingsMock(...args),
    sendVerifyCode: (...args: any[]) => sendVerifyCodeMock(...args),
    sendPendingOAuthVerifyCode: (...args: any[]) => sendPendingOAuthVerifyCodeMock(...args),
    persistOAuthTokenContext: (...args: any[]) => persistOAuthTokenContextMock(...args),
  }
})

vi.mock('@/api/client', () => ({
  apiClient: {
    post: (...args: any[]) => apiClientPostMock(...args),
  },
}))

function mockPublicSettings(settings: Record<string, unknown> = {}) {
  getPublicSettingsMock.mockResolvedValue({
    registration_enabled: true,
    email_verify_enabled: true,
    turnstile_enabled: false,
    turnstile_site_key: '',
    site_name: 'Sub2API',
    registration_email_suffix_whitelist: [],
    ...settings,
  })
}

function saveRegisterData(data: Record<string, unknown> = {}) {
  sessionStorage.setItem('register_data', JSON.stringify({ email: 'fresh@example.com', password: 'secret-123', ...data }))
}

async function mountView(TurnstileWidget: object | true = true, options: { attachTo?: HTMLElement } = {}) {
  const wrapper = mount(EmailVerifyView, {
    ...options,
    global: {
      stubs: {
        AuthLayout: { template: '<div><slot /><slot name="footer" /></div>' },
        Icon: true,
        TurnstileWidget,
        transition: false,
      },
    },
  })
  await flushPromises()
  return wrapper
}

async function submitCode(wrapper: Awaited<ReturnType<typeof mountView>>, code = '123456') {
  await wrapper.get('#code').setValue(code)
  await wrapper.get('form').trigger('submit.prevent')
  await flushPromises()
}

function turnstileButton(token: string) {
  return {
    template: `<button type="button" data-testid="create-turnstile" @click="$emit('verify', '${token}')">verify</button>`,
    methods: { reset: createTurnstileResetMock, reportFailure: reportFailureMock },
  }
}

describe('EmailVerifyView', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    authStoreState.pendingAuthSession = null
    authStoreState.registrationPrefill = null
    sessionStorage.clear()
    localStorage.clear()

    mockPublicSettings()
    sendVerifyCodeMock.mockResolvedValue({ countdown: 60 })
    sendPendingOAuthVerifyCodeMock.mockResolvedValue({ countdown: 60 })
    setTokenMock.mockResolvedValue({})
  })

  it('does not describe sending a code when the registration session expired', async () => {
    const wrapper = await mountView()
    expect(wrapper.text()).toContain('auth.sessionExpired')
    expect(wrapper.text()).not.toContain('auth.sendCodeDesc')
    expect(wrapper.find('#code').exists()).toBe(false)
    expect(sendVerifyCodeMock).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('waits for settings and allows a retry without sending or registering on a failed read', async () => {
    getPublicSettingsMock.mockRejectedValueOnce(new Error('offline'))
    saveRegisterData({ flow: 'native' })
    const wrapper = await mountView()
    expect(wrapper.text()).toContain('auth.settingsLoadFailed')
    expect(wrapper.find('#code').exists()).toBe(false)
    expect(sendVerifyCodeMock).not.toHaveBeenCalled()
    expect(registerMock).not.toHaveBeenCalled()
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(sendVerifyCodeMock).toHaveBeenCalledOnce()
    expect(wrapper.get('#code').attributes('required')).toBeDefined()
    wrapper.unmount()
  })

  it.each(['settings', 'send'])('stops a stale native verification at %s and returns only the registration codes', async source => {
    const codes = { supplier_invite_token: 'opaque', aff_code: 'ref', invitation_code: 'access', promo_code: 'discount' }
    const redirect = '/app-oauth/authorize?state=opaque&client_id=editor'
    saveRegisterData({ ...codes, flow: 'native', pending_redirect: redirect, turnstile_token: 'proof' })
    if (source === 'settings') mockPublicSettings({ email_verify_enabled: false })
    else sendVerifyCodeMock.mockRejectedValueOnce({ reason: 'EMAIL_VERIFY_NOT_ENABLED' })
    const wrapper = await mountView()
    expect(sendVerifyCodeMock).toHaveBeenCalledTimes(source === 'settings' ? 0 : 1)
    expect(wrapper.text()).toContain('settingsChanged')
    expect(wrapper.find('#code').exists()).toBe(false)
    expect(registerMock).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('register_data')).toBeNull()
    await wrapper.get('button').trigger('click')
    expect(authStoreState.registrationPrefill).toEqual(codes)
    expect(pushMock).toHaveBeenCalledWith({ path: '/register', query: { redirect } })
    wrapper.unmount()
  })

  it('keeps a native invitation through resend and retry without inheriting a pending OAuth identity', async () => {
    authStoreState.pendingAuthSession = { token: 'pending', token_field: 'pending_auth_token', provider: 'oidc', redirect: '/profile' }
    const codes = { supplier_invite_token: 'invite-token', aff_code: 'ref', invitation_code: 'ACCESS', promo_code: 'BONUS' }
    storeAffiliateReferralCode('ref')
    saveRegisterData({ ...codes, flow: 'native' })
    sendVerifyCodeMock.mockResolvedValue({ countdown: 0 })
    registerMock.mockRejectedValueOnce(new Error('invalid code')).mockResolvedValueOnce({ supplier_id: 8 })
    const wrapper = await mountView()
    await wrapper.get('.verify-resend').trigger('click')
    await flushPromises()
    expect(sendPendingOAuthVerifyCodeMock).not.toHaveBeenCalled()
    expect(sendVerifyCodeMock.mock.calls).toEqual([[{ email: 'fresh@example.com' }], [{ email: 'fresh@example.com' }]])
    await submitCode(wrapper)
    expect(loadAffiliateReferralCode()).toBe('ref')
    expect(JSON.parse(sessionStorage.getItem('register_data')!)).toMatchObject(codes)
    await submitCode(wrapper, '654321')
    expect(registerMock).toHaveBeenLastCalledWith({
      email: 'fresh@example.com', password: 'secret-123', verify_code: '654321', ...codes,
    })
    expect(apiClientPostMock).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('register_data')).toBeNull()
    expect(loadAffiliateReferralCode()).toBe('')
    expect(pushMock).toHaveBeenCalledWith('/dashboard')
    wrapper.unmount()
  })

  it('restores resend only after the server cooldown expires', async () => {
    vi.useFakeTimers()
    try {
      saveRegisterData()
      sendVerifyCodeMock.mockRejectedValueOnce({ status: 429, metadata: { retry_after: '97' } })
      const wrapper = await mountView()
      await vi.advanceTimersByTimeAsync(96000)
      expect(wrapper.text()).toContain('auth.resendCountdown')
      expect(wrapper.find('.verify-resend').exists()).toBe(false)
      await vi.advanceTimersByTimeAsync(1000)
      expect(wrapper.get('.verify-resend').text()).toBe('auth.clickToResend')
      expect(sendVerifyCodeMock).toHaveBeenCalledOnce()
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps incomplete code feedback associated until editing without resending', async () => {
    saveRegisterData({ email: 'demo@example.invalid', password: 'example' })
    const wrapper = await mountView(true, { attachTo: document.body })
    try {
      const code = wrapper.get('#code')
      await code.setValue('12345')
      await wrapper.get('form').trigger('submit')
      await flushPromises()
      expect(document.activeElement).toBe(code.element)
      expect(code.attributes('aria-describedby')).toBe('code-error')
      expect(wrapper.get('#code-error').text()).toBe('auth.invalidCode')
      await code.setValue('123456')
      expect(code.attributes('aria-describedby')).toBe('code-hint')
      expect(wrapper.find('#code-error').exists()).toBe(false)
      expect(sendVerifyCodeMock).toHaveBeenCalledTimes(1)
      expect(registerMock).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
    }
  })

  it('acquires a fresh Tencent proof for each resend action', async () => {
    mockPublicSettings({ tencent_captcha_enabled: true, tencent_captcha_app_id: 'tencent-app-id' })
    sendVerifyCodeMock.mockResolvedValue({ countdown: 0 })
    verifyActionMock
      .mockResolvedValueOnce({ token: 'ticket-1', randstr: '@rand-1' })
      .mockResolvedValueOnce({ token: 'ticket-2', randstr: '@rand-2' })
    saveRegisterData({ tencent_captcha_ticket: 'initial-ticket', tencent_captcha_randstr: '@initial-rand' })

    const CaptchaChallengeStub = defineComponent({
      setup(_, { expose }) {
        expose({ verifyAction: verifyActionMock, reset: createTurnstileResetMock })
        return () => h('div')
      },
    })
    const wrapper = await mountView(CaptchaChallengeStub)
    const resendButton = () => wrapper.findAll('button').find((button) =>
      button.text().includes('auth.clickToResend')
    )!

    await resendButton().trigger('click')
    await flushPromises()
    await resendButton().trigger('click')
    await flushPromises()

    expect(verifyActionMock).toHaveBeenCalledTimes(2)
    expect(sendVerifyCodeMock).toHaveBeenNthCalledWith(2, expect.objectContaining({
      tencent_captcha_ticket: 'ticket-1',
      tencent_captcha_randstr: '@rand-1',
    }))
    expect(sendVerifyCodeMock).toHaveBeenNthCalledWith(3, expect.objectContaining({
      tencent_captcha_ticket: 'ticket-2',
      tencent_captcha_randstr: '@rand-2',
    }))
  })

  it('sends a pending oauth code through the pending endpoint, skipping the email suffix whitelist', async () => {
    authStoreState.pendingAuthSession = {
      token: 'pending-token-1',
      token_field: 'pending_auth_token',
      provider: 'wechat',
      redirect: '/profile',
    }
    mockPublicSettings({ registration_email_suffix_whitelist: ['allowed.com'] })
    saveRegisterData()

    await mountView()

    expect(sendPendingOAuthVerifyCodeMock).toHaveBeenCalledWith({
      email: 'fresh@example.com',
      pending_auth_token: 'pending-token-1',
    })
    expect(sendVerifyCodeMock).not.toHaveBeenCalled()
    expect(showErrorMock).not.toHaveBeenCalled()
  })

  it.each([false, true])('reports first-send captcha failure only to the mounted resend challenge (pending=%s)', async (pending) => {
    mockPublicSettings({ turnstile_enabled: true, turnstile_site_key: 'site-key' })
    if (pending) {
      authStoreState.pendingAuthSession = { token: 'pending', token_field: 'pending_auth_token', provider: 'oidc' }
    }
    saveRegisterData({ email: 'user@example.com', turnstile_token: 'initial' })
    const error = { response: { data: { reason: 'TURNSTILE_VERIFY_FAILED' } } }
    sendVerifyCodeMock.mockRejectedValueOnce(error)
    sendPendingOAuthVerifyCodeMock.mockRejectedValueOnce(error)
    const reports: ReturnType<typeof vi.fn>[] = []
    const CaptchaStub = defineComponent({
      setup(_, { expose }) {
        const reportFailure = vi.fn()
        reports.push(reportFailure)
        expose({ reportFailure, reset: vi.fn() })
        return () => h('div')
      }
    })
    const wrapper = await mountView(CaptchaStub)

    expect(reports).toHaveLength(2)
    expect(reports[0]).not.toHaveBeenCalled()
    expect(reports[1]).toHaveBeenCalledOnce()
    expect(reports[1]).toHaveBeenCalledWith(error)
    wrapper.unmount()
  })

  it.each([false, true])('reports final registration failures only to the create-account challenge (pending=%s)', async (pending) => {
    mockPublicSettings({ turnstile_enabled: true, turnstile_site_key: 'site-key' })
    if (pending) {
      authStoreState.pendingAuthSession = { token: 'pending', token_field: 'pending_auth_token', provider: 'oidc' }
    }
    saveRegisterData({ email: 'user@example.com', turnstile_token: 'initial' })
    const error = { response: { data: { reason: 'TURNSTILE_VERIFY_FAILED' } } }
    sendVerifyCodeMock.mockRejectedValueOnce(error)
    sendPendingOAuthVerifyCodeMock.mockRejectedValueOnce(error)
    registerMock.mockRejectedValueOnce(error)
    apiClientPostMock.mockRejectedValueOnce(error)
    const reports: ReturnType<typeof vi.fn>[] = []
    const CaptchaStub = defineComponent({
      emits: ['verify'],
      setup(_, { expose }) {
        const reportFailure = vi.fn()
        reports.push(reportFailure)
        expose({ reportFailure, reset: vi.fn() })
        return () => h('div')
      }
    })
    const wrapper = await mountView(CaptchaStub)
    reports.forEach(report => report.mockClear())
    wrapper.findAllComponents(CaptchaStub)[1].vm.$emit('verify', 'fresh-create-proof')
    await submitCode(wrapper)

    expect(reports[0]).toHaveBeenCalledOnce()
    expect(reports[0]).toHaveBeenCalledWith(error)
    expect(reports[1]).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('requires a fresh captcha proof after the initial send-code request fails', async () => {
    mockPublicSettings({ turnstile_enabled: true, turnstile_site_key: 'site-key' })
    sendVerifyCodeMock.mockRejectedValue(new Error('send failed'))
    saveRegisterData({ turnstile_token: 'initial-proof' })

    const wrapper = await mountView({
      template: '<button data-testid="resend-captcha" @click="$emit(\'verify\', \'fresh-proof\')">verify</button>',
    })

    expect(sendVerifyCodeMock).toHaveBeenCalledWith(expect.objectContaining({
      turnstile_token: 'initial-proof',
    }))
    expect(wrapper.find('[data-testid="resend-captcha"]').exists()).toBe(true)
  })

  it('sends a verification code for a non-whitelist email domain', async () => {
    mockPublicSettings({ registration_email_suffix_whitelist: ['allowed.com'], registration_email_domain_quota_enabled: true })
    saveRegisterData({ email: 'first@custom.example' })

    await mountView()

    expect(sendVerifyCodeMock).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'first@custom.example' })
    )
    expect(showErrorMock).not.toHaveBeenCalled()
  })

  it.each([
    {
      reason: 'EMAIL_DOMAIN_REGISTRATION_LIMIT',
      email: 'second@custom.example',
      settings: { registration_email_suffix_whitelist: ['allowed.com'], registration_email_domain_quota_enabled: true },
      message: '该邮箱域名无法注册新账户。请使用主流邮箱注册；如需使用企业邮箱，请联系客服添加域名白名单。',
    },
    {
      reason: 'EMAIL_ALIAS_NOT_ALLOWED',
      email: 'sa.m.ple@gmail.com',
      settings: {},
      message: '不支持使用邮箱别名注册，请去掉 Gmail 用户名中的点号、+标签或域名末尾的点号后重试。',
    },
  ])('shows the localized $reason message when sending a verification code is rejected', async ({ reason, email, settings, message }) => {
    mockPublicSettings(settings)
    sendVerifyCodeMock.mockRejectedValueOnce({ reason, message: 'raw backend message' })
    saveRegisterData({ email })

    await mountView()

    expect(showErrorMock).toHaveBeenLastCalledWith(message)
  })

  it('shows the localized domain quota message when verified registration is rejected', async () => {
    mockPublicSettings({ registration_email_suffix_whitelist: ['allowed.com'], registration_email_domain_quota_enabled: true })
    saveRegisterData({ email: 'second@custom.example' })
    registerMock.mockRejectedValueOnce({
      reason: 'EMAIL_DOMAIN_REGISTRATION_LIMIT',
      message: 'raw backend message',
    })

    const wrapper = await mountView()
    await submitCode(wrapper)

    expect(registerMock).toHaveBeenCalled()
    expect(showErrorMock).toHaveBeenLastCalledWith(
      '该邮箱域名无法注册新账户。请使用主流邮箱注册；如需使用企业邮箱，请联系客服添加域名白名单。'
    )
  })

  // 域名限量注册开关默认关闭：恢复 PR5423 之前的客户端白名单预检，非白名单域名不发送验证码。
  it('blocks sending a verification code for a non-whitelist email domain when the quota switch is disabled', async () => {
    mockPublicSettings({ registration_email_suffix_whitelist: ['allowed.com'] })
    saveRegisterData({ email: 'first@custom.example' })

    await mountView()

    expect(sendVerifyCodeMock).not.toHaveBeenCalled()
    expect(showErrorMock).toHaveBeenCalledWith('auth.emailSuffixNotAllowedWithAllowed')
  })

  it('uses the pending oauth verify-code endpoint when auth store only carries the pending provider', async () => {
    authStoreState.pendingAuthSession = {
      token: '',
      token_field: 'pending_oauth_token',
      provider: 'oidc',
      redirect: '/profile',
    }
    mockPublicSettings({ registration_email_suffix_whitelist: ['allowed.com'] })
    saveRegisterData()

    await mountView()

    expect(sendPendingOAuthVerifyCodeMock).toHaveBeenCalledWith({
      email: 'fresh@example.com',
      pending_oauth_token: undefined,
    })
    expect(sendVerifyCodeMock).not.toHaveBeenCalled()
    expect(showErrorMock).not.toHaveBeenCalled()
  })

  it('returns to the oauth callback flow when pending send-code detects an existing account email', async () => {
    authStoreState.pendingAuthSession = {
      token: '',
      token_field: 'pending_oauth_token',
      provider: 'oidc',
      redirect: '/profile/security',
    }
    mockPublicSettings({ registration_email_suffix_whitelist: ['allowed.com'] })
    sendPendingOAuthVerifyCodeMock.mockResolvedValue({
      auth_result: 'pending_session',
      provider: 'oidc',
      redirect: '/profile/security',
    })
    saveRegisterData()

    await mountView()

    expect(setPendingAuthSessionMock).toHaveBeenCalledWith({
      token: '',
      token_field: 'pending_oauth_token',
      provider: 'oidc',
      redirect: '/profile/security',
    })
    expect(pushMock).toHaveBeenCalledWith('/auth/oidc/callback')
    expect(showErrorMock).not.toHaveBeenCalled()
  })

  it('submits pending auth account creation when session storage has no pending metadata but auth store does', async () => {
    mockPublicSettings({ email_verify_enabled: false })
    authStoreState.pendingAuthSession = {
      token: 'pending-token-1',
      token_field: 'pending_auth_token',
      provider: 'wechat',
      redirect: '/profile',
    }
    saveRegisterData({ aff_code: 'AFF123', supplier_invite_token: 'native-only' })
    apiClientPostMock.mockResolvedValue({
      data: {
        access_token: 'oauth-access-token',
        refresh_token: 'oauth-refresh-token',
        expires_in: 3600,
        token_type: 'Bearer',
      },
    })

    const wrapper = await mountView()
    expect(sendPendingOAuthVerifyCodeMock).toHaveBeenCalledWith({ email: 'fresh@example.com', pending_auth_token: 'pending-token-1' })
    expect(sendVerifyCodeMock).not.toHaveBeenCalled()
    await submitCode(wrapper)

    expect(apiClientPostMock).toHaveBeenCalledWith('/auth/oauth/pending/create-account', {
      email: 'fresh@example.com',
      password: 'secret-123',
      verify_code: '123456',
      aff_code: 'AFF123',
    })
    expect(persistOAuthTokenContextMock).toHaveBeenCalledWith({
      access_token: 'oauth-access-token',
      refresh_token: 'oauth-refresh-token',
      expires_in: 3600,
      token_type: 'Bearer',
    })
    expect(setTokenMock).toHaveBeenCalledWith('oauth-access-token')
    expect(clearPendingAuthSessionMock).toHaveBeenCalled()
    expect(pushMock).toHaveBeenCalledWith('/profile')
    expect(registerMock).not.toHaveBeenCalled()
  })

  it('requires a fresh turnstile token for ordinary email registration instead of reusing the send-code token', async () => {
    mockPublicSettings({ turnstile_enabled: true, turnstile_site_key: 'site-key' })
    saveRegisterData({ turnstile_token: 'send-code-token' })
    registerMock.mockResolvedValue({})

    const wrapper = await mountView(turnstileButton('fresh-create-token'))

    expect(sendVerifyCodeMock).toHaveBeenCalledWith(expect.objectContaining({
      turnstile_token: 'send-code-token',
    }))
    await wrapper.get('#code').setValue('123456')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit.prevent')
    await flushPromises()
    expect(registerMock).not.toHaveBeenCalled()

    await wrapper.get('[data-testid="create-turnstile"]').trigger('click')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('form').trigger('submit.prevent')
    await flushPromises()
    expect(registerMock).toHaveBeenCalledOnce()
    expect(registerMock).toHaveBeenCalledWith(expect.objectContaining({
      email: 'fresh@example.com',
      verify_code: '123456',
      turnstile_token: 'fresh-create-token',
    }))
    wrapper.unmount()
  })

  it('invalidates expired create-account tokens and requires a new token after a failed email registration', async () => {
    mockPublicSettings({ turnstile_enabled: true, turnstile_site_key: 'site-key' })
    saveRegisterData({ turnstile_token: 'send-code-token' })
    registerMock.mockRejectedValueOnce(new Error('invalid email verification code'))
    registerMock.mockResolvedValueOnce({})
    const CaptchaStub = defineComponent({
      emits: ['verify', 'expire'],
      setup(_, { expose }) {
        expose({ reset: createTurnstileResetMock, reportFailure: reportFailureMock })
        return () => h('div', { 'data-testid': 'create-turnstile' })
      },
    })
    const wrapper = await mountView(CaptchaStub)
    const captcha = wrapper.getComponent(CaptchaStub)
    await wrapper.get('#code').setValue('123456')
    captcha.vm.$emit('verify', 'expired-token')
    captcha.vm.$emit('expire')
    await flushPromises()
    await wrapper.get('form').trigger('submit.prevent')
    expect(registerMock).not.toHaveBeenCalled()
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()

    captcha.vm.$emit('verify', 'first-create-token')
    await flushPromises()
    await wrapper.get('form').trigger('submit.prevent')
    await flushPromises()
    expect(registerMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ turnstile_token: 'first-create-token' }))
    expect(createTurnstileResetMock).toHaveBeenCalledOnce()
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit.prevent')
    expect(registerMock).toHaveBeenCalledOnce()

    captcha.vm.$emit('verify', 'second-create-token')
    await flushPromises()
    await wrapper.get('form').trigger('submit.prevent')
    await flushPromises()
    expect(registerMock).toHaveBeenNthCalledWith(2, expect.objectContaining({ turnstile_token: 'second-create-token' }))
    wrapper.unmount()
  })

  it('requires and submits a fresh turnstile token for pending oauth account creation', async () => {
    authStoreState.pendingAuthSession = {
      token: 'pending-token-3',
      token_field: 'pending_auth_token',
      provider: 'oidc',
      redirect: '/profile',
    }
    mockPublicSettings({ turnstile_enabled: true, turnstile_site_key: 'site-key', registration_email_suffix_whitelist: ['allowed.com'] })
    saveRegisterData({ turnstile_token: 'send-code-token' })
    apiClientPostMock.mockResolvedValue({
      data: {
        access_token: 'oauth-access-token',
        refresh_token: 'oauth-refresh-token',
        expires_in: 3600,
        token_type: 'Bearer',
      },
    })

    const wrapper = await mountView(turnstileButton('create-token'))

    expect(sendPendingOAuthVerifyCodeMock).toHaveBeenCalledWith({
      email: 'fresh@example.com',
      pending_auth_token: 'pending-token-3',
      turnstile_token: 'send-code-token',
    })

    await wrapper.get('#code').setValue('123456')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()

    await wrapper.get('[data-testid="create-turnstile"]').trigger('click')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()

    await wrapper.get('form').trigger('submit.prevent')
    await flushPromises()

    expect(apiClientPostMock).toHaveBeenCalledWith('/auth/oauth/pending/create-account', {
      email: 'fresh@example.com',
      password: 'secret-123',
      verify_code: '123456',
      turnstile_token: 'create-token',
    })
    expect(setTokenMock).toHaveBeenCalledWith('oauth-access-token')
  })

  it('resets the pending oauth create-account turnstile after submit failure', async () => {
    authStoreState.pendingAuthSession = {
      token: 'pending-token-4',
      token_field: 'pending_auth_token',
      provider: 'oidc',
      redirect: '/profile',
    }
    mockPublicSettings({ turnstile_enabled: true, turnstile_site_key: 'site-key', registration_email_suffix_whitelist: ['allowed.com'] })
    saveRegisterData({ turnstile_token: 'send-code-token' })
    apiClientPostMock.mockRejectedValue(new Error('invalid verify code'))

    const wrapper = await mountView(turnstileButton('create-token'))
    await wrapper.get('#code').setValue('123456')
    await wrapper.get('[data-testid="create-turnstile"]').trigger('click')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()

    await wrapper.get('form').trigger('submit.prevent')
    await flushPromises()

    expect(apiClientPostMock).toHaveBeenCalledWith('/auth/oauth/pending/create-account', {
      email: 'fresh@example.com',
      password: 'secret-123',
      verify_code: '123456',
      turnstile_token: 'create-token',
    })
    expect(createTurnstileResetMock).toHaveBeenCalled()
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
  })

  it('returns to the oauth callback flow when pending account creation becomes bind-login', async () => {
    authStoreState.pendingAuthSession = {
      token: '',
      token_field: 'pending_oauth_token',
      provider: 'oidc',
      redirect: '/profile/security',
    }
    mockPublicSettings({ registration_email_suffix_whitelist: ['allowed.com'] })
    saveRegisterData()
    apiClientPostMock.mockResolvedValue({
      data: {
        auth_result: 'pending_session',
        provider: 'oidc',
        step: 'bind_login_required',
        redirect: '/profile/security',
        email: 'fresh@example.com',
      },
    })

    const wrapper = await mountView()
    await submitCode(wrapper)

    expect(apiClientPostMock).toHaveBeenCalledWith('/auth/oauth/pending/create-account', {
      email: 'fresh@example.com',
      password: 'secret-123',
      verify_code: '123456',
    })
    expect(setPendingAuthSessionMock).toHaveBeenCalledWith({
      token: '',
      token_field: 'pending_oauth_token',
      provider: 'oidc',
      redirect: '/profile/security',
    })
    expect(pushMock).toHaveBeenCalledWith('/auth/oidc/callback')
    expect(setTokenMock).not.toHaveBeenCalled()
    expect(persistOAuthTokenContextMock).not.toHaveBeenCalled()
    expect(clearPendingAuthSessionMock).not.toHaveBeenCalled()
    expect(showSuccessMock).not.toHaveBeenCalled()
  })

  it('keeps the normal email registration flow unchanged', async () => {
    saveRegisterData({
      email: 'normal@example.com',
      password: 'secret-456',
      promo_code: 'PROMO',
      invitation_code: 'INVITE',
    })
    registerMock.mockResolvedValue({})

    const wrapper = await mountView()
    await submitCode(wrapper, '654321')

    expect(registerMock).toHaveBeenCalledWith({
      email: 'normal@example.com',
      password: 'secret-456',
      verify_code: '654321',
      turnstile_token: undefined,
      tencent_captcha_ticket: undefined,
      tencent_captcha_randstr: undefined,
      promo_code: 'PROMO',
      invitation_code: 'INVITE',
    })
    expect(apiClientPostMock).not.toHaveBeenCalled()
    expect(pushMock).toHaveBeenCalledWith('/dashboard')
  })

  it('does not require another Tencent proof for final email registration', async () => {
    mockPublicSettings({ tencent_captcha_enabled: true, tencent_captcha_app_id: 'tencent-app-id' })
    saveRegisterData({
      email: 'normal@example.com',
      password: 'secret-456',
      tencent_captcha_ticket: 'send-code-ticket',
      tencent_captcha_randstr: '@send-code-rand',
    })
    registerMock.mockResolvedValue({})

    const wrapper = await mountView({
            template: '<span />',
            methods: {
              reset: createTurnstileResetMock,
              reportFailure: reportFailureMock,
            },
          })
    expect(sendVerifyCodeMock).toHaveBeenCalledWith(expect.objectContaining({
      tencent_captcha_ticket: 'send-code-ticket',
      tencent_captcha_randstr: '@send-code-rand',
    }))
    expect(JSON.parse(sessionStorage.getItem('register_data') || '{}')).toEqual({
      email: 'normal@example.com',
      password: 'secret-456',
    })

    await submitCode(wrapper, '654321')

    expect(registerMock).toHaveBeenCalledWith(expect.objectContaining({
      email: 'normal@example.com',
      verify_code: '654321',
      tencent_captcha_ticket: undefined,
      tencent_captcha_randstr: undefined,
    }))
  })
})
