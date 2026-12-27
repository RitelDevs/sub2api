<template>
  <DefineEmpty>
    <slot name="empty">
      <div class="flex flex-col items-center">
        <Icon name="inbox" size="xl" class="mb-4 h-12 w-12 text-gray-400 dark:text-dark-500" />
        <p class="text-lg font-medium text-gray-900 dark:text-gray-100">{{ t('empty.noData') }}</p>
      </div>
    </slot>
  </DefineEmpty>
  <DefineSelection v-slot="{ row, recordKey }">
    <button
      v-if="identitySelection"
      type="button"
      class="table-id-button"
      role="checkbox"
      :aria-checked="selected.has(recordKey)"
      :aria-label="rowSelectionLabel(row, recordKey)"
      data-test="select-row"
      :disabled="selectionDisabled"
      @click.stop="toggleRowSelection(recordKey, !selected.has(recordKey))"
    >
      <slot v-if="isDesktopViewport" name="cell-id" :row="row" :value="row.id">{{ row.id }}</slot>
      <template v-else>{{ row.id }}</template>
    </button>
    <label v-else class="inline-flex items-center gap-2">
      <input
        type="checkbox"
        :checked="selected.has(recordKey)"
        :aria-label="rowSelectionLabel(row, recordKey)"
        data-test="select-row"
        :disabled="selectionDisabled"
        @click.stop
        @change="toggleRowSelection(recordKey, ($event.target as HTMLInputElement).checked)"
      />
          </label>
  </DefineSelection>
  <DefineDetails v-slot="{ row }">
    <slot name="row-details" :row="row" :columns="detailColumns" :render-cell="(column: Column) => renderDetailCell(row, column)">
      <dl class="table-details-grid">
        <div v-for="column in detailColumns" :key="column.key" :data-field="column.key">
          <dt>{{ column.label }}</dt>
          <dd>
            <slot :name="`cell-${column.key}`" :row="row" :value="row[column.key]" :expanded="actionsExpanded">
              {{ cellValue(row, column) }}
            </slot>
          </dd>
        </div>
      </dl>
    </slot>
  </DefineDetails>

  <Teleport :to="resolvedToolbarTarget || 'body'" :disabled="!resolvedToolbarTarget">
    <div class="table-tools" :class="{ 'is-inline': resolvedToolbarTarget, 'is-corner': toolsInCorner }">
      <TableSortControl
        v-if="showSortControl"
        :columns="sortableColumns"
        :sort-key="sortKey"
        :sort-order="sortOrder"
        :disabled="loading"
        @select="selectSortKey"
        @toggle="toggleSortOrder"
      />
      <Teleport :to="resolvedActionsTarget || 'body'" :disabled="!resolvedActionsTarget">
        <div v-if="settings">
          <ColumnSettings v-bind="settings" />
        </div>
      </Teleport>
    </div>
  </Teleport>
  <span v-if="loading" role="status" class="sr-only">{{ t('common.loading') }}</span>
  <div v-if="!isDesktopViewport" ref="documentBodyRef" class="table-mobile-records" :aria-busy="loading">
    <template v-if="loading && !data.length">
      <div v-for="i in 5" :key="i" class="table-record">
        <div class="space-y-3">
          <div v-for="column in dataColumns" :key="column.key" class="flex justify-between">
            <div class="h-4 w-20 animate-pulse rounded bg-gray-200 dark:bg-dark-700">
            </div>
            <div class="h-4 w-32 animate-pulse rounded bg-gray-200 dark:bg-dark-700">
            </div>
          </div>
        </div>
      </div>
    </template>
    <template v-else-if="!data || data.length === 0">
      <div class="table-record text-center">
        <TableEmpty />
      </div>
    </template>
    <template v-else>
      <label v-if="selectable" class="table-record-select-all">
        <input
          type="checkbox"
          :checked="selectAllState === true"
          :indeterminate="selectAllState === 'mixed'"
          :aria-checked="selectAllState"
          data-test="select-all-mobile"
          :disabled="selectionDisabled"
          @change="toggleAllVisible(($event.target as HTMLInputElement).checked)"
        />
        {{ t('common.selectAll') }}
      </label>
      <div v-if="paddingTop" aria-hidden="true" :style="{ height: `${paddingTop}px` }" />
      <template v-for="{ row, index, gapBefore, key } in renderRows" :key="key">
        <div v-if="gapBefore" aria-hidden="true" :style="{ height: `${gapBefore}px` }" />
        <div
          v-bind="rowAttrs?.(row)"
          :ref="measureRow"
          :data-index="index"
          class="table-card table-record"
          :class="{
            'cursor-pointer': clickableRows || hasRowDetails,
            'is-selected border-primary-300 dark:border-primary-700': selectable && selected.has(key)
          }"
          @click="onRowClick($event, row, key)"
        >
          <div class="space-y-3">
            <div v-if="checkboxSelection" class="flex justify-end">
              <RowSelection :row="row" :record-key="key" />
            </div>
            <div
              v-for="column in dataColumns"
              :key="column.key"
              :data-field="column.key"
              class="table-record-field min-w-0"
              :class="{ 'is-title': column.key === recordTitleKey, 'is-actions': column.key === 'actions' }"
            >
              <span class="table-record-label">{{ column.label }}</span>
              <div class="table-record-value min-w-0 max-w-full">
                <RowSelection v-if="identitySelection && column.key === 'id'" :row="row" :record-key="key" />
                <slot
                  v-else
                  :name="`cell-${column.key}`"
                  :row="row"
                  :value="row[column.key]"
                  :expanded="actionsExpanded"
                >
                  {{ cellValue(row, column) }}
                </slot>
              </div>
            </div>
            <button
              v-if="hasRowDetails"
              type="button"
              class="table-details-toggle"
              :aria-expanded="expanded.has(key)"
              :aria-controls="`${componentId}-mobile-${index}`"
              data-test="toggle-details"
              @click.stop="toggleDetails(key)"
            >
              {{ t(expanded.has(key) ? 'common.collapse' : 'common.expand') }}
              <Icon :name="expanded.has(key) ? 'chevronUp' : 'chevronDown'" size="sm" />
            </button>
            <div v-if="hasRowDetails && expanded.has(key)" :id="`${componentId}-mobile-${index}`">
              <RowDetails :row="row" />
            </div>
          </div>
        </div>
      </template>
      <div v-if="paddingBottom" aria-hidden="true" :style="{ height: `${paddingBottom}px` }" />
    </template>
  </div>
  <div
    v-else
    ref="tableWrapperRef"
    class="table-wrapper"
    :class="{
      'is-open': open,
      'actions-expanded': actionsExpanded,
      'is-scrollable': isScrollable,
      'has-corner-tools': toolsInCorner
    }"
  >
    <table
      :aria-busy="loading"
      class="w-full"
      :aria-rowcount="sortedData.length + 1"
      :class="{ 'open-data-table': open }"
      :style="open ? { minWidth: `${layout.minWidth}px` } : undefined"
    >
      <colgroup v-if="open">
        <col v-if="layout.selectionWidth" :style="{ width: `${layout.selectionWidth}px` }">
        <col v-for="(column, index) in mainColumns" :key="column.key" :style="{ width: `${layout.widths[index]}px` }">
        <col v-if="hasRowDetails" :style="{ width: `${layout.detailWidth}px` }">
      </colgroup>
      <thead class="table-header">
        <ColumnDrag
          v-model="draggableHeaderColumns"
          :can-move="canMoveHeaderColumn"
        >
          <th
            v-if="checkboxSelection"
            scope="col"
            :style="{ width: `${layout.selectionWidth}px`, minWidth: `${layout.selectionWidth}px` }"
            class="sticky-header-cell whitespace-nowrap px-3 py-3 text-center"
          >
            <label class="inline-flex items-center gap-2">
              <input
                type="checkbox"
                :checked="selectAllState === true"
                :indeterminate="selectAllState === 'mixed'"
                :aria-label="t('common.selectAll')"
                data-test="select-all"
                :disabled="selectionDisabled"
                @change="toggleAllVisible(($event.target as HTMLInputElement).checked)"
              />
              <span class="whitespace-nowrap text-2xs">{{ t('common.selectAll') }}</span>
            </label>
          </th>
          <th
            v-for="(column, index) in mainColumns"
            :key="column.key"
            :data-column-key="column.key"
            scope="col"
            :aria-sort="column.sortable ? ariaSort(column.key) : undefined"
            :class="[
              'sticky-header-cell py-3 text-left text-xs font-medium text-gray-500 dark:text-dark-400',
              layout.padding,
              { 'is-sortable cursor-pointer': column.sortable },
              stickyClasses[index],
              column.class
            ]"
            @click="column.sortable && sortBy(column.key)"
          >
            <div :class="['table-column-heading', headerAlignment(column)]">
              <button
                v-if="column.key !== 'select'"
                type="button"
                class="table-column-drag-handle"
                :aria-label="t('common.moveColumn', { column: column.label })"
                :title="t('common.moveColumn', { column: column.label })"
                @click.stop
                @keydown="onHeaderKeydown($event, column.key)"
              >
                <span aria-hidden="true">
                  ⋮⋮
                </span>
              </button>
              <slot :name="`header-${column.key}`" :column="column" :sort-key="sortKey" :sort-order="sortOrder">
                <span>
                  {{ column.label }}
                </span>
              </slot>
              <button
                v-if="column.sortable" type="button" class="inline-flex min-h-7 w-4 shrink-0 items-center justify-center"
                :aria-label="`${column.label} · ${t(sortKey === column.key && sortOrder === 'asc' ? 'common.sortDescending' : 'common.sortAscending')}`"
                @click.stop="sortBy(column.key)"
              >
                <SortIndicator :order="sortKey === column.key ? sortOrder : undefined" />
              </button>
              <SelectAll v-if="identitySelection && column.key === 'id'" :state="selectAllState"
                :disabled="selectionDisabled" @toggle="toggleAllVisible" />
            </div>
          </th>
          <th v-if="hasRowDetails" scope="col" class="table-expand-heading">
            <span class="sr-only">
              {{ t('common.expand') }}
            </span>
          </th>
        </ColumnDrag>
      </thead>
      <tbody ref="documentBodyRef" class="table-body">
        <!-- Loading skeleton -->
        <tr v-if="loading && !data.length" v-for="i in 5" :key="i">
          <td v-if="checkboxSelection" class="w-11 min-w-11 px-3 py-4">
            <div class="mx-auto h-4 w-4 animate-pulse rounded bg-gray-200 dark:bg-dark-700">
            </div>
          </td>
          <td
            v-for="column in mainColumns"
            :key="column.key"
            :class="['whitespace-nowrap py-4', layout.padding]"
          >
            <div class="animate-pulse">
              <div class="h-4 w-3/4 rounded bg-gray-200 dark:bg-dark-700">
              </div>
            </div>
          </td>
          <td v-if="hasRowDetails">
          </td>
        </tr>
        <!-- Empty state -->
        <tr v-else-if="!data || data.length === 0">
          <td
            :colspan="layout.count"
            :class="['py-12 text-center text-gray-500 dark:text-dark-400', layout.padding]"
          >
            <TableEmpty />
          </td>
        </tr>
        <!-- Data rows: windowed when large, fully rendered when small (shared row/cell template) -->
        <template v-else>
          <tr v-if="paddingTop > 0" aria-hidden="true">
            <td :colspan="layout.count" :style="spacerStyle(paddingTop)" />
          </tr>
          <template v-for="{ row, index, gapBefore, key } in renderRows" :key="key">
            <tr v-if="gapBefore" aria-hidden="true">
              <td :colspan="layout.count" :style="spacerStyle(gapBefore)" />
            </tr>
            <tr
              v-bind="rowAttrs?.(row)"
              :data-row-id="key"
              :data-index="index"
              :aria-rowindex="index + 2"
              :ref="measureRow"
              class="table-row"
              :class="{
                'cursor-pointer': clickableRows || hasRowDetails,
                'is-selected': selectable && selected.has(key)
              }"
              @click="onRowClick($event, row, key)"
            >
              <td v-if="checkboxSelection" class="w-11 min-w-11 px-3 py-4 text-center">
                <RowSelection :row="row" :record-key="key" />
              </td>
              <td
                v-for="(column, colIndex) in mainColumns"
                :key="column.key"
                :data-column-key="column.key"
                :class="[
                  'whitespace-nowrap py-4 text-sm text-gray-900 dark:text-gray-100',
                  layout.padding,
                  stickyClasses[colIndex],
                  column.class
                ]"
              >
                <RowSelection v-if="identitySelection && column.key === 'id'" :row="row" :record-key="key" />
                <slot
                  v-else
                  :name="`cell-${column.key}`"
                  :row="row"
                  :value="row[column.key]"
                  :expanded="actionsExpanded"
                >
                  <span :class="{ 'table-token': isToken(cellValue(row, column)) }" :title="isToken(cellValue(row, column)) ? cellValue(row, column) : undefined">{{ cellValue(row, column) }}</span>
                </slot>
              </td>
              <td v-if="hasRowDetails" class="table-expand-cell">
                <button
                  type="button"
                  class="table-details-toggle"
                  :aria-label="t(expanded.has(key) ? 'common.collapse' : 'common.expand')"
                  :aria-expanded="expanded.has(key)"
                  :aria-controls="`${componentId}-details-${index}`"
                  data-test="toggle-details"
                  @click.stop="toggleDetails(key)"
                >
                  <Icon :name="expanded.has(key) ? 'chevronUp' : 'chevronDown'" size="sm" />
                </button>
              </td>
            </tr>
            <tr
              v-if="hasRowDetails && expanded.has(key)"
              :ref="measureDetail"
              data-document-detail
              class="table-detail-row"
              :id="`${componentId}-details-${index}`"
            >
              <td :colspan="layout.count">
                <RowDetails :row="row" />
              </td>
            </tr>
          </template>
          <tr v-if="paddingBottom > 0" aria-hidden="true">
            <td :colspan="layout.count" :style="spacerStyle(paddingBottom)" />
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, inject, nextTick, onMounted, ref, useId, useSlots, type Ref } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import ColumnDrag from './ColumnDrag.vue'
import ColumnSettings from './ColumnSettings.vue'
import SortIndicator from '@/components/common/table/SortIndicator.vue'
import SelectAll from '@/components/common/table/SelectAll.vue'
import TableSortControl from './TableSortControl.vue'
import type { Column } from './types'
import type { DataTableProps, RowKey, SortOrder } from './table/types'
import { canMoveHeaderColumn, useColumnPreferences } from './table/useColumnPreferences'
import { useRowDetails, useRowIdentity, useRowSelection } from './table/useRowActions'
import { columnLayout, headerAlignment, stickyColumnClass, useTableMeasurements } from './table/useTableLayout'
import { useTableRows } from './table/useTableRows'
import { useTableSort } from './table/useTableSort'
import { provideNoticeScope } from './table/noticeScope'

