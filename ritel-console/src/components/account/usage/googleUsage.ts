import type { Account, AccountUsageInfo, GeminiCredentials } from '@/types'
import { windowBar, type UsageBar } from './usageWindows'

const googleOneLevels: Record<string, 'free' | 'pro' | 'ultra'> = {
  google_ai_ultra: 'ultra', google_one_unlimited: 'ultra',
  google_ai_pro: 'pro', ai_premium: 'pro', google_one_standard: 'pro',
  google_one_free: 'free', free: 'free', google_one_basic: 'free', google_one_unknown: 'free', '': 'free'
}

export function geminiPlan(account: Account) {
  const creds = account.credentials as GeminiCredentials | undefined
  const auth = creds?.oauth_type?.trim()
  const tier = String(creds?.tier_id || '').trim().toLowerCase()
  const apiKey = account.type === 'apikey'
  const codeAssistDocs = 'https://developers.google.com/gemini-code-assist/resources/quotas'
  const policy = 'admin.accounts.gemini.quotaPolicy.rows'
  if (auth === 'google_one') {
    const level = Object.prototype.hasOwnProperty.call(googleOneLevels, tier) ? googleOneLevels[tier] : undefined
    const channel = apiKey ? 'ai studio' : 'google one'
    const tone = apiKey || level === 'pro' ? 'info' : level === 'ultra' ? 'violet' : 'neutral'
    const limits = level === 'ultra' ? 'Ultra' : level === 'pro' ? 'Pro' : 'Free'
    return {
      label: level ? `${channel} ${level}` : channel, tone, shared: true, docs: codeAssistDocs,
      channelKey: `${policy}.googleOne.channel`, limitsKey: `${policy}.googleOne.limits${limits}`
    } as const
  }
  if (creds?.oauth_type === 'code_assist' || (!creds?.oauth_type && creds?.project_id)) {
    const enterprise = /ultra|enterprise/.test(tier)
    return {
      label: `${apiKey ? 'ai studio' : 'gcp'} ${enterprise ? 'enterprise' : 'standard'}`,
      tone: !apiKey && enterprise ? 'violet' : 'info', shared: true, docs: codeAssistDocs,
      channelKey: `${policy}.gcp.channel`, limitsKey: `${policy}.gcp.limits${enterprise ? 'Enterprise' : 'Standard'}`
    } as const
  }
  const client = auth === 'ai_studio'
  const channel = !apiKey && client ? 'client' : 'ai studio'
  let level: string | undefined
  if (apiKey || client) {
    if (/paid|pay/.test(tier)) level = 'paid'
    else if (apiKey || tier.includes('free')) level = 'free'
  }
  const paid = tier === 'aistudio_paid' || level === 'paid'
  return {
    label: level ? `${channel} ${level}` : channel, tone: 'info', shared: false, docs: 'https://ai.google.dev/pricing',
    channelKey: `${policy}.aiStudio.channel`, limitsKey: `${policy}.aiStudio.limits${paid ? 'Paid' : 'Free'}`
  } as const
}

export function geminiWindows(usage: AccountUsageInfo | null, shared: boolean) {
  const bars: UsageBar[] = []
  // Minute counters indicate a simulated quota, but only daily windows are displayed.
  const simulated = !!(usage?.gemini_shared_daily || usage?.gemini_pro_daily || usage?.gemini_flash_daily ||
    usage?.gemini_shared_minute || usage?.gemini_pro_minute || usage?.gemini_flash_minute)
  if (shared || usage?.gemini_shared_daily || usage?.gemini_shared_minute) {
    if (usage?.gemini_shared_daily) bars.push(windowBar('1d', usage.gemini_shared_daily))
  } else {
    if (usage?.gemini_pro_daily) bars.push(windowBar('pro', usage.gemini_pro_daily))
    if (usage?.gemini_flash_daily) bars.push(windowBar('flash', usage.gemini_flash_daily))
  }
  return { bars, simulated }
}

export function antigravityPlan(account: Account) {
  const assist = account.extra?.load_code_assist as {
    paidTier?: { id?: string }; currentTier?: { id?: string }; ineligibleTiers?: unknown[]
  } | undefined
  const id = typeof assist?.paidTier?.id === 'string' ? assist.paidTier.id : assist?.currentTier?.id
  const warning = Array.isArray(assist?.ineligibleTiers) && assist.ineligibleTiers.length > 0
  switch (id) {
    case 'free-tier': return { labelKey: 'admin.accounts.tier.free', tone: 'neutral', warning } as const
    case 'g1-pro-tier': return { labelKey: 'admin.accounts.tier.pro', tone: 'info', warning } as const
    case 'g1-ultra-tier': return { labelKey: 'admin.accounts.tier.ultra', tone: 'violet', warning } as const
    default: return null
  }
}

const modelFamilies = {
  gemini3Pro: ['gemini-3-pro-low', 'gemini-3-pro-high', 'gemini-3-pro-preview'],
  gemini3Flash: ['gemini-3-flash'],
  gemini3Image: ['gemini-2.5-flash-image', 'gemini-3.1-flash-image', 'gemini-3-pro-image'],
  claude: [
    'claude-fable-5-1', 'claude-fable-5', 'claude-sonnet-4-5', 'claude-opus-4-5-thinking',
    'claude-sonnet-4-6', 'claude-opus-4-6', 'claude-opus-4-6-thinking', 'claude-opus-4-7', 'claude-opus-4-8'
  ]
}

export function antigravityWindows(usage: AccountUsageInfo | null, t: (key: string) => string) {
  const bars: UsageBar[] = []
  for (const group of usage?.antigravity_quota_groups ?? []) {
    const family = group.key === 'gemini' ? 'Gemini' : group.key.startsWith('gemini-argon') ? 'Argon' : 'Other'
    for (const window of group.windows ?? []) {
      bars.push({
        key: `${group.key}-${window.window}`,
        label: t(`admin.accounts.usageWindow.antigravity${family}${window.window === 'weekly' ? 'Weekly' : '5h'}`),
        title: group.name, utilization: Math.round(window.utilization ?? 0), resetsAt: window.resets_at ?? null
      })
    }
  }
  // Real grouped windows supersede per-model estimates. The highest usage and
  // earliest reset can belong to different models in the same family.
  const quota = usage?.antigravity_quota
  if (bars.length || !quota) return bars
  for (const [family, models] of Object.entries(modelFamilies)) {
    const samples = models.map(model => quota[model]).filter(Boolean)
    if (!samples.length) continue
    bars.push({
      key: family, label: t(`admin.accounts.usageWindow.${family}`), precisePercent: true,
      utilization: Math.max(0, ...samples.map(sample => sample.utilization)),
      resetsAt: samples.map(sample => sample.reset_time).filter(Boolean).sort()[0] ?? null
    })
  }
  return bars
}
