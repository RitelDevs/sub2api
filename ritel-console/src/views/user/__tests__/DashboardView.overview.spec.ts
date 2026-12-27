import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, enableAutoUnmount } from '@vue/test-utils'
import { computed, reactive, ref, type Ref } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import DashboardView from '../DashboardView.vue'
import { ConsoleNavSourceKey } from '@/navigation/consoleContext'
import type { ApiKey, Group, PublicSettings } from '@/types'
import { formatLocalDate } from '@/utils/dateRange'
import { calendarDays, keyAccessIssue, overviewDates, quotaReading, tightestQuota } from '@/components/user/dashboard/overview'

const api = vi.hoisted(() => ({ stats: vi.fn(), trend: vi.fn(), listKeys: vi.fn(), createKey: vi.fn(), groups: vi.fn(), recent: vi.fn(), errors: vi.fn(), user: vi.fn() }))
const auth = reactive({ user: { id: 1, balance: 25 } as { id: number; balance?: number }, token: 'first', isAuthenticated: true, isSessionPending: false, isSimpleMode: false, isObserver: false, refreshUserIfCurrent: api.user })
const app = reactive({ cachedPublicSettings: { subscription_enabled: true, payment_enabled: true, allow_user_view_error_requests: true } as Partial<PublicSettings> })
const locale = ref('en')
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('vue-i18n', async () => ({ ...(await vi.importActual<typeof import('vue-i18n')>('vue-i18n')), useI18n: () => ({ locale, t: (key: string) => key }) }))
vi.mock('@/api/usage', () => ({ usageAPI: { getDashboardTodayStats: api.stats, getDashboardTrend: api.trend, query: api.recent, listMyErrorRequests: api.errors } }))
vi.mock('@/api/keys', () => ({ keysAPI: { list: api.listKeys, create: api.createKey } }))
vi.mock('@/api/groups', () => ({ userGroupsAPI: { getAvailable: api.groups } }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { props: ['title'], template: '<main><h1>{{ title }}</h1><slot /></main>' } }))
vi.mock('@/components/keys/UseKeyModal.vue', () => ({ default: { props: ['apiKey', 'keyRecord', 'platform', 'show', 'initialClient'], emits: ['close'], template: '<div data-test="use-dialog" :data-client="initialClient">{{ keyRecord.name }} {{ platform }}<button @click="$emit(\'close\')">Close</button></div>' } }))
enableAutoUnmount(afterEach)
const group = { id: 12, name: 'OpenAI default', platform: 'openai', status: 'active' } as Group
function key(overrides: Partial<ApiKey> = {}): ApiKey {
  return { id: 4, key: 'test-key', name: 'Production', status: 'active', expires_at: null, quota: 0, quota_used: 0, group_id: 12, group, created_at: '2026-10-25T12:00:00Z', ...overrides } as ApiKey
}
const statistics = { total_api_keys: 1, active_api_keys: 1, today_requests: 4, today_tokens: 1800, today_actual_cost: 0.25 }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r }); return { promise, resolve } }
async function render(paths?: Ref<string[]>) {
  const router = createRouter({ history: createMemoryHistory(), routes: ['/dashboard', '/usage', '/keys', '/purchase', '/billing', '/affiliate', '/connect'].map(path => ({ path, component: { template: '<div />' } })) })
  await router.push('/dashboard'); await router.isReady()
  const provide = paths && { [ConsoleNavSourceKey as symbol]: {
    sections: computed(() => [{ tabs: paths.value.map(path => ({ path })) }]),
  } }
  const wrapper = mount(DashboardView, { global: { plugins: [router], provide } })
  await flushPromises()
  return wrapper
}
beforeEach(() => {
  vi.resetAllMocks()
  auth.user = { id: 1, balance: 25 }; auth.token = 'first'; auth.isSimpleMode = false; auth.isObserver = false; auth.isSessionPending = false
  app.cachedPublicSettings = { subscription_enabled: true, payment_enabled: true, allow_user_view_error_requests: true }; locale.value = 'en'
  api.stats.mockResolvedValue(statistics)
  api.trend.mockResolvedValue({ trend: [] })
  api.user.mockResolvedValue({ id: 1, balance: 25 })
  api.listKeys.mockResolvedValue({ total: 1, items: [key()] })
  api.createKey.mockResolvedValue(key({ id: 8, name: 'OpenAI Key' }))
  api.groups.mockResolvedValue([group])
  api.recent.mockResolvedValue({ total: 1, items: [{ id: 9, request_id: 'r9', model: 'gpt-test', created_at: '2026-10-25T10:00:00Z', input_tokens: 10, output_tokens: 2, cache_creation_tokens: 3, cache_read_tokens: 5, duration_ms: 1400, total_cost: 0.5, actual_cost: 0.25 }] })
  api.errors.mockResolvedValue({ total: 0, items: [] })
})

type View = Awaited<ReturnType<typeof render>>
const metric = (view: View, name: string) => view.get(`[data-metric="${name}"] .metric-value`).text()
const wallet = (view: View) => view.get('[data-metric="balance"]').text()
const picked = (view: View) => view.get('.spending header strong').text()
const days = (view: View) => view.findAll('.activity-grid a')
const setupLinks = (view: View) => view.findAll('.setup-tools a').map(link => link.attributes('href'))
const summaryAlert = (view: View) => view.find('.board-alert')
const today = () => formatLocalDate(new Date())
const point = (overrides = {}) => ({ date: today(), requests: 2, total_tokens: 20, actual_cost: .5, ...overrides })

