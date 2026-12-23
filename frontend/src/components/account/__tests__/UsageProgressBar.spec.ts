import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import UsageProgressBar from '../UsageProgressBar.vue'

const { translate } = vi.hoisted(() => ({ translate: vi.fn((key: string) => key) }))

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
    [0.021136, '0.02%'],
    [1.983255, '1.98%'],
    [0.000001, '<0.01%'],
    [0, '0%'],
    [100, '100%'],
  ])('preserves quota utilization %s with precisePercent', (utilization, expected) => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: 'Claude', utilization, color: 'amber', precisePercent: true }
    })
    expect(wrapper.text()).toContain(expected)
    wrapper.unmount()
  })

  it('keeps default percentage rounding for other usage bars', () => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: '5h', utilization: 0.021136, color: 'amber' }
    })
    expect(wrapper.text()).toContain('0%')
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
      label: '5h', utilization: 95, color: 'indigo', showStandardCost: true, showWindowDetails: false,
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
      label: '5h', utilization: 12, color: 'indigo', showStandardCost: true, compactStandardCost: true,
      resetsAt: '2026-03-17T01:00:00Z', windowStartsAt: '2026-03-16T20:00:00Z', windowStatsUntil: '2026-03-16T23:59:00Z',
      windowStats: { requests: 1, tokens: 10, standard_cost: 3.21, cost: 0.5 }
    } })
    const amount = wrapper.get('[data-test="standard-window-cost"]')
    expect(amount.text()).toBe('Std $3.21')
    expect(amount.attributes('aria-label')).toBe('Standard billing $3.21')
    expect(amount.attributes('title')).toBe('admin.accounts.usageWindow.standardWindowCostTooltip')
    expect(amount.classes()).toContain('is-compact')
    wrapper.unmount()
  })

  it('shows an honest zero for an observed empty cycle, and unknown without its cycle metadata', async () => {
    const wrapper = mount(UsageProgressBar, { props: {
      label: '7d', utilization: 80, color: 'emerald', showStandardCost: true,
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
      start: expect.stringContaining('2026-03-'), until: expect.stringContaining('2026-03-'),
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

  it('showNowWhenIdle=true 且利用率为 0 但有未来 resetsAt 时显示倒计时', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '5h',
        utilization: 0,
        resetsAt: '2026-03-17T02:30:00Z',
        showNowWhenIdle: true,
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('2h 30m')
    expect(wrapper.text()).not.toContain('usage.resetNow')
  })

  it('showNowWhenIdle=true 但利用率大于 0 时显示倒计时', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '7d',
        utilization: 12,
        resetsAt: '2026-03-17T02:30:00Z',
        showNowWhenIdle: true,
        color: 'emerald'
      }
    })

    expect(wrapper.text()).toContain('2h 30m')
    expect(wrapper.text()).not.toContain('usage.resetNow')
    expect(wrapper.text()).not.toContain('usage.resetPending')
  })

  it('showNowWhenIdle=false 时保持原有倒计时行为', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '1d',
        utilization: 0,
        resetsAt: '2026-03-17T02:30:00Z',
        showNowWhenIdle: false,
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('2h 30m')
    expect(wrapper.text()).not.toContain('usage.resetNow')
  })

  it('refreshes an active window countdown when a background tab becomes visible', async () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '5h',
        utilization: 12,
        resetsAt: '2026-03-17T02:30:00Z',
        color: 'indigo'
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

  it('resetsAt 已过期且利用率大于 0 时显示「待刷新」', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '5h',
        utilization: 53,
        // 早于 fake system time 2026-03-17T00:00:00Z
        resetsAt: '2026-03-16T22:00:00Z',
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('usage.resetPending')
    expect(wrapper.text()).not.toContain('usage.resetNow')
  })

  it('resetsAt 已过期且利用率为 0 时仍显示「现在」', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '5h',
        utilization: 0,
        resetsAt: '2026-03-16T22:00:00Z',
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('usage.resetNow')
    expect(wrapper.text()).not.toContain('usage.resetPending')
  })

  it('剩余容量模式在 100% 时显示满格绿色', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: 'Req',
        utilization: 100,
        remainingCapacity: true,
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('100%')
    expect(wrapper.get('.h-1\\.5 > div').attributes('style')).toContain('width: 100%')
    expect(wrapper.get('.h-1\\.5 > div').classes()).toContain('bg-green-500')
  })

  it('剩余容量模式在低量和耗尽时缩短并变红', async () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: 'Req',
        utilization: 15,
        remainingCapacity: true,
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('15%')
    expect(wrapper.get('.h-1\\.5 > div').attributes('style')).toContain('width: 15%')
    expect(wrapper.get('.h-1\\.5 > div').classes()).toContain('bg-red-500')

    await wrapper.setProps({ utilization: 0 })

    expect(wrapper.text()).toContain('0%')
    expect(wrapper.get('.h-1\\.5 > div').attributes('style')).toContain('width: 0%')
    expect(wrapper.get('.h-1\\.5 > div').classes()).toContain('bg-red-500')
  })

  it('默认利用率模式仍把超限显示为满格红色', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '5h',
        utilization: 120,
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('120%')
    expect(wrapper.get('.h-1\\.5 > div').attributes('style')).toContain('width: 100%')
    expect(wrapper.get('.h-1\\.5 > div').classes()).toContain('bg-red-500')
  })

  it('默认利用率模式按 75/90 阈值提前预警分级', () => {
    const mountAt = (utilization: number) =>
      mount(UsageProgressBar, {
        props: { label: '5h', utilization, color: 'indigo' }
      })

    // 条形配色：74 绿 / 75 与 89 黄 / 90 红
    expect(mountAt(74).get('.h-1\\.5 > div').classes()).toContain('bg-green-500')
    expect(mountAt(75).get('.h-1\\.5 > div').classes()).toContain('bg-amber-500')
    expect(mountAt(89).get('.h-1\\.5 > div').classes()).toContain('bg-amber-500')
    expect(mountAt(90).get('.h-1\\.5 > div').classes()).toContain('bg-red-500')

    // 百分比文本同步分级
    expect(mountAt(74).get('.h-1\\.5 + span').classes()).toContain('text-gray-600')
    expect(mountAt(75).get('.h-1\\.5 + span').classes()).toContain('text-amber-600')
    expect(mountAt(89).get('.h-1\\.5 + span').classes()).toContain('text-amber-600')
    expect(mountAt(90).get('.h-1\\.5 + span').classes()).toContain('text-red-600')
  })

  it('labelWidth 默认 fixed：标签保持最小宽度且不换行，百分比列不变', () => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: '5h', utilization: 30, color: 'indigo' }
    })

    const label = wrapper.get('.gap-1 > span')
    expect(label.classes()).toContain('min-w-[32px]')
    expect(label.classes()).toContain('whitespace-nowrap')
    expect(label.classes()).toContain('text-center')
    expect(label.classes()).not.toContain('max-w-[72px]')

    const percent = wrapper.get('.h-1\\.5 + span')
    expect(percent.classes()).toContain('w-[32px]')
    expect(percent.classes()).toContain('text-right')
  })

  it('labelWidth=auto 时标签限宽截断左对齐，百分比列保持不变', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: 'Pro/7 天',
        utilization: 30,
        color: 'purple',
        labelWidth: 'auto'
      }
    })

    const label = wrapper.get('.gap-1 > span')
    expect(label.text()).toBe('Pro/7 天')
    expect(label.classes()).toContain('max-w-[72px]')
    expect(label.classes()).toContain('truncate')
    expect(label.classes()).toContain('text-left')
    expect(label.classes()).not.toContain('w-[32px]')
    expect(label.classes()).not.toContain('text-center')

    const percent = wrapper.get('.h-1\\.5 + span')
    expect(percent.classes()).toContain('w-[32px]')
    expect(percent.classes()).toContain('text-right')
  })
})


describe('UsageProgressBar API equivalent badge', () => {
  it('uses official equivalent instead of account cost while keeping user billing', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '7d', utilization: 12, color: 'emerald',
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
      props: { label: '5h', utilization: 12, color: 'indigo', windowStats: stats }
    })
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A —')
    expect(wrapper.text().replace(/,/g, '')).toContain('U $1394.83')
    await wrapper.setProps({ windowStats: { ...stats, api_equivalent_cost: 1421.375, api_equivalent_unpriced_requests: 2 } })
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A ≥$1421.38')
    expect(wrapper.text().replace(/,/g, '')).toContain('U $1394.83')
    wrapper.unmount()
  })
})
