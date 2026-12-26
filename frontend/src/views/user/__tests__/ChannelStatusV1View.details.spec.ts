import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { enableAutoUnmount, flushPromises, mount, shallowMount } from '@vue/test-utils'
import { realDataTable } from '@/__tests__/realDataTable'
import ChannelStatusV1View from '../ChannelStatusV1View.vue'
import ChannelStatusV2View from '../ChannelStatusV2View.vue'

const mocks = vi.hoisted(() => ({ list: vi.fn(), status: vi.fn() }))
vi.mock('@/api/channelMonitor', () => mocks)
vi.mock('vue-chartjs', () => ({ Line: { props: ['data'], template: '<output>{{ JSON.stringify(data.datasets[0].data) }}</output>' } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: { channel_monitor_enabled: true }, showError: vi.fn() }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key, te: () => false, locale: ref('en') })
}))
const v2 = vi.hoisted(() => ({ getSnapshot: vi.fn(), getMatrix: vi.fn(), getModels: vi.fn(), getDimensions: vi.fn(), replace: vi.fn() }))
vi.mock('@/api/channelMonitorV2', () => v2)
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAdmin: false }) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ replace: v2.replace }) }))
enableAutoUnmount(afterEach)
afterEach(() => { vi.useRealTimers(); localStorage.clear() })

const layout = { template: '<main><slot name="actions" /><slot /></main>' }
const monitor = {
  id: 1, name: 'Main', provider: 'openai', primary_model: 'model', primary_status: 'operational',
  primary_latency_ms: 42, availability_7d: 99, timeline: [{ status: 'operational', latency_ms: 42 }],
  extra_models: [{ model: 'other-model', status: 'failed', latency_ms: 98 }],
}
function detail(availability: number) {
  return { id: 1, models: [
    { model: 'model', availability_7d: 99, availability_15d: availability, availability_30d: availability - 1 },
    { model: 'other-model', availability_7d: 76, availability_15d: 71, availability_30d: 69 },
  ] }
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('channel-status-auto-refresh', JSON.stringify({ enabled: true, interval_seconds: 30 }))
  mocks.list.mockResolvedValue({ items: [monitor, { ...monitor, id: 2, name: 'Secondary', extra_models: [] }] })
  mocks.status.mockResolvedValue(detail(90))
})

function mountView() {
  return mount(ChannelStatusV1View, { global: { stubs: { AppLayout: layout, AutoRefreshButton: true } } })
}
async function toggle(element: HTMLDetailsElement) {
  element.open = !element.open
  element.dispatchEvent(new Event('toggle'))
  await flushPromises()
}