describe('overview readings', () => {
  it('keeps charges, failures and daily readings when only analysis is visible, then follows the records tab independently', async () => {
    const paths = ref(['/usage?view=analysis'])
    api.errors.mockResolvedValue({ items: [{ id: 10, model: 'test', status_code: 429, created_at: '2026-10-25T09:00:00Z' }] })
    const view = await render(paths)
    expect(view.find('a[href*="view=records"]').exists()).toBe(false)
    expect(view.get('[data-request="error:10"]').text()).toContain('429')
    expect(view.find('[data-request="error:10"] button').exists()).toBe(false)
    expect(view.get('[data-request="usage:9"] button').text()).toContain('$0.25')
    expect(metric(view, 'requests')).toBe('4')
    expect(view.findAll('.activity-grid [data-level]')).toHaveLength(30)
    expect(view.findAll('a[href*="view=analysis"]')).toHaveLength(2)

    paths.value = ['/usage?view=records']
    await flushPromises()
    expect(view.find('a[href*="view=analysis"]').exists()).toBe(false)
    expect(metric(view, 'cost')).toBe('$0.25')
    expect(metric(view, 'tokens')).toBe('1,800')
    expect(view.get('.recent header a').attributes('href')).toBe('/usage?view=records')
    expect(view.get('[data-request="error:10"] a').attributes('href')).toContain('error_id=10')
    expect(view.get('[data-metric="requests"]').attributes('href')).toContain('view=records')
    expect(view.get('.day-reading a').attributes('href')).toContain(`start_date=${today()}`)
    expect(days(view)).toHaveLength(30)
  })

  it('only presents current personal ranks returned on the existing summary, clearing them on account changes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-13T17:00:00Z'))
      api.stats.mockResolvedValueOnce({ ...statistics, usage_discount_ranks: [
        { day: '2026-12-13', group_id: 1, rank: 7 },
        { day: '2026-12-12', group_id: 2, rank: 3 },
        { day: '2026-12-13', group_id: 3, rank: 0 },
      ] })
      const wrapper = await render()
      expect(wrapper.get('#dashboard-yesterday-rank summary').text()).toBe('usageDiscount.viewYesterday')
      expect(wrapper.findAllComponents({ name: 'PrivateUsageRankStrip' }).map(item => item.props('snapshot').rank)).toEqual([7])
      expect(api.stats).toHaveBeenCalledOnce()
      auth.user = { id: 2, balance: 1 }
      await flushPromises()
      expect(wrapper.find('#dashboard-yesterday-rank').exists()).toBe(false)
    } finally { vi.useRealTimers() }
  })
  it('reads one thirty-day series and reuses it for every range', async () => {
    const dates = overviewDates(today(), 30)
    api.trend.mockResolvedValue({ trend: [point({ date: dates[0], actual_cost: 3 }), point({ date: dates[16], actual_cost: 2 }), point()] })
    const view = await render()
    expect(api.trend).toHaveBeenCalledOnce()
    expect(api.trend.mock.calls[0]![0]).toMatchObject({ start_date: dates[0], end_date: today(), granularity: 'day', timezone: expect.any(String) })
    expect(api.stats).not.toHaveBeenCalled()
    expect(view.findAll('.spending .day-bar')).toHaveLength(7)
    expect(picked(view)).toBe('$0.50')
    for (const count of [14, 30]) {
      await view.findAll('.spending [role="radio"]').find(button => button.text() === `${count} days`)!.trigger('click')
      expect(view.findAll('.spending .day-bar')).toHaveLength(count)
      expect(picked(view)).toBe('$0.50')
    }
    expect(api.trend).toHaveBeenCalledOnce()
    expect(days(view)).toHaveLength(30)
    expect(days(view).at(-1)!.attributes('href')).toContain(`start_date=${today()}&end_date=${today()}`)
    expect(days(view).at(-1)!.attributes('aria-label')).toContain('2 requests')
  })
  it('fills today from the independent summary when the series omits it', async () => {
    const yesterday = overviewDates(today(), 2)[0]
    api.trend.mockResolvedValue({ trend: [point({ date: yesterday, requests: 11, actual_cost: 2 })] })
    const view = await render()
    expect(metric(view, 'requests')).toBe('4')
    expect(metric(view, 'tokens')).toBe('1,800')
    expect(metric(view, 'cost')).toBe('$0.25')
    expect(picked(view)).toBe('$0.25')
    expect(view.get('.activity').text()).toContain('30 days, 15 requests')
    expect(api.stats).toHaveBeenCalledOnce()
  })
  it('never shows a tiny charge as free', async () => {
    api.trend.mockResolvedValue({ trend: [point({ actual_cost: .00000014 })] })
    expect(metric(await render(), 'cost')).toBe('<$0.01')
  })
  it.each(['duplicate', 'out of range', 'missing count', 'truncated', 'wrong midnight'])('rejects a %s series, keeps the summary and retries only the series', async issue => {
    const invalid = {
      duplicate: { trend: [point(), point()] },
      'out of range': { trend: [point({ date: overviewDates(today(), 31)[0] })] },
      'missing count': { trend: [point({ requests: undefined })] },
      truncated: { start_date: today(), end_date: today(), trend: [] },
      'wrong midnight': { end_time: new Date(Date.now() + 5 * 86_400_000).toISOString(), trend: [point()] },
    }[issue]
    api.trend.mockResolvedValueOnce(invalid).mockResolvedValueOnce({ trend: [point()] })
    const view = await render()
    expect(days(view)).toHaveLength(0)
    expect(metric(view, 'requests')).toBe('4')
    await view.get('.spending [role="alert"] button').trigger('click')
    await flushPromises()
    expect(picked(view)).toBe('$0.50')
    expect(days(view)).toHaveLength(30)
    expect(api.trend).toHaveBeenCalledTimes(2)
    expect(api.trend).toHaveBeenLastCalledWith(expect.objectContaining({ nocache: 1 }), expect.any(Object))
    expect(api.stats).toHaveBeenCalledOnce()
    expect(api.listKeys).toHaveBeenCalledOnce()
  })
  it('says so when a day has no charge instead of counting it as zero', async () => {
    api.trend.mockResolvedValue({ trend: [point({ actual_cost: undefined })] })
    const view = await render()
    expect(view.get('.spending').text()).toContain('Some daily charges are unavailable.')
    expect(days(view).at(-1)!.attributes('aria-label')).toContain('2 requests')
  })
  it('retries a failed summary without restarting the chart, keys or requests', async () => {
    api.stats.mockResolvedValueOnce({ today_requests: 4, today_actual_cost: 0 })
    const view = await render()
    await summaryAlert(view).get('button').trigger('click')
    await flushPromises()
    expect(metric(view, 'tokens')).toBe('1,800')
    expect(summaryAlert(view).exists()).toBe(false)
    expect(api.stats).toHaveBeenCalledTimes(2)
    for (const request of [api.trend, api.recent, api.listKeys, api.user]) expect(request).toHaveBeenCalledOnce()
  })
  it('keeps the newer summary when a slow series arrives with an older reading of today', async () => {
    const pending = deferred<{ trend: unknown[] }>()
    api.trend.mockReturnValueOnce(pending.promise)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const view = await render()
      expect(api.stats).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1500)
      expect(api.stats).toHaveBeenCalledOnce()
      pending.resolve({ trend: [point({ requests: 99, actual_cost: 9 })] })
      await flushPromises()
      expect(metric(view, 'requests')).toBe('4')
      expect(picked(view)).toBe('$0.25')
      expect(api.stats).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })
  it('retires the automatic fallback once the series supplies today', async () => {
    const series = deferred<{ trend: unknown[] }>()
    api.trend.mockReturnValueOnce(series.promise)
    api.stats.mockImplementationOnce(() => new Promise((_, reject) => setTimeout(() => reject(new Error('Unavailable')), 6000)))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const view = await render()
      await vi.advanceTimersByTimeAsync(670)
      series.resolve({ trend: [point({ requests: 0, total_tokens: 0, actual_cost: 0 })] })
      await flushPromises()
      expect(api.stats.mock.calls[0]![1].signal.aborted).toBe(true)
      await vi.advanceTimersByTimeAsync(6000)
      expect(metric(view, 'cost')).toBe('$0.00')
      expect(summaryAlert(view).exists()).toBe(false)
      window.dispatchEvent(new Event('online'))
      expect(api.stats).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })
  it.each(['complete', 'partial'])('keeps a newer %s summary retry alive when the old series arrives first', async result => {
    const trend = deferred<{ trend: unknown[] }>()
    const retry = deferred<Partial<typeof statistics>>()
    api.trend.mockReturnValueOnce(trend.promise)
    api.stats.mockRejectedValueOnce(new Error('unavailable')).mockReturnValueOnce(retry.promise)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const view = await render()
      await vi.advanceTimersByTimeAsync(350)
      await summaryAlert(view).get('button').trigger('click')
      trend.resolve({ trend: [point({ requests: 0, total_tokens: 0, actual_cost: 0 })] })
      await flushPromises()
      expect(api.stats.mock.calls[1]![1].signal.aborted).toBe(false)
      expect(metric(view, 'cost')).toBe('$0.00')
      retry.resolve(result === 'complete' ? statistics : { today_actual_cost: 7, today_requests: 28 })
      await flushPromises()
      expect(metric(view, 'cost')).toBe(result === 'complete' ? '$0.25' : '$0.00')
      expect(summaryAlert(view).exists()).toBe(result === 'partial')
    } finally { vi.useRealTimers() }
  })
  it('refreshes once after a long absence but skips brief switches and events after unmount', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    const returnAfter = (minutes: number) => {
      hidden.mockReturnValue(true)
      document.dispatchEvent(new Event('visibilitychange'))
      vi.setSystemTime(Date.now() + minutes * 60_000)
      hidden.mockReturnValue(false)
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('pageshow'))
    }
    try {
      vi.setSystemTime(new Date(2026, 11, 12, 8))
      const pendingErrors = deferred<{ items: never[] }>()
      api.errors.mockReturnValueOnce(pendingErrors.promise)
      api.trend.mockImplementation(async ({ end_date }) => ({ trend: [point({ date: end_date })] }))
      const view = await render()
      returnAfter(1)
      await flushPromises()
      expect(api.trend).toHaveBeenCalledOnce()
      returnAfter(10)
      expect(api.errors.mock.calls[0]![1].signal.aborted).toBe(true)
      pendingErrors.resolve({ items: [] })
      await flushPromises()
      view.unmount()
      returnAfter(10)
      await flushPromises()
      for (const request of [api.user, api.recent, api.errors, api.trend, api.listKeys]) expect(request).toHaveBeenCalledTimes(2)
    } finally { hidden.mockRestore(); vi.useRealTimers() }
  })
  it('keeps the last readings when a background refresh fails and recovers only what failed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    try {
      vi.setSystemTime(new Date(2026, 11, 12, 8))
      api.trend.mockResolvedValueOnce({ trend: [point()] }).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ trend: [point({ requests: 7 })] })
      const view = await render()
      hidden.mockReturnValue(true); document.dispatchEvent(new Event('visibilitychange'))
      vi.setSystemTime(Date.now() + 600_000)
      api.stats.mockRejectedValue(new Error('offline'))
      hidden.mockReturnValue(false); document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()
      expect(summaryAlert(view).text()).toContain('Showing the last reading')
      expect(metric(view, 'requests')).toBe('2')
      expect(picked(view)).toBe('$0.50')
      expect(wallet(view)).toBe('$25.00')
      await summaryAlert(view).get('button').trigger('click')
      await flushPromises()
      expect(metric(view, 'requests')).toBe('7')
      expect(summaryAlert(view).exists()).toBe(false)
      expect(api.listKeys).toHaveBeenCalledTimes(2)
    } finally { hidden.mockRestore(); vi.useRealTimers() }
  })
  it('moves to the new day at local midnight, replacing an in-flight series', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2026, 11, 12, 23, 59, 59, 900))
      const old = deferred<{ trend: unknown[] }>()
      api.trend.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ trend: [point({ date: '2026-12-13', requests: 1 })] })
      const view = await render()
      expect(view.get('h1').text()).toBe('Good evening')
      await vi.advanceTimersByTimeAsync(500)
      expect(api.trend).toHaveBeenCalledTimes(2)
      expect(api.trend.mock.calls[0]![1].signal.aborted).toBe(true)
      old.resolve({ trend: [point({ date: '2026-12-12', requests: 55 })] })
      await flushPromises()
      expect(metric(view, 'requests')).toBe('1')
      expect(days(view).at(-1)!.attributes('href')).toContain('start_date=2026-12-13')
    } finally { vi.useRealTimers() }
  })
  it('drops yesterday’s readings when the midnight refresh fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date(2026, 11, 12, 23, 59))
      api.trend.mockResolvedValueOnce({ trend: [point({ requests: 8 })] }).mockRejectedValueOnce(new Error('offline'))
      api.stats.mockRejectedValueOnce(new Error('offline'))
      const view = await render()
      vi.setSystemTime(new Date(2026, 11, 13, 0, 1))
      window.dispatchEvent(new Event('focus'))
      await flushPromises()
      expect(metric(view, 'requests')).toBe('—')
      expect(days(view)).toHaveLength(0)
      expect(summaryAlert(view).text()).not.toContain('last reading')
    } finally { vi.useRealTimers() }
  })
  it('ignores every late response from a previous account', async () => {
    const series = deferred<{ trend: unknown[] }>()
    const keys = deferred<{ total: number; items: ApiKey[] }>()
    const profile = deferred<{ id: number; balance: number }>()
    api.trend.mockReturnValueOnce(series.promise).mockResolvedValueOnce({ trend: [point()] })
    api.listKeys.mockReturnValueOnce(keys.promise).mockResolvedValue({ total: 0, items: [] })
    api.user.mockReturnValueOnce(profile.promise).mockResolvedValue({ id: 2, balance: 19 })
    const view = await render()
    auth.user = { id: 2, balance: 19 }; auth.token = 'second'
    await flushPromises()
    series.resolve({ trend: [point({ requests: 99 })] })
    keys.resolve({ total: 1, items: [key({ name: 'Other account secret' })] })
    profile.resolve({ id: 1, balance: 987654 })
    await flushPromises()
    expect(metric(view, 'requests')).toBe('2')
    expect(wallet(view)).toBe('$19.00')
    expect(view.text()).not.toMatch(/Other account secret|987,654/)
  })
  it('cancels hidden error history at once and the remaining requests on leaving', async () => {
    const errors = deferred<{ items: unknown[] }>()
    api.errors.mockReturnValueOnce(errors.promise)
    api.listKeys.mockReturnValueOnce(new Promise(() => {}))
    api.recent.mockReturnValueOnce(new Promise(() => {}))
    const view = await render()
    app.cachedPublicSettings.allow_user_view_error_requests = false
    await flushPromises()
    expect(api.errors.mock.calls[0]![1].signal.aborted).toBe(true)
    expect(api.recent.mock.calls[0]![1].signal.aborted).toBe(false)
    errors.resolve({ items: [{ id: 7, model: 'private', created_at: '2026-11-01T13:00:00Z' }] })
    await flushPromises()
    expect(view.text()).not.toContain('private')
    view.unmount()
    expect(api.recent.mock.calls[0]![1].signal.aborted).toBe(true)
    expect(api.listKeys.mock.calls[0]![3].signal.aborted).toBe(true)
  })
  it('shows only permitted public response models and removes them when visibility is revoked', async () => {
    const row = { model: 'public-input', created_at: '2026-10-25T12:00:00Z', api_key_id: 4, api_key: key() }
    api.recent.mockResolvedValue({ total: 3, items: [
      { ...row, id: 1, upstream_response_model: 'vendor/public-output' },
      { ...row, id: 2, upstream_response_model: 'vendor/test-key' },
      { ...row, id: 3, upstream_response_model: 'other/sk-sensitive-output' },
    ] })
    app.cachedPublicSettings.usage_show_upstream_response_model_to_users = true
    const view = await render()
    const recent = view.get('section[aria-labelledby="recent-title"]')
    expect(recent.get('[data-request="usage:1"]').text()).toContain('vendor/public-output')
    expect(recent.html()).not.toMatch(/test-key|sk-sensitive-output/)
    app.cachedPublicSettings.usage_show_upstream_response_model_to_users = false
    await flushPromises()
    expect(recent.text()).not.toContain('vendor/public-output')
    expect(recent.text()).toContain('public-input')
  })
  it('closes a previous account’s open receipt when the dashboard changes owners', async () => {
    const view = await render()
    await view.get('[data-request="usage:9"] button').trigger('click')
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('gpt-test')
    api.recent.mockResolvedValue({ items: [], total: 0 })
    auth.user = { id: 2, balance: 19 }
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })
  it('filters locally and restores recent charges as soon as error access is revoked', async () => {
    api.errors.mockResolvedValue({ items: [{ id: 10, key_name: 'Hidden project', model: 'test', created_at: '2026-10-25T09:00:00Z', status_code: 429 }] })
    const view = await render()
    const filter = '.recent header button[aria-pressed]'
    await view.get(filter).trigger('click')
    expect(view.get('.recent').text()).toContain('Hidden project')
    expect(view.find('[data-request="usage:9"]').exists()).toBe(false)
    app.cachedPublicSettings.allow_user_view_error_requests = false
    await flushPromises()
    expect(view.find(filter).exists()).toBe(false)
    expect(view.html()).not.toMatch(/Hidden project|error_id=10|tab=errors/)
    expect(view.get('[data-request="usage:9"]').text()).toContain('$0.25')
    expect(api.errors).toHaveBeenCalledOnce()
    expect(api.recent).toHaveBeenCalledOnce()
    app.cachedPublicSettings.allow_user_view_error_requests = true
    await flushPromises()
    expect(view.get(filter).attributes('aria-pressed')).toBe('false')
  })
  it('shows requests while failures load and retries only the source that failed', async () => {
    const pending = deferred<void>()
    api.errors.mockImplementationOnce(async () => { await pending.promise; throw new Error('Unavailable') })
    const view = await render()
    const recent = view.get('section[aria-labelledby="recent-title"]')
    expect(recent.get('[data-request="usage:9"]').text()).toContain('gpt-test')
    pending.resolve()
    await flushPromises()
    expect(recent.get('[data-request="usage:9"]').text()).toContain('gpt-test')
    await recent.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(api.errors).toHaveBeenCalledTimes(2)
    expect(api.recent).toHaveBeenCalledOnce()
    expect(recent.find('[role="alert"]').exists()).toBe(false)
  })
  it('honors simple mode, disabled payments and error visibility', async () => {
    auth.isSimpleMode = true
    app.cachedPublicSettings.allow_user_view_error_requests = false
    const simple = await render()
    expect(api.user).not.toHaveBeenCalled(); expect(api.errors).not.toHaveBeenCalled()
    expect(simple.find('[data-metric="balance"], a[href^="/purchase"]').exists()).toBe(false)
    simple.unmount()
    auth.isSimpleMode = false; app.cachedPublicSettings = { payment_enabled: false }
    const disabled = await render()
    expect(wallet(disabled)).toBe('$25.00')
    expect(disabled.find('a[href^="/purchase"]').exists()).toBe(false)
  })
  it('keeps credits and reward thresholds tied to the visible wallet', async () => {
    app.cachedPublicSettings = { affiliate_enabled: true, affiliate_signup_bonus: 5, affiliate_first_recharge_bonus: 5, affiliate_first_recharge_min_amount: 12 }
    locale.value = 'zh'
    const view = await render()
    expect(view.get('.wallet-link').text()).toContain('可用余额')
    expect(view.get('a[href="/affiliate"]').text()).toContain('首充满 $12，你得 $5')
    auth.isObserver = true
    await flushPromises()
    expect(view.find('.wallet, a[href="/affiliate"]').exists()).toBe(false)
    expect(api.user).toHaveBeenCalledOnce()
  })
  it('follows a wallet update without reloading and clears a failed read once the session recovers', async () => {
    api.user.mockRejectedValueOnce(new Error('offline'))
    const view = await render()
    expect(summaryAlert(view).exists()).toBe(true)
    auth.user = { id: 1, balance: 0 }
    await flushPromises()
    expect(wallet(view)).toBe('$0.00')
    expect(summaryAlert(view).exists()).toBe(false)
    expect(api.user).toHaveBeenCalledOnce(); expect(api.listKeys).toHaveBeenCalledOnce()
  })
  it('does not poll and does not reload when leaving for another route', async () => {
    vi.useFakeTimers()
    try {
      const view = await render()
      await vi.advanceTimersByTimeAsync(120_000)
      await view.vm.$router.push('/usage')
      await flushPromises()
      for (const request of [api.trend, api.recent, api.user]) expect(request).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })
})

