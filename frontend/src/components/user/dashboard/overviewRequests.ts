import type { UsageLog, UserErrorRequest } from '@/types'
import { formatLocalDate } from '@/utils/dateRange'
import { maskApiKey } from '@/utils/maskApiKey'

export type OverviewRequest =
  | { kind: 'usage'; key: string; record: UsageLog }
  | { kind: 'error'; key: string; record: UserErrorRequest }

export function requestLink(row: OverviewRequest) {
  const timestamp = new Date(row.record.created_at)
  const day = Number.isFinite(timestamp.getTime()) ? formatLocalDate(timestamp) : undefined
  const query = { appearance: 'prism', view: 'records', start_date: day, end_date: day }
  return { path: '/usage', query: row.kind === 'usage' ? { ...query, usage_id: row.record.id } : { ...query, tab: 'errors', status_code: row.record.status_code || undefined, model: row.record.model || undefined } }
}

export function receiptKey(record: UsageLog): string {
  const raw = record.api_key?.key?.trim()
  const masked = raw && raw.length > 4 ? maskApiKey(raw) : ''
  const name = record.api_key?.name?.trim()
  const label = name && (!raw || !name.includes(raw)) ? name : ''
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

/** Same total as UsageTable: cache writes and cache reads are counted once. */
export function overviewTokenTotal(record: UsageLog): number {
  return (record.input_tokens || 0) + (record.output_tokens || 0)
    + (record.cache_creation_tokens || 0) + (record.cache_read_tokens || 0)
}

export function overviewDuration(ms: number | null | undefined): string {
  if (ms == null) return '—'
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)}s`
  const seconds = Math.round(ms / 1000)
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
}
