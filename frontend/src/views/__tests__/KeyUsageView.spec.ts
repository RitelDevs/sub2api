import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'

import KeyUsageView from '../KeyUsageView.vue'

const { showInfo, showSuccess, showError, fetchPublicSettings } = vi.hoisted(() => ({
  showInfo: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
  fetchPublicSettings: vi.fn(),
}))

const messages: Record<string, string> = {
  'keyUsage.dailyDetail': 'Daily Detail',
  'keyUsage.date': 'Date',
  'keyUsage.cacheReadTokens': 'Cache Read',
  'keyUsage.cacheWriteTokens': 'Cache Write',
  'keyUsage.walletBalance': 'Wallet Balance',
  'keyUsage.subscriptionType': 'Subscription Type',
  'keyUsage.billingType': 'Billing Type',
}

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => messages[key] ?? key,
      locale: { value: 'en' },
    }),
  }
})

const appStoreState = vi.hoisted(() => ({
  cachedPublicSettings: null as Record<string, unknown> | null,
}))

vi.mock('@/stores', () => ({
  useAppStore: () => ({
    get cachedPublicSettings() {
      return appStoreState.cachedPublicSettings
    },
    siteName: 'Sub2API',
    siteLogo: '',
    docUrl: '',
    publicSettingsLoaded: true,
    fetchPublicSettings,
    showInfo,
    showSuccess,
    showError,
  }),
}))

function stubBrowser(usage: object) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  })
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => cb(0), 0))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => usage }))
}

function mountView() {
  return mount(KeyUsageView, {
    global: { stubs: { RouterLink: { template: '<a><slot /></a>' }, LocaleSwitcher: true, Icon: true } },
  })
}

async function queryKey() {
  const wrapper = mountView()
  await wrapper.get('input').setValue('sk-test-key')
  await wrapper.get('input').trigger('keydown.enter')
  await flushPromises()
  await vi.dynamicImportSettled()
  await nextTick()
  return wrapper
}

