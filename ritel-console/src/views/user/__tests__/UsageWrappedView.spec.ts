import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createPinia, setActivePinia } from 'pinia'
import { i18n as sharedI18n } from '@/i18n'
import usageWrappedZh from '@/i18n/locales/zh/usageWrapped'
import UsageWrappedView from '../UsageWrappedView.vue'

enableAutoUnmount(afterEach)
const auth = reactive({ user: { id: 1, usage_wrapped_enabled: true }, sessionIdentity: 'native:1', isSessionPending: false })
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
const getUserAnnualWrappedMock = vi.fn()
const showSuccessMock = vi.fn()
const showErrorMock = vi.fn()

vi.mock('@/api/usage', () => ({
  getUserAnnualWrapped: (...args: unknown[]) => getUserAnnualWrappedMock(...args),
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ cachedPublicSettings: {}, showSuccess: showSuccessMock, showError: showErrorMock }),
}))

const sampleWrapped = {
  scope: 'site_only' as const,
  year: 2026,
  timezone: 'Asia/Shanghai',
  generated_at: '2027-01-01T00:00:00Z',
  summary: {
    total_tokens: 24_085_000_000,
    input_tokens: 1_412_000_000,
    cache_read_tokens: 22_190_000_000,
    cache_creation_tokens: 345_000_000,
    output_tokens: 138_000_000,
    cache_hit_rate: 92.7,
    requests: 142_860,
    active_days: 218,
    longest_streak: 64,
    total_cost: 16_420.85,
    actual_cost: 5_912.4,
    wallet_debit: 3_128.125,
    subscription_cost: 2_104.8,
    image_count: 184,
    video_count: 0,
    first_request_at: '2026-01-12T04:22:10Z',
    peak_day: '2026-12-23',
    peak_day_tokens: 1_185_000_000,
    peak_month: 12,
  },
  monthly: Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    tokens: idx === 11 ? 7_235_000_000 : 1_000_000_000,
    requests: idx === 11 ? 39_550 : 9_000,
    total_cost: 1000,
    actual_cost: 400,
    top_model: idx === 11 ? 'gpt-6.3-astra' : 'gpt-6.1-sol',
  })),
  top_models: [
    { model: 'gpt-6.3-astra', tokens: 7_820_000_000, share: 32.5, requests: 41_820, total_cost: 5420.1, actual_cost: 1680.4 },
    { model: 'gpt-6.1-sol', tokens: 5_940_000_000, share: 24.7, requests: 36_110, total_cost: 2680.4, actual_cost: 1024.15 },
  ],
}

function mountView() {
  setActivePinia(createPinia())
  const i18n = createI18n({
    legacy: false,
    locale: 'zh',
    messages: { zh: { ...usageWrappedZh, common: { refresh: '刷新', noData: '暂无数据', loading: '加载中' } } },
  })
  return mount(UsageWrappedView, {
    global: {
      plugins: [i18n],
      stubs: {
        AppLayout: { template: '<div><slot name="actions" /><slot /></div>' },
        RouterLink: { template: '<a><slot /></a>' },
      },
    },
  })
}

