import type { UsageLog, UserErrorRequest } from '@/types'
import { readModelHint } from '@/data/connectHub'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { containsApiKey, maskApiKey } from '@/utils/maskApiKey'
import { errorCategories } from '@/utils/errorCategory'

export type OverviewRequest =
  | { kind: 'usage'; key: string; record: UsageLog }
  | { kind: 'error'; key: string; record: UserErrorRequest }

const publicId = (id: number) => Number.isSafeInteger(id) && id > 0 ? id : undefined

export function requestModel(record: UsageLog | UserErrorRequest, model = record.model) {
  const raw = 'api_key' in record ? record.api_key?.key?.trim() : undefined
  return readModelHint(model, raw)
}

// Historical IDs survive soft deletion. The list filter requires a current key owned by the user.
export function matchingKey(record: UsageLog) {
  const key = record.api_key
  if (key && publicId(key.id) && key.id === record.api_key_id && key.user_id === record.user_id) return key
}

export function requestLink(row: OverviewRequest) {
  const day = formatTimestamp(row.record.created_at, true) || undefined
  const query = { view: 'records', start_date: day, end_date: day }
  const model = requestModel(row.record)
  if (row.kind === 'usage') {
    return { path: '/usage', query: { ...query, usage_id: publicId(row.record.id), api_key_id: matchingKey(row.record)?.id, model } }
  }
  // The error list supplies a display name, never a reliable key identifier.
  const { id, status_code, category } = row.record
  return { path: '/usage', query: {
    ...query, tab: 'errors', status_code: publicId(status_code), model, error_id: publicId(id),
    category: errorCategories.includes(category) ? category : undefined,
  } }
}

export function overviewKeyName(name?: string, raw?: string) {
  const label = name?.trim()
  return label && !containsApiKey(label, raw) ? label : ''
}

export function requestKeyName(row: OverviewRequest) {
  if (row.kind === 'error') return overviewKeyName(row.record.key_name)
  const key = matchingKey(row.record)
  return overviewKeyName(key?.name, key?.key?.trim()) || (row.record.api_key_id ? `#${row.record.api_key_id}` : '')
}

export function receiptKey(record: UsageLog): string {
  const key = matchingKey(record)
  const raw = key?.key?.trim()
  const masked = raw && raw.length > 4 ? maskApiKey(raw) : ''
  const label = overviewKeyName(key?.name, raw)
  return [label, masked].filter(Boolean).join(' · ') || (record.api_key_id ? `#${record.api_key_id}` : '—')
}

const receiptAmount = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 8 })

export function usageCharge(value: number | null | undefined, currency?: Intl.NumberFormat): string {
  if (value == null || !Number.isFinite(value)) return '—'
  if (value > 0 && value < 1e-8) return '<$0.00000001'
  return currency ? currency.format(value) : `$${receiptAmount.format(value)}`
}

// Date.parse normalizes zone offsets but truncates the finer precision of the API timestamps.
function subMillisecondNanos(value: string) {
  const fraction = /\.\d{3}(\d{1,6})/.exec(value)?.[1]
  return fraction ? Number(fraction.padEnd(6, '0')) : 0
}

/** Each source supplies its newest five. IDs are local to each source. */
export function recentOverviewRequests(data: UsageLog[], errors: UserErrorRequest[] = []): OverviewRequest[] {
  const rows: OverviewRequest[] = [
    ...data.map(record => ({ kind: 'usage' as const, key: `usage:${record.id}`, record })),
    ...errors.map(record => ({ kind: 'error' as const, key: `error:${record.id}`, record }))
  ]
  return rows.sort((a, b) => {
    const left = a.record.created_at
    const right = b.record.created_at
    return (Date.parse(right) || 0) - (Date.parse(left) || 0)
      || subMillisecondNanos(right) - subMillisecondNanos(left)
      || b.record.id - a.record.id || a.kind.localeCompare(b.kind)
  }).slice(0, 5)
}

export function overviewDuration(ms: number | null | undefined): string {
  if (ms == null) return '—'
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)}s`
  const seconds = Math.round(ms / 1000)
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
}
