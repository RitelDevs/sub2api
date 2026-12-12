import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, enableAutoUnmount } from '@vue/test-utils'
import { reactive, ref } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import DashboardView from '../DashboardView.vue'
import type { ApiKey, Group, PublicSettings } from '@/types'
import { formatLocalDate } from '@/utils/dateRange'
import { calendarDays, overviewDates, quotaReading } from '@/design/console/prism/workspace/overview'

const api = vi.hoisted(() => ({ stats: vi.fn(), trend: vi.fn(), listKeys: vi.fn(), createKey: vi.fn(), groups: vi.fn(), recent: vi.fn(), errors: vi.fn(), subscriptions: vi.fn(), user: vi.fn() }))
const auth = reactive({ user: { id: 1, balance: 25 } as { id: number; balance?: number }, token: 'first', isSimpleMode: false, refreshUserIfCurrent: api.user })
const app = reactive({ cachedPublicSettings: { subscription_enabled: true, payment_enabled: true, allow_user_view_error_requests: true } as Partial<PublicSettings> })
const locale = ref('en')
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('vue-i18n', async () => ({ ...(await vi.importActual<typeof import('vue-i18n')>('vue-i18n')), useI18n: () => ({ locale, t: (key: string) => key }) }))
vi.mock('@/api/usage', () => ({ usageAPI: { getDashboardTodayStats: api.stats, getDashboardTrend: api.trend, query: api.recent, listMyErrorRequests: api.errors } }))
vi.mock('@/api/keys', () => ({ keysAPI: { list: api.listKeys, create: api.createKey } }))
vi.mock('@/api/groups', () => ({ userGroupsAPI: { getAvailable: api.groups } }))
vi.mock('@/api/subscriptions', () => ({ getSubscriptionSummary: api.subscriptions }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('@/components/keys/UseKeyModal.vue', () => ({ default: { props: ['apiKey', 'keyRecord', 'platform', 'show'], emits: ['close'], template: '<div data-test="use-dialog">{{ keyRecord.name }} {{ platform }}<button @click="$emit(\'close\')">Close</button></div>' } }))
vi.mock('@/components/user/UserErrorDetailModal.vue', () => ({ default: { template: '<div />' } }))
enableAutoUnmount(afterEach)
const group = { id: 12, name: 'OpenAI default', platform: 'openai', status: 'active' } as Group
function key(overrides: Partial<ApiKey> = {}): ApiKey {
  return { id: 4, key: 'test-key', name: 'Production', status: 'active', expires_at: null, quota: 0, quota_used: 0, group_id: 12, group, created_at: '2026-10-25T12:00:00Z', ...overrides } as ApiKey
}
const statistics = { total_api_keys: 1, active_api_keys: 1, today_requests: 4, today_tokens: 1800, today_actual_cost: 0.25 }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r }); return { promise, resolve } }
async function render(url = '/dashboard?appearance=classic') {
  const router = createRouter({ history: createMemoryHistory(), routes: ['/dashboard', '/usage', '/keys', '/purchase', '/subscriptions', '/affiliate'].map(path => ({ path, component: { template: '<div />' } })) })
  await router.push(url); await router.isReady()
  const wrapper = mount(DashboardView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}
beforeEach(() => {
  vi.resetAllMocks()
  auth.user = { id: 1, balance: 25 }; auth.token = 'first'; auth.isSimpleMode = false
  app.cachedPublicSettings = { subscription_enabled: true, payment_enabled: true, allow_user_view_error_requests: true }; locale.value = 'en'
  api.stats.mockResolvedValue(statistics)
  api.user.mockResolvedValue({ id: 1, balance: 25 })
  api.listKeys.mockResolvedValue({ total: 1, items: [key()] })
  api.createKey.mockResolvedValue(key({ id: 8, name: 'OpenAI Key' }))
  api.groups.mockResolvedValue([group])
  api.recent.mockResolvedValue({ total: 1, items: [{ id: 9, request_id: 'r9', model: 'gpt-test', created_at: '2026-10-25T10:00:00Z', input_tokens: 10, output_tokens: 2, cache_creation_tokens: 3, cache_read_tokens: 5, duration_ms: 1400, total_cost: 0.5, actual_cost: 0.25 }] })
  api.errors.mockResolvedValue({ total: 0, items: [] })
  api.subscriptions.mockResolvedValue({ active_count: 0, subscriptions: [] })
})

describe('overview quick workflow', () => {
  it('defaults the personal dashboard to Spectrum and preserves a direct classic route', async () => {
    api.trend.mockResolvedValue({ trend: [] })
    const wrapper = await render('/dashboard')
    await vi.waitFor(() => expect(wrapper.find('.po-home').exists()).toBe(true))
    expect(wrapper.find('.ag-v2-greeting-row .connect-launch').exists()).toBe(true)
    expect(wrapper.find('.po-lower .po-recent').exists()).toBe(true)
    expect(wrapper.find('.po-lower .po-quotas').exists()).toBe(true)
    expect(wrapper.find('.po-lower + .po-activity').exists()).toBe(true)
    const trigger = wrapper.get('.connect-launch')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('.connect-strip').attributes('id')).toBe(trigger.attributes('aria-controls'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(api.createKey).not.toHaveBeenCalled()
    await wrapper.vm.$router.push('/dashboard?appearance=classic')
    await flushPromises()
    expect(wrapper.find('.po-home').exists()).toBe(false)
    expect(wrapper.find('.dashboard-overview').exists()).toBe(true)
    expect(api.trend).toHaveBeenCalledOnce()
  })
  async function renderPrism() {
    api.trend.mockResolvedValue({ trend: [] })
    const wrapper = await render('/dashboard?appearance=prism')
    await vi.waitFor(() => expect(wrapper.find('.connect-launch').exists()).toBe(true))
    await wrapper.get('.connect-launch').trigger('click')
    return wrapper
  }
  it('connects an existing usable key, then links to its own requests without claiming success', async () => {
    api.listKeys.mockResolvedValue({ total: 2, items: [key({ id: 8, status: 'expired' }), key({ id: 4, name: 'Live key' })] })
    const wrapper = await renderPrism()
    const today = formatLocalDate(new Date())
    expect(wrapper.get('[data-summary="wallet"]').attributes('href')).toBe('/purchase')
    for (const name of ['cost', 'calls']) {
      expect(wrapper.get(`[data-summary="${name}"]`).attributes('href')).toContain(`start_date=${today}&end_date=${today}`)
    }
    expect(wrapper.find('.prism-command').exists()).toBe(false)
    expect(api.groups).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('test-key')
    await wrapper.get('.connect-action').trigger('click')
    expect(wrapper.get('[data-test="use-dialog"]').text()).toContain('Live key')
    await wrapper.get('[data-test="use-dialog"] button').trigger('click')
    expect(wrapper.get('.connect-check').attributes('href')).toContain('api_key_id=4')
    expect(api.createKey).not.toHaveBeenCalled()
  })
  it('creates the first key for an eligible group, keeping the connection dialog open across the transition', async () => {
    api.listKeys.mockResolvedValue({ total: 0, items: [] })
    api.groups.mockResolvedValue([{ ...group, id: 52, status: 'inactive' }, group])
    const wrapper = await renderPrism()
    expect(wrapper.findAll('.connect-strip option')).toHaveLength(1)
    await wrapper.get('.connect-action').trigger('click')
    await flushPromises()
    expect(api.createKey).toHaveBeenCalledWith('OpenAI Key', 12)
    expect(wrapper.get('[data-test="use-dialog"]').text()).toContain('OpenAI Key')
    expect(wrapper.get('.connect-strip select').element).toHaveProperty('value', '8')
    await wrapper.get('[data-test="use-dialog"] button').trigger('click')
    expect(wrapper.get('.connect-check').attributes('href')).toContain('api_key_id=8')
  })
  it('prevents accidental creation on unreadable keys and distinguishes a group outage from no groups', async () => {
    api.listKeys.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ total: 0, items: [] })
    api.groups.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([])
    const wrapper = await renderPrism()
    expect(wrapper.find('.connect-action').exists()).toBe(false)
    expect(api.groups).not.toHaveBeenCalled()
    await wrapper.get('.connect-strip [role="alert"] button').trigger('click'); await flushPromises()
    expect(api.groups).toHaveBeenCalledOnce()
    await wrapper.get('.connect-strip [role="alert"] button').trigger('click'); await flushPromises()
    expect(wrapper.get('.connect-strip').text()).toContain('No available platform groups')
    expect(api.createKey).not.toHaveBeenCalled()
  })
  it('offers key management when a rolling quota is exhausted and names its reset time', async () => {
    const reset = new Date(Date.now() + 3_600_000).toISOString()
    api.listKeys.mockResolvedValue({ total: 1, items: [key({ rate_limit_1d: 3, usage_1d: 3, reset_1d_at: reset })] })
    app.cachedPublicSettings.payment_enabled = false
    const wrapper = await renderPrism()
    expect(wrapper.find('a[href="/purchase"]').exists()).toBe(false)
    expect(wrapper.get('.connect-action').attributes('href')).toBe('/keys?appearance=prism')
    expect(wrapper.get('.connect-warning').text()).toContain('Daily limit reached')
    expect(wrapper.get('.connect-warning').text()).toContain('Resets')
    expect(wrapper.find('[data-test="use-dialog"]').exists()).toBe(false)
  })
  it('unblocks quick connect and the remaining quota when the limit resets on an open page', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2026, 11, 12, 10))
      api.listKeys.mockResolvedValue({ total: 1, items: [key({ rate_limit_5h: 8, usage_5h: 8, reset_5h_at: new Date(Date.now() + 2000).toISOString() })] })
      api.trend.mockResolvedValue({ trend: [] })
      const wrapper = await render('/dashboard')
      await wrapper.get('.connect-launch').trigger('click')
      expect(wrapper.get('.connect-warning').text()).toContain('5-hour limit reached')
      await vi.advanceTimersByTimeAsync(2100)
      expect(wrapper.find('.connect-warning').exists()).toBe(false)
      expect(wrapper.get('.connect-action').text()).toContain('Configure client')
      expect(wrapper.get('.po-key-row strong').text()).toBe('100%')
      expect(api.listKeys).toHaveBeenCalledOnce()
      expect(api.trend).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })
  it('respects failure visibility and lets the latest failure open the matching model, date and status', async () => {
    api.errors.mockResolvedValue({ items: [{ id: 7, status_code: 429, model: 'test-model', created_at: '2026-11-01T13:00:00Z' }] })
    const wrapper = await renderPrism()
    const failure = wrapper.get('[data-request="error:7"] .dashboard-failure')
    expect(failure.attributes('href')).toContain('tab=errors&status_code=429&model=test-model')
    expect(failure.text()).toContain('Latest request failed')
    expect(wrapper.findAll('a[href*="tab=errors"]')).toHaveLength(1)
    app.cachedPublicSettings.allow_user_view_error_requests = false
    await flushPromises()
    expect(wrapper.find('.dashboard-failure').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('test-model')
  })
  it.each(['prism', 'classic'])('shows successful requests while errors load and retries only the failed source in %s', async appearance => {
    const pending = deferred<void>()
    api.errors.mockImplementationOnce(async () => {
      await pending.promise
      throw new Error('Error history unavailable')
    })
    api.trend.mockResolvedValue({ trend: [] })
    const wrapper = await render(`/dashboard?appearance=${appearance}`)
    const recent = wrapper.get('section[aria-labelledby="recent-title"]')
    expect(recent.get('[data-request="usage:9"]').text()).toContain('gpt-test')
    expect(recent.text()).not.toContain('No requests yet')
    pending.resolve()
    await flushPromises()
    expect(recent.get('[data-request="usage:9"]').text()).toContain('gpt-test')
    await recent.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(api.errors).toHaveBeenCalledTimes(2)
    expect(api.recent).toHaveBeenCalledOnce()
    expect(recent.find('[role="alert"]').exists()).toBe(false)
  })
  it('keeps failures visible when usage is unavailable without claiming the latest request failed', async () => {
    api.recent.mockRejectedValueOnce(new Error('Usage unavailable'))
    api.errors.mockResolvedValue({ items: [{ id: 7, status_code: 429, model: 'failed', created_at: '2026-11-01T13:00:00Z' }] })
    const wrapper = await renderPrism()
    expect(wrapper.find('[data-request="error:7"]').exists()).toBe(true)
    expect(wrapper.find('.dashboard-failure').exists()).toBe(false)
    await wrapper.get('.po-recent [role="alert"] button').trigger('click')
    await flushPromises()
    expect(api.recent).toHaveBeenCalledTimes(2)
    expect(api.errors).toHaveBeenCalledOnce()
    expect(wrapper.find('.dashboard-failure').exists()).toBe(true)
    expect(wrapper.findAll('[data-request]')).toHaveLength(2)
  })
  it('cancels hidden error history immediately and aborts remaining requests on navigation', async () => {
    const errors = deferred<{ items: unknown[] }>()
    api.errors.mockReturnValueOnce(errors.promise)
    api.listKeys.mockReturnValueOnce(new Promise(() => {}))
    api.recent.mockReturnValueOnce(new Promise(() => {}))
    const wrapper = await renderPrism()
    const errorsSignal = api.errors.mock.calls[0][1].signal
    const usageSignal = api.recent.mock.calls[0][1].signal
    const keysSignal = api.listKeys.mock.calls[0][3].signal
    app.cachedPublicSettings.allow_user_view_error_requests = false
    await flushPromises()
    expect(errorsSignal.aborted).toBe(true)
    expect(usageSignal.aborted).toBe(false)
    expect(api.recent).toHaveBeenCalledOnce()
    errors.resolve({ items: [{ id: 7, model: 'private', created_at: '2026-11-01T13:00:00Z' }] })
    await flushPromises()
    expect(wrapper.text()).not.toContain('private')
    wrapper.unmount()
    expect(usageSignal.aborted).toBe(true)
    expect(keysSignal.aborted).toBe(true)
  })
  it('retries a failed summary without restarting the chart or recent requests', async () => {
    api.stats.mockRejectedValueOnce(new Error('Summary unavailable'))
    const wrapper = await renderPrism()
    await wrapper.get('.po-retry button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('4')
    expect(api.stats).toHaveBeenCalledTimes(2)
    expect(api.trend).toHaveBeenCalledOnce()
    expect(api.recent).toHaveBeenCalledOnce()
    expect(api.listKeys).toHaveBeenCalledOnce()
    expect(api.user).toHaveBeenCalledOnce()
  })
  it('uses sparse daily buckets, preserves leap day and distinguishes unknown, reset and unlimited quota', () => {
    const day = { date: '2028-02-29', requests: 2, total_tokens: 20, actual_cost: .55 }
    const dates = calendarDays('2028-03-01', 7, [day])
    expect(dates).toHaveLength(7)
    expect(dates[0].date).toBe('2028-02-24')
    expect(dates[5]).toEqual(day)
    expect(dates[6].requests).toBe(0)
    expect(quotaReading(key({ quota: 0 }), 'total')).toEqual({ kind: 'unlimited' })
    expect(quotaReading(key(), '5h')).toEqual({ kind: 'unknown' })
    expect(quotaReading(key({ rate_limit_5h: 8, usage_5h: 7, reset_5h_at: '2020-01-01T00:00:00Z' }), '5h', Date.UTC(2026, 1, 2))).toEqual({ kind: 'finite', left: 8, percent: 100 })
  })
  it('reuses the daily series for spending periods and opens requests for the selected day', async () => {
    const today = formatLocalDate(new Date())
    const first = overviewDates(today, 30)[0]
    const middle = overviewDates(today, 14)[0]
    const point = { requests: 8, total_tokens: 123, total_cost: 900, actual_cost: .123456 }
    api.trend.mockResolvedValue({ trend: [first, middle, today].map(date => ({ ...point, date })) })
    const wrapper = await render('/dashboard?appearance=prism')
    await vi.waitFor(() => expect(wrapper.findAll('.positions button')).toHaveLength(7))
    const canvas = wrapper.get('canvas.trace').element
    expect(wrapper.get('[data-summary="tokens"] strong').text()).toBe('123')
    expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('8')
    expect(wrapper.get('[data-summary="cost"] strong').text()).toBe('$0.123456')
    expect(api.stats).not.toHaveBeenCalled()
    expect(wrapper.get('.po-spending-head strong').text()).toBe('$0.123456')
    await wrapper.get('[data-range="14"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.positions button')).toHaveLength(14)
    expect(wrapper.get('.po-spending-head strong').text()).toBe('$0.246912')
    expect(wrapper.get('.po-spending-head a').attributes('href')).toBe(`/usage?appearance=prism&view=analysis&start_date=${middle}&end_date=${today}`)
    await wrapper.get('[data-range="30"]').trigger('click')
    expect(wrapper.findAll('.positions button')).toHaveLength(30)
    expect(wrapper.get('.po-spending-head strong').text()).toBe('$0.370368')
    expect(wrapper.get('canvas.trace').element).toBe(canvas)
    expect(wrapper.findAll('[data-date]')).toHaveLength(7)
    expect(api.trend.mock.calls.map(([params]) => params.start_date)).toEqual([overviewDates(today, 7)[0], first])
    await wrapper.get('.positions button').trigger('click')
    await flushPromises()
    expect(wrapper.vm.$route.query).toMatchObject({ appearance: 'prism', view: 'records', start_date: first, end_date: first })
  })
  it('refreshes the three summary metrics from one fresh daily series, including real zeros', async () => {
    const date = formatLocalDate(new Date())
    api.trend.mockResolvedValueOnce({ trend: [{ date, requests: 9, total_tokens: 12, actual_cost: .00000014 }] })
      .mockResolvedValueOnce({ trend: [{ date, requests: 0, total_tokens: 0, actual_cost: 0 }] })
    const wrapper = await render('/dashboard')
    await vi.waitFor(() => expect(wrapper.find('.po-home').exists()).toBe(true))
    expect(wrapper.get('[data-summary="cost"] strong').text()).toBe('$0.00000014')
    wrapper.getComponent({ name: 'PrismOverview' }).vm.$emit('refresh')
    await flushPromises()
    expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('0')
    expect(wrapper.get('[data-summary="tokens"] strong').text()).toBe('0')
    expect(api.trend).toHaveBeenCalledTimes(2)
    expect(api.stats).not.toHaveBeenCalled()
  })
  it('updates the summary when a later range brings a newer reading for today', async () => {
    const date = formatLocalDate(new Date())
    api.trend.mockResolvedValueOnce({ trend: [{ date, requests: 2, total_tokens: 75, actual_cost: .3 }] })
      .mockResolvedValueOnce({ trend: [{ date, requests: 5, total_tokens: 125, actual_cost: .4 }] })
    const wrapper = await render('/dashboard')
    await wrapper.get('[data-range="30"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('.po-spending-head strong').text()).toBe('$0.40')
    expect(wrapper.get('[data-summary="cost"] strong').text()).toBe('$0.40')
    expect(wrapper.get('[data-summary="tokens"] strong').text()).toBe('125')
    expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('5')
    expect(api.stats).not.toHaveBeenCalled()
  })
  it.each(['prism', 'classic'])('revalidates today only once on return across midnight in %s', async appearance => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date(2026, 11, 12, 23, 59))
      api.trend.mockImplementation(async ({ end_date }) => ({ trend: [{ date: end_date, requests: 5, total_tokens: 125, actual_cost: .4 }] }))
      const wrapper = await render(`/dashboard?appearance=${appearance}`)
      vi.setSystemTime(new Date(2026, 11, 13, 1, 30))
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('pageshow'))
      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()
      if (appearance === 'prism') {
        expect(api.trend).toHaveBeenCalledTimes(2)
        expect(wrapper.get('[data-summary="cost"]').attributes('href')).toContain('start_date=2026-12-13&end_date=2026-12-13')
        expect(wrapper.get('[data-testid="home-greeting"]').text()).toContain('Good morning')
        expect(api.stats).not.toHaveBeenCalled()
      } else {
        expect(api.stats).toHaveBeenCalledTimes(2)
        expect(api.trend).not.toHaveBeenCalled()
      }
      expect(api.recent).toHaveBeenCalledOnce()
      expect(api.user).toHaveBeenCalledOnce()
      wrapper.unmount()
      expect(api.trend.mock.calls.length + api.stats.mock.calls.length).toBe(2)
      vi.setSystemTime(new Date(2026, 11, 14, 1, 30))
      window.dispatchEvent(new Event('focus'))
      expect(api.trend).toHaveBeenCalledTimes(appearance === 'prism' ? 2 : 0)
      expect(api.stats).toHaveBeenCalledTimes(appearance === 'classic' ? 2 : 0)
    } finally { vi.useRealTimers() }
  })
  it('uses the next local midnight to replace an in-flight series even without a focus event', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2026, 11, 12, 23, 59, 59, 900))
      const old = deferred<{ trend: unknown[] }>()
      api.trend.mockReturnValueOnce(old.promise).mockResolvedValueOnce({
        trend: [{ date: '2026-12-13', requests: 1, total_tokens: 125, actual_cost: .4 }],
      })
      const wrapper = await render('/dashboard')
      await vi.advanceTimersByTimeAsync(500)
      expect(api.trend).toHaveBeenCalledTimes(2)
      expect(api.trend.mock.calls[0][1].signal.aborted).toBe(true)
      old.resolve({ trend: [{ date: '2026-12-12', requests: 55, total_tokens: 125, actual_cost: 1 }] })
      await flushPromises()
      expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('1')
      expect(wrapper.findAll('[data-date]')).toHaveLength(7)
      expect(api.stats).not.toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })
  it('does not silently turn a partial summary into unusable readings', async () => {
    api.trend.mockResolvedValue({ trend: [] })
    api.stats.mockResolvedValueOnce({ today_requests: 4, today_actual_cost: 0 })
    const wrapper = await render('/dashboard')
    expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('4')
    expect(wrapper.get('[data-summary="cost"] strong').text()).toBe('$0.00')
    expect(wrapper.get('[data-summary="tokens"] strong').text()).toBe('—')
    await wrapper.get('.po-retry button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-summary="tokens"] strong').text()).toBe('1,800')
    expect(api.stats).toHaveBeenCalledTimes(2)
    expect(api.trend).toHaveBeenCalledOnce()
  })
  it('rejects a truncated response instead of displaying an unrequested week as zero spend', async () => {
    const date = formatLocalDate(new Date())
    api.trend.mockResolvedValueOnce({ start_date: date, end_date: date, trend: [] })
    const wrapper = await render('/dashboard')
    expect(wrapper.find('.po-spending [role="alert"]').exists()).toBe(true)
    expect(wrapper.find('.po-spending-head strong').exists()).toBe(false)
    expect(wrapper.findAll('[data-date]')).toHaveLength(0)
    expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('4')
  })
  it('keeps the newer summary, spending and activity in sync when a slow series arrives', async () => {
    const pending = deferred<{ trend: { date: string; requests: number; total_tokens: number; actual_cost: number }[] }>()
    api.trend.mockReturnValueOnce(pending.promise)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const wrapper = await render('/dashboard')
      await vi.dynamicImportSettled()
      expect(api.stats).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1500)
      expect(api.stats).toHaveBeenCalledOnce()
      pending.resolve({ trend: [{ date: formatLocalDate(new Date()), requests: 99, total_tokens: 10, actual_cost: 9 }] })
      await flushPromises()
      expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('4')
      expect(wrapper.get('.po-spending-head strong').text()).toBe('$0.25')
      expect(wrapper.get('.ag-v2-hero-num').attributes('title')).toBe('4')
      expect(wrapper.get(`[data-date="${formatLocalDate(new Date())}"]`).attributes('aria-label')).toContain('1,800')
      expect(api.stats).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })
  it('fills the current day from a successful fallback without replacing other days', async () => {
    const [yesterday, today] = overviewDates(formatLocalDate(new Date()), 7).slice(-2)
    api.trend.mockResolvedValue({ trend: [{ date: yesterday, requests: 11, total_tokens: 90, actual_cost: 2 }] })
    const wrapper = await render('/dashboard')
    expect(wrapper.get('.po-spending-head strong').text()).toBe('$2.25')
    expect(wrapper.get('.ag-v2-hero-num').attributes('title')).toBe('15')
    expect(wrapper.get(`[data-date="${today}"]`).attributes('aria-label')).toContain('1,800')
    expect(api.stats).toHaveBeenCalledOnce()
    expect(api.trend).toHaveBeenCalledOnce()
  })
  it('resets the quota selector when a refreshed key list drops its daily window', async () => {
    api.listKeys.mockResolvedValueOnce({ items: [key({ rate_limit_1d: 10, usage_1d: 5 })] })
    const wrapper = await renderPrism()
    await wrapper.get('.po-quota-window').setValue('1d')
    await wrapper.get('.po-meta button').trigger('click')
    await flushPromises()
    expect((wrapper.get('.po-quota-window').element as HTMLSelectElement).value).toBe('5h')
  })
  it('recovers today from a valid late trend when the independent summary fails', async () => {
    const date = formatLocalDate(new Date())
    const point = { date, requests: 19, total_tokens: 885, actual_cost: 0.213 }
    const pending = deferred<{ trend: typeof point[] }>()
    api.trend.mockReturnValueOnce(pending.promise)
    api.stats.mockRejectedValueOnce(new Error('timeout'))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const wrapper = await render('/dashboard')
      await vi.dynamicImportSettled()
      await vi.advanceTimersByTimeAsync(600)
      expect(api.stats).toHaveBeenCalledOnce()
      expect(api.stats.mock.calls[0][0]).toMatchObject({ timezone: expect.any(String) })
      pending.resolve({ trend: [point] })
      await flushPromises()
      expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('19')
      expect(wrapper.find('.po-retry').exists()).toBe(false)
    } finally { vi.useRealTimers() }
  })
  it('rejects a previous user’s late daily response after the account changes', async () => {
    const date = formatLocalDate(new Date())
    const pending = deferred<{ trend: { date: string; requests: number; total_tokens: number; actual_cost: number }[] }>()
    const point = { date, requests: 2, total_tokens: 12, actual_cost: 1 }
    api.trend.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ trend: [point] })
    const wrapper = await render('/dashboard')
    auth.user = { id: 2 }
    await flushPromises()
    pending.resolve({ trend: [{ ...point, requests: 99 }] })
    await flushPromises()
    expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('2')
    expect(api.stats).not.toHaveBeenCalled()
  })
  it('falls back on day rollover without using yesterday’s row for today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date(2026, 11, 11, 23, 59))
      const date = formatLocalDate(new Date())
      api.trend.mockImplementationOnce(async () => {
        vi.setSystemTime(new Date(2026, 11, 12, 0, 1))
        return { trend: [{ date, requests: 9, total_tokens: 12, actual_cost: .12 }] }
      })
      const wrapper = await render('/dashboard')
      expect(api.stats).toHaveBeenCalledOnce()
      expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('4')
    } finally { vi.useRealTimers() }
  })
  it('rejects daily totals ending outside the browser’s next local midnight', async () => {
    const now = new Date()
    const date = formatLocalDate(now)
    const wrongEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 4)
    api.trend.mockResolvedValueOnce({ end_date: date, end_time: wrongEnd.toISOString(), trend: [{ date, requests: 85, total_tokens: 148, actual_cost: .5 }] })
    const wrapper = await render('/dashboard')
    expect(api.stats).toHaveBeenCalledOnce()
    expect(wrapper.get('[data-summary="calls"] strong').text()).toBe('4')
  })
  it('extends a short activity response once and keeps its previous curve inert during the request', async () => {
    const today = formatLocalDate(new Date())
    const pending = deferred<{ trend: never[] }>()
    const wrapper = await renderPrism()
    await wrapper.get('.po-switch button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('[data-date]')).toHaveLength(7)
    api.trend.mockReturnValueOnce(pending.promise)
    const canvas = wrapper.get('canvas.trace').element
    await wrapper.get('[data-range="14"]').trigger('click')
    await wrapper.get('[data-range="30"]').trigger('click')
    expect(wrapper.get('.spend-chart').attributes('inert')).toBeDefined()
    expect(wrapper.findAll('.positions button')).toHaveLength(7)
    expect(api.trend.mock.calls.map(([params]) => params.start_date)).toEqual([
      overviewDates(today, 7)[0], overviewDates(today, 30)[0],
    ])
    pending.resolve({ trend: [] })
    await flushPromises()
    expect(wrapper.get('canvas.trace').element).toBe(canvas)
    expect(wrapper.findAll('.positions button')).toHaveLength(30)
    expect(wrapper.findAll('[data-date]')).toHaveLength(7)
    expect(wrapper.get('.spend-chart').attributes('inert')).toBeUndefined()
  })
  it('keeps covered activity after a failed extension and restores the seven-day chart instantly', async () => {
    const date = formatLocalDate(new Date())
    api.trend.mockResolvedValueOnce({ trend: [{ date, requests: 6, total_tokens: 100, actual_cost: .125 }] })
      .mockRejectedValueOnce(new Error('Long range unavailable'))
    const wrapper = await render('/dashboard')
    await wrapper.get('[data-range="30"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.po-spending [role="alert"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-date]')).toHaveLength(7)
    await wrapper.get('[data-range="7"]').trigger('click')
    expect(wrapper.get('.po-spending-head strong').text()).toBe('$0.125')
    expect(api.trend).toHaveBeenCalledTimes(2)
    await wrapper.get('[data-range="14"]').trigger('click')
    expect(api.trend).toHaveBeenCalledTimes(3)
  })
  it('cancels an unused extension, ignores its late response and clears cached totals across accounts', async () => {
    const date = formatLocalDate(new Date())
    const point = { date, requests: 1, total_tokens: 100, actual_cost: .25 }
    const extension = deferred<{ trend: typeof point[] }>()
    api.trend.mockResolvedValueOnce({ trend: [point] }).mockReturnValueOnce(extension.promise)
      .mockRejectedValueOnce(new Error('Offline'))
    const wrapper = await render('/dashboard')
    await wrapper.get('[data-range="30"]').trigger('click')
    await wrapper.get('[data-range="7"]').trigger('click')
    expect(api.trend.mock.calls[1][1].signal.aborted).toBe(true)
    extension.resolve({ trend: [{ ...point, actual_cost: 77 }] })
    await flushPromises()
    expect(wrapper.get('.po-spending-head strong').text()).toBe('$0.25')
    auth.user = { id: 2 }
    await flushPromises()
    expect(wrapper.find('.po-spending-head strong').exists()).toBe(false)
    expect(wrapper.findAll('[data-date]')).toHaveLength(0)
    expect(wrapper.find('.po-spending [role="alert"]').exists()).toBe(true)
  })
  it('does not leave a cold seven-day view waiting on an abandoned ninety-day query', async () => {
    const date = formatLocalDate(new Date())
    api.trend.mockReturnValueOnce(new Promise(() => {})).mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValueOnce({ trend: [{ date, requests: 1, total_tokens: 80, actual_cost: .05 }] })
    const wrapper = await render('/dashboard')
    await wrapper.get('.po-switch button:last-child').trigger('click')
    await wrapper.get('.po-switch button:first-child').trigger('click')
    await flushPromises()
    expect(api.trend.mock.calls[1][1].signal.aborted).toBe(true)
    const ranges = [7, 90, 7] as const
    expect(api.trend.mock.calls.map(([params]) => params.start_date)).toEqual(ranges.map(days => overviewDates(date, days)[0]))
    expect(wrapper.get('.po-spending-head strong').text()).toBe('$0.05')
  })
  it('does not reload the dashboard when the destination uses a different appearance', async () => {
    const wrapper = await render('/dashboard?appearance=classic')
    await wrapper.vm.$router.push('/usage?appearance=prism')
    await flushPromises()
    expect(api.trend).not.toHaveBeenCalled()
    expect(api.recent).toHaveBeenCalledOnce()
    expect(api.user).toHaveBeenCalledOnce()
  })
  it('distinguishes pending metrics from missing values and preserves the last reading during refresh', async () => {
    const initial = deferred<{ trend: unknown[] }>()
    api.trend.mockReturnValueOnce(initial.promise).mockReturnValueOnce(new Promise(() => {}))
    const wrapper = await render('/dashboard')
    const calls = wrapper.get('[data-summary="calls"]')
    expect(calls.attributes('aria-busy')).toBe('true')
    expect(calls.text()).not.toContain('—')
    initial.resolve({ trend: [{ date: formatLocalDate(new Date()), requests: 6, total_tokens: 120, actual_cost: .1 }] })
    await flushPromises()
    expect(calls.get('strong').text()).toBe('6')
    await wrapper.get('.po-meta button').trigger('click')
    expect(calls.attributes('aria-busy')).toBe('true')
    expect(calls.get('strong').text()).toBe('6')
  })
  it('keeps activity visible when a reported charge is missing and retries only the series', async () => {
    const date = formatLocalDate(new Date())
    api.stats.mockResolvedValue({ ...statistics, today_actual_cost: .00000014 })
    api.trend.mockResolvedValueOnce({ trend: [{ date, requests: 5, total_tokens: 123, total_cost: 9 }] })
      .mockResolvedValueOnce({ trend: [{ date, requests: 5, total_tokens: 123, actual_cost: .00000014 }] })
    const wrapper = await render('/dashboard?appearance=prism')
    await vi.waitFor(() => expect(wrapper.find('.po-spending [role="alert"]').exists()).toBe(true))
    expect(wrapper.find('.po-spending-head strong').exists()).toBe(false)
    expect(wrapper.get(`[data-date="${date}"]`).attributes('aria-label')).toContain('5 Requests')
    await wrapper.get('.po-spending [role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-summary="cost"] strong').text()).toBe('$0.00000014')
    expect(wrapper.get('.po-spending-head strong').text()).toBe('$0.00000014')
    expect(api.trend).toHaveBeenCalledTimes(2)
    expect(api.stats).toHaveBeenCalledOnce()
    expect(api.listKeys).toHaveBeenCalledOnce()
  })
  it('loads the private dashboard route in Prism, links to exact dates and requests, and drops an older range response', async () => {
    const today = formatLocalDate(new Date())
    const point = { date: today, requests: 5, total_tokens: 120, actual_cost: .12 }
    const old = deferred<{ trend: typeof point[] }>()
    api.trend.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ trend: [point] })
    const wrapper = await render('/dashboard?appearance=prism')
    await vi.waitFor(() => expect(wrapper.find('.po-home').exists()).toBe(true))
    expect(wrapper.findAll('[data-date]')).toHaveLength(0)
    const ninety = wrapper.findAll('.po-switch button').find(button => button.text() === '90 days')!
    await ninety.trigger('click'); await flushPromises()
    expect(api.trend.mock.calls[0][1].signal.aborted).toBe(true)
    expect(api.trend.mock.calls.map(([params]) => params.start_date)).toEqual([overviewDates(today, 7)[0], overviewDates(today, 90)[0]])
    expect(api.trend.mock.calls[1][0]).toMatchObject({ end_date: today, granularity: 'day', timezone: expect.any(String) })
    old.resolve({ trend: [{ ...point, requests: 18000 }] }); await flushPromises()
    expect(wrapper.findAll('[data-date]')).toHaveLength(90)
    expect(wrapper.get(`[data-date="${today}"]`).attributes('aria-label')).toContain('5 Requests')
    expect(wrapper.get(`[data-date="${today}"]`).attributes('href')).toContain(`start_date=${today}&end_date=${today}`)
    expect(wrapper.get('[data-key="4"]').attributes('href')).toContain('api_key_id=4')
    expect(wrapper.get('.recent-detail-link').attributes('href')).toContain('usage_id=9')
  })
  it('distinguishes trend failure from an empty range and keeps simple-mode balance private', async () => {
    auth.isSimpleMode = true
    try {
      api.stats.mockResolvedValueOnce({ today_requests: 0, today_tokens: 0, today_actual_cost: 0 })
      api.trend.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce({ trend: [] })
      const wrapper = await render('/dashboard?appearance=prism')
      await vi.waitFor(() => expect(wrapper.find('.po-activity [role="alert"]').exists()).toBe(true))
      expect(wrapper.findAll('[data-date]')).toHaveLength(0)
      expect(wrapper.text()).not.toContain('Wallet balance')
      expect(api.user).not.toHaveBeenCalled()
      await wrapper.get('.po-activity [role="alert"] button').trigger('click'); await flushPromises()
      expect(wrapper.findAll('[data-level="0"][data-date]')).toHaveLength(7)
      expect(wrapper.text()).toContain('No requests in this period.')
    } finally { auth.isSimpleMode = false }
  })
  it.each([
    [0.123456, '$0.1235'],
    [12.345678, '$12.3457'],
    [1234.5678, '$1,234.5678'],
    [1234567.8912, '$1,234,567.8912'],
  ])('renders raw today_actual_cost %s as %s without scaling or grouped-string parsing', async (amount, expected) => {
    api.stats.mockResolvedValue({ ...statistics, today_actual_cost: amount, today_cost: 9876543.21, total_actual_cost: 8765432.1 })
    const wrapper = await render()
    expect(api.stats).toHaveBeenCalledOnce()
    expect(wrapper.get('[data-test="spending"] .dashboard-spending-value').text()).toBe(expected)
  })
  it('shows the referral invitation only while referrals are enabled', async () => {
    const wrapper = await render()
    expect(wrapper.find('[data-test="referral-entry"]').exists()).toBe(false)
    app.cachedPublicSettings.affiliate_enabled = true
    await flushPromises()
    expect(wrapper.find('[data-test="referral-entry"]').attributes('href')).toBe('/affiliate')
    expect(wrapper.find('[data-test="referral-entry"]').text()).toContain('Invite friends')
  })
  it('states both $5 rewards with their actual signup and first-recharge triggers', async () => {
    app.cachedPublicSettings = { affiliate_enabled: true, affiliate_signup_bonus: 5, affiliate_first_recharge_bonus: 5, affiliate_first_recharge_min_amount: 8 }
    const wrapper = await render()
    const entry = wrapper.get('[data-test="referral-entry"]')
    expect(entry.get('h2').text()).toBe('You and your friend each get $5')
    expect(entry.text()).toContain('when they sign up through your link')
    expect(entry.text()).toContain('first top-up of $8 or more')
    expect(api.createKey).not.toHaveBeenCalled()
    locale.value = 'zh'
    await flushPromises()
    expect(entry.get('h2').text()).toBe('邀请好友，双方各得 $5')
    expect(entry.text()).toContain('首次充值满 $8')
  })
  it('uses live reward amounts and does not promise a reward when its configuration is absent or disabled', async () => {
    app.cachedPublicSettings = { affiliate_enabled: true, affiliate_signup_bonus: 2, affiliate_first_recharge_bonus: 7, affiliate_first_recharge_min_amount: 10 }
    const wrapper = await render()
    expect(wrapper.get('[data-test="referral-entry"]').text()).toContain('friend gets $2')
    expect(wrapper.get('[data-test="referral-entry"]').text()).toContain('You get $7')
    app.cachedPublicSettings = { affiliate_enabled: true }
    await flushPromises()
    expect(wrapper.get('[data-test="referral-entry"]').text()).not.toContain('$5')
    app.cachedPublicSettings.affiliate_enabled = false
    await flushPromises()
    expect(wrapper.find('[data-test="referral-entry"]').exists()).toBe(false)
  })
  it('shows balance with top-up, three newest keys and five latest requests without charts', async () => {
    const wrapper = await render()
    expect(wrapper.find('[data-test="balance"]').text()).toContain('$25.00')
    expect(wrapper.find('[data-test="spending"]').text()).toContain('$0.2500')
    expect(wrapper.find('[data-test="requests"]').text()).toContain('4')
    expect(wrapper.find('[data-test="tokens"]').text()).toContain('1,800')
    expect(wrapper.find('.dashboard-page-actions a').attributes('href')).toBe('/purchase')
    expect(wrapper.find('a[href="/usage?view=records"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('gpt-test')
    expect(api.listKeys).toHaveBeenCalledTimes(1)
    expect(api.listKeys).toHaveBeenCalledWith(1, 3, { sort_by: 'created_at', sort_order: 'desc' }, { signal: expect.any(AbortSignal) })
    expect(api.recent).toHaveBeenCalledWith({ page: 1, page_size: 5, sort_by: 'created_at', sort_order: 'desc' }, { signal: expect.any(AbortSignal) })
  })
  it('creates using first eligible ordered group per platform with no optional limits, then opens use dialog', async () => {
    api.groups.mockResolvedValue([group, { ...group, id: 16 }, { ...group, id: 3, platform: 'anthropic', status: 'inactive' }])
    const wrapper = await render()
    expect(wrapper.findAll('[data-platform]')).toHaveLength(1)
    await wrapper.find('[data-platform="openai"]').trigger('click'); await flushPromises()
    expect(api.createKey).toHaveBeenCalledTimes(1)
    expect(api.createKey).toHaveBeenCalledWith('OpenAI Key', 12)
    expect(wrapper.find('[data-test="use-dialog"]').text()).toContain('OpenAI Key openai')
  })
  it('offers Grok and one domestic entry using the first eligible domestic group with real platform preserved', async () => {
    api.groups.mockResolvedValue([group, { ...group, id: 21, platform: 'grok' }, { ...group, id: 17, platform: 'deepseek' }, { ...group, id: 18, platform: 'kimi' }])
    api.createKey.mockResolvedValue(key({ id: 90, name: 'Chinese models Key', group_id: 17, group: undefined }))
    const wrapper = await render()
    expect(wrapper.find('[data-platform="grok"] svg').exists()).toBe(true)
    expect(wrapper.findAll('[data-platform="domestic"]')).toHaveLength(1)
    expect(wrapper.find('[data-platform="domestic"]').findAll('svg')).toHaveLength(1)
    expect(wrapper.find('[data-platform="domestic"]').text()).toContain('Chinese models')
    await wrapper.find('[data-platform="domestic"]').trigger('click'); await flushPromises()
    expect(api.createKey).toHaveBeenCalledWith('Chinese models Key', 17)
    expect(wrapper.find('[data-test="use-dialog"]').text()).toContain('deepseek')
  })
  it('selects the configured domestic ID independent of name and order', async () => {
    app.cachedPublicSettings.quick_key_default_groups = { domestic: 817 }
    api.groups.mockResolvedValue([
      { ...group, id: 23, name: 'DeepSeek 无限', platform: 'deepseek' },
      { ...group, id: 817, name: 'Renamed domestic group', platform: 'deepseek' },
      { ...group, id: 18, name: 'Kimi', platform: 'kimi' }
    ])
    const wrapper = await render()
    expect(wrapper.findAll('[data-platform="domestic"]')).toHaveLength(1)
    await wrapper.get('[data-platform="domestic"]').trigger('click'); await flushPromises()
    expect(api.createKey).toHaveBeenCalledTimes(1)
    expect(api.createKey).toHaveBeenCalledWith('Chinese models Key', 817)
  })
  it('falls back to the first eligible domestic group when its configured ID is inactive', async () => {
    app.cachedPublicSettings.quick_key_default_groups = { domestic: 17 }
    api.groups.mockResolvedValue([
      { ...group, id: 17, name: '国模 060', platform: 'deepseek', status: 'inactive' },
      { ...group, id: 24, name: 'Kimi', platform: 'kimi' },
      { ...group, id: 23, name: 'DeepSeek 无限', platform: 'deepseek' }
    ])
    const wrapper = await render()
    await wrapper.get('[data-platform="domestic"]').trigger('click'); await flushPromises()
    expect(api.createKey).toHaveBeenCalledWith('Chinese models Key', 24)
  })
  it('selects the configured Grok ID', async () => {
    app.cachedPublicSettings.quick_key_default_groups = { grok: 806 }
    api.groups.mockResolvedValue([
      { ...group, id: 61, name: 'Grok Premium', platform: 'grok' },
      { ...group, id: 806, name: 'Grok 060', platform: 'grok' },
      { ...group, id: 32, name: 'Grok 060', platform: 'grok', status: 'inactive' }
    ])
    const wrapper = await render()
    expect(wrapper.findAll('[data-platform="grok"]')).toHaveLength(1)
    await wrapper.get('[data-platform="grok"]').trigger('click'); await flushPromises()
    expect(api.createKey).toHaveBeenCalledTimes(1)
    expect(api.createKey).toHaveBeenCalledWith('Grok Key', 806)
  })
  it('falls back to the first eligible Grok group if its configured ID is unavailable', async () => {
    app.cachedPublicSettings.quick_key_default_groups = { grok: 32 }
    api.groups.mockResolvedValue([
      { ...group, id: 32, name: 'Grok 060', platform: 'grok', status: 'inactive' },
      { ...group, id: 75, name: 'Grok Available', platform: 'grok' },
      { ...group, id: 81, name: 'Grok Other', platform: 'grok' }
    ])
    const wrapper = await render()
    await wrapper.get('[data-platform="grok"]').trigger('click'); await flushPromises()
    expect(api.createKey).toHaveBeenCalledTimes(1)
    expect(api.createKey).toHaveBeenCalledWith('Grok Key', 75)
  })
  it('does not add an inaccessible configured group or use another platform group', async () => {
    app.cachedPublicSettings.quick_key_default_groups = { domestic: 999, openai: 23, grok: 806 }
    api.groups.mockResolvedValue([group, { ...group, id: 23, platform: 'deepseek' }])
    const wrapper = await render()
    expect(wrapper.find('[data-platform="grok"]').exists()).toBe(false)
    await wrapper.get('[data-platform="openai"]').trigger('click'); await flushPromises()
    expect(api.createKey).toHaveBeenCalledWith('OpenAI Key', 12)
    await wrapper.get('[data-platform="domestic"]').trigger('click'); await flushPromises()
    expect(api.createKey).toHaveBeenLastCalledWith('Chinese models Key', 23)
  })
  it('prevents duplicate creation while pending and ignores a late result after owner changes', async () => {
    const pending = deferred<ApiKey>(); api.createKey.mockReturnValue(pending.promise)
    const wrapper = await render()
    await wrapper.find('[data-platform="openai"]').trigger('click')
    await wrapper.find('[data-platform="openai"]').trigger('click')
    expect(api.createKey).toHaveBeenCalledTimes(1)
    auth.user = { id: 2 }; auth.token = 'second'; await flushPromises()
    pending.resolve(key({ name: 'Old account secret' })); await flushPromises()
    expect(wrapper.find('[data-test="use-dialog"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Old account secret')
  })
  it('keeps creation pending across normal same-user token rotation', async () => {
    const pending = deferred<ApiKey>(); api.createKey.mockReturnValue(pending.promise)
    const wrapper = await render()
    await wrapper.find('[data-platform="openai"]').trigger('click')
    auth.token = 'refreshed-same-user'; await flushPromises()
    expect(wrapper.find('[data-platform="openai"]').attributes('disabled')).toBeDefined()
    expect(api.listKeys).toHaveBeenCalledTimes(1)
    pending.resolve(key({ name: 'Created after refresh' })); await flushPromises()
    expect(wrapper.find('[data-test="use-dialog"]').text()).toContain('Created after refresh')
    expect(api.createKey).toHaveBeenCalledTimes(1)
  })
  it('does not blindly retry an uncertain creation and links to key management', async () => {
    api.createKey.mockRejectedValue(new Error('timeout'))
    const wrapper = await render()
    await wrapper.find('[data-platform="openai"]').trigger('click'); await flushPromises()
    expect(wrapper.find('[data-platform="openai"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[role="alert"]').text()).toContain('Check your API keys')
    expect(api.createKey).toHaveBeenCalledTimes(1)
  })
  it('allows retry after a definite rejected creation', async () => {
    api.createKey.mockRejectedValue({ status: 403, message: 'Forbidden' })
    const wrapper = await render()
    await wrapper.find('[data-platform="openai"]').trigger('click'); await flushPromises()
    expect(wrapper.find('[data-platform="openai"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[role="alert"]').text()).toContain('Could not create')
  })
  it('opens the same use dialog for each recent key, without rendering raw keys in the list', async () => {
    api.listKeys.mockResolvedValue({ total: 4, items: [key({ id: 8, name: 'Newest' }), key({ id: 6, name: 'Second' }), key()] })
    const wrapper = await render()
    expect(wrapper.findAll('[data-key-id]')).toHaveLength(3)
    expect(wrapper.text()).not.toContain('test-key')
    await wrapper.find('[data-key-id="6"] button').trigger('click')
    expect(wrapper.find('[data-test="use-dialog"]').text()).toContain('Second')
  })
  it('keeps loading distinct from empty data and leaves platform creation independent of key list', async () => {
    api.listKeys.mockReturnValue(new Promise(() => {})); api.user.mockReturnValue(new Promise(() => {})); api.stats.mockReturnValue(new Promise(() => {}))
    const wrapper = await render()
    expect(wrapper.text()).not.toContain('No API keys yet')
    expect(wrapper.text()).not.toContain('$0.00')
    expect(wrapper.find('[data-platform="openai"]').attributes('disabled')).toBeUndefined()
  })
  it('shows recoverable section errors without treating failures as zero or empty', async () => {
    api.stats.mockRejectedValue(new Error('offline')); api.recent.mockRejectedValue(new Error('offline')); api.listKeys.mockRejectedValue(new Error('offline')); api.user.mockRejectedValue(new Error('offline')); api.groups.mockRejectedValue(new Error('offline'))
    const wrapper = await render()
    expect(wrapper.findAll('[role="alert"]').length).toBeGreaterThanOrEqual(5)
    expect(wrapper.text()).not.toContain('No requests yet')
    expect(wrapper.text()).not.toContain('No balance or active subscription')
    expect(wrapper.find('[data-platform]').exists()).toBe(false)
    api.listKeys.mockResolvedValue({ total: 0, items: [] })
    await wrapper.find('section[aria-labelledby="recent-keys-title"] button').trigger('click'); await flushPromises()
    expect(wrapper.text()).toContain('No API keys yet')
  })
  it('keeps recent failures without requesting the removed attention summary', async () => {
    api.errors.mockResolvedValue({ total: 7, items: [] })
    const wrapper = await render()
    expect(wrapper.find('[aria-labelledby="attention-title"]').exists()).toBe(false)
    expect(api.subscriptions).not.toHaveBeenCalled()
    expect(api.errors).toHaveBeenCalledTimes(1)
    expect(api.errors).toHaveBeenCalledWith({ page: 1, page_size: 5, sort_by: 'created_at', sort_order: 'desc' }, { signal: expect.any(AbortSignal) })
  })
  it('honors simple mode, disabled subscriptions/payments and error visibility', async () => {
    auth.isSimpleMode = true
    app.cachedPublicSettings.allow_user_view_error_requests = false
    const wrapper = await render()
    expect(api.subscriptions).not.toHaveBeenCalled(); expect(api.user).not.toHaveBeenCalled(); expect(api.errors).not.toHaveBeenCalled()
    expect(wrapper.find('a[href="/purchase"]').exists()).toBe(false)
    wrapper.unmount()
    auth.isSimpleMode = false; app.cachedPublicSettings = { subscription_enabled: false, payment_enabled: false }
    const disabled = await render()
    expect(api.subscriptions).not.toHaveBeenCalled()
    expect(disabled.find('a[href="/purchase"]').exists()).toBe(false)
  })
  it('ignores list and balance responses from a previous owner', async () => {
    const old = deferred<{ total: number; items: ApiKey[] }>(); const oldBalance = deferred<{ id: number; balance: number }>()
    api.listKeys.mockReturnValueOnce(old.promise); api.user.mockReturnValueOnce(oldBalance.promise)
    const wrapper = await render()
    api.listKeys.mockResolvedValue({ total: 0, items: [] }); api.user.mockResolvedValue({ id: 2, balance: 19 })
    auth.user = { id: 2, balance: 19 }; auth.token = 'second'; await flushPromises()
    old.resolve({ total: 1, items: [key({ name: 'Other account secret' })] }); oldBalance.resolve({ id: 1, balance: 987654 }); await flushPromises()
    expect(wrapper.text()).not.toContain('Other account secret')
    expect(wrapper.text()).not.toContain('987,654')
    expect(wrapper.find('[data-test="balance"]').text()).toContain('$19.00')
  })
  it.each(['classic', 'prism'])('reflects a same-user wallet update without reloading the %s dashboard', async appearance => {
    api.trend.mockResolvedValue({ trend: [] })
    const wrapper = await render(`/dashboard?appearance=${appearance}`)
    const wallet = appearance === 'classic' ? '.dashboard-balance-value' : '[data-summary=wallet] strong'
    expect(wrapper.get(wallet).text()).toBe('$25.00')
    auth.user = { id: 1, balance: 0 }
    await flushPromises()
    expect(wrapper.get(wallet).text()).toBe('$0.00')
    expect(api.user).toHaveBeenCalledOnce()
    expect(api.listKeys).toHaveBeenCalledOnce()
  })
  it('refreshes on explicit request with no timer polling', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = await render()
      await vi.advanceTimersByTimeAsync(120000)
      expect(api.recent).toHaveBeenCalledTimes(1)
      await wrapper.find('header button').trigger('click'); await flushPromises()
      expect(api.recent).toHaveBeenCalledTimes(2)
      expect(api.listKeys).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })
  it('clears a failed wallet read after the session recovers with the same balance', async () => {
    api.user.mockRejectedValueOnce(new Error('offline'))
    const wrapper = await render()
    expect(wrapper.find('.dashboard-balance [role="alert"]').exists()).toBe(true)
    auth.user = { id: 1, balance: 25 }
    await flushPromises()
    expect(wrapper.get('.dashboard-balance-value').text()).toBe('$25.00')
    expect(api.user).toHaveBeenCalledOnce()
  })
  it('uses both Chinese variants without changing destinations', async () => {
    locale.value = 'zh-Hant-HK'
    const wrapper = await render()
    expect(wrapper.find('h1').text()).toBe('總覽')
    expect(wrapper.text()).toContain('按平台建立 Key')
    locale.value = 'zh'; await flushPromises()
    expect(wrapper.find('h1').text()).toBe('总览')
    expect(wrapper.text()).toContain('按平台创建 Key')
    expect(wrapper.find('.dashboard-page-actions a').attributes('href')).toBe('/purchase')
  })

})
