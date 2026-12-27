import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import type { OpsDashboardOverview } from '@/api/admin/ops'
import OpsDashboardHeader from '../OpsDashboardHeader.vue'

const { getGroups, getTraffic } = vi.hoisted(() => ({ getGroups: vi.fn(), getTraffic: vi.fn() }))
const settings = reactive({
  opsRealtimeMonitoringEnabled: true,
  setOpsRealtimeMonitoringEnabledLocal: vi.fn((enabled: boolean) => { settings.opsRealtimeMonitoringEnabled = enabled })
})
vi.mock('@/api', () => ({ adminAPI: { groups: { getAll: getGroups } } }))
vi.mock('@/api/admin/ops', () => ({ opsAPI: { getRealtimeTrafficSummary: getTraffic } }))
vi.mock('@/stores', () => ({ useAdminSettingsStore: () => settings }))
vi.mock('@/constants/platforms', () => ({ CONCRETE_PLATFORM_OPTIONS: [{ value: 'openai', label: 'OpenAI' }] }))
vi.mock('vue-i18n', async importOriginal => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key })
}))

const overview = { qps: { current: 1, avg: 1, peak: 2 }, sla: 1, request_count_sla: 10 } as OpsDashboardOverview
function mountHeader(props: Partial<InstanceType<typeof OpsDashboardHeader>['$props']> = {}) {
  return mount(OpsDashboardHeader, {
    attachTo: document.body,
    props: { platform: '', groupId: null, timeRange: '1h', loading: false, lastUpdated: null, overview, ...props }
  })
}
async function press(...keys: string[]) {
  for (const key of keys) {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    await nextTick()
    await nextTick()
  }
}
function sample(qps: number) {
  return { enabled: true, summary: { qps: { current: qps }, tps: { current: qps * 10 } } }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
const groups = [{ id: 1, name: 'A', platform: 'openai' }, { id: 2, name: 'B', platform: 'other' }]

beforeEach(() => {
  vi.clearAllMocks()
  settings.opsRealtimeMonitoringEnabled = true
  getGroups.mockResolvedValue(groups)
  getTraffic.mockResolvedValue(sample(2))
})
enableAutoUnmount(afterEach)
afterEach(() => { document.body.replaceChildren() })

describe('Ops dashboard filter and dialog navigation', () => {
  it('filters the group list, clears a mismatched selection only once and keeps numeric IDs', async () => {
    const pending = deferred<typeof groups>()
    getGroups.mockReturnValueOnce(pending.promise)
    const wrapper = mountHeader({ groupId: 2 })
    const [platform, group] = wrapper.findAll<HTMLButtonElement>('.ops-filters .select-trigger')
    platform.element.focus()
    await press('ArrowDown', 'ArrowDown', 'Enter')
    expect(wrapper.emitted('update:platform')).toEqual([['openai']])
    await wrapper.setProps({ platform: 'openai' })
    expect(wrapper.emitted('update:group')).toBeUndefined()
    pending.resolve(groups)
    await flushPromises()
    expect(wrapper.emitted('update:group')).toEqual([[null]])
    await wrapper.setProps({ groupId: null })
    group.element.focus()
    await press('ArrowDown')
    expect(Array.from(document.querySelectorAll('[role="option"]'), node => node.textContent?.trim())).toEqual(['common.all', 'A'])
    await press('ArrowDown', 'Enter')
    expect(wrapper.emitted('update:group')).toEqual([[null], [1]])
    expect(document.activeElement).toBe(group.element)
  })

  it('discards cancelled edits, focuses the first date and submits ISO timestamps before changing range', async () => {
    const events: unknown[] = []
    const wrapper = mountHeader({
      'onUpdate:customTimeRange': (...args) => events.push(args),
      'onUpdate:timeRange': value => events.push(value)
    })
    const range = wrapper.get<HTMLButtonElement>('.range-field button').element
    range.focus()
    await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter')
    const inputs = () => Array.from(document.querySelectorAll<HTMLInputElement>('[role="dialog"] input'))
    expect(document.activeElement).toBe(inputs()[0])
    await new DOMWrapper(inputs()[0]).setValue('')
    expect(inputs()[0].getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(inputs()[0].getAttribute('aria-describedby')!)?.getAttribute('role')).toBe('alert')
    await press('Escape')
    expect(document.activeElement).toBe(range)
    expect(events).toEqual([])

    const start = '2026-10-10T01:00'
    const end = '2026-10-10T02:30'
    await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter')
    expect(inputs()[0].value).not.toBe('')
    await new DOMWrapper(inputs()[0]).setValue(start)
    await new DOMWrapper(inputs()[1]).setValue(end)
    await new DOMWrapper(document.querySelector('form')!).trigger('submit')
    const iso = [new Date(start).toISOString(), new Date(end).toISOString()]
    expect(events).toEqual([iso, 'custom'])
    expect(document.activeElement).toBe(range)

    await wrapper.setProps({ timeRange: 'custom', customStartTime: iso[0], customEndTime: iso[1] })
    const edit = wrapper.get<HTMLButtonElement>('.saved-range')
    edit.element.focus()
    await edit.trigger('click')
    expect(inputs().map(input => input.value)).toEqual([start, end])
    await press('Escape')
    expect(document.activeElement).toBe(edit.element)
    expect(events).toEqual([iso, 'custom'])
  })

  it('orders uniquely named details by the displayed metrics, preserving every preset and fullscreen behavior', async () => {
    const wrapper = mountHeader({ autoRefreshEnabled: true, autoRefreshCountdown: 5 })
    await flushPromises()
    expect(wrapper.get('[role="status"]').find('[role="timer"]').exists()).toBe(false)
    expect(wrapper.get('[role="timer"]').text()).toContain('autoRefreshRemaining')
    const actions = wrapper.findAll('.ops-metrics button')
    expect(actions.map(button => button.element.closest('section')?.dataset.metric)).toEqual([
      'requests', 'sla', 'request', 'upstream', 'duration', 'ttft'
    ])
    for (const button of actions) {
      const name = button.element.closest('section')!.querySelector('h2')!.textContent!
      expect(button.attributes('aria-label')).toContain(name)
      await button.trigger('click')
    }
    expect(wrapper.emitted('openErrorDetails')).toEqual([['request'], ['upstream']])
    expect(wrapper.emitted('openRequestDetails')).toEqual([
      [{ title: 'admin.ops.requestDetails.title' }],
      [{ title: 'admin.ops.requestDetails.title', kind: 'error' }],
      [{ title: 'admin.ops.latencyDuration', sort: 'duration_desc' }],
      [{ title: 'admin.ops.ttftLabel', kind: 'success', sort: 'ttft_desc' }]
    ])
    const jobs = wrapper.get<HTMLButtonElement>('[data-testid="job-details-button"]')
    jobs.element.focus()
    await jobs.trigger('click')
    await nextTick()
    expect(document.activeElement?.closest('[role="dialog"]')).not.toBeNull()
    await press('Escape')
    expect(document.activeElement).toBe(jobs.element)
    await wrapper.setProps({ fullscreen: true })
    expect(wrapper.find('.ops-filters, .ops-metrics button, [data-testid="job-details-button"]').exists()).toBe(false)
    expect(wrapper.get('[role="radiogroup"]').exists()).toBe(true)
  })
})

describe('Ops dashboard live traffic', () => {
  it('supports arrow, Home and End navigation and resets the allowed windows with the toolbar', async () => {
    const wrapper = mountHeader({ platform: 'openai', groupId: 1 })
    await flushPromises()
    const selected = () => wrapper.get<HTMLButtonElement>('[role="radio"][aria-checked="true"]').element
    selected().focus()
    for (const [key, value] of [['End', '1h'], ['Home', '1min'], ['ArrowRight', '5min'], ['ArrowDown', '30min']]) {
      await press(key)
      expect(document.activeElement).toBe(selected())
      expect(selected().textContent).toBe(value)
      expect(getTraffic).toHaveBeenLastCalledWith(value, 'openai', 1)
    }
    await wrapper.setProps({ timeRange: '5m' })
    await nextTick()
    expect(wrapper.findAll('[role="radio"]').map(button => button.text())).toEqual(['1min', '5min'])
    expect(selected().textContent).toBe('1min')
    expect(document.activeElement).toBe(selected())
    expect(getTraffic).toHaveBeenLastCalledWith('1min', 'openai', 1)
  })

  it('retains samples for a refresh, clears them on filter changes and ignores a late disable response', async () => {
    const wrapper = mountHeader()
    await flushPromises()
    const table = wrapper.get('.ops-lead table')
    expect(table.text()).toContain('2.0')
    const refresh = deferred<{ enabled: boolean; summary: null }>()
    const change = deferred<ReturnType<typeof sample>>()
    getTraffic.mockReturnValueOnce(refresh.promise).mockReturnValueOnce(change.promise)
    await wrapper.setProps({ lastUpdated: new Date() })
    expect(table.text()).toContain('2.0')
    await wrapper.setProps({ platform: 'openai', lastUpdated: new Date() })
    expect(getTraffic).toHaveBeenCalledTimes(3)
    expect(table.text()).not.toContain('2.0')
    change.resolve(sample(7))
    await flushPromises()
    refresh.resolve({ enabled: false, summary: null })
    await flushPromises()
    expect(table.text()).toContain('7.0')
    expect(settings.setOpsRealtimeMonitoringEnabledLocal).not.toHaveBeenCalled()
  })

  it('stops on a server disable and prevents late responses after unmount from changing the store', async () => {
    getTraffic.mockResolvedValueOnce({ enabled: false, summary: null })
    const wrapper = mountHeader()
    await flushPromises()
    expect(settings.setOpsRealtimeMonitoringEnabledLocal).toHaveBeenCalledWith(false)
    await wrapper.setProps({ lastUpdated: new Date() })
    expect(getTraffic).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('admin.ops.realtime.closed')
    const pending = deferred<{ enabled: boolean; summary: null }>()
    getTraffic.mockReturnValueOnce(pending.promise)
    settings.opsRealtimeMonitoringEnabled = true
    await nextTick()
    expect(getTraffic).toHaveBeenCalledTimes(2)
    wrapper.unmount()
    pending.resolve({ enabled: false, summary: null })
    await flushPromises()
    expect(settings.setOpsRealtimeMonitoringEnabledLocal).toHaveBeenCalledTimes(1)
  })

  it('recovers groups and traffic independently after initial errors', async () => {
    getGroups.mockRejectedValueOnce(new Error('offline'))
    getTraffic.mockRejectedValueOnce(new Error('offline'))
    const wrapper = mountHeader()
    await flushPromises()
    const retryGroups = wrapper.get<HTMLButtonElement>('.ops-filters [role="alert"] button')
    retryGroups.element.focus()
    await retryGroups.trigger('click')
    expect(document.activeElement).toBe(wrapper.findAll('.ops-filters .select-trigger')[1].element)
    await flushPromises()
    expect(getGroups).toHaveBeenCalledTimes(2)
    expect(getTraffic).toHaveBeenCalledTimes(1)
    const retryTraffic = wrapper.get<HTMLButtonElement>('.ops-lead [role="alert"] button')
    retryTraffic.element.focus()
    await retryTraffic.trigger('click')
    expect(document.activeElement).toBe(wrapper.get('[role="radio"][aria-checked="true"]').element)
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.get('.ops-lead table').text()).toContain('2.0')
  })
})

