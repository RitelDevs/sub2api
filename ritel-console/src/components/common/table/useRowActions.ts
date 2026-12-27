import { computed, ref, watch, type Ref } from 'vue'
import type { DataTableProps, RowKey } from './types'

export function useRowIdentity(props: Pick<DataTableProps, 'data' | 'rowKey' | 'selectable'>) {
  function stableKey(row: any): RowKey | undefined {
    const key = props.rowKey
    return (typeof key === 'function' ? key(row) : row?.[key || 'id']) ?? undefined
  }
  const resolveRowKey = (row: any, index: number) => stableKey(row) ?? index
  // The ID button displays row.id, even when a different key identifies the row.
  const identitySelection = computed(() => !!props.selectable && props.data.length > 0 && props.data.every(row =>
    (typeof row?.id === 'string' || typeof row?.id === 'number') && stableKey(row) !== undefined
  ))
  const checkboxSelection = computed(() => !!props.selectable && !identitySelection.value)
  return { stableKey, resolveRowKey, identitySelection, checkboxSelection }
}

export type RowIdentity = ReturnType<typeof useRowIdentity>

type SelectionProps = Pick<DataTableProps, 'selectedKeys' | 'selectionDisabled'>

export function useRowSelection(
  props: SelectionProps,
  rows: Ref<any[]>,
  keyOf: RowIdentity['resolveRowKey'],
  onChange: (keys: RowKey[]) => void
) {
  const selected = computed(() => new Set(props.selectedKeys))
  const pageKeys = computed(() => rows.value.map(keyOf))
  const selectAllState = computed(() => {
    const page = pageKeys.value
    if (page.length && page.every(key => selected.value.has(key))) return true
    return page.some(key => selected.value.has(key)) ? 'mixed' : false
  })

  // Both controls apply a delta to the parent's selection, including off-page keys.
  function setSelected(keys: RowKey[], checked: boolean) {
    if (props.selectionDisabled) return
    const next = new Set(selected.value)
    for (const key of keys) {
      if (checked) next.add(key)
      else next.delete(key)
    }
    onChange([...next])
  }
  const toggleAllVisible = (checked: boolean) => setSelected(pageKeys.value, checked)
  const toggleRowSelection = (key: RowKey, checked: boolean) => setSelected([key], checked)
  return { selected, selectAllState, toggleRowSelection, toggleAllVisible }
}

const interactive = 'button,a,input,select,textarea,label,[role="button"],[role="switch"],[role="checkbox"],[contenteditable="true"]'

export function useRowDetails(
  props: Pick<DataTableProps, 'data' | 'expandRowKey' | 'clickableRows'>,
  { stableKey, resolveRowKey }: RowIdentity,
  hasDetails: Ref<boolean>,
  onClick: (row: any) => void
) {
  const expanded = ref(new Set<RowKey>())
  function toggleDetails(key: RowKey) {
    if (expanded.value.has(key)) expanded.value.delete(key)
    else expanded.value.add(key)
  }
  function onRowClick(event: MouseEvent, row: any, key: RowKey) {
    if (event.target instanceof Element && event.target.closest(interactive)) return
    if (window.getSelection()?.type === 'Range') return
    if (props.clickableRows) onClick(row)
    else if (hasDetails.value) toggleDetails(key)
  }

  watch(() => props.data, data => {
    const visible = new Set(data.map(stableKey))
    // Index-based expansion must not transfer to a replacement record.
    if (visible.has(undefined)) {
      expanded.value.clear()
      return
    }
    for (const key of expanded.value) {
      if (!visible.has(key)) expanded.value.delete(key)
    }
  })
  // Watch the presence of the linked key, so appending records won't reopen
  // a detail the user closed manually. Other expanded rows are independent.
  watch(() => {
    const key = props.expandRowKey
    return key != null && props.data.some((row, index) => resolveRowKey(row, index) === key) ? key : null
  }, (key, previous) => {
    if (previous != null) expanded.value.delete(previous)
    if (key != null) expanded.value.add(key)
  }, { immediate: true })

  return { expanded, toggleDetails, onRowClick }
}
