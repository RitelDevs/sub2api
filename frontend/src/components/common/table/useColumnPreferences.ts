import { computed, nextTick, type Ref } from 'vue'
import { useTableColumns } from '@/composables/useTableColumns'
import { defaultPrimaryColumnKeys, type Column } from '../types'
import type { DataTableProps } from './types'

type Options = Pick<DataTableProps, 'columns' | 'primaryColumns' | 'columnOrderKey' | 'selectable'>

function requiredKeys({ columns, selectable }: Options) {
  const required: string[] = []
  if (columns.some(column => typeof column.primary === 'boolean')) {
    if (selectable) required.push('id')
  } else {
    const leading = columns.find(column => column.key !== 'select')
    if (leading) required.push(leading.key)
    required.push('id')
  }
  if (columns.some(column => column.key === 'actions')) required.push('actions')
  return required
}

// Local preferences already resolve primary flags. A controlled source can also
// supply plain columns, in which case the table still chooses compact defaults.
function splitColumns(columns: Column[], required: string[], primary: string[] | undefined, identitySelection: boolean) {
  const explicit = columns.some(column => typeof column.primary === 'boolean')
  const defaults = !explicit && primary ? new Set(primary) : defaultPrimaryColumnKeys(columns)
  const main: Column[] = []
  const details: Column[] = []
  for (const column of columns) {
    if (identitySelection && column.key === 'select') continue
    const pinned = column.key === 'actions' || (!explicit && required.includes(column.key))
    if (defaults.has(column.key) || pinned) main.push(column)
    else if (!identitySelection || column.key !== 'id') details.push(column)
  }
  if (identitySelection && !main.some(column => column.key === 'id')) {
    main.unshift(columns.find(column => column.key === 'id') ?? { key: 'id', label: 'ID' })
  }
  return { main, details }
}

function isFixed(key?: string) {
  return key === 'select' || key === 'actions'
}

function headerMovement(key: string, count: number) {
  switch (key) {
    case 'ArrowUp': case 'ArrowLeft': return -1
    case 'ArrowDown': case 'ArrowRight': return 1
    case 'Home': return -count
    case 'End': return count
  }
}

export function canMoveHeaderColumn({ related, dragged }: { related: HTMLElement; dragged: HTMLElement }) {
  return !isFixed(related.dataset.columnKey) && !isFixed(dragged.dataset.columnKey)
}

export function useColumnPreferences(
  props: Options,
  identitySelection: Ref<boolean>,
  controlled: boolean,
  onReorder: (keys: string[]) => void
) {
  const required = computed(() => requiredKeys(props))
  const local = useTableColumns(props.columnOrderKey ?? '', () => props.columns, {
    fixed: ['select'], required, primary: () => props.primaryColumns
  })
  const managedLocally = computed(() => !controlled || !!props.columnOrderKey)
  const settings = computed(() => managedLocally.value ? {
    columns: local.orderedColumns.value,
    hiddenColumns: local.hiddenColumns,
    requiredColumns: required.value,
    onToggle: local.toggleColumn,
    onReorder: local.setColumnOrder,
    onReset: local.resetColumns
  } : null)
  const columns = computed(() => {
    if (managedLocally.value) return local.columns.value
    const regular = props.columns.filter(column => column.key !== 'actions')
    return regular.concat(props.columns.filter(column => column.key === 'actions'))
  })
  const signature = computed(() => columns.value.map(column =>
    `${column.key}:${column.sortable ? '1' : '0'}:${column.primary === false ? 'detail' : 'main'}`
  ).join('|'))
  const groups = computed(() => splitColumns(columns.value, required.value, props.primaryColumns, identitySelection.value))
  const mainColumns = computed(() => groups.value.main)
  const detailColumns = computed(() => groups.value.details)
  const dataColumns = computed(() => mainColumns.value.filter(column => column.key !== 'select'))

  // Header moves only replace the source positions they own. In particular,
  // detail fields keep their positions and a synthetic ID never gets persisted.
  function reorderHeader(moved: Column[]) {
    const source = columns.value.map(column => column.key)
    const known = new Set(source)
    const keys = moved.map(column => column.key).filter(key => key !== 'select' && known.has(key))
    const included = new Set(keys)
    let index = 0
    const order = source.map(key => included.has(key) ? keys[index++]! : key)
    if (managedLocally.value) local.setColumnOrder(order)
    onReorder(order)
  }
  const draggableHeaderColumns = computed({ get: () => mainColumns.value, set: reorderHeader })

  async function onHeaderKeydown(event: KeyboardEvent, key: string) {
    const delta = headerMovement(event.key, columns.value.length)
    if (delta === undefined) return
    event.preventDefault()
    event.stopPropagation()
    const handle = event.currentTarget as HTMLButtonElement
    if (isFixed(key)) return
    const movable = dataColumns.value.slice()
    const from = movable.findIndex(column => column.key === key)
    const to = Math.max(0, Math.min(movable.length - 1, from + delta))
    if (from < 0 || from === to) return
    movable.splice(to, 0, movable.splice(from, 1)[0]!)
    reorderHeader(movable)
    await nextTick()
    handle.focus()
  }

  return { columns, signature, mainColumns, detailColumns, dataColumns, settings, draggableHeaderColumns, onHeaderKeydown }
}
