import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type DataTable from '@/components/common/DataTable.vue'
import { useSwipeSelect } from '@/composables/useSwipeSelect'
import { useTableSelection } from '@/composables/useTableSelection'
import { useAppStore } from '@/stores/app'
import type { AccountListItem } from '@/types'
import { fetchAllAccountIds } from '@/utils/accountSelection'
import { isDirectVideoOAuth } from '@/utils/codexVideoRead'
import type { AccountQueryFilters } from './accountQuery'

function identity(row: AccountListItem) {
  return { platform: row.platform, type: row.type, direct: isDirectVideoOAuth(row) }
}
type Identity = ReturnType<typeof identity>
function freezeTarget(accountIds: number[], identities: Map<number, Identity>, filteredPreview: boolean) {
  const known = accountIds.flatMap(id => identities.get(id) ?? [])
  return {
    target: {
      mode: 'selected' as const, accountIds,
      selectedPlatforms: [...new Set(known.map(row => row.platform))],
      selectedTypes: [...new Set(known.map(row => row.type))]
    },
    filteredPreview,
    directVideoEligible: known.length === accountIds.length && known.every(row => row.direct)
  }
}

export type BulkEdit = ReturnType<typeof freezeTarget>

export function useAccountSelection(
  rows: Ref<AccountListItem[]>, query: () => AccountQueryFilters,
  edit: Ref<BulkEdit | undefined> = shallowRef<BulkEdit>()
) {
  const app = useAppStore()
  const { t } = useI18n()
  const accountTableRef = ref<HTMLElement | null>(null)
  const dataTableRef = ref<InstanceType<typeof DataTable> | null>(null)
  const table = useTableSelection({ rows, getId: row => row.id })
  const { selectedIds, selectedSet } = table
  useSwipeSelect(accountTableRef, table, {
    getVirtualizer: () => dataTableRef.value?.virtualizer ?? null,
    getScrollElement: () => dataTableRef.value?.selectionScrollElement ?? null,
    getContentOffset: () => dataTableRef.value?.selectionContentOffset ?? 0,
    getSortedData: () => dataTableRef.value?.sortedData ?? rows.value,
    getRowId: row => row.id
  })

  const all = shallowRef<Map<number, Identity>>()
  const pending = ref<'select' | 'edit' | null>(null)
  let revision = 0
  const allSelected = computed(() => !!all.value?.size && all.value.size === selectedSet.value.size &&
    selectedIds.value.every(id => all.value!.has(id)))

  function cancel() {
    revision++
    pending.value = null
  }
  function clear() {
    cancel()
    all.value = undefined
    table.clear()
  }
  // An explicit checkbox or swipe takes precedence over a slow select-all.
  watch(selectedSet, () => { if (pending.value === 'select') cancel() }, { flush: 'sync' })
  onScopeDispose(cancel)

  function editSelected() {
    cancel()
    if (!selectedIds.value.length) return
    const identities = new Map(all.value)
    for (const row of rows.value) if (table.isSelected(row.id)) identities.set(row.id, identity(row))
    edit.value = freezeTarget([...selectedIds.value], identities, false)
  }
  async function readAll(mode: 'select' | 'edit') {
    if (pending.value) return
    const current = ++revision
    pending.value = mode
    try {
      const identities = new Map<number, Identity>()
      const ids = await fetchAllAccountIds(async (page, size, filters) => {
        if (revision !== current) throw new Error('Selection changed')
        const result = await adminAPI.accounts.list(page, size, filters)
        for (const row of result.items) identities.set(row.id, identity(row))
        return result
      }, query())
      if (current !== revision) return
      if (mode === 'select') {
        pending.value = null
        all.value = identities
        table.setSelectedIds(ids)
      } else if (selectedIds.value.length) editSelected()
      else if (ids.length) edit.value = freezeTarget(ids, identities, true)
      else app.showError(t('admin.accounts.bulkEdit.noSelection'))
    } catch {
      if (current === revision) app.showError(t('admin.accounts.bulkActions.selectAllFailed'))
    } finally {
      if (current === revision) pending.value = null
    }
  }
  function openBulkEditFiltered() {
    if (selectedIds.value.length) return editSelected()
    return readAll('edit')
  }
  return {
    accountTableRef, dataTableRef, selectedIds, allSelected, pending, edit, clear, cancel,
    selectPage: table.selectVisible, setSelectedIds: table.setSelectedIds, remove: table.removeMany,
    selectAll: () => readAll('select'), editSelected, openBulkEditFiltered
  }
}