const props = withDefaults(defineProps<DataTableProps>(), {
  loading: false,
  open: true,
  stickyFirstColumn: true,
  stickyActionsColumn: true,
  expandableActions: true,
  defaultSortOrder: 'asc',
  serverSideSort: false,
  selectable: false,
  selectionDisabled: false,
  selectedKeys: () => []
})
const emit = defineEmits<{
  sort: [key: string, order: SortOrder]
  rowClick: [row: any]
  'update:selectedKeys': [keys: RowKey[]]
  selectionChange: [keys: RowKey[]]
  columnReorder: [keys: string[]]
}>()

const { t } = useI18n()
const slots = useSlots()
const componentId = useId()
const tableWrapperRef = ref<HTMLElement | null>(null)
const inheritedToolbarTarget = inject<Ref<HTMLElement | null> | null>('tableToolbarTarget', null)
const inheritedActionsTarget = inject<Ref<HTMLElement | null> | null>('tableActionsTarget', null)
const toolbarReady = ref(false)
onMounted(async () => {
  await nextTick()
  toolbarReady.value = true
})
const resolvedToolbarTarget = computed(() => {
  if (!toolbarReady.value) return undefined
  const target = props.toolbarTarget || inheritedToolbarTarget?.value
  return typeof target === 'string' ? document.querySelector(target) || undefined : target || undefined
})
const resolvedActionsTarget = computed(() => toolbarReady.value ? inheritedActionsTarget?.value : undefined)