describe('Ops dashboard health and thresholds', () => {
  it('keeps configured SLA and latency colours separate from diagnostic cutoffs', async () => {
    const wrapper = mountHeader({
      thresholds: { sla_percent_min: 99, ttft_p99_ms_max: 1000, request_error_rate_percent_max: 5 },
      overview: {
        ...overview, sla: 0.99, error_rate: 0.04,
        ttft: { sample_count: 10, percentile_method: 'raw_exact', p99_ms: 800 }
      }
    })
    const value = (key: string) => wrapper.get(`[data-metric="${key}"] .ritel-number-display`)
    expect(value('sla').text()).toBe('99.000%')
    for (const key of ['sla', 'ttft', 'request']) expect(value(key).classes()).toContain('text-[var(--ritel-orange-deep)]')
    expect(wrapper.get('[role="progressbar"]').attributes('data-tone')).toBe('blue')
    await wrapper.setProps({ thresholds: { sla_percent_min: 99.5, ttft_p99_ms_max: 800, request_error_rate_percent_max: 4 } })
    for (const key of ['sla', 'ttft', 'request']) expect(value(key).classes()).toContain('text-[var(--ritel-danger)]')
    expect(wrapper.get('[role="progressbar"]').attributes('data-tone')).toBe('danger')
    await wrapper.setProps({ overview: { ...overview, request_count_sla: 0 } })
    expect(value('sla').text()).toBe('-')
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
  })

  it('keeps diagnosis priority, strict cutoffs, idle handling and unknown scores in the disclosure', async () => {
    const snapshot = {
      ...overview, sla: 0.9, error_rate: 0.03, upstream_error_rate: 0.05, health_score: 60,
      ttft: { sample_count: 1, percentile_method: 'raw_exact' as const, p99_ms: 501 },
      system_metrics: { id: 1, created_at: '', window_minutes: 1, db_ok: false, redis_ok: false, cpu_usage_percent: 90, memory_usage_percent: 91 }
    }
    const wrapper = mountHeader({ overview: snapshot })
    const diagnosis = wrapper.get('.health-summary details')
    const findings = () => diagnosis.findAll('li strong').map(node => node.text().replace('admin.ops.diagnosis.', ''))
    expect(diagnosis.get('summary').text()).toContain('admin.ops.diagnosis.title')
    expect(findings()).toEqual(['dbDown', 'redisDown', 'cpuHigh', 'memoryCritical', 'ttftHigh', 'upstreamHigh', 'errorElevated', 'slaLow', 'healthLow'])
    await wrapper.setProps({ overview: { ...snapshot, health_status: 'unknown' } })
    expect(findings()).not.toContain('healthLow')
    await wrapper.setProps({ overview: { ...snapshot, qps: { current: 0, peak: 1, avg: 0 }, error_rate: 0 } })
    expect(findings()).toEqual(['idle'])
    await wrapper.setProps({ overview })
    expect(findings()).toEqual(['healthy'])
  })

  it('clamps connection usage, prioritizes failed pools and distinguishes unavailable jobs from warnings', async () => {
    const snapshot = {
      ...overview,
      system_metrics: {
        id: 1, created_at: '', window_minutes: 1, db_ok: false, db_conn_active: 2, db_conn_idle: 8, db_max_open_conns: 20,
        redis_conn_total: 20, redis_conn_idle: 22, redis_pool_size: 10, goroutine_count: 15_000
      },
      job_health: [{ job_name: 'rollup', state: 'disabled' as const, reason: 'disabled_by_configuration', evaluated_at: '' }]
    }
    const wrapper = mountHeader({ overview: snapshot })
    const resource = (label: string) => wrapper.findAll('.resources > div').find(item => item.get('dt').text() === label)!
    expect(resource('admin.ops.db').get('dd').text()).toBe('FAIL')
    expect(resource('admin.ops.db').text()).toContain('10 / 20')
    expect(resource('Redis').get('dd').text()).toBe('100%')
    expect(resource('Redis').text()).toContain('admin.ops.active 0')
    expect(resource('admin.ops.goroutines').get('dd').text()).toBe('common.critical')
    expect(resource('admin.ops.jobs').get('dd').text()).toBe('admin.ops.noData')
    await wrapper.setProps({ overview: { ...snapshot, job_health: [{ ...snapshot.job_health[0], state: 'late' }] } })
    expect(resource('admin.ops.jobs').get('dd').text()).toBe('common.warning')
  })
})
