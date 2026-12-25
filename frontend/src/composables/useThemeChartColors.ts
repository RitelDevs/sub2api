import { computed } from 'vue'
import { useTheme } from './useTheme'

// 画布读不到 CSS 变量，这里按主题给出同一套品牌色。顺序固定，前几个差别最大。
const light = {
  series: ['#84354b', '#ff5a2e', '#305e7a', '#8065cf', '#aa7800', '#007f7f', '#c7376f', '#397d40', '#2f5cc9', '#ffb5c4', '#666e00', '#a4d2f2'],
  tokens: { input: '#84354b', output: '#ff5a2e', cacheCreation: '#ffb5c4', cacheRead: '#a4d2f2', cacheHitRate: '#8065cf' },
  text: '#6a5a5d', grid: '#e2cdcf99', surface: '#fcf1f1', tooltip: '#2d2123', onTooltip: '#fff8f7',
}
const dark = {
  series: ['#ffb9c8', '#ff6b42', '#a4d2f2', '#c9b6ff', '#ffb615', '#64d2d0', '#ff8eb0', '#84cc86', '#acbfff', '#91505e', '#c3cf52', '#3a6884'],
  tokens: { input: '#ffb9c8', output: '#ff6b42', cacheCreation: '#91505e', cacheRead: '#3a6884', cacheHitRate: '#c9b6ff' },
  text: '#c5b1b4', grid: '#52434599', surface: '#211c1d', tooltip: '#f9e3e5', onTooltip: '#2d2123',
}

export function useThemeChartColors() {
  const { resolvedTheme } = useTheme()
  return computed(() => {
    const colors = resolvedTheme.value === 'dark' ? dark : light
    return { primary: colors.series[0]!, ...colors }
  })
}
