import type { LocationQuery } from 'vue-router'

const recordParams = [
  'tab', 'usage_id', 'status', 'api_key_id', 'key', 'model', 'group_id', 'request_type',
  'native_compaction_v2', 'billing_type', 'billing_mode', 'start_date', 'end_date',
  'category', 'status_code', 'page', 'page_size', 'sort_by', 'sort_order',
]

// Older bookmarks predate the view parameter and link directly to filtered records.
export function usageViewForQuery(q: Record<string, unknown>, defaultToAnalysis: boolean) {
  if (q.view === 'analysis') return 'analysis'
  if (!defaultToAnalysis || q.view || recordParams.some(key => q[key] != null)) return 'records'
  return 'analysis'
}

export function isErrorLocation(q: LocationQuery) {
  return q.view === 'errors' || q.tab === 'errors' || q.status === 'failed' || q.status === 'errors'
}

export function isUsageDetailChange(next: LocationQuery, previous: LocationQuery) {
  if (next.usage_id === previous.usage_id || next.tab === 'api' || isErrorLocation(next)) return false
  // Receipt links make the records view explicit, even when opened from an older bookmark.
  const view = (query: LocationQuery) => query.view ?? usageViewForQuery(query, true)
  if (view(next) !== 'records' || view(previous) !== 'records') return false
  const scope = (query: LocationQuery) => JSON.stringify({ ...query, usage_id: undefined, view: undefined })
  return scope(next) === scope(previous)
}
