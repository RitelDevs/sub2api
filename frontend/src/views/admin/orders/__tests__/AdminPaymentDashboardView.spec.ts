import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminPaymentDashboardView from '../AdminPaymentDashboardView.vue'

const getDashboard = vi.hoisted(() => vi.fn())
vi.mock('@/api/admin/payment', () => ({ adminPaymentAPI: { getDashboard }, default: { getDashboard } }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('vue-i18n', async original => ({
  ...await original<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('vue-chartjs', () => ({ Line: { template: '<canvas />' } }))
vi.mock('@/utils/chartTheme', () => ({ useChartTheme: () => ({ value: { text: '#111', grid: '#ccc' } }) }))

enableAutoUnmount(afterEach)
beforeEach(() => { getDashboard.mockReset() })

function response(amount: number) {
  return { data: {
    today_count: 1, total_count: 2, total_amount: { USD: amount }, today_amount: { USD: 50 },
    avg_amount: { USD: amount / 2 }, payment_methods: [], top_users: {},
    daily_series: [
      { date: '2026-12-01', count: 2, amount: { USD: 25.25, CNY: 125.5 } },
      { date: '2026-12-02', count: 1, amount: { USD: 49.75 } },
    ],
  } }
}

function renderDashboard() {
  return mount(AdminPaymentDashboardView, {
    global: { stubs: { Icon: true, LoadingSpinner: true } },
  })
}

describe('payment dashboard periods', () => {
  it.each(['resolve', 'reject'])('ignores the previous period when a late request ends with %s', async result => {
    let finishPrevious!: () => void
    getDashboard.mockResolvedValueOnce(response(3000)).mockImplementationOnce(() => new Promise((resolve, reject) => {
      finishPrevious = () => result === 'resolve' ? resolve(response(700)) : reject(new Error('stale'))
    })).mockResolvedValueOnce(response(9000))
    const wrapper = renderDashboard()
    await flushPromises()
    const periods = wrapper.findAll('.payment-period')
    await periods[0].trigger('click')
    await periods[2].trigger('click')
    await flushPromises()
    finishPrevious()
    await flushPromises()
    expect(getDashboard.mock.calls.map(([days]) => days)).toEqual([30, 7, 90])
    expect(periods[2].attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('.order-metrics').text()).toContain('$9,000.00')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('clears the previous period on failure and retries the active one', async () => {
    getDashboard.mockResolvedValueOnce(response(3000)).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response(700))
    const wrapper = renderDashboard()
    await flushPromises()
    await wrapper.get('.payment-period').trigger('click')
    await flushPromises()
    expect(wrapper.find('.order-metrics').exists()).toBe(false)
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(getDashboard.mock.calls.map(([days]) => days)).toEqual([30, 7, 7])
    expect(wrapper.get('.order-metrics').text()).toContain('$700.00')
  })

  it('keeps currencies separate in the accessible daily breakdown', async () => {
    getDashboard.mockResolvedValueOnce(response(3000))
    const wrapper = renderDashboard()
    await flushPromises()
    expect(wrapper.findAll('details thead th').map(cell => cell.text())).toEqual([
      'payment.admin.revenueDate', 'CNY', 'USD', 'payment.admin.orderCount',
    ])
    expect(wrapper.findAll('details tbody tr').map(row => row.findAll('td').map(cell => cell.text()))).toEqual([
      ['125.50', '25.25', '2'], ['0.00', '49.75', '1'],
    ])
  })
})