describe('model status and on-demand history', () => {
  it('finds secondary models by name and keeps their verdict, latency and availability separate', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.findAll('summary')).toHaveLength(3)
    expect(wrapper.text()).not.toContain('99.00%')
    expect(wrapper.find('dl').exists()).toBe(false)
    await wrapper.get('input').setValue('OTHER model')
    expect(wrapper.findAll('summary')).toHaveLength(1)
    expect(wrapper.get('summary').text()).toContain('other-model')
    expect(wrapper.get('[data-status]').attributes('data-status')).toBe('failed')
    expect(mocks.status).not.toHaveBeenCalled()
    await toggle(wrapper.get('details').element)
    expect(mocks.status).toHaveBeenCalledWith(1)
    expect(wrapper.get('dl').text()).toContain('98')
    expect(wrapper.get('dl').text()).toContain('76.00%')
    expect(wrapper.find('.timeline').exists()).toBe(false)
    await wrapper.get('input').trigger('keydown', { key: 'Escape' })
    expect(wrapper.findAll('summary')).toHaveLength(3)
    await toggle(wrapper.get('details').element)
    expect(wrapper.find('.timeline').exists()).toBe(true)
    expect(mocks.status).toHaveBeenCalledOnce()
  })

  it.each(['automatic', 'manual'])('refreshes 7/15/30 day values only for open channels on %s refresh', async mode => {
    const wrapper = mountView()
    await flushPromises()
    const row = wrapper.get('details')
    await toggle(row.element)
    expect(row.text()).toContain('99.00%')
    expect(row.text()).toContain('90.00%')
    expect(row.text()).toContain('89.00%')
    mocks.status.mockResolvedValue(detail(98))
    if (mode === 'manual') await wrapper.get('.refresh-button').trigger('click')
    else await vi.advanceTimersByTimeAsync(30000)
    await flushPromises()
    expect(row.text()).toContain('98.00%')
    expect(row.text()).toContain('97.00%')
    expect(mocks.status.mock.calls).toEqual([[1], [1]])
    expect(wrapper.get('.refresh-button').attributes('aria-busy')).toBeUndefined()
    await toggle(row.element)
    await vi.advanceTimersByTimeAsync(30000)
    expect(mocks.status).toHaveBeenCalledTimes(2)
  })

  it('refreshes collapsed rows from the list only and keeps seven-day data on detail failure', async () => {
    const wrapper = mountView()
    await flushPromises()
    await vi.advanceTimersByTimeAsync(30000)
    expect(mocks.list).toHaveBeenCalledTimes(2)
    expect(mocks.status).not.toHaveBeenCalled()
    mocks.status.mockRejectedValueOnce(new Error('offline'))
    await toggle(wrapper.get('details').element)
    expect(wrapper.get('dl').text()).toContain('99.00%')
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.get('dl').text()).toContain('90.00%')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('ignores an earlier detail response that completes after a refresh', async () => {
    let resolve!: (value: ReturnType<typeof detail>) => void
    mocks.status.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const wrapper = mountView()
    await flushPromises()
    await toggle(wrapper.get('details').element)
    await wrapper.get('.refresh-button').trigger('click')
    await flushPromises()
    resolve(detail(80))
    await flushPromises()
    expect(wrapper.get('dl').text()).toContain('90.00%')
    expect(wrapper.get('dl').text()).not.toContain('80.00%')
  })
})

