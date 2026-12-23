import { computed, shallowRef, type Ref } from 'vue'
import type { Column } from '@/components/common/types'

export const tableSortKey = 'admin-users-table-sort'
const usageSortKey = 'admin-users-usage-sort'
export const platforms = ['anthropic', 'openai', 'gemini', 'antigravity'] as const
export const usageKeys = ['usage', ...platforms.map(platform => `usage_${platform}`)]
export type Metric = 'today' | 'total'
type Order = 'asc' | 'desc'
export type UsageSort = { key: string; metric: Metric; order: Order }

function readSort(key: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (typeof saved?.key === 'string' && ['asc', 'desc'].includes(saved.order)) return saved as UsageSort
  } catch { /* Use the default sort when storage is unavailable. */ }
}

export function useUserSort(columns: Ref<Column[]>) {
  const validField = (key: string) => columns.value.some(column => column.sortable && column.key === key)
  const previous = readSort(tableSortKey)
  const field = shallowRef<{ key: string; order: Order }>(previous && validField(previous.key)
    ? previous : { key: 'created_at', order: 'desc' })
  const saved = readSort(usageSortKey)
  const usage = shallowRef<UsageSort | null>(saved && usageKeys.includes(saved.key) && ['today', 'total'].includes(saved.metric) ? saved : null)
  const query = computed(() => ({
    sort_by: usage.value ? `${usage.value.key}_${usage.value.metric}` : field.value.key,
    sort_order: usage.value?.order ?? field.value.order
  }))

  function setUsage(value: UsageSort | null) {
    usage.value = value
    try {
      if (value) localStorage.setItem(usageSortKey, JSON.stringify(value))
      else localStorage.removeItem(usageSortKey)
    } catch { /* Session-only sorting. */ }
  }
  function cycle(key: string, metric: Metric) {
    const current = usage.value
    if (current?.key !== key || current.metric !== metric) setUsage({ key, metric, order: 'desc' })
    else setUsage(current.order === 'desc' ? { ...current, order: 'asc' } : null)
  }
  function sort(key: string, order: Order) {
    if (!validField(key)) return
    field.value = { key, order }
    if (usage.value) setUsage(null)
  }
  return { field, usage, query, sort, cycle, clear: () => setUsage(null) }
}
