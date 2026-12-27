import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import GroupsView from '@/views/admin/GroupsView.vue'
import ProxiesView from '@/views/admin/ProxiesView.vue'
import zh from '@/i18n/locales/zh'
import hk from '@/i18n/locales/zh-Hant-HK'
import en from '@/i18n/locales/en'
import { formatTimestamp } from '@/utils/consoleDisplay'
import type { StatsKind } from '../useRowStats'

const { get, list } = vi.hoisted(() => ({ get: vi.fn(), list: vi.fn() }))
vi.mock('@/api/client', () => ({ apiClient: { get } }))
vi.mock('@/api/admin', async () => {
  const groups = await import('@/api/admin/groups')
  const proxies = await import('@/api/admin/proxies')
  return { adminAPI: {
    groups: { list, getStats: groups.getStats, getUsageSummary: async () => [], getCapacitySummary: async () => [] },
    proxies: { list, getStats: proxies.getStats, getNativeIpv6Status: async () => ({ configured: false }) },
  } }
})
vi.mock('@/api/admin/autoConfig', () => ({ getAutoConfig: async () => ({ static_proxy_ids: [] }), saveOAuthProxyPool: vi.fn() }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {}, hash: '' }), useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({}) }))
enableAutoUnmount(afterEach)
const auth = reactive({ user: { id: 11 }, isAdmin: true, sessionIdentity: 'session-1', isSimpleMode: false })
const rows = [17, 81].map(id => ({
  id, name: `Item ${id}`, status: 'active', platform: 'openai', protocol: 'http', host: 'localhost', port: 8080,
}))
const group = { total_api_keys: 3, active_api_keys: 0, total_requests: 12, total_cost: 0 }
const proxy = {
  total_accounts: 4, active_accounts: 0, request_stats_status: 'observed',
  request_window_start: '2026-12-01T10:00:00Z', request_window_end: '2026-12-01T11:00:00Z',
  total_requests: 3, successful_requests: 0, success_rate: 0, success_rate_samples: 3,
  average_latency: 0, average_latency_samples: 3,
}
beforeEach(() => {
  localStorage.clear()
  Object.assign(auth, { user: { id: 11 }, isAdmin: true, sessionIdentity: 'session-1', isSimpleMode: false })
  get.mockReset()
  list.mockReset().mockResolvedValue({ items: rows, pages: 1, total: 2 })
})
afterEach(() => vi.unstubAllGlobals())

async function render(kind: StatsKind, locale = 'zh') {
  const view = mount(kind === 'group' ? GroupsView : ProxiesView, {
    global: {
      plugins: [createPinia(), createI18n({ legacy: false, locale, messages: { zh, 'zh-Hant-HK': hk, en } })],
      stubs: {
        Teleport: true, Icon: true, ColumnSettings: true, GroupBadge: true, GroupBillingCell: true,
        AppLayout: { template: '<main><slot name="actions"/><slot/></main>' },
        TablePageLayout: { template: '<div><slot name="table"/></div>' },
      },
    },
  })
  await flushPromises()
  expect(get).not.toHaveBeenCalled()
  const selector = `[data-testid="${kind}-stats-panel"]`
  const trigger = (id: number) => view.get(`button[data-testid="${kind}-stats-${id}"]`)
  const open = async (id = 81) => {
    await trigger(id).trigger('click')
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(view.findAll('[role=dialog]')).toHaveLength(1)
    expect(view.get('[role=dialog]').text()).toContain(`Item ${id}`)
    expect(view.get(selector).attributes('data-row-id')).toBe(String(id))
  }
  const panel = () => view.get(selector)
  const value = (key: string) => panel().get(`[data-stat="${key}"]`).text()
  const retry = async () => { await panel().get('[data-testid=stats-retry]').trigger('click'); await flushPromises() }
  const close = () => view.get('[data-testid=stats-close]').trigger('click')
  return { view, open, panel, value, trigger, retry, close, selector }
}

