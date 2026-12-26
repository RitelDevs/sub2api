import { computed, onMounted, ref, watch, type Ref } from 'vue'
import type { Column } from '../types'
import type { DataTableProps, SortOrder } from './types'

type SortProps = Pick<DataTableProps, 'columns' | 'data' | 'serverSideSort' | 'defaultSortKey' | 'defaultSortOrder' | 'sortStorageKey'>
type SortState = { key: string; order: SortOrder }

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function numericValue(value: unknown) {
  if (typeof value === 'boolean') return Number(value)
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function sortableString(value: unknown): string {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function compareValues(a: unknown, b: unknown) {
  const aEmpty = a == null || a === ''
  const bEmpty = b == null || b === ''
  if (aEmpty || bEmpty) return Number(aEmpty) - Number(bEmpty)
  const left = numericValue(a)
  const right = numericValue(b)
  if (left !== null && right !== null) return left - right
  return collator.compare(sortableString(a), sortableString(b))
}

export function useTableSort(
  props: SortProps,
  columns: Ref<Column[]>,
  signature: Ref<string>,
  onSort: (key: string, order: SortOrder) => void
) {
  const sortKey = ref('')
  const sortOrder = ref<SortOrder>('asc')
  const validKeys = computed(() => new Set(props.columns.filter(column => column.sortable).map(column => column.key)))
  const labels = new Map<string, string>()
  watch(() => props.columns, incoming => {
    for (const column of incoming) {
      if (column.sortable) labels.set(column.key, column.label)
    }
  }, { immediate: true })

  // The server's active order survives a hidden field. Keep its last known
  // label available in the shared sort control until a new field is chosen.
  const sortableColumns = computed(() => {
    const visible = columns.value.filter(column => column.sortable)
    const key = sortKey.value
    const label = key && labels.get(key)
    if (label && !visible.some(column => column.key === key)) {
      return [{ key, label, sortable: true }, ...visible]
    }
    return visible
  })

  function storedSort(): SortState | undefined {
    if (!props.sortStorageKey) return
    try {
      const raw = localStorage.getItem(props.sortStorageKey)
      if (!raw) return
      const state = JSON.parse(raw) as Partial<SortState>
      if (state.key && validKeys.value.has(state.key)) {
        return { key: state.key, order: state.order === 'desc' ? 'desc' : 'asc' }
      }
    } catch (error) {
      console.error('[DataTable] Failed to read persisted sort state:', error)
    }
  }

  function restoreSort() {
    const saved = storedSort()
    const key = saved?.key || props.defaultSortKey
    sortKey.value = key && validKeys.value.has(key) ? key : ''
    sortOrder.value = sortKey.value && (saved?.order ?? props.defaultSortOrder) === 'desc' ? 'desc' : 'asc'
  }
  onMounted(restoreSort)
  watch(signature, () => {
    const key = sortKey.value
    if (key && (props.serverSideSort || validKeys.value.has(key))) return
    restoreSort()
  }, { flush: 'post' })
  watch([sortKey, sortOrder], ([key, order]) => {
    if (!props.sortStorageKey || !key || !validKeys.value.has(key)) return
    try {
      localStorage.setItem(props.sortStorageKey, JSON.stringify({ key, order }))
    } catch (error) {
      console.error('[DataTable] Failed to persist sort state:', error)
    }
  }, { flush: 'post' })

  function sortBy(key: string) {
    sortOrder.value = sortKey.value === key && sortOrder.value === 'asc' ? 'desc' : 'asc'
    sortKey.value = key
    if (props.serverSideSort) onSort(key, sortOrder.value)
  }
  function selectSortKey(key: string) {
    if (key && key !== sortKey.value) sortBy(key)
  }
  function toggleSortOrder() {
    if (sortKey.value) sortBy(sortKey.value)
  }

  const sortedData = computed(() => {
    const key = sortKey.value
    if (props.serverSideSort || !key || !props.data) return props.data
    const direction = sortOrder.value === 'asc' ? 1 : -1
    // Native sort is stable. Apply direction to the comparison to retain ties.
    return props.data.slice().sort((a, b) => direction * compareValues(a?.[key], b?.[key]))
  })

  function ariaSort(key: string) {
    if (sortKey.value !== key) return 'none'
    return sortOrder.value === 'asc' ? 'ascending' : 'descending'
  }

  return { sortKey, sortOrder, sortableColumns, sortedData, sortBy, selectSortKey, toggleSortOrder, ariaSort }
}
