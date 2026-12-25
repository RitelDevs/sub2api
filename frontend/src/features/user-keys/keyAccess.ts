import type { ApiKey } from '@/types'

export function isPersonalKey(key: ApiKey) {
  return !key.pelican_self_test && Boolean(key.key?.trim())
}

// A self-test key stays managed even when an older server returns its value.
export function redactManagedKey(key: ApiKey) {
  return key.pelican_self_test && key.key ? { ...key, key: '' } : key
}

export function managedKeyLabel(key: ApiKey) {
  return key.pelican_self_test ? 'pelicanTests.self.managedKey' : 'apps.managed'
}

export function dailyExhausted(key: ApiKey) {
  return key.status === 'active' && key.rate_limit_1d > 0 && key.usage_1d >= key.rate_limit_1d
}

export function isSwitchable(key: ApiKey) {
  return key.status === 'active' || key.status === 'inactive'
}

// The setup dialog also supports ungrouped keys. Reject disabled and spent keys
// even if the status on a previously loaded row hasn't caught up yet.
export function connectionStatus(key: ApiKey, now = Date.now()) {
  if (!isPersonalKey(key)) return managedKeyLabel(key)
  if (key.status !== 'active') return `keys.status.${key.status}`
  if (key.expires_at && !(Date.parse(key.expires_at) > now)) return 'keys.status.expired'
  if (key.quota > 0 && key.quota_used >= key.quota) return 'keys.status.quota_exhausted'
  if (key.group?.status && key.group.status !== 'active') return 'keys.status.inactive'
  return ''
}
