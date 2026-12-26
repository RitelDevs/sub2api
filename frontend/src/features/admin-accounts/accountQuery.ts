import type { Account } from '@/types'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'

export const ACCOUNT_FILTER_STORAGE_KEY = 'account-filter-values'
export const ACCOUNT_SORT_STORAGE_KEY = 'account-table-sort'

export type AccountSortOrder = 'asc' | 'desc'

export type AccountSortState = {
  sort_by: string
  sort_order: AccountSortOrder
}

export type AccountFilterValues = {
  platform: string
  status: string
}

export type AccountQueryFilters = {
  platform: string
  type: string
  status: string
  group: string
  privacy_mode: string
  search: string
  sort_by: string
  sort_order: AccountSortOrder
}

export const emptyAccountFilters = { platform: '', type: '', status: '', group: '', privacy_mode: '', search: '' }

export const accountSortKey = (key: string) => key === 'capacity' ? 'current_concurrency' : key

const ACCOUNT_SORTABLE_KEYS = new Set([
  'id',
  'name',
  'status',
  'schedulable',
  'capacity',
  'priority',
  'rate_multiplier',
  'upstream_billing_rate',
  'last_used_at',
  'created_at',
  'expires_at'
])

const ACCOUNT_STATUS_VALUES = new Set([
  'active',
  'inactive',
  'error',
  'rate_limited',
  'temp_unschedulable',
  'unschedulable'
])

const readStorage = (storage: Pick<Storage, 'getItem'> | undefined, key: string): string | null => {
  try {
    return (storage ?? localStorage).getItem(key)
  } catch {
    return null
  }
}

export const loadInitialAccountFilterValues = (
  storage: Pick<Storage, 'getItem'> | undefined = undefined
): AccountFilterValues => {
  const fallback: AccountFilterValues = { platform: '', status: '' }
  const raw = readStorage(storage, ACCOUNT_FILTER_STORAGE_KEY)
  if (!raw) return fallback

  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return fallback
    const values = parsed as Record<string, unknown>
    return {
      platform: typeof values.platform === 'string' && (values.platform === 'gateway' || CONCRETE_PLATFORM_OPTIONS.some(option => option.value === values.platform))
        ? values.platform : '',
      status: typeof values.status === 'string' && ACCOUNT_STATUS_VALUES.has(values.status) ? values.status : ''
    }
  } catch {
    return fallback
  }
}

export const saveAccountFilterValues = (
  values: Pick<AccountFilterValues, 'platform' | 'status'>,
  storage: Pick<Storage, 'setItem'> | undefined = undefined
): void => {
  try {
    (storage ?? localStorage).setItem(ACCOUNT_FILTER_STORAGE_KEY, JSON.stringify({
      platform: values.platform,
      status: values.status
    }))
  } catch {
    // Filtering remains available when browser storage is unavailable.
  }
}

export const loadInitialAccountSortState = (
  storage: Pick<Storage, 'getItem'> | undefined = undefined
): AccountSortState => {
  const fallback: AccountSortState = { sort_by: 'name', sort_order: 'asc' }
  const raw = readStorage(storage, ACCOUNT_SORT_STORAGE_KEY)
  if (!raw) return fallback

  try {
    const parsed = JSON.parse(raw) as { key?: unknown; order?: unknown }
    const key = typeof parsed.key === 'string' ? parsed.key : ''
    if (!ACCOUNT_SORTABLE_KEYS.has(key)) return fallback
    return {
      sort_by: accountSortKey(key),
      sort_order: parsed.order === 'desc' ? 'desc' : 'asc'
    }
  } catch {
    return fallback
  }
}

export const initialAccountQuery = (): AccountQueryFilters => ({
  ...emptyAccountFilters, ...loadInitialAccountFilterValues(), ...loadInitialAccountSortState()
})

const ACCOUNT_UNGROUPED_GROUP_QUERY_VALUE = 'ungrouped'
const ACCOUNT_PRIVACY_MODE_UNSET_QUERY_VALUE = '__unset__'

export const accountMatchesCurrentFilters = (
  account: Account,
  filters: AccountQueryFilters,
  now = Date.now()
): boolean => {
  if (filters.platform && account.platform !== filters.platform) return false
  if (filters.type && account.type !== filters.type) return false

  if (filters.status) {
    const rateLimitResetAt = account.rate_limit_reset_at ? new Date(account.rate_limit_reset_at).getTime() : Number.NaN
    const isRateLimited = Number.isFinite(rateLimitResetAt) && rateLimitResetAt > now
    const tempUnschedUntil = account.temp_unschedulable_until ? new Date(account.temp_unschedulable_until).getTime() : Number.NaN
    const isTempUnschedulable = Number.isFinite(tempUnschedUntil) && tempUnschedUntil > now

    if (filters.status === 'active') {
      if (account.status !== 'active' || isRateLimited || isTempUnschedulable || !account.schedulable) return false
    } else if (filters.status === 'rate_limited') {
      if (!isRateLimited) return false
    } else if (filters.status === 'temp_unschedulable') {
      if (account.status !== 'active' || !isTempUnschedulable) return false
    } else if (filters.status === 'unschedulable') {
      if (account.status !== 'active' || account.schedulable || isRateLimited || isTempUnschedulable) return false
    } else if (account.status !== filters.status) {
      return false
    }
  }

  if (filters.group) {
    const groupIds = account.group_ids ?? account.groups?.map(group => group.id) ?? []
    if (filters.group === ACCOUNT_UNGROUPED_GROUP_QUERY_VALUE) {
      if (groupIds.length > 0) return false
    } else if (!groupIds.includes(Number(filters.group))) {
      return false
    }
  }

  const privacyMode = typeof account.extra?.privacy_mode === 'string' ? account.extra.privacy_mode : ''
  if (filters.privacy_mode === ACCOUNT_PRIVACY_MODE_UNSET_QUERY_VALUE) {
    if (privacyMode.trim() !== '') return false
  } else if (filters.privacy_mode && privacyMode !== filters.privacy_mode) {
    return false
  }

  const search = filters.search.trim().toLowerCase()
  return !search || account.name.toLowerCase().includes(search)
}