describe('V2 model drilldown selection access', () => {
  afterEach(() => { vi.restoreAllMocks() })
  const modelRows = ['openai', 'anthropic'].map(platform => ({
    get platform() { return platform }, model: 'shared-model', metrics: { has_samples: true, request_count: 3, error_rate: 0, cache_rate: 0.5, rpm: 1, tpm: 60, ttft: { p50_ms: 100, p95_ms: 150 } },
    health: { overall: 'healthy', error_rate: 'healthy', ttft: 'healthy' },
  }))
  beforeEach(() => {
    v2.getSnapshot.mockResolvedValue(null)
    v2.getMatrix.mockResolvedValue({ items: [], coverage: {} })
    v2.getModels.mockResolvedValue({ items: modelRows })
    v2.getDimensions.mockResolvedValue({ platforms: [], groups: [], models: [] })
    v2.replace.mockResolvedValue(undefined)
  })
  it('discloses the chosen model’s recent samples locally, then scopes longer history to that platform', async () => {
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
    v2.getMatrix.mockResolvedValueOnce({
      group_by: 'platform_model',
      coverage: { requested_start: ago(15), requested_end: ago(0), data_through: ago(0), bucket_seconds: 300 },
      items: modelRows.map((row, index) => ({ ...row, buckets: [
        { ...row, bucket_start: ago(15) },
        { ...row, bucket_start: ago(5), metrics: { ...row.metrics, error_rate: index } },
      ] })),
    })
    const wrapper = mount(ChannelStatusV2View, {
      global: { stubs: { AppLayout: layout, DataTable: true } },
    })
    await flushPromises()
    expect(wrapper.findAll('summary [data-status]').map(badge => badge.attributes('data-status'))).toEqual(['operational', 'down'])
    expect(wrapper.find('output').exists()).toBe(false)
    const row = wrapper.findAll('details')[1]
    await toggle(row.element)
    expect(row.get('output').text()).toBe('[100,null,0]')
    expect(v2.getMatrix).toHaveBeenCalledOnce()
    expect(v2.getDimensions).not.toHaveBeenCalled()
    expect(v2.getModels).not.toHaveBeenCalled()
    await row.get('button').trigger('click')
    await flushPromises()
    expect(v2.getModels).toHaveBeenCalledOnce()
    expect(v2.getModels.mock.calls[0][0]).toMatchObject({ platforms: ['anthropic'], models: ['shared-model'] })
    expect(v2.replace).toHaveBeenCalledWith(expect.objectContaining({ query: expect.objectContaining({ trend_view: 'line', model: 'shared-model' }) }))
  })

  async function openAnalytics() {
    const wrapper = shallowMount(ChannelStatusV2View, {
      attachTo: document.body,
      global: { stubs: { AppLayout: layout, TablePageLayout: false, ...realDataTable } },
    })
    await flushPromises()
    await wrapper.get('[data-testid="monitor-layout-toggle"]').trigger('click')
    await flushPromises()
    v2.getSnapshot.mockClear(); v2.getMatrix.mockClear(); v2.getModels.mockClear(); v2.replace.mockClear()
    return wrapper
  }

  it.each([{ key: 'Enter', code: 'Enter' }, { key: ' ', code: 'Space' }])('uses a focusable native $code button for the exact platform/model and runs the original drilldown once', async ({ key, code }) => {
    const wrapper = await openAnalytics()
    const buttons = wrapper.findAll('tbody tr td:first-child button')
    expect(buttons).toHaveLength(2)
    expect(buttons[0].attributes('aria-label')).not.toBe(buttons[1].attributes('aria-label'))
    const button = buttons[1]
    expect(button.attributes('type')).toBe('button')
    expect(button.attributes('aria-label')).toContain('anthropic / shared-model')
    ;(button.element as HTMLButtonElement).focus()
    expect(document.activeElement).toBe(button.element)
    await button.trigger('keydown', { key, code }); await button.trigger('keyup', { key, code })
    const platformRead = vi.spyOn(modelRows[1], 'platform', 'get')
    // jsdom does not synthesize the browser's native keyboard click.
    button.element.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }))
    expect(platformRead).toHaveBeenCalledOnce()
    await flushPromises()
    expect(v2.replace).toHaveBeenCalledOnce()
    expect(v2.replace).toHaveBeenCalledWith(expect.objectContaining({ query: expect.objectContaining({ platform: 'anthropic', model: 'shared-model' }) }))
    expect(v2.getSnapshot).toHaveBeenCalledOnce()
    expect(v2.getMatrix).toHaveBeenCalledOnce()
    expect(v2.getModels).toHaveBeenCalledOnce()
    expect(v2.getModels.mock.calls[0][0]).toMatchObject({ platforms: ['anthropic'], models: ['shared-model'] })
    expect((wrapper.vm as any).modelRows).toEqual(modelRows)
  })

  it('keeps original pointer row selection and suppresses a second drilldown from the name button', async () => {
    const wrapper = await openAnalytics()
    await wrapper.findAll('tbody tr')[0].findAll('td')[1].trigger('click'); await flushPromises()
    expect(v2.replace).toHaveBeenCalledOnce()
    expect(v2.getModels.mock.calls[0][0]).toMatchObject({ platforms: ['openai'], models: ['shared-model'] })
    v2.replace.mockClear(); v2.getSnapshot.mockClear(); v2.getMatrix.mockClear(); v2.getModels.mockClear()
    const platformRead = vi.spyOn(modelRows[1], 'platform', 'get')
    wrapper.findAll('tbody tr td:first-child button')[1].element.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }))
    expect(platformRead).toHaveBeenCalledOnce()
    await flushPromises()
    expect(v2.replace).toHaveBeenCalledOnce()
    expect(v2.getModels).toHaveBeenCalledOnce()
    expect(v2.getModels.mock.calls[0][0]).toMatchObject({ platforms: ['anthropic'], models: ['shared-model'] })
  })
})