describe('UsageWrappedView', () => {
  beforeEach(() => {
    sharedI18n.global.mergeLocaleMessage('en', { common: { copyFailed: 'Copy failed' } })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2027, 0, 2))
    vi.stubGlobal('isSecureContext', true)
    vi.stubEnv('VITE_WRAPPED_SKILL_READY', 'true')
    auth.user.id = 1
    auth.isSessionPending = false
    auth.sessionIdentity = 'native:1'
    localStorage.setItem('auth_user', JSON.stringify(auth.user))
    localStorage.setItem('auth_token', 'mock-user')
    getUserAnnualWrappedMock.mockReset()
    showSuccessMock.mockReset()
    showErrorMock.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    localStorage.removeItem('auth_user')
    localStorage.removeItem('auth_token')
  })

  it('renders site summary metrics and switches skill prompt style between m3e and editorial', async () => {
    getUserAnnualWrappedMock.mockResolvedValue(sampleWrapped)
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })

    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.get('[data-testid="wrapped-total-tokens"]').text()).toBe('240.9')
    expect(wrapper.text()).toContain('$5,912.40')
    expect(wrapper.get('[data-testid="wrapped-wallet"]').text()).toContain('$3,128.125')
    expect(wrapper.get('dl').text()).toContain('套餐用量费用$2,104.80')
    expect(wrapper.text()).toContain('gpt-6.3-astra')
    expect(wrapper.get('[data-testid="wrapped-skill-prompt"]').text()).toContain('--style m3e')

    await wrapper.get('[data-testid="wrapped-style-editorial"]').trigger('click')
    expect(wrapper.get('[data-testid="wrapped-skill-prompt"]').text()).toContain('--style editorial')

    await wrapper.get('[data-testid="copy-wrapped-skill"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0]?.[0]).toContain('https://ritel.si/skills/agent-usage-wrapped/SKILL.md')
    expect(showSuccessMock).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0]?.[0]).not.toMatch(/gpt-6|5912|24,085|mock-user/)
    await wrapper.get('[data-testid="wrapped-style-m3e"]').trigger('click')
    expect(wrapper.get('[data-testid="copy-wrapped-skill"]').text()).toContain('复制指令给 Agent')
  })

  it('separates personal receipts from plan usage, other costs and legacy gaps', async () => {
    const summary = { ...sampleWrapped.summary, wallet_debit: 1.125, subscription_cost: 2, actual_cost: 6.875, total_cost: 18 }
    getUserAnnualWrappedMock.mockResolvedValueOnce({ ...sampleWrapped, summary })
      .mockResolvedValueOnce({ ...sampleWrapped, year: 2025, summary: { ...summary, wallet_debit: 0 } })
      .mockResolvedValueOnce({ ...sampleWrapped, year: 2024, summary: { ...summary, wallet_debit: undefined, subscription_cost: undefined } })
    const wrapper = mountView()
    await flushPromises()
    const wallet = () => wrapper.get('[data-testid="wrapped-wallet"]').text()
    expect(wallet()).toContain('$1.125')
    expect(wallet()).not.toMatch(/6\.875|4\.875/)
    expect(wrapper.get('dl').text()).toContain('套餐用量费用$2.00')
    expect(wrapper.get('dl').text()).toContain('用量记录费用$6.875')
    await wrapper.get('select').setValue('2025')
    await flushPromises()
    expect(wallet()).toContain('$0.00')
    expect(wallet()).toContain('未查到个人扣款凭据')
    await wrapper.get('select').setValue('2024')
    await flushPromises()
    expect(wallet()).toContain('未提供扣款数据')
    expect(wallet()).not.toContain('$')
    expect(wrapper.get('dl').text()).toContain('套餐用量费用—')
  })

  it('offers only an offline prompt while public files are unconfirmed', async () => {
    vi.stubEnv('VITE_WRAPPED_SKILL_READY', undefined)
    getUserAnnualWrappedMock.mockResolvedValue(sampleWrapped)
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.get('pre').text()).not.toContain('https://')
    expect(wrapper.get('pre').text()).toContain('references/design-spec.md')
    expect(wrapper.find('a[target="_blank"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('$5,912.40')
  })

  it('renders empty state when account has zero requests in selected year while keeping skill prompt', async () => {
    getUserAnnualWrappedMock.mockResolvedValue({
      ...sampleWrapped,
      summary: { ...sampleWrapped.summary, total_tokens: 0, requests: 0, active_days: 0, peak_month: 0, peak_day: null, peak_day_tokens: 0 },
      monthly: Array.from({ length: 12 }, (_, idx) => ({ month: idx + 1, tokens: 0, requests: 0, total_cost: 0, actual_cost: 0, top_model: '' })),
      top_models: [],
    })

    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.text()).toContain('在本站暂无调用记录')
    expect(wrapper.get('[data-testid="wrapped-skill-prompt"]').text()).toContain('https://ritel.si/skills/agent-usage-wrapped/')
  })

  it('clears old data on year change, rejects mismatched replies and retries without cache', async () => {
    getUserAnnualWrappedMock.mockResolvedValueOnce(sampleWrapped).mockResolvedValueOnce(sampleWrapped)
      .mockResolvedValueOnce({ ...sampleWrapped, year: 2025 }).mockRejectedValueOnce(new Error('offline'))
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('select').setValue('2025')
    await flushPromises()
    expect(wrapper.text()).not.toContain('$5,912.40')
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(getUserAnnualWrappedMock).toHaveBeenLastCalledWith(expect.objectContaining({ year: 2025, nocache: 1 }), expect.anything())
    expect(wrapper.text()).toContain('$5,912.40')
    await wrapper.get('button[aria-label="刷新"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('重新加载')
    expect(wrapper.get('pre').text()).toContain('machine-local-2025.json')
  })

  it('waits for identity, discards a late response and clears another tab’s stale account', async () => {
    auth.isSessionPending = true
    let finish!: (value: typeof sampleWrapped) => void
    getUserAnnualWrappedMock.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce({ ...sampleWrapped, summary: { ...sampleWrapped.summary, actual_cost: 0.04, wallet_debit: 0.003, subscription_cost: 0 } })
    const wrapper = mountView()
    await flushPromises()
    expect(getUserAnnualWrappedMock).not.toHaveBeenCalled()
    auth.isSessionPending = false
    await flushPromises()
    auth.user.id = 2
    auth.sessionIdentity = 'native:2'
    localStorage.setItem('auth_user', JSON.stringify(auth.user))
    await flushPromises()
    finish(sampleWrapped)
    await flushPromises()
    expect(wrapper.text()).toContain('$0.003')
    expect(wrapper.text()).not.toContain('$5,912.40')
    localStorage.setItem('auth_user', '{"id":3}')
    window.dispatchEvent(new StorageEvent('storage', { key: 'auth_user' }))
    await flushPromises()
    expect(wrapper.text()).not.toContain('$0.003')
    expect(wrapper.find('pre').exists()).toBe(false)
    expect(wrapper.find('a[href*="ritel.si"]').exists()).toBe(false)
    expect(getUserAnnualWrappedMock).toHaveBeenCalledTimes(2)
  })

  it('refuses other scopes and incomplete payloads instead of reporting no activity', async () => {
    getUserAnnualWrappedMock.mockResolvedValueOnce({ ...sampleWrapped, scope: 'local' })
      .mockResolvedValueOnce({ ...sampleWrapped, summary: {} })
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('重新加载')
    expect(wrapper.text()).not.toContain('在本站暂无调用记录')
  })

  it('tracks the keyboard-focused month and reports failed copying honestly', async () => {
    getUserAnnualWrappedMock.mockResolvedValue(sampleWrapped)
    vi.stubGlobal('isSecureContext', false)
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('button[aria-label^="2026 年 01 月"]').trigger('focus')
    expect(wrapper.get('[role="status"]').text()).toContain('01 月')
    await wrapper.get('[data-testid="copy-wrapped-skill"]').trigger('click')
    await flushPromises()
    expect(showSuccessMock).not.toHaveBeenCalled()
    expect(showErrorMock).toHaveBeenCalledOnce()
    expect(wrapper.get('pre').isVisible()).toBe(true)
  })
})
