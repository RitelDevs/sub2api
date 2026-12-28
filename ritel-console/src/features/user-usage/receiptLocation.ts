import type { UsageLog } from '@/types'
import { parseDateBoundary } from '@/utils/dateRange'
import type { UsageQuery } from './usageQuery'

// History holds only an opaque visit marker. A reload, new tab or session cannot
// restore an old receipt. Explicit detail links still own their own URL and Back.
let last: { marker: string; session: string; id: number; key: number; createdAt: number; path: string } | undefined

export function rememberReceipt(row: UsageLog, query: UsageQuery, session: string, path?: string) {
  const state = window.history.state
  const key = query.filters.api_key_id
  if (!path || state?.current !== path || query.task !== 'usage' || (key && key !== row.api_key_id) ||
      !Number.isSafeInteger(row.id) || row.id < 1 || !Number.isSafeInteger(row.api_key_id)) return
  last = undefined
  try {
    const marker = crypto.randomUUID()
    window.history.replaceState({ ...state, receiptVisit: marker }, '')
    last = { marker, session, id: row.id, key: row.api_key_id, createdAt: Date.parse(row.created_at), path }
  } catch { /* An unavailable history API must not block the receipt. */ }
}

export function revisitedReceipt(query: UsageQuery, session: string, path?: string) {
  if (!last || query.task !== 'usage' || !path || last.path !== path || last.session !== session ||
      window.history.state?.receiptVisit !== last.marker) return
  const key = query.filters.api_key_id
  if (key != null && last.key !== key) return
  // A relative window may have moved while the user was away.
  if (last.createdAt >= parseDateBoundary(query.start).getTime() && last.createdAt < parseDateBoundary(query.end, true).getTime()) {
    return { id: last.id, key: last.key }
  }
}
