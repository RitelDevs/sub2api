import type { UsageLog, UserErrorRequest } from '@/types'
import { containsApiKey } from '@/utils/maskApiKey'

// Untrusted display labels can contain a pasted credential. Keep the row and its
// charges, and leave the original API response untouched for other consumers.
function label<T extends string | null | undefined>(value: T, secret?: string) {
  return value && containsApiKey(value, secret) ? '' : value
}

export function publicUsage(row: UsageLog): UsageLog {
  const key = row.api_key
  const secret = key?.key?.trim()
  return {
    ...row,
    model: label(row.model, secret),
    response_model: label(row.response_model, secret),
    upstream_response_model: label(row.upstream_response_model, secret),
    api_key: key && { ...key, name: label(key.name, secret) },
  }
}

export function publicFailure<T extends UserErrorRequest>(row: T): T {
  return { ...row, model: label(row.model), key_name: label(row.key_name) }
}
