import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createPinia, setActivePinia } from 'pinia'
import usageWrappedZh from '@/i18n/locales/zh/usageWrapped'
import UsageWrappedView from '../UsageWrappedView.vue'

const getUserAnnualWrappedMock = vi.fn()
const showSuccessMock = vi.fn()
const showErrorMock = vi.fn()

vi.mock('@/api/usage', () => ({
  getUserAnnualWrapped: (...args: unknown[]) => getUserAnnualWrappedMock(...args),
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ showSuccess: showSuccessMock, showError: showErrorMock }),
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
    getUserAnnualWrappedMock.mockReset()
    showSuccessMock.mockReset()
    showErrorMock.mockReset()
  })

  it('renders site summary metrics and switches skill prompt style between m3e and editorial', async () => {
    getUserAnnualWrappedMock.mockResolvedValue(sampleWrapped)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.get('[data-testid="wrapped-total-tokens"]').text()).toBe('240.9')
    expect(wrapper.text()).toContain('$5,912.40')
    expect(wrapper.text()).toContain('gpt-6.3-astra')
    expect(wrapper.get('[data-testid="wrapped-skill-prompt"]').text()).toContain('--style m3e')

    await wrapper.get('[data-testid="wrapped-style-editorial"]').trigger('click')
    expect(wrapper.get('[data-testid="wrapped-skill-prompt"]').text()).toContain('--style editorial')

    await wrapper.get('[data-testid="copy-wrapped-skill"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0]?.[0]).toContain('https://ritel.si/skills/agent-usage-wrapped/SKILL.md')
    expect(showSuccessMock).toHaveBeenCalledTimes(1)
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
})
