import type { Account, AccountUsageInfo, UsageProgress, WindowStats } from '@/types'
import { supportsAccountQuota } from '@/utils/accountQuota'

export interface RemoteUsageProps {
  account: Account
  usage: AccountUsageInfo | null
  loading: boolean
  compact: boolean
  error: string | null
  retry: () => void
}

export interface UsageBar {
  key?: string
  label: string
  title?: string
  utilization: number
  utilizationUnknown?: boolean
  precisePercent?: boolean
  resetsAt?: string | null
  showNowWhenIdle?: boolean
  windowStats?: WindowStats | null
  windowStartsAt?: string | null
  windowStatsUntil?: string | null
  showStandardCost?: boolean
  showReferenceCost?: boolean
  estimatedTotalCost?: number | null
}

export function windowBar(label: string, window: UsageProgress): UsageBar {
  return { label, utilization: window.utilization, resetsAt: window.resets_at, windowStats: window.window_stats }
}

function estimateCost(window: UsageProgress) {
  const cost = window.window_stats?.cost
  const percent = window.utilization
  if (window.utilization_unknown || !Number.isFinite(percent) || percent <= 0 ||
      cost == null || !Number.isFinite(cost) || cost <= 0) return null
  const estimate = (cost * 100) / percent
  return Number.isFinite(estimate) && estimate > 0 ? estimate : null
}

function windowLabel(minutes: number | undefined, fallback: string) {
  if (!minutes || !Number.isInteger(minutes) || minutes <= 0) return fallback
  if (minutes % 1440 === 0) return `${minutes / 1440}d`
  if (minutes % 60 === 0) return `${minutes / 60}h`
  return `${minutes}m`
}

export function standardWindows(usage: AccountUsageInfo | null, mode: 'claude' | 'openai' | 'tickets') {
  const bars: UsageBar[] = []
  if (!usage || mode === 'tickets') return bars
  // A real short window may be idle at 0%. Only suppress a reported placeholder.
  const shortWindow = mode === 'openai' && usage.long_window_only === true ? null : usage.five_hour
  for (const [key, window] of [['5h', shortWindow], ['7d', usage.seven_day]] as const) {
    if (!window) continue
    bars.push({
      ...windowBar(mode === 'openai' ? windowLabel(window.window_minutes, key) : key, window),
      key,
      windowStartsAt: window.window_starts_at,
      windowStatsUntil: window.window_stats_until,
      ...(mode === 'openai'
        ? { showReferenceCost: true, utilizationUnknown: window.utilization_unknown, showNowWhenIdle: true }
        : { showStandardCost: true, estimatedTotalCost: estimateCost(window) })
    })
  }
  // Model-specific limits do not share the account window's billing data.
  if (mode === 'claude') {
    for (const [label, window] of [['7d S', usage.seven_day_sonnet], ['7d F', usage.seven_day_fable]] as const) {
      if (window) bars.push({ label, utilization: window.utilization, resetsAt: window.resets_at })
    }
  }
  return bars
}

function resetTime(account: Account, period: 'daily' | 'weekly') {
  const mode = `quota_${period}_reset_mode` as const
  const at = `quota_${period}_reset_at` as const
  const extra = account.extra
  if ((extra?.[mode] ?? account[mode]) === 'fixed') {
    const value = extra?.[at] ?? account[at]
    return typeof value === 'string' && value ? value : null
  }
  const start = extra?.[`quota_${period}_start`]
  if (typeof start !== 'string') return null
  const next = new Date(Date.parse(start) + (period === 'daily' ? 1 : 7) * 86_400_000)
  return Number.isFinite(next.getTime()) ? next.toISOString() : null
}

export function localQuotas(account: Account) {
  const bars: UsageBar[] = []
  if (!supportsAccountQuota(account.type)) return bars
  for (const [label, period, limit, used] of [
    ['1d', 'daily', account.quota_daily_limit, account.quota_daily_used],
    ['7d', 'weekly', account.quota_weekly_limit, account.quota_weekly_used],
    ['total', null, account.quota_limit, account.quota_used]
  ] as const) {
    if (limit == null || limit <= 0) continue
    bars.push({ label, utilization: ((used ?? 0) / limit) * 100, resetsAt: period && resetTime(account, period) })
  }
  return bars
}

export function usageErrorKey(code?: string) {
  switch (code) {
    case 'access_token_expired': return 'admin.accounts.accessTokenExpired'
    case 'unauthenticated': return 'admin.accounts.usageAuthenticationFailed'
    case 'rate_limited': return 'admin.accounts.rateLimited'
    default: return 'admin.accounts.usageError'
  }
}
