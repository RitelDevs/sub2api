import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RegisterView from '@/views/auth/RegisterView.vue'
import { loadAffiliateReferralCode, storeAffiliateReferralCode } from '@/utils/oauthAffiliate'

const {
  getPublicSettingsMock,
  validatePromoMock,
  validateInvitationMock,
  registerMock,
  showErrorMock,
  pushMock,
  verifyActionMock,
  reportFailureMock,
  appStoreMock
} = vi.hoisted(() => ({
  getPublicSettingsMock: vi.fn(),
  validatePromoMock: vi.fn(),
  validateInvitationMock: vi.fn(),
  registerMock: vi.fn(),
  showErrorMock: vi.fn(),
  pushMock: vi.fn(),
  verifyActionMock: vi.fn(),
  reportFailureMock: vi.fn(),
  appStoreMock: {
    cachedPublicSettings: null as { promo_code_enabled?: boolean } | null,
    showError: (...args: unknown[]) => showErrorMock(...args),
    hideToast: vi.fn(),
    showSuccess: vi.fn(),
    showWarning: vi.fn()
  }
}))

const publicSettings = {
  registration_enabled: true,
  email_verify_enabled: false,
  promo_code_enabled: false,
  invitation_code_enabled: false,
  affiliate_enabled: true,
  affiliate_signup_bonus: 0,
  turnstile_enabled: true,
  turnstile_site_key: 'site-key',
  site_name: 'Sub2API',
  registration_email_suffix_whitelist: [],
  linuxdo_oauth_enabled: false,
  wechat_oauth_enabled: false,
  oidc_oauth_enabled: false,
  github_oauth_enabled: false,
  google_oauth_enabled: false
}

const routeQuery = vi.hoisted(() => ({} as Record<string, string | string[]>))
const account = vi.hoisted(() => ({ central: false, registrationPrefill: null as Record<string, string> | null }))
vi.mock('@/utils/accountConfig', () => ({ get centralAccountEnabled() { return account.central } }))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: pushMock }),
  useRoute: () => ({ query: routeQuery })
}))

vi.mock('vue-i18n', () => ({
  createI18n: () => ({
    global: {
      t: (key: string) => key
    }
  }),
  useI18n: () => ({
    t: (key: string) => ({
      'auth.emailDomainRegistrationLimit': '该邮箱域名无法注册新账户。请使用主流邮箱注册；如需使用企业邮箱，请联系客服添加域名白名单。',
      'auth.emailAliasNotAllowed': '不支持使用邮箱别名注册，请去掉 Gmail 用户名中的点号、+标签或域名末尾的点号后重试。'
    } as Record<string, string>)[key] ?? key,
    locale: { value: 'en' }
  })
}))

vi.mock('@/stores', () => ({
  useAuthStore: () => ({
    register: (...args: unknown[]) => registerMock(...args),
    get registrationPrefill() { return account.registrationPrefill },
    set registrationPrefill(value) { account.registrationPrefill = value },
  }),
  useAppStore: () => appStoreMock
}))

vi.mock('@/api/auth', async () => {
  const actual = await vi.importActual<typeof import('@/api/auth')>('@/api/auth')
  return {
    ...actual,
    validatePromoCode: validatePromoMock,
    validateInvitationCode: validateInvitationMock,
    getPublicSettings: (...args: unknown[]) => getPublicSettingsMock(...args)
  }
})

function mountRegister() {
  return mount(RegisterView, {
    global: {
      stubs: {
        AuthLayout: { template: '<div><slot /><slot name="footer" /></div>' },
        Icon: true,
        TurnstileWidget: {
          template: '<div data-testid="turnstile-widget" />',
          methods: { verifyAction: verifyActionMock, reset: vi.fn(), reportFailure: reportFailureMock }
        },
        LoginAgreementPrompt: true,
        WechatOAuthSection: true,
        RouterLink: true,
        transition: false
      }
    }
  })
}