describe('key quota on the overview', () => {
  it('keeps the quota readable and gates key management and app setup independently', async () => {
    const paths = ref(['/connect'])
    api.listKeys.mockResolvedValue({ items: [key({ quota: 12, quota_used: 3 })] })
    const view = await render(paths)
    expect(view.get('.quota-row').text()).toContain('$9.00 left')
    expect(view.find('a[href^="/keys"]').exists()).toBe(false)
    expect(view.find('a[href="/connect"]').exists()).toBe(true)
    paths.value = ['/keys']
    await flushPromises()
    expect(view.find('a[href^="/connect"]').exists()).toBe(false)
    expect(view.get('.quota-row').attributes('href')).toBe('/keys?key=4')
    expect(view.find('a[href="/keys"]').exists()).toBe(true)
  })

  it('distinguishes a missing usage reading from zero use and from an unlimited key', async () => {
    const limits = { quota: 0, rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0 }
    api.listKeys.mockResolvedValue({ total: 4, items: [
      key({ ...limits, id: 1, rate_limit_5h: 8 }),
      key({ ...limits, id: 2, rate_limit_1d: 12, usage_1d: 0 }),
      key({ ...limits, id: 3 }),
      key({ ...limits, id: 4, rate_limit_7d: 30, usage_7d: -1 }),
    ] })
    const view = await render()
    const row = (id: number) => view.get(`.quotas a[href="/keys?key=${id}"]`)
    for (const id of [1, 4]) {
      expect(row(id).text()).toContain('Unavailable')
      expect(row(id).text()).not.toContain('No limit')
      expect(row(id).find('[role="progressbar"]').exists()).toBe(false)
    }
    expect(row(2).text()).toContain('$12.00 left')
    expect(row(3).text()).toContain('No limit')
  })

  it('puts blocked and low quotas first, shows the limiting window and never treats a disabled key as spent', async () => {
    const reset = '2099-11-10T13:15:00'
    api.listKeys.mockResolvedValue({ total: 4, items: [
      key({ id: 1, name: 'Default' }),
      key({ id: 2, name: 'Background', quota: 10, quota_used: 9, reset_5h_at: reset }),
      key({ id: 3, name: 'Disabled test-key', status: 'inactive' }),
      key({ id: 4, name: 'Batch', rate_limit_7d: 30, usage_7d: 30, reset_7d_at: reset }),
    ] })
    const view = await render()
    const links = view.findAll('.quotas li a')
    expect(links.map(item => item.attributes('href'))).toEqual(['/keys?key=4', '/keys?key=2', '/keys?key=1', '/keys?key=3'])
    expect(links[0]!.text()).toContain('7-day limit reached')
    expect(links[0]!.get('time').attributes('datetime')).toBe(reset)
    expect(links[1]!.text()).toContain('Low quota')
    expect(links[1]!.text()).toContain('$1.00 left')
    expect(links[1]!.find('time').exists()).toBe(false)
    expect(links[2]!.text()).toContain('No limit')
    expect(links[3]!.text()).toContain('Disabled')
    expect(links[3]!.find('[role="progressbar"]').exists()).toBe(false)
    expect(view.html()).not.toContain('test-key')
  })
  it('reads unlimited, unknown, reset and tightest limits', () => {
    expect(calendarDays('2028-03-01', 7, [point({ date: '2028-02-29' })]).map(day => day.requests)).toEqual([0, 0, 0, 0, 0, 2, 0])
    expect(quotaReading(key({ quota: 0 }), 'total')).toEqual({ kind: 'unlimited' })
    expect(quotaReading(key(), '5h')).toEqual({ kind: 'unknown' })
    expect(quotaReading(key({ rate_limit_5h: 8, usage_5h: 7, reset_5h_at: '2020-01-01T00:00:00Z' }), '5h', Date.UTC(2026, 1, 2))).toEqual({ kind: 'finite', left: 8, percent: 100 })
    expect(tightestQuota(key({ quota: 10, quota_used: 2, rate_limit_1d: 4, usage_1d: 3 }))).toMatchObject({ window: '1d', percent: 25 })
    expect(tightestQuota(key())).toBe('unlimited')
    expect(keyAccessIssue(key({ status: 'inactive' }))).toBe('inactive')
    expect(keyAccessIssue(key({ expires_at: '2020-01-01T00:00:00Z' }))).toBe('expired')
  })
  it('names an exhausted window and clears it when the limit resets on an open page', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2026, 11, 12, 10))
      api.listKeys.mockResolvedValue({ total: 1, items: [key({ rate_limit_5h: 8, usage_5h: 8, reset_5h_at: new Date(Date.now() + 2000).toISOString() })] })
      const view = await render()
      expect(view.get('.quota-row').attributes('href')).toBe('/keys?key=4')
      expect(view.get('.quota-row').text()).toContain('5-hour limit reached')
      expect(view.get('.quota-row time').attributes('datetime')).toBe(new Date(Date.now() + 2000).toISOString())
      await vi.advanceTimersByTimeAsync(2100)
      expect(view.get('.quota-row').text()).toContain('$8.00 left')
      expect(view.find('.quota-row time').exists()).toBe(false)
      expect(view.html()).not.toContain('test-key')
      expect(api.listKeys).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })
})