describe('KeyUsageView daily detail', () => {
  beforeEach(() => {
    showInfo.mockReset()
    showSuccess.mockReset()
    showError.mockReset()
    fetchPublicSettings.mockReset()
    localStorage.clear()

    stubBrowser({
    mode: 'quota_limited',
    isValid: true,
    status: 'active',
    quota: {
      limit: 10,
      used: 1,
      remaining: 9,
      unit: 'USD',
    },
    usage: {
      today: {
        requests: 1,
        input_tokens: 10,
        output_tokens: 20,
        cache_creation_tokens: 0,
        cache_read_tokens: 0,
        total_tokens: 30,
        actual_cost: 0.01,
      },
      total: {
        requests: 12,
        input_tokens: 100,
        output_tokens: 200,
        cache_creation_tokens: 10,
        cache_read_tokens: 30,
        total_tokens: 340,
        actual_cost: 0.12,
      },
      rpm: 0,
      tpm: 0,
    },
    daily_usage: [
      {
        date: '2026-05-19',
        requests: 12,
        input_tokens: 100,
        output_tokens: 200,
        cache_read_tokens: 30,
        cache_write_tokens: 10,
        total_tokens: 340,
        cost: 0.15,
        actual_cost: 0.12,
      },
    ],
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  async function queryWithForm() {
    const wrapper = mountView()
    await wrapper.get('input').setValue('sk-demo')
    await wrapper.get('.key-form').trigger('submit')
    await flushPromises()
    await vi.dynamicImportSettled()
    return wrapper
  }

  it.each([
    [{ mode: 'quota_limited', rate_limits: [{ window: '1d', limit: 20, used: 5 }] }, 'keyUsage.keyDailyQuota'],
    [{ mode: 'unlimited', subscription: { daily_limit_usd: 20, daily_usage_usd: 5 } }, 'keyUsage.limitDaily'],
  ] as const)('distinguishes key and subscription day limits for %o', async (data, label) => {
    stubBrowser(data)
    const wrapper = await queryKey()
    expect(wrapper.get('[role="meter"]').attributes('aria-label')).toBe(label)
    expect(wrapper.get('.key-quota').text()).toContain('$5.00 / $20.00')
    wrapper.unmount()
  })

  it('uses inclusive calendar presets and keeps unsubmitted custom dates out of daily queries', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 2, 10, 0, 15))
    const wrapper = await queryWithForm()
    const params = () => new URL(String(vi.mocked(fetch).mock.calls.at(-1)?.[0]), window.location.origin).searchParams
    const ranges = wrapper.findAll('.key-history')[0].findAll('button[role="radio"]')
    await ranges[1].trigger('click')
    await flushPromises()
    expect(params().get('start_date')).toBe('2026-03-04')
    expect(params().get('end_date')).toBe('2026-03-10')
    await ranges[2].trigger('click')
    await flushPromises()
    expect(params().get('start_date')).toBe('2026-02-09')
    await ranges[3].trigger('click')
    const [start, end] = wrapper.findAll('input[type="date"]')
    await start.setValue('2026-03-02')
    await end.setValue('2026-03-01')
    await wrapper.get('.key-custom').trigger('submit')
    expect(wrapper.get('[role="alert"]').text()).toContain('keyUsage.invalidRange')
    expect(fetch).toHaveBeenCalledTimes(3)
    await wrapper.findAll('.key-history')[1].findAll('button[role="radio"]')[0].trigger('click')
    await flushPromises()
    expect(params().get('days')).toBe('7')
    expect(params().get('start_date')).toBe('2026-02-09')
    await start.setValue('2026-03-01')
    await wrapper.get('.key-custom').trigger('submit')
    await flushPromises()
    expect(params().get('start_date')).toBe('2026-03-01')
    expect(params().get('end_date')).toBe('2026-03-01')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('remasks the submitted key, cancels a superseded read and never shows its results for a new key', async () => {
    let finish!: (result: Response) => void
    vi.mocked(fetch).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const wrapper = await queryWithForm()
    const field = wrapper.get('.key-field input')
    const signal = vi.mocked(fetch).mock.calls[0][1]?.signal
    await field.setValue('sk-other')
    expect(signal?.aborted).toBe(true)
    await wrapper.get('.key-field [aria-pressed]').trigger('click')
    expect(field.attributes('type')).toBe('text')
    await wrapper.get('.key-form').trigger('submit')
    expect(field.attributes('type')).toBe('password')
    await flushPromises()
    await vi.dynamicImportSettled()
    finish({ ok: true, json: async () => ({ mode: 'wallet', balance: 998 }) } as Response)
    await flushPromises()
    expect(wrapper.text()).toContain('$9.00')
    expect(wrapper.text()).not.toContain('$998.00')
    await wrapper.get('.key-field button').trigger('click')
    expect(wrapper.find('.key-summary').exists()).toBe(false)
    expect((field.element as HTMLInputElement).value).toBe('')
    wrapper.unmount()
  })

  it('honors reduced motion and isolates a failed history request with a working retry', async () => {
    vi.mocked(window.matchMedia).mockImplementation(query => ({ matches: query.includes('reduced-motion'), addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList))
    const wrapper = await queryWithForm()
    expect(wrapper.get('[role="meter"] + p').text()).toContain('10%')
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('offline'))
    await wrapper.findAll('.key-history')[1].findAll('[role="radio"]')[2].trigger('click')
    await flushPromises()
    expect(wrapper.get('.key-summary').text()).toContain('$9.00')
    await wrapper.get('.key-history [role="alert"] button').trigger('click')
    await flushPromises()
    expect(String(vi.mocked(fetch).mock.calls.at(-1)?.[0])).toContain('days=90')
    expect(wrapper.text()).toContain('2026-05-19')
    wrapper.unmount()
  })

  it.each([
    { phase: 'before the first frame', elapsed: 0 },
    { phase: 'during the start delay', elapsed: 16 },
    { phase: 'during the animation', elapsed: 250 },
    { phase: 'after completion', elapsed: 1200 },
  ])('animates quota usage and stops scheduling frames on unmount $phase', async ({ elapsed }) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const requestFrame = vi.fn((cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16))
    vi.stubGlobal('requestAnimationFrame', requestFrame)
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
    const wrapper = await queryKey()
    vi.advanceTimersByTime(elapsed)
    await nextTick()
    const percentage = wrapper.get('[role="meter"] + p').text().match(/^(\d+)%/)?.[1]
    wrapper.unmount()

    if (elapsed === 250) {
      expect(Number(percentage)).toBeGreaterThan(0)
      expect(Number(percentage)).toBeLessThan(10)
    } else {
      expect(percentage).toBe(elapsed === 1200 ? '10' : '0')
    }
    expect(requestFrame).toHaveBeenCalled()
    requestFrame.mockClear()
    vi.advanceTimersByTime(1200)
    expect(requestFrame).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('renders daily usage detail rows after a successful query', async () => {
    const wrapper = await queryKey()

    const fetchMock = vi.mocked(fetch)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/v1/usage?'),
      expect.objectContaining({
        headers: { Authorization: 'Bearer sk-test-key' },
      })
    )
    expect(String(fetchMock.mock.calls[0][0])).toContain('days=30')

    expect(wrapper.find('[data-field="cache_write_tokens"]').exists()).toBe(false)
    await wrapper.get('[data-test="toggle-details"]').trigger('click')
    const text = wrapper.text()
    expect(text).toContain('Daily Detail')
    expect(text).toContain('Date')
    expect(text).toContain('Cache Read')
    expect(text).toContain('Cache Write')
    expect(text).toContain('2026-05-19')
    expect(text).toContain('12')
    expect(text).toContain('100')
    expect(text).toContain('200')
    expect(text).toContain('30')
    expect(text).toContain('10')
    expect(text).toContain('$0.12')

    wrapper.unmount()
  })

  it('queries the current local calendar date near midnight', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 6, 13, 0, 30))

    const wrapper = await queryKey()

    const requestUrl = String(vi.mocked(fetch).mock.calls[0][0])
    expect(requestUrl).toContain('start_date=2026-07-13')
    expect(requestUrl).toContain('end_date=2026-07-13')

    wrapper.unmount()
  })
})

describe('KeyUsageView subscription feature flag', () => {
  beforeEach(() => {
    localStorage.clear()
    stubBrowser({
      mode: 'wallet',
      isValid: true,
      status: 'active',
      balance: 5.5,
      usage: {
        today: { requests: 0, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 0, actual_cost: 0 },
        total: { requests: 0, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 0, actual_cost: 0 },
        rpm: 0,
        tpm: 0,
      },
      daily_usage: [],
    })
  })

  afterEach(() => {
    appStoreState.cachedPublicSettings = null
    vi.unstubAllGlobals()
  })

  it.each([
    { enabled: true, label: 'Subscription Type' },
    { enabled: false, label: 'Billing Type' },
  ])('labels the wallet row "$label" when subscriptions enabled is $enabled', async ({ enabled, label }) => {
    if (!enabled) appStoreState.cachedPublicSettings = { subscription_enabled: false }
    const wrapper = await queryKey()

    expect(wrapper.text()).toContain(label)
    expect(wrapper.text().includes('Subscription Type')).toBe(enabled)
    expect(wrapper.text()).toContain('Wallet Balance')
    wrapper.unmount()
  })
})
