import type { Account } from '@/types'
import type { QuotaResetMode } from '@/constants/account'
import { applyAccountRPMSettings } from './accountRpm'

type Extra = Record<string, unknown>

type AccountKind = Pick<Account, 'platform' | 'type'>

export function usesAnthropicQuota(account: AccountKind) {
  return account.platform === 'anthropic' && (account.type === 'oauth' || account.type === 'setup-token')
}

// 老版本导入的 extra 可能把配额和重置时间保存为数字字符串。
// 空字符串仍代表未设置，尤其不能把它解释为周日或午夜。
function storedNumber(value: unknown) {
  return typeof value === 'string' && value.trim() ? Number(value) : value
}

function positive(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function resetMode(value: unknown): QuotaResetMode | null {
  return value === 'fixed' || value === 'rolling' ? value : null
}

function resetIndex(raw: unknown, max: number) {
  const value = storedNumber(raw)
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : null
}

export function readStandardQuotaSettings(extra?: Extra | null) {
  return {
    totalLimit: positive(storedNumber(extra?.quota_limit)),
    dailyLimit: positive(storedNumber(extra?.quota_daily_limit)),
    weeklyLimit: positive(storedNumber(extra?.quota_weekly_limit)),
    dailyResetMode: resetMode(extra?.quota_daily_reset_mode),
    dailyResetHour: resetIndex(extra?.quota_daily_reset_hour, 23),
    weeklyResetMode: resetMode(extra?.quota_weekly_reset_mode),
    weeklyResetDay: resetIndex(extra?.quota_weekly_reset_day, 6),
    weeklyResetHour: resetIndex(extra?.quota_weekly_reset_hour, 23),
    resetTimezone: typeof extra?.quota_reset_timezone === 'string' ? extra.quota_reset_timezone : null,
  }
}

// Anthropic exposes these settings on the account DTO, unlike the quota card's extra fields.
export function readAnthropicQuotaSettings(account?: Partial<Account>) {
  const windowCostLimit = positive(account?.window_cost_limit)
  const maxSessions = positive(account?.max_sessions)
  const baseRpm = positive(account?.base_rpm)
  const rpmStrategy: 'sticky_exempt' | 'tiered' = baseRpm && account?.rpm_strategy === 'sticky_exempt' ? 'sticky_exempt' : 'tiered'
  return {
    windowCostEnabled: windowCostLimit !== null,
    windowCostLimit,
    windowCostStickyReserve: windowCostLimit ? account?.window_cost_sticky_reserve ?? 10 : null,
    sessionLimitEnabled: maxSessions !== null,
    maxSessions,
    sessionIdleTimeout: maxSessions ? account?.session_idle_timeout_minutes ?? 5 : null,
    rpmLimitEnabled: baseRpm !== null,
    baseRpm,
    rpmStrategy,
    rpmStickyBuffer: baseRpm ? positive(account?.rpm_sticky_buffer) : null,
    userMsgQueueMode: account?.user_msg_queue_mode ?? '',
    tlsFingerprintEnabled: account?.enable_tls_fingerprint === true,
    tlsFingerprintProfileId: account?.tls_fingerprint_profile_id ?? null,
    sessionIdMaskingEnabled: account?.session_id_masking_enabled === true,
    cacheTTLOverrideEnabled: account?.cache_ttl_override_enabled === true,
    cacheTTLOverrideTarget: account?.cache_ttl_override_enabled && account.cache_ttl_override_target === '1h' ? '1h' : '5m',
    customBaseUrlEnabled: account?.custom_base_url_enabled === true,
    customBaseUrl: account?.custom_base_url_enabled ? account.custom_base_url ?? '' : '',
  }
}

type AnthropicQuotaSettings = ReturnType<typeof readAnthropicQuotaSettings>

// Empty number inputs produce '' with v-model.number. Preserve optional defaults and explicit zero reserves.
function empty(value: unknown) {
  return value == null || value === ''
}

export function invalidAnthropicQuotaField(settings: AnthropicQuotaSettings) {
  const invalid = (value: number | null, min: number, max = Number.MAX_SAFE_INTEGER) =>
    !empty(value) && (value == null || !Number.isInteger(value) || value < min || value > max)
  if (settings.windowCostEnabled) {
    if (invalid(settings.windowCostLimit, 0)) return 'windowCost.limit'
    if (invalid(settings.windowCostStickyReserve, 0)) return 'windowCost.stickyReserve'
  }
  if (settings.sessionLimitEnabled) {
    if (invalid(settings.maxSessions, 1)) return 'sessionLimit.maxSessions'
    if (invalid(settings.sessionIdleTimeout, 1)) return 'sessionLimit.idleTimeout'
  }
  if (settings.rpmLimitEnabled) {
    if (invalid(settings.baseRpm, 1, 1000)) return 'rpmLimit.baseRpm'
    if (settings.rpmStrategy === 'tiered' && invalid(settings.rpmStickyBuffer, 1)) return 'rpmLimit.stickyBuffer'
  }
  return null
}

export function applyStandardQuotaSettings(
  extra: Extra,
  settings: ReturnType<typeof readStandardQuotaSettings>,
  mode: 'create' | 'update'
): void {
  if (positive(settings.totalLimit)) extra.quota_limit = settings.totalLimit
  else if (mode === 'update') delete extra.quota_limit

  if (positive(settings.dailyLimit)) extra.quota_daily_limit = settings.dailyLimit
  else if (mode === 'update') {
    delete extra.quota_daily_limit
    delete extra.quota_daily_used
    delete extra.quota_daily_start
  }

  if (positive(settings.weeklyLimit)) extra.quota_weekly_limit = settings.weeklyLimit
  else if (mode === 'update') {
    delete extra.quota_weekly_limit
    delete extra.quota_weekly_used
    delete extra.quota_weekly_start
  }

  if (settings.dailyResetMode === 'fixed') {
    extra.quota_daily_reset_mode = 'fixed'
    extra.quota_daily_reset_hour = settings.dailyResetHour ?? 0
  } else if (mode === 'update') {
    delete extra.quota_daily_reset_mode
    delete extra.quota_daily_reset_hour
  }

  if (settings.weeklyResetMode === 'fixed') {
    extra.quota_weekly_reset_mode = 'fixed'
    extra.quota_weekly_reset_day = settings.weeklyResetDay ?? 1
    extra.quota_weekly_reset_hour = settings.weeklyResetHour ?? 0
  } else if (mode === 'update') {
    delete extra.quota_weekly_reset_mode
    delete extra.quota_weekly_reset_day
    delete extra.quota_weekly_reset_hour
  }

  if (settings.dailyResetMode === 'fixed' || settings.weeklyResetMode === 'fixed') {
    extra.quota_reset_timezone = settings.resetTimezone || 'UTC'
  } else if (mode === 'update') {
    delete extra.quota_reset_timezone
  }
}

export function applyAnthropicQuotaSettings(
  extra: Extra,
  settings: AnthropicQuotaSettings
): void {
  if (settings.windowCostEnabled && positive(settings.windowCostLimit)) {
    extra.window_cost_limit = settings.windowCostLimit
    extra.window_cost_sticky_reserve = empty(settings.windowCostStickyReserve) ? 10 : settings.windowCostStickyReserve
  } else {
    delete extra.window_cost_limit
    delete extra.window_cost_sticky_reserve
  }

  if (settings.sessionLimitEnabled && positive(settings.maxSessions)) {
    extra.max_sessions = settings.maxSessions
    extra.session_idle_timeout_minutes = empty(settings.sessionIdleTimeout) ? 5 : settings.sessionIdleTimeout
  } else {
    delete extra.max_sessions
    delete extra.session_idle_timeout_minutes
  }

  applyAccountRPMSettings(extra, {
    enabled: settings.rpmLimitEnabled,
    baseRpm: settings.baseRpm,
    strategy: settings.rpmStrategy,
    stickyBuffer: settings.rpmStickyBuffer,
  })

  if (settings.userMsgQueueMode) extra.user_msg_queue_mode = settings.userMsgQueueMode
  else delete extra.user_msg_queue_mode
  delete extra.user_msg_queue_enabled

  if (settings.tlsFingerprintEnabled) {
    extra.enable_tls_fingerprint = true
    if (settings.tlsFingerprintProfileId) extra.tls_fingerprint_profile_id = settings.tlsFingerprintProfileId
    else delete extra.tls_fingerprint_profile_id
  } else {
    delete extra.enable_tls_fingerprint
    delete extra.tls_fingerprint_profile_id
  }

  if (settings.sessionIdMaskingEnabled) extra.session_id_masking_enabled = true
  else delete extra.session_id_masking_enabled

  if (settings.cacheTTLOverrideEnabled) {
    extra.cache_ttl_override_enabled = true
    extra.cache_ttl_override_target = settings.cacheTTLOverrideTarget
  } else {
    delete extra.cache_ttl_override_enabled
    delete extra.cache_ttl_override_target
  }

  if (settings.customBaseUrlEnabled && settings.customBaseUrl.trim()) {
    extra.custom_base_url_enabled = true
    extra.custom_base_url = settings.customBaseUrl.trim()
  } else {
    delete extra.custom_base_url_enabled
    delete extra.custom_base_url
  }
}
