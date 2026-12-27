import type { UsageLog, UserErrorRequest } from '@/types'
import { matchingKey } from '@/components/user/dashboard/overviewRequests'
import { missingPersonalPrice } from '@/utils/customerCostDetails'
import { containsApiKey } from '@/utils/maskApiKey'

// Untrusted display labels can contain a pasted credential. Keep the row and its
// charges, and leave the original API response untouched for other consumers.
function label<T extends string | null | undefined>(value: T, secret?: string) {
  return value && containsApiKey(value, secret) ? '' : value
}

export function publicUsage(row: UsageLog): UsageLog {
  // Old name-only rows can still be exported. Once IDs are present, use the receipt's ownership check.
  const key = row.api_key_id == null && row.user_id == null ? row.api_key : matchingKey(row)
  const secret = row.api_key?.key?.trim()
  return {
    ...row,
    ...(Number.isFinite(row.total_cost) ? {} : { [missingPersonalPrice]: true }),
    model: label(row.model, secret),
    response_model: label(row.response_model, secret),
    upstream_response_model: label(row.upstream_response_model, secret),
    api_key: key && { ...key, name: label(key.name, secret) },
  }
}

export function publicFailure<T extends UserErrorRequest>(row: T): T {
  return { ...row, model: label(row.model), key_name: label(row.key_name) }
}
