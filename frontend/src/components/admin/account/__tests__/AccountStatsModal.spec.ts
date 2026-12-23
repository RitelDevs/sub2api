import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AccountStatsModal from '../AccountStatsModal.vue'
import usageChain from '@/components/account/__tests__/fixtures/issue1100-usage-chain.json'
import { useTheme } from '@/composables/useTheme'
import { useThemeChartColors } from '@/composables/useThemeChartColors'
import { getChartTheme } from '@/utils/chartTheme'
import type { Account, AccountUsageStatsResponse } from '@/types'

const { getStats } = vi.hoisted(() => ({
  getStats: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    accounts: {
      getStats
    }
  }
}))

vi.mock('vue-chartjs', () => ({
  Line: {
    name: 'Line',
    props: ['data', 'options'],
    template: '<div class="chart-data">{{ JSON.stringify(data) }}</div>'
  }
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key
    })
  }
})

function makeStats(withUpstreamErrors: boolean): AccountUsageStatsResponse {
  const errors = (value: number) => (withUpstreamErrors ? { upstream_errors: value } : {})
  return {
    history: [
      { date: '2026-11-10', label: '11/10', requests: 5, tokens: 100, cost: 1, actual_cost: 1, user_cost: 1, ...errors(0) },
      { date: '2026-11-11', label: '11/11', requests: 0, tokens: 0, cost: 0, actual_cost: 0, user_cost: 0, ...errors(4) },
      { date: '2026-11-12', label: '11/12', requests: 3, tokens: 50, cost: 1, actual_cost: 1, user_cost: 1, ...errors(2) }
    ],
    summary: {
      days: 30,
      actual_days_used: 2,
      total_cost: 2,
      total_user_cost: 2,
      total_standard_cost: 2,
      total_requests: 8,
      total_tokens: 150,
      avg_daily_cost: 1,
      avg_daily_user_cost: 1,
      avg_daily_requests: 4,
      avg_daily_tokens: 75,
      avg_duration_ms: 100,
      ...(withUpstreamErrors ? { total_upstream_errors: 6, today_upstream_errors: 2 } : {}),
      today: { date: '2026-11-12', cost: 1, user_cost: 1, requests: 3, tokens: 50 },
      highest_cost_day: null,
      highest_request_day: null
    },
    models: [],
    endpoints: [],
    upstream_endpoints: []
  } as AccountUsageStatsResponse
}

const mountModal = async (status: Account['status'] = 'active') => {
  const wrapper = mount(AccountStatsModal, {
    props: { show: false, account: { id: 1, name: 'acc', status } as Account },
    global: {
      stubs: {
        BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' },
        ModelDistributionChart: true,
        EndpointDistributionChart: true,
        LoadingSpinner: true,
        Icon: true
      }
    }
  })
  await wrapper.setProps({ show: true })
  await flushPromises()
  return wrapper
}

