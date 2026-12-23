import type { AccountUsageInfo, GrokBillingSummary } from '@/types'
import { formatCompactNumber } from '@/utils/format'
import type { UsageBar } from './usageWindows'

function isFreePlan(usage: AccountUsageInfo) {
  const billing = usage.grok_billing
  const tier = usage.subscription_tier?.trim() ?? ''
  const plan = billing?.plan?.trim() ?? ''
  const free = (label: string) => /free|basic/i.test(label)
  const known = (label: string) => !!label && !/unknown/i.test(label)
  // Explicit tier wins over leftover billing metrics when plans change.
  if (free(tier)) return true
  if (known(tier)) return false
  if (billing?.usage_percent != null || billing?.used_percent != null || (billing?.monthly_limit_cents ?? 0) > 0) return false
  if (known(plan)) return free(plan)
  return billing != null || free(usage.grok_entitlement_status ?? '')
}

function monthlyPercent(billing: GrokBillingSummary) {
  const { used_percent, used_cents, monthly_limit_cents } = billing
  if (used_percent != null && Number.isFinite(used_percent)) return used_percent
  if (used_cents == null || !monthly_limit_cents || monthly_limit_cents <= 0) return null
  return (used_cents / monthly_limit_cents) * 100
}

function money(value: number) {
  if (!Number.isFinite(value)) return '0'
  if (value >= 1000) return formatCompactNumber(value)
  return value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)
}

function moneyLine(billing: GrokBillingSummary) {
  const prepaid = billing.prepaid_balance ?? 0
  const limit = billing.monthly_limit ?? (billing.monthly_limit_cents ?? 0) / 100
  const used = billing.monthly_used ?? (billing.used_cents ?? 0) / 100
  return {
    prepaid: Number.isFinite(prepaid) && prepaid > 0 ? money(prepaid) : null,
    usedLimit: Number.isFinite(limit) && limit > 0 ? `${money(used)}/${money(limit)}` : null
  }
}

function percent(value: number) {
  return Math.min(100, Math.max(0, value))
}

export function grokUsage(usage: AccountUsageInfo, t: (key: string, params: { limit: string }) => string) {
  const billing = usage.grok_billing
  const bars: UsageBar[] = []
  const free = isFreePlan(usage)
  const balance = !free && billing ? moneyLine(billing) : null
  if (free) {
    const stats = usage.grok_local_usage_24h
    const limit = usage.grok_free_token_limit
    if (stats && limit != null && limit > 0) {
      bars.push({
        label: '24h', title: t('admin.accounts.usageWindow.grokFreeQuota24hHint', { limit: formatCompactNumber(limit) }),
        utilization: percent(((stats.tokens || 0) / limit) * 100),
        windowStats: stats, showNowWhenIdle: true
      })
    }
  } else if (billing) {
    const weekly = billing.period_type?.toLowerCase() === 'weekly'
    if (weekly && billing.usage_percent != null) {
      bars.push({
        label: '7d', utilization: percent(billing.usage_percent), resetsAt: billing.period_end || null,
        windowStats: usage.grok_local_usage_7d ?? usage.seven_day?.window_stats, showNowWhenIdle: true
      })
    }
    const monthly = monthlyPercent(billing)
    // A weekly-only probe can repeat its percentage in used_percent.
    if (monthly != null && (!weekly || billing.monthly_limit_cents != null)) {
      bars.push({
        label: '30d', utilization: percent(monthly),
        resetsAt: billing.billing_period_end || billing.period_end || null,
        windowStats: usage.grok_local_usage_monthly ?? usage.thirty_day?.window_stats, showNowWhenIdle: true
      })
    }
  }
  const state = usage.grok_quota_snapshot_state
  const unknown = !bars.length && !balance?.prepaid && !balance?.usedLimit && (free || state !== 'observed')
  const seconds = usage.grok_retry_after_seconds ?? 0
  return {
    bars, balance,
    unknownKey: unknown ? (state === 'no_headers' ? 'admin.accounts.usageWindow.grokNoHeaders' : 'admin.accounts.usageWindow.grokUnknown') : null,
    retryAfter: seconds <= 0 ? null : seconds < 60 ? `${seconds}s` : `${Math.ceil(seconds / 60)}m`
  }
}