describe('overview journeys', () => {
  beforeEach(() => {
    api.recent.mockResolvedValue({ items: [], total: 0 })
    api.stats.mockResolvedValue({ ...statistics, today_requests: 0, today_actual_cost: 0, today_tokens: 0 })
  })
  it('keeps the local first-key flow without offering a hidden connect destination', async () => {
    api.listKeys.mockResolvedValue({ items: [] })
    const view = await render(ref(['/keys']))
    expect(view.find('a[href^="/connect"]').exists()).toBe(false)
    await view.get('[data-platform="openai"]').trigger('click')
    await flushPromises()
    expect(view.get('[data-test="use-dialog"]').text()).toContain('OpenAI Key')
    expect(view.find('[data-testid="change-app"]').exists()).toBe(false)
  })
  it('checks a subscription before recommending it and rechecks the primary group on resume', async () => {
    const plan = { ...group, subscription_type: 'subscription' as const }
    api.listKeys.mockResolvedValue({ total: 1, items: [key({ group: plan, group_ids: [12, 13] })] })
    api.groups.mockRejectedValueOnce(new Error('temporary')).mockResolvedValueOnce([plan])
      .mockResolvedValue([{ ...group, id: 13 }])
    const view = await render()
    expect(view.find('[data-testid="continue-setup"]').exists()).toBe(false)
    expect(view.get('.quota-row').text()).toContain('Production')
    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    await view.get('[data-testid="continue-setup"]').trigger('click')
    await flushPromises()
    expect(view.find('[data-test="use-dialog"]').exists()).toBe(false)
    expect(view.find('[data-testid="continue-setup"]').exists()).toBe(false)
    expect(view.get('[role="alert"]').text()).toContain('primary group is unavailable')
  })
  it('does not infer access to a public group from an active key or its secondary binding', async () => {
    api.listKeys.mockResolvedValue({ total: 1, items: [key({ group_ids: [12, 13] })] })
    api.groups.mockResolvedValue([{ ...group, id: 13 }])
    const view = await render()
    expect(view.find('[data-testid="continue-setup"]').exists()).toBe(false)
    expect(view.find('[data-testid="change-app"]').exists()).toBe(false)
    expect(view.get('.quota-row').text()).toContain('Production')
  })
  it('rechecks the open key after a long absence even if the recent list fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    try {
      const view = await render()
      await view.get('[data-testid="continue-setup"]').trigger('click')
      await flushPromises()
      expect(view.find('[data-test="use-dialog"]').exists()).toBe(true)
      hidden.mockReturnValue(true); document.dispatchEvent(new Event('visibilitychange'))
      vi.setSystemTime(Date.now() + 600_000)
      api.listKeys.mockRejectedValueOnce(new Error('list unavailable'))
      api.groups.mockResolvedValueOnce([])
      hidden.mockReturnValue(false); document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()
      expect(view.find('[data-test="use-dialog"]').exists()).toBe(false)
      expect(view.text()).toContain('primary group is unavailable')
    } finally { hidden.mockRestore(); vi.useRealTimers() }
  })
  it('rechecks an open setup on return and never reopens a dismissed dialog from a late read', async () => {
    const view = await render()
    await view.get('[data-testid="continue-setup"]').trigger('click')
    await flushPromises()
    expect(view.get('[data-test="use-dialog"]').text()).toContain('Production')
    api.groups.mockResolvedValueOnce([])
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(view.find('[data-test="use-dialog"]').exists()).toBe(false)
    await view.get('[role="alert"] button').trigger('click')
    await flushPromises()
    const pending = deferred<Group[]>()
    api.groups.mockReturnValueOnce(pending.promise)
    window.dispatchEvent(new Event('focus'))
    await view.get('[data-test="use-dialog"] button').trigger('click')
    pending.resolve([group])
    await flushPromises()
    expect(view.find('[data-test="use-dialog"]').exists()).toBe(false)
  })
  it('starts with the app, then offers to resume exactly the new key without exposing its value', async () => {
    api.listKeys.mockResolvedValue({ total: 0, items: [] })
    const view = await render()
    const codex = view.get('[data-platform="openai"]')
    expect(codex.text()).toContain('Codex')
    expect(codex.attributes('aria-label')).toMatch(/Create key.*Codex/)
    expect(setupLinks(view)).toEqual(['/connect?client=magpie', '/connect?client=ccswitch'])
    expect(view.get('.setup-tools a').text()).toContain('Recommended')
    expect(view.findAll('.setup-tools [data-status="recommended"]')).toHaveLength(1)
    expect(api.createKey).not.toHaveBeenCalled()
    expect(view.find('.spending').exists()).toBe(false)
    await codex.trigger('click'); await flushPromises()
    expect(view.get('[data-test="use-dialog"]').attributes('data-client')).toBe('codex')
    expect(setupLinks(view)).toEqual([])
    await view.get('[data-test="use-dialog"] button').trigger('click')
    expect(view.get('[data-testid="change-app"]').attributes('href')).toBe('/connect?key=8')
    await view.get('[data-testid="continue-setup"]').trigger('click')
    expect(view.get('[data-test="use-dialog"]').text()).toContain('OpenAI Key')
    expect(api.createKey).toHaveBeenCalledOnce()
    expect(view.html()).not.toContain('test-key')
    expect(view.find('#recent-title').exists()).toBe(false)
  })
  it('offers Magpie when a second group supports it even if quick creation defaults to Claude only', async () => {
    api.listKeys.mockResolvedValue({ total: 0, items: [] })
    api.groups.mockResolvedValue([
      { ...group, platform: 'anthropic', claude_code_only: true },
      { ...group, id: 31, platform: 'anthropic', name: 'General' },
    ])
    const view = await render()
    expect(setupLinks(view)).toEqual(['/connect?client=magpie', '/connect?client=ccswitch'])
    expect(view.findAll('[data-platform="anthropic"]')).toHaveLength(1)
    expect(api.createKey).not.toHaveBeenCalled()
  })
  it('only offers tools compatible with the active groups and the current site settings', async () => {
    api.listKeys.mockResolvedValue({ total: 0, items: [] })
    api.groups.mockResolvedValueOnce([{ ...group, platform: 'anthropic', claude_code_only: true }, { ...group, id: 31, status: 'inactive' }])
    const view = await render()
    expect(setupLinks(view)).toEqual(['/connect?client=ccswitch'])
    expect(view.get('[data-platform="anthropic"]').text()).toContain('Claude Code')
    expect(view.text()).not.toContain('Recommended')
    app.cachedPublicSettings.hide_ccs_import_button = true
    await flushPromises()
    expect(view.find('.setup-tools').exists()).toBe(false)
    auth.user = { id: 2, balance: 0 }
    await flushPromises()
    expect(setupLinks(view)).toEqual(['/connect?client=magpie'])
    app.cachedPublicSettings = { ccs_import_config: { profiles: [] } }
    await flushPromises()
    expect(setupLinks(view)).toEqual(['/connect?client=magpie'])
    api.groups.mockResolvedValueOnce([{ ...group, platform: 'typesafe' }])
    auth.user = { id: 3, balance: 0 }
    await flushPromises()
    expect(view.find('[data-platform="typesafe"]').exists()).toBe(true)
    expect(view.find('.setup-tools').exists()).toBe(false)
    expect(api.createKey).not.toHaveBeenCalled()
  })
  it('keeps a pending session out of the setup flow and simple mode out of the wallet', async () => {
    auth.isSessionPending = true
    auth.isSimpleMode = true
    api.listKeys.mockResolvedValue({ total: 0, items: [] })
    const view = await render()
    expect(api.listKeys).not.toHaveBeenCalled()
    expect(setupLinks(view)).toEqual([])
    auth.isSessionPending = false
    await flushPromises()
    expect(setupLinks(view)).toHaveLength(2)
    expect(view.find('.wallet').exists()).toBe(false)
    expect(api.user).not.toHaveBeenCalled()
  })
  it('keeps activity first when a returning user has deleted all keys', async () => {
    api.trend.mockResolvedValue({ trend: [point()] })
    api.listKeys.mockResolvedValue({ total: 0, items: [] })
    const view = await render()
    expect(metric(view, 'requests')).toBe('2')
    expect(view.find('.board.is-starting').exists()).toBe(false)
    expect(setupLinks(view)).toEqual([])
    expect(view.get('.first-key [data-platform]').text()).toContain('Codex')
  })
  it('prioritizes a failed first request and keeps the original key available for setup', async () => {
    api.errors.mockResolvedValue({ total: 1, items: [{ id: 571, model: 'test', status_code: 429, created_at: new Date().toISOString() }] })
    const view = await render()
    expect(view.find('[data-testid="continue-setup"]').exists()).toBe(false)
    expect(view.get('#recent-title').text()).toBe('Request failed')
    expect(view.get('[data-request="error:571"] a').text()).toContain('HTTP 429')
    expect(view.get('[data-request="error:571"] a').attributes('href')).toContain('error_id=571')
    expect(view.get('.connect-action').attributes('href')).toBe('/connect?key=4')
  })
  it('never suggests a managed key or a top-up when only subscriptions are sold', async () => {
    app.cachedPublicSettings.payment_balance_disabled = true
    api.listKeys.mockResolvedValue({ total: 1, items: [key({ pelican_self_test: true })] })
    const view = await render()
    expect(view.find('[data-testid="continue-setup"]').exists()).toBe(false)
    expect(view.find('a[href^="/purchase"]').exists()).toBe(false)
    expect(view.get('.quota-row').attributes('href')).toBe('/keys?key=4')
  })
  it('opens the matching date or metric instead of dropping into a generic usage view', async () => {
    api.trend.mockResolvedValue({ trend: [point()] })
    const view = await render()
    expect(view.get('[data-metric="tokens"]').attributes('href')).toContain('range=today&metric=total_tokens')
    await view.findAll('.spending .day-bar')[0]!.trigger('click')
    const first = overviewDates(today(), 7)[0]
    expect(view.get('.day-reading a').attributes('href')).toContain(`start_date=${first}&end_date=${first}`)
  })
})

