import type { Column } from '../types'

export type RowKey = string | number
export type SortOrder = 'asc' | 'desc'

export interface DataTableProps {
  columns: Column[]
  /** Open document flow; false is reserved for explicitly bounded workspaces. */
  open?: boolean
  /** Business fields to keep in the main row; other visible fields expand below it. */
  primaryColumns?: string[]
  /** Existing filter bar target. Keeps sort and column controls in the same toolbar. */
  toolbarTarget?: string | HTMLElement | null
  /** Stable table identity for locally managed column preferences. */
  columnOrderKey?: string
  data: any[]
  /** Additional DOM hooks without changing row identity or behavior. */
  rowAttrs?: (row: any) => Record<string, unknown>
  loading?: boolean
  stickyFirstColumn?: boolean
  stickyActionsColumn?: boolean
  expandableActions?: boolean
  /** Action count used to reserve space for the button group. */
  actionsCount?: number
  rowKey?: string | ((row: any) => RowKey)
  /**
   * Default sort configuration (only applied when there is no persisted sort state)
   */
  defaultSortKey?: string
  defaultSortOrder?: SortOrder
  /**
   * Persist sort state (key + order) to localStorage using this key.
   * If provided, DataTable will load the stored sort state on mount.
   */
  sortStorageKey?: string
  /**
   * Enable server-side sorting mode. When true, clicking sort headers
   * will emit 'sort' events instead of performing client-side sorting.
   */
  serverSideSort?: boolean
  /** Emit 'rowClick' on row/card click and show pointer cursor (interactive cells should @click.stop) */
  clickableRows?: boolean
  /** Estimated row height in px for the virtualizer (default 56) */
  estimateRowHeight?: number
  /** Number of rows to render beyond the visible area (default 5) */
  overscan?: number
  /**
   * Only virtualize when the row count exceeds this threshold (default 100).
   * Smaller lists render in full, avoiding the scroll-compensation jank caused by
   * estimated-vs-actual row heights when rows have variable height.
   */
  virtualizeThreshold?: number
  /** Enable controlled row selection. Stable row keys are strongly recommended. */
  selectable?: boolean
  /** Disable selection while leaving column preferences and record details usable. */
  selectionDisabled?: boolean
  /** Open a linked record in the existing inline details. */
  expandRowKey?: RowKey | null
  /** Selected row keys. Keys outside the current data page are preserved. */
  selectedKeys?: RowKey[]
  /** Accessible label for a row selection checkbox. */
  selectionLabel?: string | ((row: any) => string)
}
