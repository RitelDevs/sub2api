import type { ModelStat, TrendDataPoint, UsageStatsResponse } from '@/types'

export const usageMetrics = ['total_tokens', 'requests', 'actual_cost'] as const
export const usagePresets = ['last24Hours', '7days', '30days'] as const
export type PrismUsageMetric = (typeof usageMetrics)[number]
export type PrismUsagePreset = (typeof usagePresets)[number]
export type PrismTrendPoint = Pick<TrendDataPoint, 'date' | PrismUsageMetric> &
  Partial<Pick<TrendDataPoint, 'input_tokens' | 'output_tokens' | 'cache_creation_tokens' | 'cache_read_tokens'>>
export type PrismModelUsage = Pick<ModelStat, 'model' | PrismUsageMetric>
export type PrismUsageTotals = Pick<UsageStatsResponse, 'total_requests' | 'total_tokens' | 'total_actual_cost'>
export type PrismRecordFilter = { model?: string; date?: string }
export type PrismAnalyticsSections = Partial<Record<'stats' | 'trend' | 'models', 'loading' | 'error' | 'ready'>>

export function chartCeiling(peak: number, metric: PrismUsageMetric): number {
  if (!Number.isFinite(peak) || peak <= 0) return 1
  const step = 10 ** Math.floor(Math.log10(peak))
  const multiple = [1, 1.25, 1.5, 2, 2.5, 4, 5, 6, 8, 10].find((item) => item * step >= peak) || 10
  return metric === 'actual_cost' ? multiple * step : Math.ceil(multiple * step)
}

export function tokenParts(point: PrismTrendPoint) {
  const { input_tokens, output_tokens, cache_read_tokens, cache_creation_tokens, total_tokens } = point
  if (
    input_tokens == null ||
    output_tokens == null ||
    cache_read_tokens == null ||
    cache_creation_tokens == null ||
    !total_tokens
  )
    return null
  const parts = [input_tokens, output_tokens, cache_read_tokens + cache_creation_tokens]
  return parts.every((value) => value >= 0) && parts.reduce((a, b) => a + b, 0) === total_tokens ? parts : null
}

// The API returns server wall-clock labels and omits buckets without requests. Use the
// printed calendar for horizontal positions. Discontinuous runs stay disconnected.
export function timeLayout(points: readonly PrismTrendPoint[], granularity: 'hour' | 'day') {
  const step = granularity === 'hour' ? 3_600_000 : 86_400_000
  const ordered = points
    .map((row) => {
      const date = row.date.replace(' ', 'T')
      const wall = new Date(
        date.length === 10 ? `${date}T00:00:00Z` : /Z$|[+-]\d\d:\d\d$/.test(date) ? date : `${date}Z`
      ).getTime()
      return { row, wall }
    })
    .filter((item) => Number.isFinite(item.wall))
    .sort((a, b) => a.wall - b.wall)
  if (!ordered.length) return []
  const first = ordered[0].wall,
    span = (ordered[ordered.length - 1].wall - first) / step + 1
  return ordered.map(({ row, wall }, index) => ({
    row,
    x: (((wall - first) / step + 0.5) / span) * 100,
    width: 100 / span,
    gap: index === 0 || wall - ordered[index - 1].wall > step * 1.01
  }))
}

const english = {
  title: 'Usage trends',
  range: 'Time range',
  last24Hours: '24 hours',
  '7days': '7 days',
  '30days': '30 days',
  records: 'Request records',
  total_tokens: 'Tokens',
  requests: 'Requests',
  actual_cost: 'Actual cost',
  chart: 'Activity',
  ranking: 'Model breakdown',
  input: 'Input',
  output: 'Output',
  cache: 'Cache',
  hour: 'Hourly',
  day: 'Daily',
  read: 'Read chart by period',
  period: 'Requests in this period',
  selected: 'Selected period',
  filters: 'Filters',
  custom: 'Custom range',
  empty: 'No usage in this period.',
  noModels: 'No model usage in this period.',
  loading: 'Loading usage…',
  failed: 'Couldn’t load usage.',
  retry: 'Retry',
  more: 'Show all models',
  less: 'Show fewer',
  data: 'Chart data',
  date: 'Period',
  breakdown: 'Detailed usage and billing',
  server: 'Chart time zone'
}
const simplified: typeof english = {
  title: '用量趋势',
  range: '时间范围',
  last24Hours: '24 小时',
  '7days': '7 天',
  '30days': '30 天',
  records: '请求记录',
  total_tokens: 'Token 用量',
  requests: '请求次数',
  actual_cost: '实际扣费',
  chart: '用量走势',
  ranking: '模型分布',
  input: '输入',
  output: '输出',
  cache: '缓存',
  hour: '按小时',
  day: '按天',
  read: '逐时段读取图表',
  period: '此时段的请求',
  selected: '选中时段',
  filters: '筛选条件',
  custom: '自定义时段',
  empty: '这段时间没有用量。',
  noModels: '这段时间没有模型用量。',
  loading: '正在读取用量…',
  failed: '用量数据加载失败。',
  retry: '重试',
  more: '显示全部模型',
  less: '收起',
  data: '图表数据',
  date: '时段',
  breakdown: '用量与计费明细',
  server: '图表时区'
}
const traditional: typeof english = {
  title: '用量趨勢',
  range: '時間範圍',
  last24Hours: '24 小時',
  '7days': '7 天',
  '30days': '30 天',
  records: '請求記錄',
  total_tokens: 'Token 用量',
  requests: '請求次數',
  actual_cost: '實際扣費',
  chart: '用量走勢',
  ranking: '模型分佈',
  input: '輸入',
  output: '輸出',
  cache: '快取',
  hour: '按小時',
  day: '按日',
  read: '逐時段讀取圖表',
  period: '此時段的請求',
  selected: '選中時段',
  filters: '篩選條件',
  custom: '自訂時段',
  empty: '這段時間沒有用量。',
  noModels: '這段時間沒有模型用量。',
  loading: '正在讀取用量…',
  failed: '用量資料載入失敗。',
  retry: '重試',
  more: '顯示全部模型',
  less: '收起',
  data: '圖表資料',
  date: '時段',
  breakdown: '用量與計費明細',
  server: '圖表時區'
}
export const prismUsageText = (locale: string) =>
  /Hant|HK|TW/.test(locale) ? traditional : locale.startsWith('zh') ? simplified : english
