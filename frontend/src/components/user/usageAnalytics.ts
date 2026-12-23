import type { ModelStat, TrendDataPoint, UsageStatsResponse } from '@/types'

/** 接口必须给全这三项；标准费用（cost）旧数据里可能没有。 */
export const usageMetrics = ['total_tokens', 'requests', 'actual_cost'] as const
export const chartMetrics = [...usageMetrics, 'cost'] as const
export const usagePresets = ['last24Hours', '7days', '30days'] as const
export type UsageMetric = (typeof chartMetrics)[number]
export type UsagePreset = (typeof usagePresets)[number]
type Readings = Pick<TrendDataPoint, (typeof usageMetrics)[number]> & { cost?: number }
export type UsageTrendPoint = Pick<TrendDataPoint, 'date'> & Readings &
  Partial<Pick<TrendDataPoint, 'input_tokens' | 'output_tokens' | 'cache_creation_tokens' | 'cache_read_tokens'>>
export type ModelUsage = Pick<ModelStat, 'model'> & Readings
export type GroupUsage = { group_id: number; group_name?: string } & Readings
export type UsageTotals = Pick<UsageStatsResponse, 'total_requests' | 'total_tokens' | 'total_actual_cost'> & Partial<Pick<UsageStatsResponse, 'total_cost' | 'average_duration_ms'>>
export type UsageRecordFilter = { model?: string; date?: string; group?: number }
export type UsageSections = Partial<Record<'stats' | 'trend' | 'models' | 'groups', 'loading' | 'error' | 'ready'>>

export function tokenParts(point: UsageTrendPoint) {
  const { input_tokens, output_tokens, cache_read_tokens, cache_creation_tokens, total_tokens } = point
  if (input_tokens == null || output_tokens == null || cache_read_tokens == null || cache_creation_tokens == null || !total_tokens) return null
  const parts = { cache: cache_read_tokens + cache_creation_tokens, input: input_tokens, output: output_tokens }
  const values = Object.values(parts)
  return values.every(value => value >= 0) && values.reduce((a, b) => a + b, 0) === total_tokens ? parts : null
}

const stamp = (label: string) => {
  const date = label.replace(' ', 'T')
  return Date.parse(date.length === 10 ? `${date}T00:00:00Z` : /Z$|[+-]\d\d:\d\d$/.test(date) ? date : `${date}Z`)
}
/** 接口只返回有请求的时段。补上中间的空档，柱子的间距才和时间一致。 */
export function usageBuckets(points: readonly UsageTrendPoint[], granularity: 'hour' | 'day', start = '', end = ''): UsageTrendPoint[] {
  const step = granularity === 'hour' ? 3_600_000 : 86_400_000
  const known = new Map(points.map(row => [stamp(row.date), row] as const).filter(([at]) => Number.isFinite(at)))
  if (!known.size) return []
  const stamps = [...known.keys()]
  // 只有整天的边界能直接当作标签；滚动的 24 小时从第一条数据开始画。
  const edge = (value: string) => granularity === 'day' && value.length === 10 ? stamp(value) : NaN
  const first = Math.min(...stamps, ...[edge(start)].filter(Number.isFinite)), last = Math.max(...stamps, ...[edge(end)].filter(Number.isFinite))
  if ((last - first) / step > 800) return [...known.entries()].sort(([a], [b]) => a - b).map(([, row]) => row)
  const rows: UsageTrendPoint[] = []
  for (let at = first; at <= last; at += step) {
    const label = new Date(at).toISOString()
    rows.push(known.get(at) ?? { date: granularity === 'hour' ? `${label.slice(0, 10)} ${label.slice(11, 16)}` : label.slice(0, 10), requests: 0, total_tokens: 0, actual_cost: 0, cost: 0, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0 })
  }
  return rows
}

const english = {
  count: (n: string) => `${n} ${n === '1' ? 'request' : 'requests'}`,
  range: 'Time range', last24Hours: '24 hours', '7days': '7 days', '30days': '30 days',
  records: 'Request records', analysis: 'Usage analysis',
  total_tokens: 'Tokens', requests: 'Requests', actual_cost: 'Charged', cost: 'List price',
  metrics: 'Metric', chart: 'Usage over time', input: 'Input', output: 'Output', cache: 'Cache',
  cacheRead: 'read', cacheWrite: 'written', average: 'Average duration', open: 'View requests',
  distribution: 'Breakdown', models: 'Models', groups: 'Groups',
  empty: 'No usage in this period', loading: 'Loading usage…', failed: 'Couldn’t load usage.', retry: 'Retry',
  teamUsage: 'Team usage', more: 'Show all', less: 'Show fewer', moreFilters: 'More filters',
}
const simplified: typeof english = {
  count: n => `${n} 条`,
  range: '时间范围', last24Hours: '24 小时', '7days': '7 天', '30days': '30 天',
  records: '请求记录', analysis: '用量分析',
  total_tokens: 'Token 用量', requests: '请求次数', actual_cost: '实际扣费', cost: '原价',
  metrics: '指标', chart: '用量走势', input: '输入', output: '输出', cache: '缓存',
  cacheRead: '读取', cacheWrite: '写入', average: '平均耗时', open: '查看请求',
  distribution: '用量分布', models: '模型', groups: '分组',
  empty: '这段时间没有用量', loading: '正在读取用量…', failed: '用量没有加载出来。', retry: '重试',
  teamUsage: '团队用量', more: '显示全部', less: '收起', moreFilters: '更多筛选',
}
const traditional: typeof english = {
  count: n => `${n} 條`,
  range: '時間範圍', last24Hours: '24 小時', '7days': '7 天', '30days': '30 天',
  records: '請求記錄', analysis: '用量分析',
  total_tokens: 'Token 用量', requests: '請求次數', actual_cost: '實際扣費', cost: '原價',
  metrics: '指標', chart: '用量走勢', input: '輸入', output: '輸出', cache: '快取',
  cacheRead: '讀取', cacheWrite: '寫入', average: '平均耗時', open: '查看請求',
  distribution: '用量分佈', models: '模型', groups: '分組',
  empty: '這段時間沒有用量', loading: '正在讀取用量…', failed: '用量未能載入。', retry: '重試',
  teamUsage: '團隊用量', more: '顯示全部', less: '收起', moreFilters: '更多篩選',
}
export const usageWords = (locale: string) => /Hant|HK|TW/.test(locale) ? traditional : locale.startsWith('zh') ? simplified : english