describe('AccountStatsModal', () => {
  beforeEach(() => {
    getStats.mockReset()
  })

  it.each(['active', 'inactive', 'error'] as const)('localizes the %s badge and shows the account mark', async status => {
    getStats.mockResolvedValue(makeStats(false))
    const wrapper = await mountModal(status)

    expect(wrapper.get(`[data-status="${status}"]`).text()).toBe(`admin.accounts.status.${status}`)
    expect(wrapper.get('.brand-shape icon-stub[name="chartBar"]').classes()).not.toContain('text-white')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })

  it('keeps account and user charges on the dollar axis and counts on the right axis', async () => {
    const stats = makeStats(true)
    Object.assign(stats.history[0], { cost: 99, actual_cost: 1234.567, user_cost: 4.5, requests: 1250 })
    getStats.mockResolvedValue(stats)
    const wrapper = await mountModal()
    const chart = wrapper.getComponent({ name: 'Line' })
    const { labels, datasets } = chart.props('data')
    expect(labels).toEqual(['11/10', '11/11', '11/12'])
    expect(datasets).toMatchObject([
      { label: 'usage.accountBilled (USD)', yAxisID: 'y', data: [1234.567, 0, 1], fill: true },
      { label: 'usage.userBilled (USD)', yAxisID: 'y', data: [4.5, 0, 1], borderDash: [5, 5] },
      { label: 'admin.accounts.stats.requests', yAxisID: 'y1', data: [1250, 0, 3] },
      { label: 'admin.accounts.stats.upstreamErrors', yAxisID: 'y1', data: [0, 4, 2] }
    ])
    const { scales, plugins } = chart.props('options')
    expect(scales.y.position).toBe('left')
    expect(scales.y1.position).toBe('right')
    expect(scales.y.ticks.callback(1234.567)).toBe('$1,234.57')
    expect(scales.y1.ticks.callback(1_500_000)).toBe('1.50M')
    expect(plugins.tooltip.callbacks.label({ dataset: datasets[1], raw: 4.5 })).toBe('usage.userBilled (USD): $4.50')
    expect(plugins.tooltip.callbacks.label({ dataset: datasets[2], raw: 1250 })).toBe('admin.accounts.stats.requests: 1.25K')
    wrapper.unmount()
  })

  it('shows today once, keeps the two peak days distinct and preserves summary precision', async () => {
    const stats = makeStats(false)
    Object.assign(stats.summary, {
      total_tokens: 1_250_000_000, avg_daily_tokens: 1250.1, avg_daily_requests: 3.6, avg_duration_ms: 1234,
      today: { date: '2026-11-12', cost: 7.5, user_cost: 9.75, requests: 1250, tokens: 2340 },
      highest_cost_day: { date: '2026-11-10', label: '11/10', cost: 10, user_cost: 11, requests: 50 },
      highest_request_day: { date: '2026-11-11', label: '11/11', cost: 4, user_cost: 5, requests: 2000 }
    })
    getStats.mockResolvedValue(stats)
    const wrapper = await mountModal()
    const sectionValues = (key: string) => wrapper.findAll('section')
      .find(section => section.find('h3').text() === `admin.accounts.stats.${key}`)
      ?.findAll('dd').map(item => item.text())

    expect(sectionValues('todayOverview')).toEqual(['$7.50', '$9.75', '1.25K', '2.34K'])
    expect(wrapper.text().match(/\$7\.50/g)).toHaveLength(1)
    expect(sectionValues('highestCostDay')).toEqual(['11/10', '$10.00', '$11.00', '50'])
    expect(sectionValues('highestRequestDay')).toEqual(['11/11', '$4.00', '$5.00', '2.00K'])
    expect(sectionValues('performance')).toEqual(['1.23s', '2 / 30'])
    expect(wrapper.text()).toContain('1.25B')
    expect(wrapper.text()).toContain('admin.accounts.stats.dailyAvgTokens 1.25K')
    expect(wrapper.text()).toContain('admin.accounts.stats.avgDailyRequests 4')
    wrapper.unmount()
  })

  it('refreshes series, axes and tooltip in place when switching themes', async () => {
    const { preference, setTheme } = useTheme()
    const original = preference.value
    const palette = useThemeChartColors()
    setTheme('light')
    getStats.mockResolvedValue(makeStats(true))
    const wrapper = await mountModal()
    try {
      const chart = wrapper.getComponent({ name: 'Line' })
      const light = chart.props('data').datasets
      for (const theme of ['light', 'dark'] as const) {
        setTheme(theme)
        await flushPromises()
        const colors = getChartTheme(theme === 'dark')
        const { scales, plugins } = chart.props('options')
        const { datasets } = chart.props('data')
        const lines = datasets.map((item: { borderColor: string }) => item.borderColor)
        expect(new Set(lines).size).toBe(4)
        for (const color of lines) expect(palette.value.series).toContain(color)
        expect(scales.y.ticks.color).toBe(lines[0])
        expect(scales.y1.ticks.color).toBe(lines[2])
        expect(scales.x.grid.color).toBe(colors.grid)
        expect(plugins.legend.labels.color).toBe(colors.text)
        expect(plugins.tooltip).toMatchObject(colors.tooltip)
      }
      expect(chart.props('data').datasets[0].borderColor).not.toBe(light[0].borderColor)
      expect(getStats).toHaveBeenCalledTimes(1)
    } finally {
      wrapper.unmount()
      setTheme(original)
    }
  })

  it('adds an upstream error trend line and summary rows when reported', async () => {
    getStats.mockResolvedValue(makeStats(true))
    const wrapper = await mountModal()

    const chartData = JSON.parse(wrapper.get('.chart-data').text()) as {
      datasets: Array<{ label: string; data: number[]; yAxisID: string }>
    }
    const errorDataset = chartData.datasets.find((d) => d.label === 'admin.accounts.stats.upstreamErrors')
    expect(errorDataset).toBeDefined()
    expect(errorDataset!.data).toEqual([0, 4, 2])
    expect(errorDataset!.yAxisID).toBe('y1')

    expect(wrapper.get('[data-testid="today-upstream-errors"]').text()).toContain('2')
    expect(wrapper.get('[data-testid="total-upstream-errors"]').text()).toContain('6')
    wrapper.unmount()
  })

  it('hides upstream errors when the backend omits them', async () => {
    getStats.mockResolvedValue(makeStats(false))
    const wrapper = await mountModal()

    const chartData = JSON.parse(wrapper.get('.chart-data').text()) as {
      datasets: Array<{ label: string }>
    }
    expect(chartData.datasets.map((d) => d.label)).not.toContain('admin.accounts.stats.upstreamErrors')
    expect(wrapper.find('[data-testid="today-upstream-errors"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="total-upstream-errors"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('uses the total as the trend visibility gate, including zero, independently of today', async () => {
    const stats = makeStats(false)
    stats.summary.total_upstream_errors = 0
    stats.summary.today_upstream_errors = null
    stats.history[0].upstream_errors = null
    getStats.mockResolvedValue(stats)
    const wrapper = await mountModal()
    expect(wrapper.getComponent({ name: 'Line' }).props('data').datasets[3].data).toEqual([0, 0, 0])
    expect(wrapper.get('[data-testid="total-upstream-errors"]').text()).toContain('0')
    expect(wrapper.find('[data-testid="today-upstream-errors"]').exists()).toBe(false)

    const other = makeStats(true)
    other.summary.total_upstream_errors = null
    other.summary.today_upstream_errors = 0
    getStats.mockResolvedValue(other)
    await wrapper.setProps({ account: { id: 2, name: 'other', status: 'active' } as Account })
    await flushPromises()
    expect(wrapper.getComponent({ name: 'Line' }).props('data').datasets).toHaveLength(3)
    expect(wrapper.find('[data-testid="total-upstream-errors"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="today-upstream-errors"]').text()).toContain('0')
    wrapper.unmount()
  })

  it('discards a late response when changing accounts and cancels on close', async () => {
    let finish!: (stats: AccountUsageStatsResponse) => void
    getStats.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const wrapper = await mountModal()
    const first = getStats.mock.calls[0][2].signal
    getStats.mockResolvedValueOnce(makeStats(false))
    await wrapper.setProps({ account: { id: 2, name: 'other', status: 'active' } as Account })
    await flushPromises()
    expect(first.aborted).toBe(true)
    finish(makeStats(true))
    await flushPromises()
    expect(wrapper.getComponent({ name: 'Line' }).props('data').datasets).toHaveLength(3)

    getStats.mockImplementationOnce(() => new Promise(() => {}))
    await wrapper.setProps({ account: { id: 3, name: 'next', status: 'active' } as Account })
    expect(wrapper.find('.chart-data').exists()).toBe(false)
    await wrapper.setProps({ show: false })
    expect(getStats.mock.calls[2][2].signal.aborted).toBe(true)
    expect(getStats).toHaveBeenCalledTimes(3)
    wrapper.unmount()
  })

  it('issue1100: HTTP failure is rendered as retryable error', async () => {
    getStats.mockRejectedValue(new Error('fixture HTTP 500'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = await mountModal()
    expect(getStats).toHaveBeenCalledWith(1, 30, expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(wrapper.text()).not.toContain('admin.accounts.stats.noData')
    expect(wrapper.get('[role="alert"]').text()).toContain('admin.accounts.statsRead.failed')
    expect(wrapper.text()).not.toContain('fixture HTTP 500')
    expect(log).toHaveBeenCalled()
    getStats.mockResolvedValue(makeStats(false))
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.find('.chart-data').exists()).toBe(true)
    wrapper.unmount()
    log.mockRestore()
  })

  it('issue1100: renders the PostgreSQL-checked 30-day totals without the empty state', async () => {
    const stats = makeStats(false)
    Object.assign(stats.summary, usageChain.summary)
    getStats.mockResolvedValue(stats)
    const wrapper = await mountModal()
    expect(wrapper.text()).not.toContain('admin.accounts.stats.noData')
    expect(wrapper.text()).toContain('$14.00')
    expect(wrapper.text()).toContain('usage.userBilled $21.00')
    expect(wrapper.text()).toContain('admin.accounts.stats.standardCost $35.00')
    expect(wrapper.find('.chart-data').exists()).toBe(true)
    wrapper.unmount()
  })

  it('issue1100: a successful empty history renders zero totals and an empty chart without an error', async () => {
    const stats = makeStats(false)
    stats.history = []
    Object.assign(stats.summary, {
      total_requests: 0, total_tokens: 0, total_cost: 0,
      total_user_cost: 0, total_standard_cost: 0, today: null
    })
    getStats.mockResolvedValue(stats)
    const wrapper = await mountModal()
    expect(wrapper.text()).toContain('admin.dashboard.noDataAvailable')
    expect(wrapper.text()).toContain('$0.00')
    expect(wrapper.find('.chart-data').exists()).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

})
