import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ChannelStatusV3View from '../ChannelStatusV3View.vue'

const getStatus = vi.hoisted(() => vi.fn())
vi.mock('@/api/channelMonitorV3', () => ({ getStatus }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key, te: () => false }),
}))
const start = '2026-12-25T12:00:00Z'
function page(latest = true) {
  const state = latest ? 'operational' : 'down'
  const single = {
    id: 1, name: 'Opus', model: 'claude-opus', status: state, availability: 99,
    cells: [{ start, status: state, success_rate: 0.99, ttft_p50_ms: 1000, requests: 4321 }, null],
  }
  return {
    generated_at: start, interval_minutes: 5, cells: 2, availability_range: '7d',
    window: { start, end: '2026-12-25T12:10:00Z', latest, has_older: true },
    featured: { ...single, status: 'operational' },
    categories: [{ name: 'Claude', components: [single, {
      id: 2, name: 'Shared', models: ['claude-opus', 'claude-sonnet'], status: 'unknown',
      availability: 100, cells: [null, null],
    }] }],
  }
}
const render = () => mount(ChannelStatusV3View, { global: { stubs: {
  AppLayout: { template: '<main><slot name="actions" /><slot /></main>' },
} } })
enableAutoUnmount(afterEach)
beforeEach(() => { getStatus.mockReset().mockResolvedValue(page()) })

describe('user service status', () => {
  it('deduplicates featured services and keeps multi-model verdicts combined and searchable', async () => {
    const wrapper = render()
    await flushPromises()
    expect(wrapper.findAll('summary')).toHaveLength(2)
    expect(wrapper.text()).not.toContain('99%')
    expect(wrapper.find('[data-testid="monitor-v3-bar"]').exists()).toBe(false)
    await wrapper.get('input').setValue('sonnet')
    expect(wrapper.findAll('summary')).toHaveLength(1)
    expect(wrapper.get('summary').text()).toContain('channelMonitorV3.user.combined')
    expect(wrapper.get('summary').text()).toContain('userChannelStatus.state.unknown')
    expect(getStatus).toHaveBeenCalledOnce()
  })

  it('distinguishes partial failures from a total outage when the configured threshold is crossed', async () => {
    const response = page()
    const service = response.categories[0].components[0]
    service.status = 'down'
    service.cells[0]!.status = 'down'
    service.cells[0]!.success_rate = 0.71
    getStatus.mockResolvedValueOnce(response)
    const wrapper = render()
    await flushPromises()
    expect(wrapper.get('summary').text()).toContain('userChannelStatus.state.disruption')
    const offline = page()
    const failed = offline.categories[0].components[0]
    failed.status = 'down'
    failed.cells[0]!.status = 'down'
    failed.cells[0]!.success_rate = 0
    getStatus.mockResolvedValueOnce(offline)
    await wrapper.get('.refresh-button').trigger('click')
    await flushPromises()
    expect(wrapper.get('summary').text()).toContain('userChannelStatus.state.down')
  })

  it('retries the same window, uses historical category cells, and keeps the live badge intact', async () => {
    const wrapper = render()
    await flushPromises()
    const row = wrapper.get('details')
    row.element.open = true
    await row.trigger('toggle')
    getStatus.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(page(false))
    await row.get('[data-testid="monitor-v3-older"]').trigger('click')
    await flushPromises()
    await row.get('[role="alert"] button').trigger('click')
    await flushPromises()
    const older = Date.parse(start) / 1000 - 300
    expect(getStatus.mock.calls.map(args => args.slice(0, 2))).toEqual([[null, false], [older, false], [older, false]])
    expect(row.get('summary').text()).toContain('userChannelStatus.state.operational')
    const cell = row.get('[data-testid="monitor-v3-cell"]')
    expect(cell.attributes('data-status')).toBe('down')
    await cell.trigger('focus')
    expect(row.get('[data-testid="monitor-v3-sample"]').text()).toContain('≤ 1s')
    expect(row.text()).not.toContain('4321')
    await row.get('[data-testid="monitor-v3-latest"]').trigger('click')
    expect(row.get('[data-testid="monitor-v3-cell"]').attributes('data-status')).toBe('operational')
    expect(row.find('[data-testid="monitor-v3-sample"]').exists()).toBe(false)
  })

  it('cancels an in-flight history request when the model is filtered out', async () => {
    const wrapper = render()
    await flushPromises()
    const row = wrapper.get('details')
    row.element.open = true
    await row.trigger('toggle')
    getStatus.mockReturnValueOnce(new Promise(() => {}))
    await row.get('[data-testid="monitor-v3-older"]').trigger('click')
    const signal = getStatus.mock.calls[1][2]
    await wrapper.get('input').setValue('sonnet')
    expect(signal.aborted).toBe(true)
  })
})
