import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia } from 'pinia'
import { useSettingsForm } from '../settingsForm'
import CaptchaSettings from './CaptchaSettings.vue'
import LegacyAdminKey from './LegacyAdminKey.vue'
import NetworkSettings from './NetworkSettings.vue'
import SecurityFilterEditor from './SecurityFilterEditor.vue'
import WeChatSettings from './WeChatSettings.vue'
import { useSecurityFilters } from './useSecurityFilters'
import { syncWeChatConnectMode } from './wechatConnect'

const mocks = vi.hoisted(() => ({
  getAdminApiKey: vi.fn(), regenerateAdminApiKey: vi.fn(), deleteAdminApiKey: vi.fn(),
  showError: vi.fn(), showSuccess: vi.fn(), copyToClipboard: vi.fn(),
}))
vi.mock('@/api', () => ({ adminAPI: { settings: mocks } }))
vi.mock('@/api/client', () => ({ apiClient: {} }))
vi.mock('@/stores', () => ({ useAppStore: () => mocks }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => mocks }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

enableAutoUnmount(afterEach)
afterEach(() => vi.clearAllMocks())

describe('security settings editors', () => {
  it('reflects the loaded provider and later form resets without overwriting credentials', async () => {
    const form = useSettingsForm()
    form.aliyun_captcha_enabled = true
    form.aliyun_captcha_prefix = 'example'
    const wrapper = mount(CaptchaSettings, { props: { form, userId: 41 }, global: { plugins: [createPinia()] } })
    const selected = () => wrapper.get('[data-testid^="captcha-provider-"][aria-checked="true"]').attributes('data-testid')
    expect(selected()).toBe('captcha-provider-aliyun')
    await wrapper.get('[data-testid="captcha-provider-tencent"]').trigger('click')
    expect(form.aliyun_captcha_enabled).toBe(false)
    Object.assign(form, { tencent_captcha_enabled: false, turnstile_enabled: true })
    await nextTick()
    expect(selected()).toBe('captcha-provider-turnstile')
    const master = wrapper.get('[data-testid="captcha-enabled-toggle"]')
    await master.trigger('click')
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(false)
    await master.trigger('click')
    expect(selected()).toBe('captcha-provider-turnstile')
    expect(form.aliyun_captcha_prefix).toBe('example')
  })

  it('commits the current draft into a replaced whitelist and preserves wildcard domains', async () => {
    const form = useSettingsForm()
    const filters = useSecurityFilters(form)
    const wrapper = mount(SecurityFilterEditor, { props: { kind: 'email', editor: filters.email } })
    const input = wrapper.get('input')
    await input.setValue('@EXAMPLE.org')
    expect(filters.registrationEmailSuffixWhitelistDraft.value).toBe('example.org')
    await input.trigger('keydown', { key: 'Enter', isComposing: true })
    expect(form.registration_email_suffix_whitelist).toEqual([])
    form.registration_email_suffix_whitelist = ['example.net']
    filters.email.commit()
    await input.trigger('paste', { clipboardData: { getData: () => '@example.org，*.EDU.CN invalid!domain.com' } })
    expect(form.registration_email_suffix_whitelist).toEqual(['example.net', 'example.org', '*.edu.cn'])
    await input.trigger('keydown', { key: 'Backspace' })
    expect(form.registration_email_suffix_whitelist).toEqual(['example.net', 'example.org'])
  })

  it('deduplicates pasted headers, reports one error and limits the form to 16 names', async () => {
    const form = useSettingsForm()
    const filters = useSecurityFilters(form)
    const wrapper = mount(SecurityFilterEditor, { props: { kind: 'headers', editor: filters.headers } })
    const input = wrapper.get('#forwarded-client-ip-headers')
    const names = Array.from({ length: 19 }, (_, i) => `X-Client-${i}`).join(';')
    await input.trigger('paste', { clipboardData: { getData: () => `bad name,CF-Connecting-IP，cf-connecting-ip\n${names}` } })
    expect(mocks.showError).toHaveBeenCalledTimes(1)
    expect(form.forwarded_client_ip_headers).toHaveLength(16)
    expect(form.forwarded_client_ip_headers.slice(0, 2)).toEqual(['Cf-Connecting-Ip', 'X-Client-0'])
    form.forwarded_client_ip_headers = []
    filters.forwardedClientIpHeaderDraft.value = 'x-real-ip'
    filters.headers.commit()
    expect(form.forwarded_client_ip_headers).toEqual(['X-Real-Ip'])
  })

  it('locks unverified rate limits and writes numbers into the latest loaded form', async () => {
    const form = useSettingsForm()
    const { headers } = useSecurityFilters(form)
    const initial = { enabled: true, user_rpm: 240, heavy_rpm: 60, public_ip_rpm: 300, exempt_admin: true }
    const wrapper = mount(NetworkSettings, {
      props: { form, headers, panelRateLimit: { form: initial, loading: false, ready: false } },
    })
    const userLimit = '[data-testid="panel-rate-limit-user-rpm"]'
    expect(wrapper.get(userLimit).element.matches(':disabled')).toBe(true)
    await wrapper.setProps({ panelRateLimit: { form: initial, loading: true, ready: false } })
    expect(wrapper.find(userLimit).exists()).toBe(false)
    const loaded = { ...initial, user_rpm: 90 }
    await wrapper.setProps({ panelRateLimit: { form: loaded, loading: false, ready: true } })
    await wrapper.get(userLimit).setValue('120')
    expect(loaded.user_rpm).toBe(120)
    expect(initial.user_rpm).toBe(240)
  })

  it('switches WeChat modes, keeps desktop credentials and copies the current API callback', async () => {
    const form = useSettingsForm()
    Object.assign(form, { wechat_connect_enabled: true, wechat_connect_open_enabled: true, wechat_connect_mp_enabled: true })
    const wrapper = mount(WeChatSettings, { props: { form } })
    await wrapper.get('[data-testid="wechat-connect-open-app-id"]').setValue('desktop')
    await wrapper.get('[data-testid="wechat-connect-mobile-enabled"]').trigger('click')
    expect(form.wechat_connect_mp_enabled).toBe(false)
    expect(form.wechat_connect_mode).toBe('mobile')
    expect(form.wechat_connect_scopes).toBe('')
    await wrapper.get('[data-testid="wechat-connect-mobile-app-secret"]').setValue('draft')
    await wrapper.get('[data-testid="wechat-connect-mp-enabled"]').trigger('click')
    expect(form.wechat_connect_mobile_enabled).toBe(false)
    expect(form.wechat_connect_open_app_id).toBe('desktop')
    expect(form.wechat_connect_mobile_app_secret).toBe('draft')
    expect(form.wechat_connect_scopes).toBe('snsapi_userinfo')
    form.api_base_url = 'https://example.test/prefix/api/v1///'
    await nextTick()
    await wrapper.get('button.btn').trigger('click')
    expect(form.wechat_connect_redirect_url).toBe('https://example.test/prefix/api/v1/auth/oauth/wechat/callback')
    expect(mocks.copyToClipboard).toHaveBeenCalledWith(form.wechat_connect_redirect_url, expect.any(String))
    const snapshot = Object.freeze({ ...form, wechat_connect_mode: 'open' })
    expect(syncWeChatConnectMode(snapshot).wechat_connect_mode).toBe('mp')
    expect(snapshot.wechat_connect_mode).toBe('open')
  })

  it('expires an open legacy key confirmation when the tab is deactivated', async () => {
    mocks.getAdminApiKey.mockResolvedValueOnce({ exists: true, masked_key: 'masked' })
    const wrapper = mount(LegacyAdminKey, {
      props: { active: true },
      global: { stubs: {
        TotpStepUpDialog: true,
        BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
      } },
    })
    await flushPromises()
    await wrapper.get('details button').trigger('click')
    expect(wrapper.find('button.btn-danger').exists()).toBe(true)
    await wrapper.setProps({ active: false })
    expect(wrapper.find('button.btn-danger').exists()).toBe(false)
    expect(mocks.regenerateAdminApiKey).not.toHaveBeenCalled()
  })
})