const identity = useRowIdentity(props)
const { resolveRowKey, identitySelection, checkboxSelection } = identity
const controlled = !!getCurrentInstance()?.vnode.props?.onColumnReorder
const {
  columns, signature, mainColumns, detailColumns, dataColumns, settings, draggableHeaderColumns, onHeaderKeydown
} = useColumnPreferences(props, identitySelection, controlled, keys => emit('columnReorder', keys))
const hasRowDetails = computed(() => detailColumns.value.length > 0 || Boolean(slots['row-details']))
const { wrapperWidth, isScrollable, actionsExpanded } = useTableMeasurements(props, tableWrapperRef, signature)
const layout = computed(() => columnLayout(mainColumns.value, {
  width: wrapperWidth.value, actionsCount: props.actionsCount,
  checkbox: checkboxSelection.value, details: hasRowDetails.value
}))
const stickyClasses = computed(() => mainColumns.value.map((column, index) =>
  stickyColumnClass(props, columns.value, column, index)
))

const {
  sortedData, sortableColumns, sortKey, sortOrder, sortBy, selectSortKey, toggleSortOrder, ariaSort
} = useTableSort(props, columns, signature, (key, order) => emit('sort', key, order))
const {
  isDesktopViewport, documentBodyRef, renderRows, paddingTop, paddingBottom, measureRow, measureDetail,
  virtualizer, shouldVirtualize, selectionScrollElement, selectionContentOffset
} = useTableRows(props, sortedData, identity, tableWrapperRef)
const { expanded, toggleDetails, onRowClick } = useRowDetails(props, identity, hasRowDetails, row => emit('rowClick', row))
const { selected, selectAllState, toggleRowSelection, toggleAllVisible } = useRowSelection(
  props, sortedData, resolveRowKey, keys => {
    emit('update:selectedKeys', keys)
    emit('selectionChange', keys)
  }
)

