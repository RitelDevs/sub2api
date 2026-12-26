<script setup lang="ts">

import { inject, type Ref, computed, onMounted, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ColumnDrag from '@/components/common/ColumnDrag.vue'
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { useDocumentRows } from '@/composables/useDocumentRows'
import Icon from '@/components/icons/Icon.vue'
import SortIndicator from '@/components/common/table/SortIndicator.vue'
import SelectAll from '@/components/common/table/SelectAll.vue'
import { provideNoticeScope } from '@/components/common/table/noticeScope'
import { isPersonalKey } from '@/features/user-keys/keyAccess'
import TableSortControl from '@/components/common/TableSortControl.vue'
import type { Column } from '@/components/common/types'
import type { ApiKey } from '@/types'
import { useKeyWorkspaceCopy } from './keyWorkspaceCopy'

const props = withDefaults(defineProps<{
  columns: Column[]
  toolbarTarget?: string | HTMLElement | null
  data: ApiKey[]
  loading?: boolean
  selectedKeys: Array<string | number>
  busyKeys?: Set<number>
  rename: (row: ApiKey, name: string) => Promise<boolean>
  sortKey: string
  sortOrder: 'asc' | 'desc'
}>(), { loading: false })
const emit = defineEmits<{
  'update:selectedKeys': [keys: Array<string | number>]
  columnReorder: [keys: string[]]
  sort: [key: string, order: 'asc' | 'desc']
}>()
const { t } = useI18n()
provideNoticeScope()
const inheritedToolbarTarget = inject<Ref<HTMLElement | null> | null>('tableToolbarTarget', null)
const toolbarReady = ref(false)
onMounted(async () => { await nextTick(); toolbarReady.value = true })
const resolvedToolbarTarget = computed(() => {
  if (!toolbarReady.value) return undefined
  const target = props.toolbarTarget || inheritedToolbarTarget?.value
  return typeof target === 'string' ? document.querySelector(target) || undefined : target || undefined
})
const kw = useKeyWorkspaceCopy()
const componentId = useId()
const host = ref<HTMLElement>()
const desktop = useMediaQuery('(min-width: 768px)')
const { width: hostWidth } = useElementSize(host)
const expanded = ref(new Set<number>())
const documentBody = ref<HTMLElement | null>(null)
const { rendered: renderRows, paddingTop, paddingBottom, measure: measureRow } = useDocumentRows(
  computed(() => props.data), documentBody, row => row.id, computed(() => true),
  () => hostWidth.value < 768 ? 400 : 72,
  // Keep the first page searchable in the browser, then window the heavier management rows.
  undefined, 50
)
const mainKeys = new Set(['id', 'name', 'key', 'group', 'usage', 'current_concurrency', 'status', 'actions'])
const mainColumns = computed(() => {
  const columns = props.columns.filter(column => column.key === 'id' || (column.primary ?? mainKeys.has(column.key)))
  const fixed = columns.some(column => column.key === 'id') ? columns : [{ key: 'id', label: 'ID', sortable: true }, ...columns]
  return [...fixed.filter(column => column.key !== 'actions'), ...fixed.filter(column => column.key === 'actions')]
})
const detailColumns = computed(() => props.columns.filter(column => column.key !== 'id' && !(column.primary ?? mainKeys.has(column.key))))
const sortableColumns = computed(() => props.columns.filter(column => column.sortable))
const selectableIds = computed(() => props.data.filter(isPersonalKey).map(row => row.id))
const allSelected = computed(() => selectableIds.value.length > 0 && selectableIds.value.every(id => props.selectedKeys.includes(id)))
const someSelected = computed(() => selectableIds.value.some(id => props.selectedKeys.includes(id)))
const selectionState = computed(() => allSelected.value ? true : someSelected.value ? 'mixed' : false)
const fixedWidths: Record<string, number> = { id: 104, status: 112, actions: 188 }
const columnWeights: Record<string, number> = { name: 1.7, key: 1.3, group: 1.5, usage: 1.4, current_concurrency: 1.3 }
const fixedWidth = computed(() => mainColumns.value.reduce((sum, column) => sum + (fixedWidths[column.key] || 0), 40))
const totalWeight = computed(() => mainColumns.value.reduce((sum, column) => sum + (fixedWidths[column.key] ? 0 : columnWeights[column.key] || 1), 0))
function columnWidth(key: string) {
  if (fixedWidths[key]) return `${fixedWidths[key]}px`
  const ratio = (columnWeights[key] || 1) / (totalWeight.value || 1)
  return `${(Math.max(1080, hostWidth.value) - fixedWidth.value) * ratio}px`
}
function valueFor(row: ApiKey, key: string): unknown {
  return (row as unknown as Record<string, unknown>)[key]
}
function fallbackValue(row: ApiKey, column: Column) {
  const value = valueFor(row, column.key)
  if (column.formatter) return column.formatter(value, row)
  if (column.key === 'group') return row.group?.name || '—'
  return value === null || value === undefined || value === '' ? '—' : String(value)
}
function toggleSelected(id: number) {
  emit('update:selectedKeys', props.selectedKeys.includes(id)
    ? props.selectedKeys.filter(value => value !== id)
    : [...props.selectedKeys, id])
}
function toggleAll() {
  const visibleIds = new Set(selectableIds.value)
  emit('update:selectedKeys', allSelected.value
    ? props.selectedKeys.filter(id => !visibleIds.has(id as number))
    : [...new Set([...props.selectedKeys, ...visibleIds])])
}
function toggleDetails(id: number) {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
}
function rowClick(event: MouseEvent, id: number) {
  const target = event.target
  if (!(target instanceof Element)) return
  if (target.closest('button,input,select,a,textarea,label,[role="button"],[role="switch"],[role="checkbox"],[contenteditable="true"]')) return
  if (window.getSelection()?.type === 'Range') return
  toggleDetails(id)
}
function requestSort(key: string) {
  if (!sortableColumns.value.some(column => column.key === key)) return
  emit('sort', key, props.sortKey === key && props.sortOrder === 'asc' ? 'desc' : 'asc')
}
function changeMobileSort(key: string) {
  if (sortableColumns.value.some(column => column.key === key)) emit('sort', key, 'asc')
}
function reverseMobileSort() {
  const key = sortableColumns.value.find(column => column.key === props.sortKey)?.key || sortableColumns.value[0]?.key
  if (key) emit('sort', key, props.sortOrder === 'asc' ? 'desc' : 'asc')
}
function ariaSort(key: string): 'none' | 'ascending' | 'descending' {
  return props.sortKey === key ? props.sortOrder === 'asc' ? 'ascending' : 'descending' : 'none'
}
function applyColumnOrder(columns: Column[]) {
  const movable = columns.map(column => column.key)
  let index = 0
  const keys = props.columns.map(column =>
    mainColumns.value.some(main => main.key === column.key) ? movable[index++] || column.key : column.key)
  emit('columnReorder', keys)
}
const draggableColumns = computed({ get: () => mainColumns.value, set: applyColumnOrder })
function canMoveHeaderColumn(event: { related: HTMLElement; dragged: HTMLElement }) {
  return !!event.related.dataset.columnKey && !!event.dragged.dataset.columnKey
}
async function moveHeaderColumn(key: string, delta: number) {
  const columns = [...mainColumns.value]
  const from = columns.findIndex(column => column.key === key)
  if (from < 0) return
  const to = Math.max(0, Math.min(columns.length - 1, from + delta))
  if (from === to) return
  columns.splice(to, 0, columns.splice(from, 1)[0]!)
  applyColumnOrder(columns)
  await nextTick()
  Array.from(host.value?.querySelectorAll<HTMLElement>('th[data-column-key]') || [])
    .find(cell => cell.dataset.columnKey === key)?.querySelector<HTMLButtonElement>('.table-column-drag-handle')?.focus()
}

type NameSession = { id: number; original: string; draft: string }
const nameSession = ref<NameSession | null>(null)
const savingId = ref<number | null>(null)
const nameError = ref('')
function rowBusy(row: ApiKey) {
  return props.loading || savingId.value === row.id || !!props.busyKeys?.has(row.id)
}
async function focusName(id: number) {
  await nextTick()
  host.value?.querySelector<HTMLButtonElement>(`[data-test="rename-key"][data-key-id="${id}"]`)?.focus()
}
async function beginName(row: ApiKey) {
  if (rowBusy(row) || savingId.value !== null) return
  nameError.value = ''
  nameSession.value = { id: row.id, original: row.name, draft: row.name }
  await nextTick()
  const input = host.value?.querySelector<HTMLInputElement>('[data-test="rename-input"]')
  input?.focus()
  input?.select()
}
async function cancelName(row: ApiKey) {
  if (savingId.value !== null || nameSession.value?.id !== row.id) return
  nameSession.value = null
  nameError.value = ''
  await focusName(row.id)
}
async function saveName(row: ApiKey, restoreFocus = false) {
  const session = nameSession.value
  if (!session || session.id !== row.id || savingId.value !== null || props.busyKeys?.has(row.id)) return
  const value = session.draft.trim()
  if (!value) {
    nameError.value = kw.value.nameRequired
    return
  }
  nameError.value = ''
  if (value === session.original) {
    nameSession.value = null
    if (restoreFocus) await focusName(row.id)
    return
  }
  savingId.value = row.id
  let succeeded = false
  try {
    succeeded = await props.rename(row, value)
  } catch {
    succeeded = false
  } finally {
    savingId.value = null
  }
  if (nameSession.value !== session) return
  if (succeeded) {
    nameSession.value = null
    if (restoreFocus) await focusName(row.id)
  } else {
    nameError.value = t('common.tryAgain')
    if (restoreFocus) {
      await nextTick()
      host.value?.querySelector<HTMLInputElement>('[data-test="rename-input"]')?.focus()
    }
  }
}
function nameBlur(event: FocusEvent, row: ApiKey) {
  const editor = (event.currentTarget as HTMLElement).closest('.workspace-name-editor')
  if (event.relatedTarget instanceof Node && editor?.contains(event.relatedTarget)) return
  void saveName(row)
}
watch(() => props.data.map(row => row.id), ids => {
  const visible = new Set(ids)
  expanded.value = new Set([...expanded.value].filter(id => visible.has(id)))
  if (nameSession.value && !visible.has(nameSession.value.id)) {
    nameSession.value = null
    nameError.value = ''
  }
})
</script>

<template>
  <div ref="host" class="key-workspace-table" :aria-busy="loading">
    <Teleport :to="resolvedToolbarTarget || 'body'" :disabled="!resolvedToolbarTarget">
    <div class="workspace-tools" :class="{ 'is-inline': resolvedToolbarTarget }">
      <button type="button" class="workspace-id-button" role="checkbox" :aria-checked="selectionState" :aria-label="t('common.selectAll')" :disabled="loading || !selectableIds.length" data-test="select-all-mobile" @click="toggleAll">ID <span>{{ t('common.selectAll') }}</span></button>
      <TableSortControl v-if="sortableColumns.length" :columns="sortableColumns" :sort-key="sortKey" :sort-order="sortOrder" :disabled="loading" @select="changeMobileSort" @toggle="reverseMobileSort" />
    </div>
    </Teleport>
    <div class="workspace-table-scroll">
      <table :aria-busy="loading" :aria-rowcount="data.length + 1">
        <colgroup><col v-for="column in mainColumns" :key="column.key" :style="{ width: columnWidth(column.key) }"><col style="width:40px"></colgroup>
        <thead v-if="desktop">
          <ColumnDrag v-model="draggableColumns" :disabled="loading" :can-move="canMoveHeaderColumn">
            <th v-for="column in mainColumns" :key="column.key" scope="col" :data-column-key="column.key" :aria-sort="column.sortable ? ariaSort(column.key) : undefined">
              <div class="table-column-heading">
                <button type="button" class="table-column-drag-handle" :aria-label="t('common.moveColumn', { column: column.label })" :title="t('common.moveColumn', { column: column.label })" :disabled="loading" @click.stop @keydown.left.prevent.stop="moveHeaderColumn(column.key, -1)" @keydown.up.prevent.stop="moveHeaderColumn(column.key, -1)" @keydown.right.prevent.stop="moveHeaderColumn(column.key, 1)" @keydown.down.prevent.stop="moveHeaderColumn(column.key, 1)" @keydown.home.prevent.stop="moveHeaderColumn(column.key, -mainColumns.length)" @keydown.end.prevent.stop="moveHeaderColumn(column.key, mainColumns.length)"><span aria-hidden="true">⋮⋮</span></button>
                <button v-if="column.sortable" type="button" class="workspace-sort-button" :data-column-key="column.key" data-test="sort-column" :disabled="loading" @click="requestSort(column.key)">{{ column.label }}<SortIndicator :order="sortKey === column.key ? sortOrder : undefined" /></button>
                <span v-else>{{ column.label }}</span>
                <SelectAll v-if="column.key === 'id'" :state="selectionState" :disabled="loading || !selectableIds.length" @toggle="toggleAll" />
              </div>
            </th>
            <th scope="col" class="workspace-expand-heading"><span class="sr-only">{{ kw.details }}</span></th>
          </ColumnDrag>
        </thead>
        <tbody ref="documentBody">
          <tr v-if="loading && !data.length" class="workspace-message-row"><td :colspan="mainColumns.length + 1" role="status">{{ t('common.loading') }}</td></tr>
          <template v-else>
            <tr v-if="paddingTop" aria-hidden="true"><td :colspan="mainColumns.length + 1" :style="{ height: `${paddingTop}px`, padding: 0, border: 0 }" /></tr>
            <template v-for="{ row, index, gapBefore } in renderRows" :key="row.id">
              <tr v-if="gapBefore" aria-hidden="true"><td :colspan="mainColumns.length + 1" :style="{ height: `${gapBefore}px`, padding: 0, border: 0 }" /></tr>
              <tr :ref="measureRow" :data-index="index" :aria-rowindex="index + 2" class="key-main-row" :data-key-id="row.id" :aria-busy="rowBusy(row)" :class="{ 'is-selected': selectedKeys.includes(row.id), 'is-expanded': expanded.has(row.id) }" @click="rowClick($event, row.id)">
                <td v-for="column in mainColumns" :key="column.key" :data-column-key="column.key" :class="[`cell-${column.key}`, column.class]">
                  <button v-if="column.key === 'id'" type="button" class="workspace-id-button" role="checkbox" :disabled="!isPersonalKey(row)" :aria-checked="selectedKeys.includes(row.id)" :aria-label="t('keys.bulkEdit.selectKey', { name: row.name })" data-test="select-row" :data-key-id="row.id" @click.stop="toggleSelected(row.id)"><slot name="cell-id" :row="row" :value="row.id">{{ row.id }}</slot></button>
                  <template v-else-if="column.key === 'name'">
                    <span v-if="!isPersonalKey(row)">{{ row.name }}</span>
                    <div v-else-if="nameSession?.id === row.id" class="workspace-name-editor" @click.stop>
                      <label :for="`${componentId}-name-input-${row.id}`" class="sr-only">{{ kw.rename }}</label><div class="workspace-name-controls"><input :id="`${componentId}-name-input-${row.id}`" v-model="nameSession.draft" class="workspace-name-input" :aria-label="`${kw.rename}: ${row.name}`" :aria-invalid="!!nameError" :aria-describedby="nameError ? `${componentId}-name-error` : undefined" :disabled="rowBusy(row)" :aria-busy="savingId === row.id" maxlength="100" data-test="rename-input" @input="nameError = ''" @blur="nameBlur($event, row)" @keydown.enter.prevent.stop="saveName(row, true)" @keydown.esc.prevent.stop="cancelName(row)"><button type="button" class="workspace-icon-button" :aria-label="t('common.save')" :disabled="rowBusy(row)" data-test="save-name" @click="saveName(row, true)"><Icon name="check" size="sm" aria-hidden="true" /></button><button type="button" class="workspace-icon-button" :aria-label="t('common.cancel')" :disabled="rowBusy(row)" data-test="cancel-name" @click="cancelName(row)"><Icon name="x" size="sm" aria-hidden="true" /></button></div>
                      <span v-if="savingId === row.id" class="sr-only" role="status">{{ kw.saving }}</span><p v-if="nameError" :id="`${componentId}-name-error`" class="workspace-name-error" role="alert">{{ nameError }}</p>
                    </div>
                    <div v-else class="workspace-name-display"><button type="button" class="workspace-name-button" :data-key-id="row.id" data-test="rename-key" :title="row.name" :aria-label="`${kw.rename}: ${row.name}`" :disabled="rowBusy(row)" @click.stop="beginName(row)"><slot name="cell-name" :row="row" :value="row.name">{{ row.name }}</slot></button><slot name="name-indicator" :row="row" /></div>
                  </template>
                  <template v-else><span class="workspace-cell-label">{{ column.label }}</span><slot :name="`cell-${column.key}`" :row="row" :value="valueFor(row, column.key)">{{ fallbackValue(row, column) }}</slot></template>
                </td>
                <td class="workspace-expand-cell"><button type="button" class="workspace-icon-button" :data-key-id="row.id" data-test="toggle-details" :aria-label="`${expanded.has(row.id) ? kw.hideDetails : kw.showDetails}: ${row.name}`" :aria-expanded="expanded.has(row.id)" :aria-controls="`${componentId}-key-details-${row.id}`" @click.stop="toggleDetails(row.id)"><Icon :name="expanded.has(row.id) ? 'chevronUp' : 'chevronDown'" size="sm" aria-hidden="true" /></button></td>
              </tr>
              <tr v-if="expanded.has(row.id)" :ref="measureRow" data-document-detail :id="`${componentId}-key-details-${row.id}`" class="key-detail-row" :data-key-id="row.id"><td :colspan="mainColumns.length + 1"><dl v-if="detailColumns.length"><div v-for="column in detailColumns" :key="column.key" :data-column-key="column.key"><dt>{{ column.label }}</dt><dd><slot :name="`cell-${column.key}`" :row="row" :value="valueFor(row, column.key)">{{ fallbackValue(row, column) }}</slot></dd></div></dl><slot name="details-extra" :row="row" /></td></tr>
            </template>
            <tr v-if="paddingBottom" aria-hidden="true"><td :colspan="mainColumns.length + 1" :style="{ height: `${paddingBottom}px`, padding: 0, border: 0 }" /></tr>
          </template>
        </tbody>
      </table>
    </div>
    <div v-if="!loading && !data.length" class="workspace-empty"><slot name="empty">{{ t('common.noData') }}</slot></div>
  </div>
</template>

<style scoped>
.key-workspace-table { min-width: 0; font-size: .9375rem; line-height: 1.5; font-variant-numeric: lining-nums tabular-nums; }
.workspace-table-scroll { position: relative; overflow-x: auto; overflow-y: hidden; scrollbar-width: thin; }
table { width: 100%; min-width: 1080px; table-layout: fixed; border-collapse: separate; border-spacing: 0; }
/* 行距画在透明上边框里，虚拟列表量到的高度才准。 */
th, td { padding: 10px 8px; text-align: left; vertical-align: middle; }
th { height: 48px; color: var(--ritel-muted); font-size: .875rem; font-weight: 500; }
td { height: 72px; border-top: 4px solid transparent; background: var(--ritel-surface-2) padding-box; overflow-wrap: anywhere; transition: background-color var(--ritel-duration-fx); }
tr[aria-hidden] td { background: none; }
th:first-child, td:first-child { padding-left: 14px; }
th:last-child, td:last-child { padding-right: 10px; }
.key-main-row > :first-child { border-radius: 22px 0 0 22px; }
.key-main-row > :last-child { border-radius: 0 22px 22px 0; }
.key-main-row { cursor: pointer; }
@media (hover: hover) { .key-main-row:hover td { background-color: var(--ritel-surface-3); } }
.key-main-row.is-selected td { background-color: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.key-main-row.is-expanded > :first-child { border-bottom-left-radius: 8px; }
.key-main-row.is-expanded > :last-child { border-bottom-right-radius: 8px; }
.key-detail-row td { height: auto; padding: 20px 24px 24px 124px; border-radius: 12px 12px 26px 26px; }

button:disabled { cursor: not-allowed; opacity: .5; }
.workspace-id-button { display: inline-flex; min-width: 48px; min-height: 44px; align-items: center; justify-content: center; gap: 8px; padding: 0 8px; border-radius: 22px; color: var(--ritel-muted); white-space: nowrap; }
.workspace-id-button:hover:not(:disabled) { background: var(--ritel-surface-4); }
.workspace-id-button:is([aria-checked='true'], [aria-checked='mixed']) { background: var(--ritel-primary); color: var(--ritel-on-primary); font-weight: 600; }
.workspace-sort-button { display: inline-flex; min-height: 36px; align-items: center; gap: 4px; }
.workspace-name-display { display: flex; min-width: 0; align-items: center; gap: 6px; }
.workspace-name-button { display: block; min-width: 0; max-width: 100%; min-height: 44px; overflow: hidden; font-weight: 600; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
.workspace-name-button:hover:not(:disabled) { text-decoration: underline; text-underline-offset: 4px; }
.workspace-name-editor { min-width: 0; }
.workspace-name-controls { display: flex; align-items: center; gap: 4px; }
.workspace-name-input { width: 100%; min-width: 0; min-height: 44px; padding: 6px 12px; border-radius: 14px; background: var(--ritel-surface-4); color: var(--ritel-fg); }
.workspace-icon-button { display: inline-flex; flex: none; width: 36px; min-height: 44px; align-items: center; justify-content: center; color: var(--ritel-muted); }
.workspace-icon-button:hover:not(:disabled) { color: var(--ritel-fg); }
.workspace-name-error { margin-top: 6px; color: var(--ritel-danger); font-size: .875rem; }
.workspace-cell-label { display: none; }
dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 20px 24px; }
dt { margin-bottom: 4px; color: var(--ritel-muted); font-size: .875rem; }
dd { overflow-wrap: anywhere; }
.workspace-message-row td { height: 160px; border-radius: 26px; text-align: center; color: var(--ritel-muted); }
.workspace-empty { padding: 24px 0; text-align: center; }
.workspace-tools { display: flex; align-items: center; justify-content: flex-end; gap: 12px; margin-bottom: 8px; }
.workspace-tools.is-inline { margin: 0; }
.workspace-tools > .workspace-id-button { display: none; }
.workspace-tools > .workspace-sort-control { width: 12rem; max-width: 100%; }

@media (max-width: 767px) {
  .workspace-tools { flex-wrap: wrap; justify-content: space-between; }
  .workspace-tools > .workspace-id-button { display: inline-flex; }
  .workspace-table-scroll { overflow: visible; }
  table { min-width: 0; }
  table, tbody { display: block; }
  colgroup, thead { display: none; }
  .key-main-row { display: grid; grid-template-columns: max-content minmax(0, 1fr) 40px; padding: 10px 16px 14px; border-top: 6px solid transparent; border-radius: 28px; background: var(--ritel-surface-2) padding-box; }
  .key-main-row.is-selected { background-color: var(--ritel-primary-container); }
  .key-main-row.is-expanded { border-radius: 28px 28px 10px 10px; }
  .key-main-row td { display: flex; width: auto; height: auto; min-width: 0; min-height: 44px; grid-column: 1 / -1; align-items: center; justify-content: space-between; gap: 16px; padding: 2px 4px; border: 0; background: none; }
  .key-main-row .cell-id { grid-area: 1 / 1; }
  .key-main-row .cell-name { grid-area: 1 / 2; padding-left: 8px; }
  .key-main-row .workspace-expand-cell { grid-area: 1 / 3; justify-content: flex-end; }
  .key-main-row .cell-actions > .workspace-cell-label { display: none; }
  .key-main-row .cell-actions { justify-content: flex-end; }
  .workspace-cell-label { display: block; flex: none; color: var(--ritel-muted); }
  .workspace-name-input { flex: 1 0 100%; font-size: 16px; }
  .workspace-name-controls { flex-wrap: wrap; }
  .workspace-name-button { width: 100%; white-space: normal; overflow-wrap: anywhere; }
  .key-detail-row { display: block; }
  .key-detail-row td { display: block; padding: 18px 20px 22px; }
  dl { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .workspace-message-row, .workspace-message-row td { display: block; height: auto; }
  .workspace-message-row td { padding: 40px 20px; }
}
</style>
