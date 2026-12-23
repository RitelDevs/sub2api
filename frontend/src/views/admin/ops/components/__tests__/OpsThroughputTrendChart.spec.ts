import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

import { useTheme } from '@/composables/useTheme'
import OpsThroughputTrendChart from '../OpsThroughputTrendChart.vue'

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
    }),
  }
})

vi.mock('vue-chartjs', () => ({
  Line: {
    name: 'Line',
    props: ['data', 'options'],
    template: '<div class="line-chart" />',
  },
}))

describe('OpsThroughputTrendChart', () => {
  it('updates resolved canvas colors when the application theme changes without remounting', async () => {
    const { preference, setTheme } = useTheme()
    const originalTheme = preference.value
    const previousClass = document.documentElement.className
    const themeStyle = document.createElement('style')
    themeStyle.textContent = `
      :root {
        --theme-surface-raised: #faf8f5;
        --theme-foreground: #1e1e1c;
        --theme-muted: #6f6254;
        --theme-border: #ddd8d0;
      }
      :root.dark {
        --theme-surface-raised: #2e2d29;
        --theme-foreground: #f0ede7;
        --theme-muted: #aba59b;
        --theme-border: #393833;
      }
    `
    document.head.appendChild(themeStyle)
    setTheme('light')
    const wrapper = mount(OpsThroughputTrendChart, {
      props: {
        points: [{ bucket_start: '2026-09-29T00:00:00Z', request_count: 10, qps: 1, tps: 500 }],
        loading: false,
        timeRange: '1h'
      },
      global: { stubs: { EmptyState: true, HelpTooltip: true } }
    })

    try {
      const chart = wrapper.findComponent({ name: 'Line' })
      // The production component passes actual colors to Chart.js, never unresolved var().
      const lightOptions = chart.props('options')
      expect(lightOptions.plugins.tooltip.backgroundColor).toBe('#faf8f5')
      expect(lightOptions.scales.x.ticks.color).toBe('#6f6254')
      expect(lightOptions.scales.y.grid.color).toBe('#ddd8d0')
      const originalData = chart.props('data')
      expect(originalData.datasets[0].borderColor).toBe('#305e7a')

      setTheme('dark')
      await flushPromises()

      const darkOptions = chart.props('options')
      expect(darkOptions).not.toBe(lightOptions)
      expect(darkOptions.plugins.tooltip).toMatchObject({
        backgroundColor: '#2e2d29',
        titleColor: '#f0ede7',
        bodyColor: '#aba59b',
        borderColor: '#393833'
      })
      expect(darkOptions.scales.x.ticks.color).toBe('#aba59b')
      expect(darkOptions.scales.y.grid.color).toBe('#393833')
      expect(darkOptions.scales.x.border.color).toBe('#393833')
      expect(chart.props('data').labels).toEqual(originalData.labels)
      expect(chart.props('data').datasets.map((series: { data: number[] }) => series.data)).toEqual([[1], [0.5]])
      expect(chart.props('data').datasets[0].borderColor).toBe('#a4d2f2')

      setTheme('light')
      await flushPromises()
      expect(chart.props('options').plugins.tooltip.backgroundColor).toBe('#faf8f5')
      expect(chart.props('data')).toEqual(originalData)
    } finally {
      wrapper.unmount()
      setTheme(originalTheme)
      themeStyle.remove()
      document.documentElement.className = previousClass
    }
  })
})
