import type { ApiKey, TrendDataPoint } from '@/types'
import type { TodayStats } from '@/api/usage'
import { formatLocalDate } from '@/utils/dateRange'

export const spendingRanges = [7, 14, 30] as const
export type SpendingRange = typeof spendingRanges[number]
export type OverviewTrend = Pick<TrendDataPoint, 'date' | 'requests' | 'total_tokens' | 'actual_cost'>
export type OverviewStats = TodayStats
export type OverviewKey = Pick<ApiKey, 'id' | 'name' | 'quota' | 'quota_used'> & { canConnect?: boolean } & Partial<Pick<ApiKey,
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

export function overviewDates(end: string, count: number) {
  const date = new Date(`${end}T12:00:00`)
  date.setDate(date.getDate() - count + 1)
  return Array.from({ length: count }, () => {
    const day = formatLocalDate(date)
    date.setDate(date.getDate() + 1)
    return day
  })
}

export function calendarDays(end: string, count: number, rows: OverviewTrend[]) {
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
  morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening', all: 'All', today: 'Today',
  balance: 'Wallet balance', topUp: 'Top up', redeem: 'Redeem', usedToday: 'Spent today', cost: 'Spent today', request: 'Requests today', tokens: 'Tokens today',
  spending: 'Daily spending', range: 'Date range', days: (n: number) => `${n} days`, missingCost: 'Some daily charges are unavailable.',
  quotas: 'Key quota', manage: 'Manage', noLimit: 'No limit', unknown: 'Unavailable', left: (value: string) => `${value} left`, firstKey: 'Which app do you use?',
  activity: 'Request activity', activitySummary: (n: number, count: string) => `${n} days, ${count} requests`, dayRecords: (day: string, count: string) => `${day}, ${count} requests`,
  loading: 'Loading…', error: 'Could not load this section.', retry: 'Retry', partial: 'Refresh failed. Showing the last reading.',
  windows: { total: '', '5h': '5 hours', '1d': '24 hours', '7d': '7 days' },
  issues: { inactive: 'Disabled', expired: 'Expired', total: 'Quota used up', '5h': '5-hour limit reached', '1d': 'Daily limit reached', '7d': '7-day limit reached' },
}
const zh: typeof en = {
  morning: '早上好', afternoon: '下午好', evening: '晚上好', all: '全部', today: '今日',
  balance: '钱包余额', topUp: '充值', redeem: '兑换', usedToday: '今日已用', cost: '今日实扣', request: '今日请求', tokens: '今日 Token',
  spending: '每日消费', range: '日期范围', days: n => `${n} 天`, missingCost: '部分日期缺少实扣数据。',
  quotas: '密钥额度', manage: '管理', noLimit: '不限额', unknown: '暂无数据', left: value => `剩 ${value}`, firstKey: '你用哪个应用？',
  activity: '请求活跃', activitySummary: (n, count) => `${n} 天，${count} 次`, dayRecords: (day, count) => `${day}，${count} 次请求`,
  loading: '正在加载…', error: '这部分没有加载出来。', retry: '重试', partial: '刷新失败，显示的是上次的数据。',
  windows: { total: '', '5h': '5 小时', '1d': '24 小时', '7d': '7 天' },
  issues: { inactive: '已停用', expired: '已过期', total: '额度已用完', '5h': '5 小时额度已用完', '1d': '24 小时额度已用完', '7d': '7 天额度已用完' },
}
const hk: typeof en = {
  ...zh, redeem: '兌換', usedToday: '今日已用', cost: '今日實扣', request: '今日請求', topUp: '增值', balance: '錢包餘額',
  spending: '每日消費', range: '日期範圍', missingCost: '部分日期缺少實扣資料。', quotas: '金鑰額度', noLimit: '不限額', unknown: '暫無資料', left: value => `剩 ${value}`, firstKey: '你使用哪個應用程式？',
  activity: '請求活躍', dayRecords: (day, count) => `${day}，${count} 次請求`, loading: '正在載入…', error: '未能載入這部分。', retry: '重試', partial: '重新整理失敗，顯示的是上次的資料。',
  windows: { total: '', '5h': '5 小時', '1d': '24 小時', '7d': '7 天' },
  issues: { inactive: '已停用', expired: '已過期', total: '額度已用完', '5h': '5 小時額度已用完', '1d': '24 小時額度已用完', '7d': '7 天額度已用完' },
}
export function overviewWords(locale: string) { return /^zh-(hant|tw|hk)/i.test(locale) ? hk : /^zh/i.test(locale) ? zh : en }

/** 卡片上只放一条额度：先看出问题的那条，没有问题就看剩得最少的那条。 */
export function tightestQuota(key: OverviewKey, now = Date.now()) {
  const readings = (['total', '7d', '1d', '5h'] as const).map(window => ({ window, reading: quotaReading(key, window, now) }))
  const finite = readings.flatMap(({ window, reading }) => reading.kind === 'finite' ? [{ window, ...reading }] : [])
  if (finite.length) return finite.reduce((least, item) => item.percent < least.percent ? item : least)
  return readings.some(item => item.reading.kind === 'unlimited') ? 'unlimited' as const : 'unknown' as const
}
