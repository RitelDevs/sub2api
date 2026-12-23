import type { AdminUsageLog, UsageLog } from '@/types'
import { formatUsageCacheRate, usageCacheRateParts } from '@/utils/usageCacheRate'
import { getUsageServiceTierLabel } from '@/utils/usageServiceTier'

export interface Translate {
  (key: string): string
  (key: string, values: Record<string, string>): string
}

export function accountBilled(row: AdminUsageLog): number {
  const amount = (row.account_stats_cost ?? row.total_cost ?? 0) * (row.account_rate_multiplier ?? 1)
  return Number.isNaN(amount) ? 0 : amount
}

export function serviceTierLabel(row: UsageLog, t: Translate): string {
  return row.free_fast_applied === true ? t('usage.serviceTierFreeFast') : getUsageServiceTierLabel(row.service_tier, t)
}

export function formatDuration(ms: number | null | undefined, missing = '-'): string {
  if (ms == null) return missing
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)}s`
  const totalSec = Math.round(ms / 1000)
  if (totalSec < 3600) return `${Math.floor(totalSec / 60)}m ${totalSec % 60}s`
  return `${Math.floor(totalSec / 3600)}h ${Math.floor((totalSec % 3600) / 60)}m`
}

export function cacheRateDisplay(row: UsageLog, t: Translate) {
  const parts = usageCacheRateParts(row)
  const value = formatUsageCacheRate(row)
  if (!parts || value == null) return null
  return {
    value,
    title: t('usage.latencyCacheRateHint', {
      input: parts.input.toLocaleString(),
      read: parts.read.toLocaleString(),
      write: parts.write.toLocaleString(),
    }),
  }
}
