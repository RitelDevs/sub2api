import { describe, expect, it } from 'vitest'
import type { Account, AccountUsageInfo, UsageProgress } from '@/types'
import { antigravityPlan, antigravityWindows, geminiPlan, geminiWindows } from '../usage/googleUsage'
import { grokUsage } from '../usage/grokUsage'
import { localQuotas, standardWindows } from '../usage/usageWindows'

const t = (key: string) => key
const progress = (utilization: number): UsageProgress => ({ utilization, resets_at: null, remaining_seconds: 0 })
const usage = (extra: Partial<AccountUsageInfo>): AccountUsageInfo => ({
  updated_at: null, five_hour: null, seven_day: null, seven_day_sonnet: null, ...extra
})

describe('AccountUsageCell quota calculations', () => {
  it.each(['apikey', 'service_account', 'bedrock'] as const)('keeps fixed, rolling and lifetime quotas independent for %s', type => {
    const account = {
      type, quota_daily_limit: 10, quota_daily_used: 12, quota_weekly_limit: 50, quota_weekly_used: 5,
      quota_limit: 100, quota_used: 25,
      extra: {
        quota_daily_reset_mode: 'fixed', quota_daily_reset_at: '2026-12-01T08:00:00Z',
        quota_daily_start: '2026-01-01T00:00:00Z', quota_weekly_start: '2026-11-29T20:00:00+08:00'
      }
    } as Account
    expect(localQuotas(account)).toEqual([
      { label: '1d', utilization: 120, resetsAt: '2026-12-01T08:00:00Z' },
      { label: '7d', utilization: 10, resetsAt: '2026-12-06T12:00:00.000Z' },
      { label: 'total', utilization: 25, resetsAt: null }
    ])
    expect(localQuotas({ ...account, extra: { quota_daily_start: 'invalid' } })[0].resetsAt).toBeNull()
    expect(localQuotas({ ...account, extra: {}, quota_daily_reset_mode: 'fixed', quota_daily_reset_at: '2026-12-01T08:00:00Z' })[0].resetsAt)
      .toBe('2026-12-01T08:00:00Z')
  })

  it('shares window bounds but uses reference pricing for OpenAI and standard billing with forecasts for Claude', () => {
    const five_hour = {
      ...progress(40), window_starts_at: 'start', window_stats_until: 'until',
      window_stats: { requests: 2, tokens: 10, cost: 4, standard_cost: 3, user_cost: 5 }
    }
    const data = usage({ five_hour, seven_day: { ...five_hour, utilization_unknown: true }, seven_day_fable: five_hour })
    const common = { windowStats: five_hour.window_stats, windowStartsAt: 'start', windowStatsUntil: 'until' }
    const claude = standardWindows(data, 'claude')
    expect(claude[0]).toMatchObject({ ...common, showStandardCost: true, estimatedTotalCost: 10 })
    expect(claude[0].showReferenceCost).toBeFalsy()
    expect(claude[1].estimatedTotalCost).toBeNull()
    expect(claude[2]).toEqual({ label: '7d F', utilization: 40, resetsAt: null })
    const openai = standardWindows(data, 'openai')
    expect(openai).toHaveLength(2)
    expect(openai[1]).toMatchObject({ ...common, showReferenceCost: true, utilizationUnknown: true, showNowWhenIdle: true })
    expect(openai[1].showStandardCost).toBeFalsy()
    expect(openai[0].estimatedTotalCost).toBeUndefined()
    expect(standardWindows(data, 'tickets')).toEqual([])
  })

  it.each([
    [{ oauth_type: 'google_one', tier_id: 'GOOGLE_ONE_UNLIMITED' }, 'google one ultra', 'googleOne.limitsUltra', true],
    [{ oauth_type: 'google_one', tier_id: 'AI_PREMIUM' }, 'google one pro', 'googleOne.limitsPro', true],
    [{ project_id: 'legacy', tier_id: 'ULTRA' }, 'gcp enterprise', 'gcp.limitsEnterprise', true],
    [{ oauth_type: 'ai_studio', tier_id: 'PAYG' }, 'client paid', 'aiStudio.limitsPaid', false]
  ] as const)('maps legacy Gemini credentials to %s', (credentials, label, limits, shared) => {
    const plan = geminiPlan({ platform: 'gemini', type: 'oauth', credentials } as Account)
    expect(plan).toMatchObject({ label, shared, limitsKey: `admin.accounts.gemini.quotaPolicy.rows.${limits}` })
    const data = usage({ gemini_pro_daily: progress(11), gemini_flash_daily: progress(12) })
    expect(geminiWindows(data, plan.shared).bars.map(bar => bar.label)).toEqual(shared ? [] : ['pro', 'flash'])
    expect(geminiWindows({ ...data, gemini_shared_daily: progress(45) }, plan.shared).bars.map(bar => bar.label)).toEqual(['1d'])
    expect(geminiWindows(usage({ gemini_shared_minute: progress(90) }), plan.shared)).toEqual({ bars: [], simulated: true })
  })

  it('uses the paid Antigravity tier and aggregates maximum percentage and earliest reset independently', () => {
    const load_code_assist = { paidTier: { id: 'g1-pro-tier' }, currentTier: { id: 'free-tier' }, ineligibleTiers: [{}] }
    expect(antigravityPlan({ extra: { load_code_assist } } as Account)).toMatchObject({ labelKey: 'admin.accounts.tier.pro', warning: true })
    const bars = antigravityWindows(usage({ antigravity_quota: {
      'claude-fable-5-1': { utilization: 77, reset_time: '2026-12-31T00:00:00Z' },
      'claude-opus-4-8': { utilization: 0, reset_time: '2026-12-29T00:00:00Z' },
      'gemini-3-pro-preview': { utilization: 0, reset_time: '' }
    } }), t)
    expect(bars).toMatchObject([
      { key: 'gemini3Pro', utilization: 0, resetsAt: null },
      { key: 'claude', utilization: 77, resetsAt: '2026-12-29T00:00:00Z', precisePercent: true }
    ])
  })

  it('keeps Grok billing periods separate, deriving monthly usage from cents only when a limit exists', () => {
    const billing = { period_type: 'WEEKLY', usage_percent: 137, period_end: 'week', billing_period_end: 'month', used_cents: 125 }
    const data = usage({ grok_billing: billing, grok_retry_after_seconds: 61 })
    expect(grokUsage({ ...data, grok_billing: { ...billing, used_percent: 37 } }, t).bars).toHaveLength(1)
    const summary = grokUsage({ ...data, grok_billing: { ...billing, monthly_limit_cents: 500 } }, t)
    expect(summary.bars).toMatchObject([
      { label: '7d', utilization: 100, resetsAt: 'week' },
      { label: '30d', utilization: 25, resetsAt: 'month' }
    ])
    expect(summary.balance?.usedLimit).toBe('1.25/5.00')
    expect(summary.retryAfter).toBe('2m')
  })
})