async function submitForm(wrapper: ReturnType<typeof mountRegister>, email = 'user@example.com', confirmation = 'secret-123') {
  await wrapper.get('#email').setValue(email)
  await wrapper.get('#password').setValue('secret-123')
  await wrapper.get('#confirmPassword').setValue(confirmation)
  await wrapper.get('form').trigger('submit.prevent')
  await flushPromises()
}

async function register(email?: string) {
  const wrapper = mountRegister()
  await flushPromises()
  await submitForm(wrapper, email)
  return wrapper
}

describe('RegisterView', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    account.central = false
    account.registrationPrefill = null
    appStoreMock.cachedPublicSettings = null
    localStorage.clear()
    for (const key of Object.keys(routeQuery)) Reflect.deleteProperty(routeQuery, key)
    sessionStorage.removeItem('register_data')
    verifyActionMock.mockResolvedValue({ token: 'ticket', randstr: 'randstr' })
    getPublicSettingsMock.mockResolvedValue(publicSettings)
    registerMock.mockResolvedValue({})
    validateInvitationMock.mockResolvedValue({ valid: true })
  })

  it.each([
    [true, 5, true],
    [true, 0, false],
    [false, 5, false]
  ])('shows the signup bonus only while enabled (%s, %s)', async (enabled, bonus, visible) => {
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings,
      affiliate_enabled: enabled,
      affiliate_signup_bonus: bonus
    })
    const wrapper = mountRegister()
    await flushPromises()

    expect(wrapper.find('[data-testid="affiliate-signup-bonus"]').exists()).toBe(visible)
  })

  it('expands prefilled codes and forwards them through email verification without the confirmation', async () => {
    routeQuery.promo = ' SAVE '
    routeQuery.aff = ' REFER '
    routeQuery.supplier_invite = ' invited-token '
    routeQuery.invitation_code = ' ACCESS '
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, promo_code_enabled: true, invitation_code_enabled: true, email_verify_enabled: true, turnstile_enabled: false })
    validatePromoMock.mockResolvedValueOnce({ valid: true, bonus_amount: 5 })
    const wrapper = await register()
    expect(wrapper.get<HTMLDetailsElement>('.registration-codes').element.open).toBe(true)
    expect(validatePromoMock).toHaveBeenCalledWith('SAVE')
    expect(validateInvitationMock).toHaveBeenCalledWith('ACCESS')
    expect(wrapper.text()).toContain('supplierInvite')
    expect(wrapper.text()).not.toContain('invited-token')
    expect(JSON.parse(sessionStorage.getItem('register_data')!)).toEqual({
      flow: 'native', email: 'user@example.com', password: 'secret-123', aff_code: 'REFER', promo_code: 'SAVE',
      invitation_code: 'ACCESS', supplier_invite_token: 'invited-token',
    })
    expect(registerMock).not.toHaveBeenCalled()
    expect(pushMock).toHaveBeenCalledWith('/email-verify')
    expect(loadAffiliateReferralCode()).toBe('REFER')
    wrapper.unmount()
  })

  it('keeps required invitations, affiliate referrals and supplier tokens independent on direct signup', async () => {
    Object.assign(routeQuery, { invite: ' SINGLE ', invitation_code: 'old', aff_code: ' FRIEND ', supplier_invite: ' Case-Sensitive ', promo: 'off' })
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, invitation_code_enabled: true, turnstile_enabled: false })
    registerMock.mockResolvedValueOnce({ supplier_id: 8 })
    const wrapper = await register()
    expect(validateInvitationMock.mock.calls).toEqual([['SINGLE']])
    expect(validatePromoMock).not.toHaveBeenCalled()
    expect(registerMock).toHaveBeenCalledWith({
      email: 'user@example.com', password: 'secret-123', invitation_code: 'SINGLE', aff_code: 'FRIEND',
      supplier_invite_token: 'Case-Sensitive',
    })
    expect(sessionStorage.getItem('register_data')).toBeNull()
    expect(loadAffiliateReferralCode()).toBe('')
    expect(appStoreMock.showWarning).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does not accept a supplier invitation or referral as the mandatory one-time code', async () => {
    Object.assign(routeQuery, { supplier_invite: 'supplier', aff: 'friend' })
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, invitation_code_enabled: true, turnstile_enabled: false })
    const wrapper = await register()
    expect(wrapper.get('#invitation_code-error').text()).toBe('auth.invitationCodeRequired')
    expect(registerMock).not.toHaveBeenCalled()
    expect(validateInvitationMock).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([undefined, null, 'false', 0])('never disables email verification for a non-boolean setting %j', async value => {
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, turnstile_enabled: false, email_verify_enabled: value })
    const wrapper = await register()
    expect(registerMock).not.toHaveBeenCalled()
    expect(pushMock).toHaveBeenCalledWith('/email-verify')
    wrapper.unmount()
  })

  it('keeps the old referral fallback but ignores ambiguous supplier tokens and disabled invitation fields', async () => {
    storeAffiliateReferralCode('STORED')
    Object.assign(routeQuery, { supplier_invite: ['a', 'b'], supplier_invite_token: 'body-only', invite: 'access' })
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, turnstile_enabled: false, affiliate_enabled: false, agent_reseller_enabled: true, affiliate_signup_bonus: 50 })
    const wrapper = await register()
    expect(wrapper.get<HTMLInputElement>('#affiliate_code').element.value).toBe('STORED')
    expect(wrapper.find('[data-testid="affiliate-signup-bonus"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('supplierInvite')
    expect(validateInvitationMock).not.toHaveBeenCalled()
    expect(registerMock).toHaveBeenCalledWith({ email: 'user@example.com', password: 'secret-123', aff_code: 'STORED' })
    wrapper.unmount()
  })

  it('reports a regular account when a supplier invitation was not granted', async () => {
    routeQuery.supplier_invite = 'rotated'
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, turnstile_enabled: false })
    const wrapper = await register()
    expect(appStoreMock.showWarning).toHaveBeenCalledWith('supplierNotGranted')
    expect(pushMock).toHaveBeenCalledWith('/dashboard')
    expect(registerMock).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('does not open a native form or capture invitations in a central build', async () => {
    account.central = true
    Object.assign(routeQuery, { supplier_invite: 'opaque-token', aff: 'REF', invite: 'ACCEPT' })
    const wrapper = mountRegister()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe('centralSupplierInvite')
    expect(wrapper.text()).not.toContain('opaque-token')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(getPublicSettingsMock).not.toHaveBeenCalled()
    expect(loadAffiliateReferralCode()).toBe('')
    wrapper.unmount()
  })

  it('restores codes once on return, revalidates the required invitation and keeps credentials empty', async () => {
    account.registrationPrefill = { supplier_invite_token: 'opaque', invitation_code: 'USED', aff_code: 'FRIEND' }
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, invitation_code_enabled: true, turnstile_enabled: false })
    validateInvitationMock.mockResolvedValueOnce({ valid: false })
    const wrapper = mountRegister()
    await flushPromises()
    expect(account.registrationPrefill).toBeNull()
    expect(wrapper.text()).toContain('supplierInvite')
    expect(wrapper.get<HTMLInputElement>('#password').element.value).toBe('')
    expect(wrapper.get<HTMLInputElement>('#invitation_code').element.value).toBe('USED')
    expect(wrapper.get('#invitation_code-error').text()).toBe('auth.invitationCodeInvalid')
    await submitForm(wrapper)
    expect(registerMock).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('requires a new submission when the server turns verification on and respects a cleared referral', async () => {
    routeQuery.aff = 'OLD'
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, turnstile_enabled: false })
    registerMock.mockRejectedValueOnce({ reason: 'EMAIL_VERIFY_REQUIRED' })
    const wrapper = mountRegister()
    await flushPromises()
    await wrapper.get('#affiliate_code').setValue('')
    await submitForm(wrapper)
    expect(registerMock.mock.calls[0][0]).not.toHaveProperty('aff_code')
    expect(pushMock).not.toHaveBeenCalled()
    expect(wrapper.get('button[type="submit"]').text()).toBe('auth.continue')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(registerMock).toHaveBeenCalledOnce()
    expect(pushMock).toHaveBeenCalledWith('/email-verify')
    expect(JSON.parse(sessionStorage.getItem('register_data')!)).not.toHaveProperty('aff_code')
    wrapper.unmount()
  })

  it('reopens a collapsed invalid promo before submission and keeps the email draft', async () => {
    routeQuery.promo = 'EXPIRED'
    validatePromoMock.mockResolvedValueOnce({ valid: false, error_code: 'PROMO_CODE_EXPIRED' })
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, turnstile_enabled: false, promo_code_enabled: true })
    const wrapper = mountRegister()
    await flushPromises()
    const details = wrapper.get<HTMLDetailsElement>('.registration-codes').element
    details.open = false
    await submitForm(wrapper)
    expect(registerMock).not.toHaveBeenCalled()
    expect(details.open).toBe(true)
    expect(wrapper.get('#promo_code-error').text()).toBe('auth.promoCodeExpired')
    await wrapper.get('#promo_code').setValue('')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(registerMock).toHaveBeenCalledWith(expect.objectContaining({ email: 'user@example.com', promo_code: undefined }))
    wrapper.unmount()
  })

  it('keeps registration providers distinct from sign-in and forwards referral and promo data', async () => {
    routeQuery.aff = 'REF'
    routeQuery.promo = 'SAVE'
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings, github_oauth_enabled: true, google_oauth_enabled: true, linuxdo_oauth_enabled: true,
      oidc_oauth_enabled: true, qq_oauth_enabled: true, dingtalk_oauth_enabled: true, promo_code_enabled: true
    })
    validatePromoMock.mockResolvedValueOnce({ valid: true, bonus_amount: 5 })
    const wrapper = mountRegister()
    await flushPromises()
    const providers = wrapper.getComponent({ name: 'AuthProviders' })
    const direct = providers.get('.provider-grid').findAll('button')
    const extra = providers.get('details').findAll('button')
    expect(direct.map(button => button.text())).toEqual(['GitHub', 'Google'])
    expect(extra.map(button => button.get('span:last-child').text())).toEqual(['Linux.do', 'OIDC'])
    expect(providers.getComponent({ name: 'EmailOAuthButtons' }).props()).toMatchObject({ affCode: 'REF', promoCode: 'SAVE' })
    expect(providers.getComponent({ name: 'LinuxDoOAuthSection' }).props()).toMatchObject({ affCode: 'REF', promoCode: 'SAVE' })
    expect(providers.getComponent({ name: 'OidcOAuthSection' }).props()).toMatchObject({ affCode: 'REF', promoCode: undefined })
    wrapper.unmount()
  })

  it('discards a late promo result and cancels validation when cleared', async () => {
    vi.useFakeTimers()
    getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, turnstile_enabled: false, promo_code_enabled: true })
    let finish!: (result: { valid: boolean }) => void
    validatePromoMock.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const wrapper = mountRegister()
    try {
      await flushPromises()
      const field = wrapper.get('#promo_code')
      await field.setValue('first')
      await vi.advanceTimersByTimeAsync(500)
      await field.setValue('second')
      expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
      await field.setValue('')
      finish({ valid: false })
      await vi.advanceTimersByTimeAsync(500)
      expect(validatePromoMock).toHaveBeenCalledOnce()
      expect(field.attributes('aria-invalid')).toBeUndefined()
      expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('reports direct registration API failures using the original error', async () => {
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings,
      turnstile_enabled: false,
      tencent_captcha_enabled: true,
      tencent_captcha_app_id: 'app-id'
    })
    const error = { response: { data: { reason: 'TENCENT_CAPTCHA_VERIFY_FAILED' } } }
    registerMock.mockRejectedValueOnce(error)
    const wrapper = await register()

    expect(reportFailureMock).toHaveBeenCalledOnce()
    expect(reportFailureMock).toHaveBeenCalledWith(error)
    wrapper.unmount()
  })

  it('does not flash the promo-code field before disabled settings finish loading', async () => {
    let resolveSettings!: (settings: typeof publicSettings) => void
    getPublicSettingsMock.mockReturnValueOnce(
      new Promise<typeof publicSettings>((resolve) => {
        resolveSettings = resolve
      })
    )

    const wrapper = mountRegister()

    expect(wrapper.find('#promo_code').exists()).toBe(false)

    resolveSettings(publicSettings)
    await flushPromises()

    expect(wrapper.find('#promo_code').exists()).toBe(false)
  })

  it('uses injected public settings to show an enabled promo-code field on first render', () => {
    appStoreMock.cachedPublicSettings = { promo_code_enabled: true }
    getPublicSettingsMock.mockReturnValueOnce(new Promise(() => {}))

    const wrapper = mountRegister()

    expect(wrapper.find('#promo_code').exists()).toBe(true)
  })

  it.each([
    ['', 'auth.confirmPasswordRequired'],
    ['different-password', 'auth.passwordsDoNotMatch']
  ])('blocks invalid confirmation %j before captcha and allows correction', async (confirmation, error) => {
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings,
      turnstile_enabled: false,
      tencent_captcha_enabled: true,
      tencent_captcha_app_id: 'app-id'
    })
    const wrapper = mountRegister()
    await flushPromises()
    await submitForm(wrapper, 'user@example.com', confirmation)

    expect(showErrorMock).toHaveBeenCalledWith(error)
    expect(wrapper.get('#confirmPassword').attributes('aria-invalid')).toBe('true')
    expect(registerMock).not.toHaveBeenCalled()
    expect(verifyActionMock).not.toHaveBeenCalled()
    expect(pushMock).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('register_data')).toBeNull()

    await wrapper.get('#confirmPassword').setValue('secret-123')
    await wrapper.get('form').trigger('submit.prevent')
    await flushPromises()

    expect(wrapper.get('#confirmPassword').attributes('aria-invalid')).toBeUndefined()
    expect(verifyActionMock).toHaveBeenCalledOnce()
    expect(registerMock).toHaveBeenCalledWith({
      email: 'user@example.com',
      password: 'secret-123',
      turnstile_token: undefined,
      tencent_captcha_ticket: 'ticket',
      tencent_captcha_randstr: 'randstr',
      promo_code: undefined,
      invitation_code: undefined
    })
    expect(pushMock).toHaveBeenCalledWith('/dashboard')
  })

  it('requires matching confirmation before storing only the registration fields for email verification', async () => {
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings,
      turnstile_enabled: false,
      email_verify_enabled: true
    })
    const wrapper = mountRegister()
    await flushPromises()
    await submitForm(wrapper, 'user@example.com', 'different-password')

    expect(sessionStorage.getItem('register_data')).toBeNull()
    expect(pushMock).not.toHaveBeenCalled()

    await wrapper.get('#confirmPassword').setValue('secret-123')
    await wrapper.get('form').trigger('submit.prevent')
    await flushPromises()

    expect(JSON.parse(sessionStorage.getItem('register_data')!)).toEqual({
      flow: 'native',
      email: 'user@example.com',
      password: 'secret-123'
    })
    expect(pushMock).toHaveBeenCalledWith('/email-verify')
    expect(registerMock).not.toHaveBeenCalled()
  })

  it('preserves an app authorization transaction across email verification', async () => {
    routeQuery.redirect = '/app-oauth/authorize?state=opaque&client_id=editor'
    try {
      getPublicSettingsMock.mockResolvedValueOnce({ ...publicSettings, turnstile_enabled: false, email_verify_enabled: true })
      await register()
      expect(JSON.parse(sessionStorage.getItem('register_data')!).pending_redirect).toBe(routeQuery.redirect)
      expect(pushMock).toHaveBeenCalledWith('/email-verify')
    } finally { delete routeQuery.redirect }
  })

  it('offers the optional affiliate invitation field', async () => {
    const wrapper = mountRegister()
    await flushPromises()

    expect(wrapper.get<HTMLDetailsElement>('.registration-codes').element.open).toBe(false)
    const invitationField = wrapper.get('[data-testid="affiliate-invitation-field"]')
    expect(invitationField.get('input').attributes('id')).toBe('affiliate_code')
    expect(invitationField.text()).toContain('common.optional')
  })

  it('uses the mandatory invitation field without duplicating the affiliate field', async () => {
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings,
      invitation_code_enabled: true
    })

    const wrapper = mountRegister()
    await flushPromises()

    expect(wrapper.find('[data-testid="affiliate-invitation-field"]').exists()).toBe(false)
    expect(wrapper.get('#invitation_code').exists()).toBe(true)
    expect(wrapper.get('#invitation_code').element.closest('details')).toBeNull()
    expect(wrapper.get('#invitation_code').attributes('required')).toBeDefined()
  })

  it.each([
    ['first@custom.example', true],
    ['user@allowed.com', false]
  ])('submits %s to the backend when the domain quota switch is %s', async (email, quota) => {
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings,
      turnstile_enabled: false,
      registration_email_suffix_whitelist: ['allowed.com'],
      registration_email_domain_quota_enabled: quota
    })

    await register(email)

    expect(registerMock).toHaveBeenCalledWith(expect.objectContaining({ email }))
    expect(showErrorMock).not.toHaveBeenCalled()
  })

  it.each([
    ['EMAIL_DOMAIN_REGISTRATION_LIMIT', 'second@custom.example', '该邮箱域名无法注册新账户。请使用主流邮箱注册；如需使用企业邮箱，请联系客服添加域名白名单。', { registration_email_suffix_whitelist: ['allowed.com'], registration_email_domain_quota_enabled: true }],
    ['EMAIL_ALIAS_NOT_ALLOWED', 'sa.m.ple@gmail.com', '不支持使用邮箱别名注册，请去掉 Gmail 用户名中的点号、+标签或域名末尾的点号后重试。', {}]
  ])('shows the localized %s message returned by the backend', async (reason, email, message, settings) => {
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings,
      turnstile_enabled: false,
      ...settings
    })
    registerMock.mockRejectedValueOnce({ reason, message: 'raw backend message' })

    await register(email)

    expect(showErrorMock).toHaveBeenCalledWith(message)
  })

  // 域名限量注册开关默认关闭：恢复 PR5423 之前的客户端白名单预检，非白名单域名不发起注册请求。
  it('rejects a non-whitelist email domain locally when the domain quota switch is disabled', async () => {
    getPublicSettingsMock.mockResolvedValueOnce({
      ...publicSettings,
      turnstile_enabled: false,
      registration_email_suffix_whitelist: ['allowed.com']
    })

    const wrapper = await register('first@custom.example')

    expect(registerMock).not.toHaveBeenCalled()
    // 校验失败通过 validationToastMessage watcher 弹 toast
    expect(showErrorMock).toHaveBeenCalledWith('auth.emailSuffixNotAllowedWithAllowed')
    expect(wrapper.get('#email').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#email').attributes('aria-describedby')).toBe('email-error')
    expect(wrapper.get('#email-error').text()).toBe('auth.emailSuffixNotAllowedWithAllowed')
    await wrapper.get('#email').setValue('first@allowed.com')
    expect(wrapper.find('#email-error').exists()).toBe(false)
    expect(wrapper.get('#email').attributes('aria-invalid')).toBeUndefined()
  })
})
