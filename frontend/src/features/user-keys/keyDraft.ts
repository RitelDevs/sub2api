import type { ApiKey, Group, UpdateApiKeyRequest } from '@/types'
import { formatLocalMinute, parseLocalMinute } from '@/utils/dateRange'
import { isSwitchable } from './keyAccess'

export const rateLimits = [
  { name: '5h', field: 'rate_limit_5h', usage: 'usage_5h', reset: 'reset_5h_at', label: 'keys.rateLimit5h' },
  { name: '1d', field: 'rate_limit_1d', usage: 'usage_1d', reset: 'reset_1d_at', label: 'keys.rateLimit1d' },
  { name: '7d', field: 'rate_limit_7d', usage: 'usage_7d', reset: 'reset_7d_at', label: 'keys.rateLimit7d' },
] as const
export const hasRateLimit = (key: ApiKey) => rateLimits.some(({ field }) => key[field] > 0)
export const usageTone = (used: number, limit: number) =>
  used >= limit ? 'danger' as const : used >= limit * .8 ? 'orange' as const : 'primary' as const

export function createKeyDraft(key?: ApiKey) {
  return {
    name: key?.name ?? '',
    concurrency_limit: (key?.concurrency_limit ?? 0) as number | string,
    group_id: key?.group_id ?? null,
    group_ids: (key?.group_ids ?? []).filter(id => id !== key?.group_id),
    force_openai_fast: key?.force_openai_fast ?? false,
    status: (!key || key.status === 'active' ? 'active' : 'inactive') as 'active' | 'inactive',
    use_custom_key: false,
    custom_key: '',
    enable_ip_restriction: Boolean(key?.ip_whitelist?.length || key?.ip_blacklist?.length),
    ip_whitelist: (key?.ip_whitelist ?? []).join('\n'),
    ip_blacklist: (key?.ip_blacklist ?? []).join('\n'),
    quota: key?.quota || null,
    enable_rate_limit: !!key && hasRateLimit(key),
    rate_limit_5h: key?.rate_limit_5h || null,
    rate_limit_1d: key?.rate_limit_1d || null,
    rate_limit_7d: key?.rate_limit_7d || null,
    enable_expiration: !!key?.expires_at,
    expiration_date: key?.expires_at ? formatLocalMinute(new Date(key.expires_at)) : '',
  }
}
export type KeyDraft = ReturnType<typeof createKeyDraft>

export function concurrencyError(input: KeyDraft['concurrency_limit']) {
  const limit = Number(input)
  return Number.isSafeInteger(limit) && limit >= 0 ? '' : 'keys.concurrencyLimitInvalid'
}

export function customKeyError(value: string) {
  if (!value) return 'keys.customKeyRequired'
  if (value.length < 16) return 'keys.customKeyTooShort'
  return /^[a-zA-Z0-9_-]+$/.test(value) ? '' : 'keys.customKeyInvalidChars'
}

export function groupBindings(primary: number, extras: number[], multiGroup: boolean) {
  return { group_id: primary, ...(multiGroup ? { group_ids: [...new Set([primary, ...extras])] } : {}) }
}

export function supportsFast(draft: KeyDraft, groups: Group[], multiGroup: boolean) {
  return groups.some(group => group.platform === 'openai' &&
    (group.id === draft.group_id || (multiGroup && draft.group_ids.includes(group.id))))
}

const parseIPs = (value: string) => value.split('\n').map(ip => ip.trim()).filter(Boolean)

/** Create omits an unset expiry. Update uses an empty string to remove it. */
export function buildKeySave(draft: KeyDraft, record: ApiKey | undefined, groups: Group[], multiGroup: boolean) {
  const invalidLimit = concurrencyError(draft.concurrency_limit)
  if (invalidLimit) return { error: invalidLimit } as const
  const primary = draft.group_id
  if (primary === null || !Number.isSafeInteger(primary) || primary <= 0) return { error: 'keys.groupRequired' } as const
  const name = draft.name.trim()
  if (!name) return { error: 'common.required' } as const
  const customKey = !record && draft.use_custom_key ? draft.custom_key : undefined
  const customError = customKey === undefined ? '' : customKeyError(customKey)
  if (customError) return { error: customError } as const

  const amount = (value: number | null) => Number(value ?? 0)
  const rate = (value: number | null) => draft.enable_rate_limit ? amount(value) : 0
  const quota = amount(draft.quota)
  const rates = {
    rate_limit_5h: rate(draft.rate_limit_5h),
    rate_limit_1d: rate(draft.rate_limit_1d),
    rate_limit_7d: rate(draft.rate_limit_7d),
  }
  if ([quota, ...Object.values(rates)].some(value => !Number.isFinite(value) || value < 0)) {
    return { error: 'keys.bulkEdit.invalidLimit' } as const
  }

  let expiresAt: string | undefined
  if (draft.enable_expiration) {
    const local = draft.expiration_date
    // Editing another field must preserve seconds and the original offset during a DST fold.
    if (record?.expires_at && local === formatLocalMinute(new Date(record.expires_at))) {
      expiresAt = record.expires_at
    } else if (local || !record) {
      const date = parseLocalMinute(local)
      if (!date || (!record && date.getTime() <= Date.now())) {
        return { error: record ? 'keys.bulkEdit.invalidExpiration' : 'keys.expirationMustBeFuture' } as const
      }
      expiresAt = date.toISOString()
    }
  }

  const common = {
    name, quota,
    concurrency_limit: Number(draft.concurrency_limit),
    ...groupBindings(primary, draft.group_ids, multiGroup),
    ip_whitelist: draft.enable_ip_restriction ? parseIPs(draft.ip_whitelist) : [],
    ip_blacklist: draft.enable_ip_restriction ? parseIPs(draft.ip_blacklist) : [],
  }
  const fast = supportsFast(draft, groups, multiGroup) ? draft.force_openai_fast : undefined
  if (!record) {
    return { create: { ...common, customKey, rates, expiresAt, fast: fast || undefined } } as const
  }
  const update: UpdateApiKeyRequest = { ...common, ...rates, expires_at: expiresAt ?? '' }
  if (isSwitchable(record) || draft.status === 'active') {
    update.status = draft.status
  }
  if (fast !== undefined && fast !== (record.force_openai_fast ?? false)) update.force_openai_fast = fast
  return { update, id: record.id } as const
}
export type KeySave = Exclude<ReturnType<typeof buildKeySave>, { error: string }>
