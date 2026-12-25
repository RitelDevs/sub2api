import { computed, ref, watch, type Ref } from 'vue'
import { useWindowSize } from '@vueuse/core'
import { observeElementRect, useVirtualizer } from '@tanstack/vue-virtual'
import { useDocumentRows } from '@/composables/useDocumentRows'
import type { RowIdentity } from './useRowActions'
import type { DataTableProps } from './types'

type RowOptions = Pick<DataTableProps, 'open' | 'estimateRowHeight' | 'virtualizeThreshold' | 'overscan'>

// A flex container may briefly report zero during layout. Keep the last usable
// height so the bounded virtualizer never replaces its entire window with blanks.
const observeNonZeroRect: typeof observeElementRect = (instance, callback) =>
  observeElementRect(instance, rect => { if (rect.height > 0) callback(rect) })

function sameIdentities(current: unknown[], previous: unknown[]) {
  if (current.length !== previous.length) return false
  const before = new Set(previous)
  // Deleting each match also rejects duplicate keys on either page.
  return before.size === previous.length && current.every(key => before.delete(key))
}

export function useTableRows(
  props: RowOptions,
  rows: Ref<any[]>,
  { stableKey, resolveRowKey }: RowIdentity,
  wrapper: Ref<HTMLElement | null>
) {
  // WebKit media queries can flip as switching layouts changes the scrollbar.
  const { width } = useWindowSize()
  const isDesktopViewport = computed(() => width.value >= 768)
  const shouldVirtualize = computed(() =>
    !props.open && isDesktopViewport.value && rows.value.length > (props.virtualizeThreshold ?? 100)
  )
  const bounded = useVirtualizer<HTMLElement, HTMLElement>(computed(() => ({
    count: shouldVirtualize.value ? rows.value.length : 0,
    getScrollElement: () => wrapper.value,
    getItemKey: (index: number) => {
      const row = rows.value[index]
      return row != null ? resolveRowKey(row, index) : index
    },
    estimateSize: () => props.estimateRowHeight ?? 56,
    overscan: props.overscan ?? 5,
    initialRect: { width: 0, height: typeof window === 'undefined' ? 600 : Math.max(window.innerHeight - 320, 400) },
    observeElementRect: observeNonZeroRect,
    useAnimationFrameWithResizeObserver: true
  })))

  // Preserve measured heights across sorts. Object identity distinguishes an
  // unkeyed reorder from a page replacement. Primitives cannot do that safely.
  const identities = computed(() => rows.value.map(row => stableKey(row) ?? (
    row !== null && typeof row === 'object' ? row : Symbol('unstable-row')
  )))
  watch(identities, (current, previous) => {
    if (sameIdentities(current, previous)) return
    bounded.value.measureElement(null)
    bounded.value.measure()
  }, { flush: 'post' })

  const documentBodyRef = ref<HTMLElement | null>(null)
  const flow = useDocumentRows(
    rows, documentBodyRef, resolveRowKey, computed(() => !!props.open),
    () => isDesktopViewport.value ? props.estimateRowHeight ?? 80 : 320
  )
  const items = computed(() => bounded.value.getVirtualItems())
  const paddingTop = computed(() => shouldVirtualize.value ? items.value[0]?.start ?? 0 : flow.paddingTop.value)
  const paddingBottom = computed(() => {
    if (!shouldVirtualize.value) return flow.paddingBottom.value
    const last = items.value[items.value.length - 1]
    return last ? bounded.value.getTotalSize() - last.end : 0
  })
  const renderRows = computed(() => {
    // When document virtualization is disabled, flow.rendered already contains
    // every record. Only a bounded desktop window needs a different source.
    const visible = shouldVirtualize.value ? items.value : flow.rendered.value
    return visible.map(item => {
      const { index } = item
      const row = rows.value[index]
      const gapBefore = 'gapBefore' in item ? item.gapBefore : 0
      return { row, index, gapBefore, key: resolveRowKey(row, index) }
    })
  })

  function measureBoundedRow(element: unknown) {
    if (element instanceof HTMLElement) bounded.value.measureElement(element)
  }
  const measureRow = computed(() => {
    if (props.open || !isDesktopViewport.value) return flow.measure
    return shouldVirtualize.value ? measureBoundedRow : undefined
  })
  const measureDetail = computed(() => props.open ? flow.measure : undefined)

  // Swipe selection uses the active scroll owner even for short, unwindowed lists.
  const virtualizer = computed(() => props.open ? flow.virtualizer.value : bounded.value)
  const selectionScrollElement = computed(() => props.open ? flow.scrollElement.value : wrapper.value)
  const selectionContentOffset = computed(() => props.open ? 0 : wrapper.value?.querySelector('thead')?.getBoundingClientRect().height ?? 0)

  return {
    isDesktopViewport, documentBodyRef, renderRows, paddingTop, paddingBottom, measureRow, measureDetail,
    virtualizer, shouldVirtualize, selectionScrollElement, selectionContentOffset
  }
}
