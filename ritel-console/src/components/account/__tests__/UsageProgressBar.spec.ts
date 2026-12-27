import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { formatTimestamp } from '@/utils/consoleDisplay'
import UsageProgressBar from '../UsageProgressBar.vue'
import accountMessages from '@/i18n/locales/en/admin/accounts'

const translate = vi.fn((key: string, params?: { count?: number }) => {
  const { standardWindowLabel, standardWindowShort, referenceUnpriced, referenceExcluded } = accountMessages.accounts.usageWindow
  const labels: Record<string, string> = { standardWindowLabel, standardWindowShort, referenceUnpriced, referenceExcluded }
  return labels[key.replace('admin.accounts.usageWindow.', '')]?.replace('{count}', String(params?.count)) ?? key
})

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: translate
    })
  }
})

describe('UsageProgressBar', () => {
  it.each([
    [0.021136, true, '0.02%'],
    [1.983255, true, '1.98%'],
    [0.000001, true, '<0.01%'],
    [0, true, '0%'],
    [100, true, '100%'],
    [0.021136, false, '0%']
  ])('shows utilization %s (precisePercent=%s) as %s', (utilization, precisePercent, expected) => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: 'Claude', utilization, precisePercent }
    })
    expect(wrapper.text()).toContain(expected)
    wrapper.unmount()
  })

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-17T00:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows stored standard cost independently of account, actual, API-equivalent cost and quota percent', async () => {
    const wrapper = mount(UsageProgressBar, { props: {
      label: '5h', utilization: 95, showStandardCost: true, showWindowDetails: false,
      resetsAt: '2026-03-17T01:00:00Z', windowStartsAt: '2026-03-16T20:00:00Z', windowStatsUntil: '2026-03-16T23:59:00Z',
      windowStats: { requests: 2, tokens: 300, standard_cost: 12.34, cost: 98.72, user_cost: 1.23, api_equivalent_cost: 999, api_equivalent_unpriced_requests: 1 }
    } })
    expect(wrapper.get('[data-test="standard-window-cost"]').text()).toBe('usage.standardCost $12.34')
    expect(wrapper.find('[data-test="api-equivalent-cost"]').exists()).toBe(false)
    await wrapper.setProps({ utilization: 20 })
    expect(wrapper.get('[data-test="standard-window-cost"]').text()).toContain('$12.34')
    vi.setSystemTime(new Date('2026-03-17T01:01:00Z'))
    document.dispatchEvent(new Event('visibilitychange'))
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-test="standard-window-cost"]').text()).toBe('usage.standardCost —')
    wrapper.unmount()
  })

  it('keeps compact standard billing short while retaining the full accessible meaning', () => {
    const wrapper = mount(UsageProgressBar, { props: {
      label: '5h', utilization: 12, showStandardCost: true, compactStandardCost: true,
      resetsAt: '2026-03-17T01:00:00Z', windowStartsAt: '2026-03-16T20:00:00Z', windowStatsUntil: '2026-03-16T23:59:00Z',
      windowStats: { requests: 1, tokens: 10, standard_cost: 3.21, cost: 0.5 }
    } })
    const amount = wrapper.get('[data-test="standard-window-cost"]')
    expect(amount.text()).toBe('Std $3.21')
    expect(amount.attributes('aria-label')).toBe('Standard billing $3.21')
    expect(amount.attributes('title')).toBe('admin.accounts.usageWindow.standardWindowCostTooltip')
    wrapper.unmount()
  })

  it('shows an honest zero for an observed empty cycle, and unknown without its cycle metadata', async () => {
    const wrapper = mount(UsageProgressBar, { props: {
      label: '7d', utilization: 80, showStandardCost: true,
      resetsAt: '2026-03-18T00:00:00Z', windowStartsAt: '2026-03-11T00:00:00Z', windowStatsUntil: '2026-03-16T23:59:00Z',
      windowStats: { requests: 0, tokens: 0, standard_cost: 0, cost: 200, user_cost: 0, api_equivalent_cost: null }
    } })
    expect(wrapper.get('[data-test="standard-window-cost"]').text()).toContain('$0.00')
    await wrapper.setProps({ windowStartsAt: null })
    expect(wrapper.get('[data-test="standard-window-cost"]').text()).toBe('usage.standardCost —')
    expect(wrapper.get('[data-test="standard-window-cost"]').attributes('title')).toBe('admin.accounts.usageWindow.standardWindowUnavailable')
    wrapper.unmount()
  })

  it('shows a separate Standard token subtotal and retains coverage and billing details in the tooltip', async () => {
    const stats = {
      requests: 204, tokens: 518000, cost: 4.98, standard_cost: 1132.15, user_cost: 395.93,
      api_equivalent_cost: 12, reference_cost: 898.398006, reference_unpriced_requests: 3, reference_excluded_requests: 38
    }
    const wrapper = mount(UsageProgressBar, { props: {
      label: '7d', utilization: 40, color: 'emerald', showReferenceCost: true, windowStats: stats,
      resetsAt: '2026-03-18T00:00:00Z', windowStartsAt: '2026-03-11T00:00:00Z', windowStatsUntil: '2026-03-16T23:59:00Z'
    } })
    const amount = wrapper.get('[data-test="reference-window-cost"]')
    expect(amount.text()).toBe('admin.accounts.usageWindow.referenceWindowLabel ≥$898.40')
    expect(amount.attributes('title')).toContain('referenceWindowTooltip')
    expect(translate).toHaveBeenCalledWith('admin.accounts.usageWindow.referenceWindowTooltip', expect.objectContaining({
      start: formatTimestamp('2026-03-11T00:00:00Z'), until: formatTimestamp('2026-03-16T23:59:00Z'),
      standard: '$1132.15', unpriced: 3, excluded: 38
    }))
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toContain('$12.00')
    expect(wrapper.text()).toContain('U $395.93')
    await wrapper.setProps({ utilization: 99, windowStats: { ...stats, reference_cost: null } })
    expect(amount.text()).toBe('admin.accounts.usageWindow.referenceWindowLabel —')
    expect(amount.attributes('title')).toContain('referenceWindowTooltip')
    expect(wrapper.find('[data-test="standard-window-cost"]').exists()).toBe(false)
    await wrapper.setProps({ windowStats: { ...stats, requests: 0, tokens: 0, reference_cost: 0, reference_unpriced_requests: 0, reference_excluded_requests: 0 } })
    expect(amount.text()).toContain(' $0.00')
    await wrapper.setProps({ windowStatsUntil: null })
    expect(amount.text()).toContain(' —')
    expect(amount.attributes('title')).toContain('referenceWindowUnavailable')
    wrapper.unmount()
  })

  it('keeps a missing compact reference and its omissions distinct from a zero or a legacy standard price', async () => {
    const stats = { requests: 41, tokens: 200, cost: 8, standard_cost: 9.12, reference_cost: null,
      reference_unpriced_requests: 3, reference_excluded_requests: 38 }
    const wrapper = mount(UsageProgressBar, { props: {
      label: '5h', utilization: 40, showReferenceCost: true, compactStandardCost: true, showWindowDetails: false,
      resetsAt: '2026-03-17T01:00:00Z', windowStartsAt: '2026-03-16T20:00:00Z', windowStatsUntil: '2026-03-16T23:59:00Z',
      windowStats: stats
    } })
    const amount = wrapper.get('[data-test="reference-window-cost"]')
    expect(amount.text()).toBe('admin.accounts.usageWindow.referenceWindowShort —')
    expect(amount.attributes('aria-label')).toBe('admin.accounts.usageWindow.referenceWindowLabel —')
    expect(amount.attributes('title')).toBe('admin.accounts.usageWindow.referenceWindowTooltip')
    expect(translate).toHaveBeenCalledWith('admin.accounts.usageWindow.referenceWindowTooltip', {
      start: formatTimestamp('2026-03-16T20:00:00Z'), until: formatTimestamp('2026-03-16T23:59:00Z'),
      standard: '$9.12', unpriced: 3, excluded: 38
    })
    expect(wrapper.text()).toContain('3 unpriced')
    expect(wrapper.text()).toContain('38 excluded')
    expect(wrapper.text()).not.toContain('$9.12')
    await wrapper.setProps({ windowStats: { ...stats, reference_cost: 0, reference_unpriced_requests: 0 } })
    expect(amount.text()).toBe('admin.accounts.usageWindow.referenceWindowShort $0.00')
    expect(wrapper.text()).not.toContain('unpriced')
    expect(wrapper.text()).toContain('38 excluded')
    await wrapper.setProps({ windowStats: null })
    expect(amount.text()).toBe('admin.accounts.usageWindow.referenceWindowShort —')
    expect(amount.attributes('title')).toBe('admin.accounts.usageWindow.referenceWindowUnavailable')
    expect(wrapper.text()).not.toContain('excluded')
    wrapper.unmount()
  })

  it('keeps references out of standard-only rows and hides them once the quota window expires', async () => {
    const wrapper = mount(UsageProgressBar, { props: {
      label: '5h', utilization: 0, color: 'indigo', showStandardCost: true,
      resetsAt: '2026-03-17T01:00:00Z', windowStartsAt: '2026-03-16T20:00:00Z', windowStatsUntil: '2026-03-16T23:59:00Z',
      windowStats: { requests: 2, tokens: 200, cost: 23, standard_cost: 6.81, reference_cost: 9.92 }
    } })
    expect(wrapper.get('[data-test="standard-window-cost"]').text()).toContain('$6.81')
    await wrapper.setProps({ showStandardCost: false, showReferenceCost: true })
    expect(wrapper.get('[data-test="reference-window-cost"]').text()).toContain('$9.92')
    vi.setSystemTime(new Date('2026-03-17T01:01:00Z'))
    document.dispatchEvent(new Event('visibilitychange'))
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-test="reference-window-cost"]').text()).toContain(' —')
    wrapper.unmount()
  })

  it.each([
    ['5h', 0, true],
    ['7d', 12, true],
    ['1d', 0, false]
  ])('%s 利用率 %s、showNowWhenIdle=%s 且 resetsAt 在未来时显示倒计时', (label, utilization, showNowWhenIdle) => {
    const wrapper = mount(UsageProgressBar, {
      props: { label, utilization, resetsAt: '2026-03-17T02:30:00Z', showNowWhenIdle }
    })

    expect(wrapper.text()).toContain('2h 30m')
    expect(wrapper.text()).not.toContain('usage.resetNow')
    expect(wrapper.text()).not.toContain('usage.resetPending')
  })

  it('refreshes an active window countdown when a background tab becomes visible', async () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '5h',
        utilization: 12,
        resetsAt: '2026-03-17T02:30:00Z'
      }
    })

    expect(wrapper.text()).toContain('2h 30m')
    // Background tabs can throttle the periodic timer while time advances.
    vi.setSystemTime(new Date('2026-03-17T01:00:00Z'))
    document.dispatchEvent(new Event('visibilitychange'))
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('1h 30m')
    wrapper.unmount()
  })

  it.each([
    [53, 'usage.resetPending', 'usage.resetNow'],
    [0, 'usage.resetNow', 'usage.resetPending']
  ])('resetsAt 已过期且利用率为 %s 时显示 %s', (utilization, shown, hidden) => {
    const wrapper = mount(UsageProgressBar, {
      // 早于 fake system time 2026-03-17T00:00:00Z
      props: { label: '5h', utilization, resetsAt: '2026-03-16T22:00:00Z' }
    })

    expect(wrapper.text()).toContain(shown)
    expect(wrapper.text()).not.toContain(hidden)
  })

  it.each([
    [true, 100, null], [true, 50, 'warning'], [true, 20, 'critical'], [true, 15, 'critical'], [true, 0, 'critical'],
    [false, 74, null], [false, 75, 'warning'], [false, 89, 'warning'], [false, 90, 'critical'], [false, 120, 'critical'],
  ] as const)('communicates the quota threshold (remainingCapacity=%s) at %s', (remainingCapacity, utilization, severity) => {
    const wrapper = mount(UsageProgressBar, { props: { label: '5h', utilization, remainingCapacity } })
    const meter = wrapper.get('[role="meter"]')
    expect(meter.attributes('aria-label')).toBe('5h')
    const filled = utilization > 100 ? '100' : String(utilization)
    expect(meter.attributes('aria-valuenow')).toBe(filled)
    expect((meter.element as HTMLElement).style.width).toBe(`${filled}%`)
    const text = `${utilization}%`
    expect(wrapper.text()).toContain(text)
    expect(meter.attributes('aria-valuetext')).toBe(severity ? `${text} · common.${severity}` : text)
    wrapper.unmount()
  })

  it('does not announce an unknown remaining balance as empty or critical', () => {
    const wrapper = mount(UsageProgressBar, { props: { label: '5h', utilization: 0, remainingCapacity: true, utilizationUnknown: true } })
    expect(wrapper.find('[role="meter"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('—')
    wrapper.unmount()
  })

  it('labelWidth=auto 时仍显示组合标签全文', () => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: 'Pro/7 天', utilization: 30, labelWidth: 'auto' }
    })

    expect(wrapper.text()).toContain('Pro/7 天')
  })
})

describe('UsageProgressBar API equivalent badge', () => {
  it('uses official equivalent instead of account cost while keeping user billing', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '7d', utilization: 12,
        windowStats: { requests: 1700, tokens: 558800000, cost: 836, api_equivalent_cost: 1421.375, user_cost: 1394.83 }
      }
    })
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A $1421.38')
    expect(wrapper.text().replace(/,/g, '')).toContain('U $1394.83')
    expect(wrapper.text()).not.toContain('A $836.00')
    wrapper.unmount()
  })

  it('preserves unknown and partial equivalents instead of falling back to legacy account cost', async () => {
    const stats = { requests: 1700, tokens: 558800000, cost: 836, user_cost: 1394.83 }
    const wrapper = mount(UsageProgressBar, {
      props: { label: '5h', utilization: 12, windowStats: stats }
    })
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A —')
    expect(wrapper.text().replace(/,/g, '')).toContain('U $1394.83')
    await wrapper.setProps({ windowStats: { ...stats, api_equivalent_cost: 1421.375, api_equivalent_unpriced_requests: 2 } })
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A ≥$1421.38')
    expect(wrapper.text().replace(/,/g, '')).toContain('U $1394.83')
    wrapper.unmount()
  })
})