describe('on-demand group and proxy statistics', () => {
  it('opens only the selected group, preserves free usage, empty history and sub-cent costs', async () => {
    const { open, close, panel, value, trigger } = await render('group')
    expect(trigger(17).attributes('aria-label')).toContain('分组统计 · Item 17')
    get.mockResolvedValueOnce({ data: group })
    await open()
    expect(get.mock.calls).toEqual([['/admin/groups/81/stats']])
    expect(panel().attributes('data-state')).toBe('ready')
    expect(value('total_api_keys')).toBe('3')
    expect(value('active_api_keys')).toBe('0')
    expect(value('total_requests')).toBe('12')
    expect(value('total_cost')).toBe('$0.00')
    expect(panel().text()).toContain('免费用量')
    await close()
    get.mockResolvedValueOnce({ data: { ...group, total_requests: 0 } })
    await open(17)
    expect(panel().text()).toContain('暂无用量记录')
    expect(panel().text()).not.toContain('免费用量')
    expect(value('total_requests')).toBe('0')
    await close()
    get.mockResolvedValueOnce({ data: { ...group, total_cost: 0.0125 } })
    await open(17)
    expect(value('total_cost')).toBe('$0.0125')
    expect(get.mock.calls).toEqual([['/admin/groups/81/stats'], ['/admin/groups/17/stats'], ['/admin/groups/17/stats']])
  })

  it('shows real measured zeroes, denominators and the server window from a mobile row', async () => {
    vi.stubGlobal('innerWidth', 390)
    const { open, panel, value, trigger } = await render('proxy', 'en')
    expect(trigger(81).element.closest('.table-record')).not.toBeNull()
    expect(trigger(81).attributes('aria-label')).toContain('Proxy statistics · Item 81')
    get.mockResolvedValueOnce({ data: proxy })
    await open()
    expect(get.mock.calls).toEqual([['/admin/proxies/81/stats']])
    expect(panel().attributes('data-state')).toBe('observed')
    expect(value('total_accounts')).toBe('4')
    expect(value('active_accounts')).toBe('0')
    expect(value('success_rate')).toBe('0%')
    expect(value('average_latency')).toBe('0 ms')
    for (const text of ['0 of 3 completed', '3 samples', formatTimestamp(proxy.request_window_start), formatTimestamp(proxy.request_window_end)]) {
      expect(panel().text()).toContain(text)
    }
  })

  it.each([
    [{ success_rate_samples: 0, average_latency_samples: 1, average_latency: 10.5 }, '暂无数据', '10.5 ms'],
    [{ successful_requests: 1, success_rate: 50, success_rate_samples: 2, average_latency_samples: 0 }, '50%', '暂无数据'],
  ] as const)('uses separate sample counts for incomplete results %o', async (readings, rate, latency) => {
    get.mockResolvedValueOnce({ data: { ...proxy, ...readings, request_stats_status: 'partial' } })
    const { open, value, panel } = await render('proxy')
    await open()
    expect(panel().attributes('data-state')).toBe('partial')
    expect(panel().text()).toContain('部分结果')
    expect(value('total_requests')).toBe('3')
    expect(value('success_rate')).toBe(rate)
    expect(value('average_latency')).toBe(latency)
    expect(panel().get('[data-stat=success_rate]').attributes('data-samples')).toBe(String(readings.success_rate_samples))
    expect(panel().get('[data-stat=average_latency]').attributes('data-samples')).toBe(String(readings.average_latency_samples))
  })

  it.each([
    ['zh', 'no_data', '0', '暂无数据'],
    ['zh', 'unavailable', '暂不可用', '暂不可用'],
    ['zh-Hant-HK', 'no_data', '0', '暫無資料'],
    ['zh-Hant-HK', 'unavailable', '暫時無法使用', '暫時無法使用'],
    ['zh-Hant-HK', undefined, '暫時無法使用', '暫時無法使用'],
  ] as const)('distinguishes empty observations from unavailable diagnostics in %s (%s)', async (locale, status, total, metric) => {
    get.mockResolvedValueOnce({ data: {
      ...proxy, request_stats_status: status, total_requests: 0, success_rate_samples: 0, average_latency_samples: 0,
      success_rate: status === undefined ? 100 : 0,
    } })
    const { open, panel, value, retry } = await render('proxy', locale)
    await open()
    expect(panel().attributes('data-state')).toBe(status ?? 'unavailable')
    expect(value('total_accounts')).toBe('4')
    expect(value('active_accounts')).toBe('0')
    expect(value('total_requests')).toBe(total)
    expect(value('success_rate')).toBe(metric)
    expect(value('average_latency')).toBe(metric)
    if (status === 'no_data') {
      expect(panel().find('[data-testid=stats-retry]').exists()).toBe(false)
    } else {
      get.mockResolvedValueOnce({ data: proxy })
      await retry()
      expect(value('success_rate')).toBe('0%')
      expect(get.mock.calls).toEqual([['/admin/proxies/81/stats'], ['/admin/proxies/81/stats']])
    }
  })

  it.each([[401, 'expired'], [403, 'forbidden'], [404, 'missing']] as const)('distinguishes HTTP %i from empty usage', async (status, state) => {
    get.mockRejectedValueOnce({ status })
    const { open, panel } = await render('group')
    await open()
    expect(panel().attributes('data-state')).toBe(state)
    expect(panel().find('[role=alert]').exists()).toBe(true)
    expect(panel().find('[data-stat]').exists()).toBe(false)
    expect(panel().find('[data-testid=stats-retry]').exists()).toBe(false)
  })

  it('retries the same group after an outage and never formats an omitted amount as free usage', async () => {
    get.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: { ...group, total_cost: null } }).mockResolvedValueOnce({ data: group })
    const { open, panel, retry, value } = await render('group')
    await open(17)
    expect(panel().attributes('data-state')).toBe('error')
    expect(panel().get('[role=alert]').text()).toBe('暂不可用')
    await retry()
    expect(value('total_cost')).toBe('暂不可用')
    expect(panel().text()).not.toContain('免费用量')
    await retry()
    expect(value('total_cost')).toBe('$0.00')
    expect(get.mock.calls).toEqual(Array(3).fill(['/admin/groups/17/stats']))
    expect(list).toHaveBeenCalledTimes(1)
  })

  it.each(['group', 'proxy'] as const)('discards late %s responses across rows, reloads and session changes', async kind => {
    const { view, open, panel, close, selector, value } = await render(kind)
    let finish!: (result: unknown) => void
    const pending = () => new Promise(resolve => { finish = resolve })
    const current = kind === 'group' ? group : proxy
    get.mockImplementationOnce(pending).mockResolvedValueOnce({ data: current })
    await open(17)
    expect(panel().attributes('data-state')).toBe('loading')
    await open(81)
    finish({ data: { ...current, total_requests: 999 } })
    await flushPromises()
    expect(value('total_requests')).toBe(String(current.total_requests))
    await close()
    get.mockImplementationOnce(pending)
    await open()
    auth.sessionIdentity = 'session-2'
    auth.sessionIdentity = 'session-1'
    await flushPromises()
    finish({ data: current })
    await flushPromises()
    expect(view.find(selector).exists()).toBe(false)
    get.mockResolvedValueOnce({ data: current })
    await open()
    await view.get('.refresh-button').trigger('click')
    await flushPromises()
    expect(view.find(selector).exists()).toBe(false)
    expect(get).toHaveBeenCalledTimes(4)
  })

  it('ignores an old failure after closing and reopening the same row, then clears it on a new user ID', async () => {
    let fail!: (error: unknown) => void
    get.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject })).mockResolvedValueOnce({ data: proxy })
    const { open, close, panel, value, view, selector } = await render('proxy')
    await open()
    await close()
    await open()
    fail({ status: 401 })
    await flushPromises()
    expect(panel().attributes('data-state')).toBe('observed')
    expect(value('total_requests')).toBe('3')
    auth.user = { id: 88 }
    await flushPromises()
    expect(view.find(selector).exists()).toBe(false)
    expect(get.mock.calls).toEqual([['/admin/proxies/81/stats'], ['/admin/proxies/81/stats']])
  })

  it('hides unsupported group statistics and revokes the proxy entry on loss of admin access', async () => {
    auth.isSimpleMode = true
    const groups = await render('group')
    expect(groups.view.find('[data-testid=group-stats-17]').exists()).toBe(false)
    const proxies = await render('proxy')
    get.mockResolvedValueOnce({ data: proxy })
    await proxies.open()
    auth.isAdmin = false
    await flushPromises()
    expect(proxies.view.find(proxies.selector).exists()).toBe(false)
    expect(proxies.view.find('[data-testid=proxy-stats-81]').exists()).toBe(false)
    expect(get.mock.calls).toEqual([['/admin/proxies/81/stats']])
  })
})