describe('first key', () => {
  beforeEach(() => { api.listKeys.mockResolvedValue({ total: 0, items: [] }) })
  const platforms = (view: View) => view.findAll('.first-key [data-platform]')

  it('is offered only to someone without keys and only after both lists are readable', async () => {
    api.listKeys.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ total: 0, items: [] })
    api.groups.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([])
    const view = await render()
    expect(view.find('.first-key').exists()).toBe(false)
    expect(api.groups).not.toHaveBeenCalled()
    await view.get('.quotas [role="alert"] button').trigger('click'); await flushPromises()
    await view.get('.first-key [role="alert"] button').trigger('click'); await flushPromises()
    expect(view.get('.first-key').text()).toContain('No available platform groups')
    expect(api.createKey).not.toHaveBeenCalled()
  })
  it('creates one key in an active group and keeps the instructions open while the card gives way', async () => {
    api.groups.mockResolvedValue([{ ...group, id: 52, status: 'inactive' }, group])
    const view = await render()
    expect(platforms(view)).toHaveLength(1)
    await platforms(view)[0]!.trigger('click'); await flushPromises()
    expect(api.createKey).toHaveBeenCalledWith('OpenAI Key', 12)
    expect(view.find('.first-key').exists()).toBe(false)
    expect(view.get('.quota-row').attributes('href')).toBe('/keys?key=8')
    expect(view.get('[data-test="use-dialog"]').text()).toContain('OpenAI Key')
    await view.get('[data-test="use-dialog"] button').trigger('click')
    expect(view.find('[data-test="use-dialog"]').exists()).toBe(false)
  })
  it('uses the configured default groups and falls back when one is inactive or inaccessible', async () => {
    app.cachedPublicSettings.quick_key_default_groups = { domestic: 817, grok: 32, openai: 999 }
    api.groups.mockResolvedValue([
      { ...group, id: 12, platform: 'openai' }, { ...group, id: 23, platform: 'deepseek' }, { ...group, id: 817, platform: 'deepseek' },
      { ...group, id: 32, platform: 'grok', status: 'inactive' }, { ...group, id: 75, platform: 'grok' },
    ])
    const view = await render()
    expect(platforms(view).map(row => row.attributes('data-platform'))).toEqual(['openai', 'grok', 'domestic'])
    expect(view.get('details.first-options').attributes('open')).toBeUndefined()
    await view.get('details.first-options summary').trigger('click')
    await view.get('[data-platform="domestic"]').trigger('click'); await flushPromises()
    expect(api.createKey).toHaveBeenCalledWith('Chinese models Key', 817)
  })
  it('creates once per click and never shows the result to another account', async () => {
    const pending = deferred<ApiKey>()
    api.createKey.mockReturnValueOnce(pending.promise)
    const view = await render()
    await platforms(view)[0]!.trigger('click'); await platforms(view)[0]!.trigger('click')
    expect(api.createKey).toHaveBeenCalledOnce()
    auth.user = { id: 2, balance: 19 }; auth.token = 'second'; await flushPromises()
    pending.resolve(key({ name: 'Old account secret' })); await flushPromises()
    expect(view.text()).not.toContain('Old account secret')
  })
  it('survives a token rotation of the same user', async () => {
    const pending = deferred<ApiKey>()
    api.createKey.mockReturnValueOnce(pending.promise)
    const view = await render()
    await platforms(view)[0]!.trigger('click')
    auth.token = 'refreshed-same-user'; await flushPromises()
    expect(platforms(view)[0]!.attributes('disabled')).toBeDefined()
    pending.resolve(key({ id: 55, name: 'Created after refresh' })); await flushPromises()
    expect(view.get('[data-test="use-dialog"]').text()).toContain('Created after refresh')
  })
  it('allows a retry after a refusal but not after an unknown outcome', async () => {
    api.createKey.mockRejectedValueOnce({ status: 403 }).mockRejectedValueOnce(new Error('timeout'))
    const view = await render()
    await platforms(view)[0]!.trigger('click'); await flushPromises()
    expect(view.get('.first-key [role="alert"]').text()).toContain('Could not create')
    expect(platforms(view)[0]!.attributes('disabled')).toBeUndefined()
    await platforms(view)[0]!.trigger('click'); await flushPromises()
    expect(view.get('.first-key [role="alert"]').text()).toContain('Check your API keys')
    expect(view.get('.first-key [role="alert"] a').attributes('href')).toBe('/keys')
    expect(platforms(view)[0]!.attributes('disabled')).toBeDefined()
  })
})
