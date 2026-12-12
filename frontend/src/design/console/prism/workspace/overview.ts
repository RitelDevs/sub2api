import type { ApiKey, TrendDataPoint } from '@/types'
import type { UserDashboardStats } from '@/api/usage'
import { formatLocalDate } from '@/utils/dateRange'

export type OverviewRange = 7 | 30 | 90
export const spendingRanges = [7, 14, 30] as const
export type SpendingRange = typeof spendingRanges[number]
export type OverviewTrend = Pick<TrendDataPoint, 'date' | 'requests' | 'total_tokens' | 'actual_cost'>
export type OverviewStats = Pick<UserDashboardStats, 'today_requests' | 'today_tokens' | 'today_actual_cost'>
export type OverviewKey = Pick<ApiKey, 'id' | 'name' | 'quota' | 'quota_used'> & Partial<Pick<ApiKey,
  'status' | 'expires_at' | 'rate_limit_5h' | 'usage_5h' | 'rate_limit_1d' | 'usage_1d' |
  'rate_limit_7d' | 'usage_7d' | 'reset_5h_at' | 'reset_1d_at' | 'reset_7d_at'>>
export type OverviewStates = Partial<Record<'trend' | 'activity' | 'stats' | 'balance' | 'keys', 'ready' | 'error' | 'loading'>>
export type QuotaWindow = '5h' | '1d' | '7d' | 'total'

// The API omits idle days. Each reported day must belong to the window exactly once.
export function validDailyActivity(rows: OverviewTrend[], dates: string[]) {
  const remaining = new Set(dates)
  return Array.isArray(rows) && rows.every(row => remaining.delete(row?.date) &&
    Number.isSafeInteger(row.requests) && row.requests >= 0 &&
    Number.isSafeInteger(row.total_tokens) && row.total_tokens >= 0)
}

// A missing charge leaves activity usable, but cannot supply the summary.
export function dailySummary(point?: OverviewTrend): OverviewStats | null {
  if (!point || !Number.isFinite(point.actual_cost) || point.actual_cost < 0) return null
  const { requests, total_tokens, actual_cost } = point
  return { today_requests: requests, today_tokens: total_tokens, today_actual_cost: actual_cost }
}

export function overviewDates(end: string, count: OverviewRange | SpendingRange) {
  const date = new Date(`${end}T12:00:00`)
  date.setDate(date.getDate() - count + 1)
  return Array.from({ length: count }, () => {
    const day = formatLocalDate(date)
    date.setDate(date.getDate() + 1)
    return day
  })
}

export function calendarDays(end: string, count: OverviewRange | SpendingRange, rows: OverviewTrend[]) {
  const points = new Map(rows.map(point => [point.date, point]))
  return overviewDates(end, count).map(date => points.get(date) ?? { date, requests: 0, total_tokens: 0, actual_cost: 0 })
}

export function quotaReading(key: OverviewKey, window: QuotaWindow, now = Date.now()) {
  const limit = window === 'total' ? key.quota : key[`rate_limit_${window}`]
  const reset = window === 'total' ? null : key[`reset_${window}_at`]
  const used = reset && Date.parse(reset) <= now ? 0 : window === 'total' ? key.quota_used : key[`usage_${window}`]
  if (limit === 0) return { kind: 'unlimited' } as const
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit < 0 || typeof used !== 'number' || !Number.isFinite(used) || used < 0) return { kind: 'unknown' } as const
  return { kind: 'finite', left: Math.max(0, limit - used), percent: Math.max(0, Math.min(100, (limit - used) / limit * 100)) } as const
}

export function keyAccessIssue(key: OverviewKey, now = Date.now()): 'inactive' | 'expired' | QuotaWindow | null {
  if (key.status === 'inactive') return 'inactive'
  if (key.status === 'expired' || (key.expires_at && Date.parse(key.expires_at) <= now)) return 'expired'
  if (key.status === 'quota_exhausted') return 'total'
  for (const period of ['total', '7d', '1d', '5h'] as const) {
    const reading = quotaReading(key, period, now)
    if (reading.kind === 'finite' && reading.left === 0) return period
  }
  return null
}