// 手机上每条记录一张卡：第一个业务字段当标题，操作收在最下面，两者都不再重复字段名。
const recordTitleKey = computed(() => dataColumns.value.find(column => !['id', 'select', 'actions'].includes(column.key))?.key)
// 桌面表头自己就能排序。只有某个可排序的字段收进了明细，才需要另外的排序框。
const showSortControl = computed(() => sortableColumns.value.length > 0 && (
  !isDesktopViewport.value
  || sortableColumns.value.some(column => !mainColumns.value.some(item => item.key === column.key))
))
// 没有筛选栏可放时，列设置收进表头右端，不单独占一行。
const toolsInCorner = computed(() => Boolean(settings.value) && isDesktopViewport.value
  && !resolvedToolbarTarget.value && !resolvedActionsTarget.value && !showSortControl.value)

// Shared fragments keep the parent's slot scope and add no wrapping elements.
const [DefineEmpty, TableEmpty] = createReusableTemplate()
const [DefineSelection, RowSelection] = createReusableTemplate<{ row: any; recordKey: RowKey }>({ inheritAttrs: false })
const [DefineDetails, RowDetails] = createReusableTemplate<{ row: any }>({ inheritAttrs: false })

function spacerStyle(height: number) {
  return { height: `${height}px`, padding: 0, border: 'none' }
}

