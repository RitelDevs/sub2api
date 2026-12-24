import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import UsageProgressBar from '../UsageProgressBar.vue'

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key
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

  // 剩余容量模式低量变红；默认模式按 75/90 阈值提前预警分级，超限仍为满格。
  it.each([
    [true, 100, '100%', '100%', 'bg-[var(--ritel-leaf-deep)]', 'text-ink-muted'],
    [true, 15, '15%', '15%', 'bg-[var(--ritel-danger)]', 'text-[var(--ritel-danger)]'],
    [true, 0, '0%', '0%', 'bg-[var(--ritel-danger)]', 'text-[var(--ritel-danger)]'],
    [false, 74, '74%', '74%', 'bg-[var(--ritel-leaf-deep)]', 'text-ink-muted'],
    [false, 75, '75%', '75%', 'bg-[var(--ritel-gold-deep)]', 'text-[var(--ritel-gold-deep)]'],
    [false, 89, '89%', '89%', 'bg-[var(--ritel-gold-deep)]', 'text-[var(--ritel-gold-deep)]'],
    [false, 90, '90%', '90%', 'bg-[var(--ritel-danger)]', 'text-[var(--ritel-danger)]'],
    [false, 120, '120%', '100%', 'bg-[var(--ritel-danger)]', 'text-[var(--ritel-danger)]']
  ])('grades the bar (remainingCapacity=%s) at %s', (remainingCapacity, utilization, text, width, barColor, textColor) => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: '5h', utilization, remainingCapacity }
    })
    const bar = wrapper.get('.h-1\\.5 > div')

    expect(wrapper.text()).toContain(text)
    expect(bar.attributes('style')).toContain(`width: ${width}`)
    expect(bar.classes()).toContain(barColor)
    expect(wrapper.get('.h-1\\.5 + span').classes()).toContain(textColor)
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