const en = {
  spending: 'Spending trend', spendingRange: 'Spending period', missingCost: 'Some daily charges are unavailable.',
  morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening', activity: 'Request activity', days: 'days', range: 'Date range',
  request: 'Requests', tokens: 'Tokens', activeDays: 'Active days', cost: 'Actual spend', quotas: 'Key quota remaining', period: 'Quota window', total: 'Lifetime',
  activeKeys: 'Active keys', balance: 'Wallet balance', today: 'Today', noLimit: 'No limit', unknown: 'Unavailable', noKeys: 'No API keys yet.',
  noRequests: 'No requests in this period.', loading: 'Loading…', error: 'Could not load this section.', retry: 'Retry', refresh: 'Refresh',
  keys: 'Manage keys', records: 'Request records', ready: 'WORKSPACE READY', partial: 'Partial data', week: '7d', hours: '5h', requestUnit: 'requests', pickDay: 'Choose a date', dayRecords: 'Open day',
  day: '24h', firstKey: 'Connect your first app', createAndConnect: 'Create key & connect', connect: 'Connect app', configure: 'Configure client',
  selectedKey: 'Recent API key', group: 'Model group', reset: 'Resets', check: 'Check requests for this key',
  lastFailed: 'Latest request failed', topUp: 'Top up',
  issues: { inactive: 'Key disabled', expired: 'Key expired', unassigned: 'Choose a model group for this key.', total: 'Lifetime key limit reached', '5h': '5-hour limit reached', '1d': 'Daily limit reached', '7d': '7-day limit reached' },
}
const zh = {
  spending: '消费走势', spendingRange: '消费周期', missingCost: '部分日期缺少实际扣费数据。',
  morning: '早上好', afternoon: '下午好', evening: '晚上好', activity: '请求活跃轨迹', days: '天', range: '日期范围',
  request: '请求数', tokens: 'Token', activeDays: '活跃天数', cost: '实扣', quotas: '密钥剩余额度', period: '额度周期', total: '总额',
  activeKeys: '启用的密钥', balance: '钱包余额', today: '今日', noLimit: '未设上限', unknown: '暂无数据', noKeys: '还没有 API 密钥。',
  noRequests: '这段时间没有请求。', loading: '正在加载…', error: '这部分数据加载失败。', retry: '重试', refresh: '刷新',
  keys: '管理密钥', records: '请求记录', ready: '工作区就绪', partial: '部分数据待加载', week: '7 天', hours: '5 小时', requestUnit: '次请求', pickDay: '选择日期', dayRecords: '查看当日记录',
  day: '24 小时', firstKey: '接入第一个应用', createAndConnect: '创建密钥并接入', connect: '接入应用', configure: '配置客户端',
  selectedKey: '最近的密钥', group: '模型分组', reset: '重置时间', check: '查看这把密钥的请求',
  lastFailed: '最近一笔请求失败', topUp: '充值',
  issues: { inactive: '密钥已停用', expired: '密钥已过期', unassigned: '请为这把密钥选择模型分组。', total: '这把密钥的总额度已用完', '5h': '5 小时额度已用完', '1d': '24 小时额度已用完', '7d': '7 天额度已用完' },
}
const hk: typeof zh = {
  ...zh, morning: '早上好', activity: '請求活躍軌跡', days: '天', range: '日期範圍', request: '請求數', activeDays: '活躍天數', cost: '實扣',
  spending: '消費走勢', spendingRange: '消費週期', missingCost: '部分日期缺少實際扣費資料。',
  quotas: '金鑰剩餘額度', period: '配額週期', total: '總額', activeKeys: '啟用的金鑰', balance: '錢包餘額', noLimit: '未設上限', unknown: '暫無資料',
  noKeys: '還沒有 API 金鑰。', noRequests: '這段時間沒有請求。', loading: '正在載入…', error: '無法載入這部分資料。', retry: '重試',
  keys: '管理金鑰', records: '請求記錄', ready: '工作區就緒', partial: '部分資料待載入', hours: '5 小時', requestUnit: '次請求', pickDay: '選擇日期', dayRecords: '查看當日記錄',
  day: '24 小時', firstKey: '連接第一個應用程式', createAndConnect: '建立金鑰並連接', connect: '連接應用程式', configure: '設定用戶端',
  selectedKey: '最近的金鑰', group: '模型分組', reset: '重設時間', check: '查看這把金鑰的請求',
  lastFailed: '最近一筆請求失敗',
  issues: { inactive: '金鑰已停用', expired: '金鑰已過期', unassigned: '請為這把金鑰選擇模型分組。', total: '這把金鑰的總配額已用完', '5h': '5 小時配額已用完', '1d': '24 小時配額已用完', '7d': '7 天配額已用完' },
}
export function overviewWords(locale: string) { return /^zh-(hant|tw|hk)/i.test(locale) ? hk : /^zh/i.test(locale) ? zh : en }