function rowSelectionLabel(row: any, key: RowKey) {
  if (typeof props.selectionLabel === 'function') return props.selectionLabel(row)
  return props.selectionLabel || `${t('common.selectOption')} ${key}`
}

function cellValue(row: any, column: Column) {
  const value = row[column.key]
  return column.formatter ? column.formatter(value, row) : value
}
// 邮箱、ID、路径这类不能断行的值，单行省略，完整内容在 title 里。
const isToken = (value: unknown): value is string => typeof value === 'string' && /^[\x21-\x7e]{12,}$/.test(value)
function renderDetailCell(row: any, column: Column) {
  return slots[`cell-${column.key}`]?.({ row, value: row[column.key], expanded: actionsExpanded.value })
    ?? cellValue(row, column)
}

provideNoticeScope()
defineExpose({
  virtualizer, selectionScrollElement, selectionContentOffset, shouldVirtualize,
  sortedData, resolveRowKey, tableWrapperEl: tableWrapperRef
})
</script>

<style scoped>
/* 每一行是一块，行间留 4px 的缝，首尾行收大圆角。固定列用同一个不透明底色，
   横向滚动时不会透出下面的字。 */
.table-wrapper {
  --select-col-width: 52px;
  --row-gap: var(--table-gap, var(--ritel-bg));
  position: relative; flex: 1; min-width: 0; min-height: 0; overflow: auto; isolation: isolate;
  scrollbar-width: thin; scrollbar-color: var(--ritel-scrollbar) transparent;
}
table { border-collapse: separate; border-spacing: 0; }
.table-wrapper .table-header { position: sticky; top: 0; z-index: 200; background: var(--row-gap); }
.sticky-header-cell { position: sticky; top: 0; z-index: 210; background: var(--row-gap); }
th { color: var(--ritel-muted); font-size: .875rem; font-weight: 500; }
.sticky-header-cell.is-sortable:hover { color: var(--ritel-fg); }
.table-body { position: relative; z-index: 0; }
.table-row { --table-row-background: var(--ritel-surface-2); }
.table-row > td, .table-detail-row > td { background: var(--table-row-background, var(--ritel-surface-2)); border-bottom: 4px solid var(--row-gap); transition: background-color var(--ritel-duration-fx); }
@media (hover: hover) { .table-row:hover { --table-row-background: var(--ritel-surface-3); } }
/* 行悬停使用三层底，保持中性标签与行底色可区分。 */
.table-row :deep(.badge.badge-gray) { background-color: var(--ritel-surface-4); }
.table-row.is-selected { --table-row-background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.table-row.is-selected:hover { --table-row-background: var(--ritel-selected-hover); }
.table-row > td:first-child { border-top-left-radius: 10px; border-bottom-left-radius: 14px; }
.table-row > td:last-child { border-top-right-radius: 10px; border-bottom-right-radius: 14px; }
.table-body > .table-row:first-child > td:first-child { border-top-left-radius: 26px; }
.table-body > .table-row:first-child > td:last-child { border-top-right-radius: 26px; }
.table-body > :is(.table-row, .table-detail-row):last-child > td:first-child { border-bottom-left-radius: 30px; }
.table-body > :is(.table-row, .table-detail-row):last-child > td:last-child { border-bottom-right-radius: 30px; }

.sticky-col { position: sticky; z-index: 20; }
.sticky-col-left, .sticky-col-left-first { left: 0; }
.sticky-col-left-second { left: var(--select-col-width); }
.sticky-col-right { right: 0; }
.sticky-header-cell.sticky-col { z-index: 220; }
.is-scrollable :is(.sticky-col-left, .sticky-col-left-second)::after, .is-scrollable .sticky-col-right::before {
  content: ''; position: absolute; top: 0; bottom: 0; width: 12px; pointer-events: none;
}
.is-scrollable :is(.sticky-col-left, .sticky-col-left-second)::after { right: 0; transform: translateX(100%); background: linear-gradient(to right, rgb(46 32 34 / .1), transparent); }
.is-scrollable .sticky-col-right::before { left: 0; transform: translateX(-100%); background: linear-gradient(to left, rgb(46 32 34 / .1), transparent); }

.table-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; margin-bottom: 12px; }
.table-tools.is-inline { margin: 0; padding: 0; }
.table-tools.is-corner { position: relative; z-index: 1; height: 0; margin: 0; }
.table-tools.is-corner > div { align-self: flex-start; }
.has-corner-tools .table-header th:last-child { padding-right: 48px; }
.table-tools > .workspace-sort-control { width: 12rem; flex: 1 1 10rem; max-width: 16rem; }

