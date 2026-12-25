import { nextTick, ref, watch, type Ref } from 'vue'
import type { Column } from '../types'
import type { DataTableProps } from './types'

const fallbackWidth = 1080

function fixedWidth({ key, width }: Column, actionsCount: number) {
  if (width != null) return width
  switch (key) {
    case 'select': return 48
    case 'id': return 112
    case 'status': case 'enabled': return 120
    case 'actions': return Math.max(168, actionsCount * 36 + 24)
    default: return 0
  }
}

function flexWeight({ key, weight }: Column) {
  if (weight != null) return weight
  switch (key) {
    case 'name': case 'email': case 'model': return 1.8
    case 'group': case 'groups': case 'usage': case 'key': return 1.4
    default: return 1
  }
}

function paddingClass(count: number) {
  if (count >= 10) return 'px-2'
  if (count >= 7) return 'px-3'
  if (count >= 5) return 'px-4'
  return 'px-6'
}

// minWidth contributes to the table minimum. Flexible columns share the
// remaining space proportionally, even when the wrapper is narrower than that.
export function columnLayout(columns: Column[], options: {
  width: number
  actionsCount?: number
  checkbox: boolean
  details: boolean
}) {
  const selectionWidth = options.checkbox ? 84 : 0
  const detailWidth = options.details ? 44 : 0
  let fixedTotal = selectionWidth + detailWidth
  let minWidth = fixedTotal
  let totalWeight = 0
  const sizes = columns.map(column => {
    const fixed = fixedWidth(column, options.actionsCount || 0)
    const weight = fixed ? 0 : flexWeight(column)
    fixedTotal += fixed
    totalWeight += weight
    minWidth += column.minWidth ?? (fixed || 140)
    return { fixed, weight }
  })
  const available = Math.max(0, Math.max(options.width, minWidth) - fixedTotal)
  return {
    selectionWidth, detailWidth, minWidth,
    count: columns.length + Number(options.checkbox) + Number(options.details),
    padding: paddingClass(columns.length),
    widths: sizes.map(({ fixed, weight }) => fixed || available * weight / Math.max(1, totalWeight))
  }
}

export function headerAlignment(column: Column) {
  if (column.class?.includes('text-center')) return 'justify-center'
  if (column.class?.includes('text-right')) return 'justify-end'
  return 'justify-start'
}

type StickyProps = Pick<DataTableProps, 'open' | 'stickyFirstColumn' | 'stickyActionsColumn'>

export function stickyColumnClass(props: StickyProps, columns: Column[], column: Column, index: number) {
  if (props.open) return ''
  const classes: string[] = []
  if (props.stickyFirstColumn) {
    const leadingSelect = columns[0]?.key === 'select'
    if (index === 0) classes.push(leadingSelect ? 'sticky-col sticky-col-left-first' : 'sticky-col sticky-col-left')
    if (index === 1 && leadingSelect) classes.push('sticky-col sticky-col-left-second')
  }
  if (props.stickyActionsColumn && column.key === 'actions' && index === columns.length - 1) {
    classes.push('sticky-col sticky-col-right')
  }
  return classes.join(' ')
}

export function useTableMeasurements(
  props: Pick<DataTableProps, 'expandableActions' | 'data'>,
  wrapper: Ref<HTMLElement | null>,
  signature: Ref<string>
) {
  const wrapperWidth = ref(fallbackWidth)
  const isScrollable = ref(false)
  const actionsExpanded = ref(false)

  function measureScroll() {
    const el = wrapper.value
    if (!el) return
    const clientWidth = el.clientWidth
    wrapperWidth.value = Math.floor(Math.min(clientWidth, el.getBoundingClientRect().width)) || fallbackWidth
    isScrollable.value = el.scrollWidth > clientWidth
  }

  function measureTable() {
    measureScroll()
    if (!props.expandableActions || actionsExpanded.value) return
    if (!wrapper.value?.querySelector('tbody tr:first-child td[data-column-key="actions"] div')) return
    // Action slots receive one expanded render during measurement. Only the
    // wrapper's scroll extent affects the table, not individual button widths.
    actionsExpanded.value = true
    void nextTick(() => { actionsExpanded.value = false })
  }

  watch(wrapper, (element, _, cleanup) => {
    if (!element) return
    measureTable()
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measureTable)
      observer.observe(element)
      cleanup(() => observer.disconnect())
    } else {
      window.addEventListener('resize', measureTable)
      cleanup(() => window.removeEventListener('resize', measureTable))
    }
  }, { flush: 'post' })
  watch([() => props.data.length, signature], measureTable, { flush: 'post' })
  // Recheck overflow after both slot renders without triggering another expansion.
  watch(actionsExpanded, () => nextTick(measureScroll))
  return { wrapperWidth, isScrollable, actionsExpanded }
}