.table-wrapper.is-open { flex: none; overflow: auto hidden; }
.open-data-table { table-layout: fixed; }
.is-open :is(.table-header, .sticky-header-cell) { position: static; background: transparent; }
.is-open td { white-space: normal; overflow-wrap: anywhere; vertical-align: middle; }
/* 普通字段允许折行，标签和筛选控件保留自身的排版。 */
.is-open td :deep(.whitespace-nowrap:not(.badge, .chip)) { white-space: normal; }
.is-open td :deep(.flex) { min-width: 0; }

.table-mobile-records { display: grid; gap: 4px; }
.table-record { min-width: 0; padding: 18px 20px; border-radius: 10px; background: var(--ritel-surface-2); }
.table-record:first-of-type { border-top-left-radius: 26px; border-top-right-radius: 26px; }
.table-record:last-child { border-bottom-left-radius: 26px; border-bottom-right-radius: 26px; }
.table-record-select-all { display: flex; min-height: 44px; align-items: center; gap: 10px; padding-inline: 20px; font-size: .9375rem; }
.table-token { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.table-record-field { display: grid; min-width: 0; grid-template-columns: minmax(5.5rem, 34%) minmax(0, 1fr); align-items: center; gap: 12px; }
.table-record-label { color: var(--ritel-muted); font-size: .875rem; }
.table-record-value { min-width: 0; font-size: .9375rem; text-align: right; overflow-wrap: anywhere; }
.table-record-value > :deep(*) { justify-content: flex-end; margin-left: auto; }
.table-record-field:is(.is-title, .is-actions) { grid-template-columns: minmax(0, 1fr); }
.table-record-field:is(.is-title, .is-actions) > .table-record-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.table-record-field.is-title > .table-record-value { font-size: 1.0625rem; font-weight: 600; text-align: left; }
.table-record-field.is-title > .table-record-value > :deep(*) { justify-content: flex-start; margin-left: 0; }
.table-record.is-selected { border-radius: 26px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }

.table-id-button { min-width: 40px; min-height: 32px; margin-left: -6px; padding: 4px 10px; border-radius: 16px; color: var(--ritel-muted); font-variant-numeric: tabular-nums; text-align: left; }
.table-id-button:hover { background: var(--ritel-surface-4); color: var(--ritel-fg); }
.table-id-button:is([aria-checked='true'], [aria-checked='mixed']) { background: var(--ritel-primary); color: var(--ritel-on-primary); }
.table-details-toggle { display: inline-flex; min-width: 36px; min-height: 36px; align-items: center; justify-content: center; gap: 6px; border-radius: 18px; color: var(--ritel-muted); }
.table-details-toggle:hover { background: var(--ritel-surface-4); color: var(--ritel-fg); }
.table-expand-heading { position: relative; }
.table-expand-cell { padding: 6px !important; }
.table-detail-row > td { padding: 20px 24px 26px; }
.table-details-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 20px 28px; }
.table-details-grid > div { min-width: 0; }
.table-details-grid dt { margin-bottom: 4px; color: var(--ritel-muted); font-size: .875rem; }
.table-details-grid dd { min-width: 0; margin: 0; overflow-wrap: anywhere; }
@media (max-width: 767px) {
  .table-details-grid { grid-template-columns: 1fr; gap: 16px; }
  .table-card [data-field] { overflow-wrap: anywhere; }
  .table-card [data-field]:has(> div > .badge:only-child) { align-items: center; }
}
</style>
