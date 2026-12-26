import { computed, onScopeDispose, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useTableSelection } from '@/composables/useTableSelection'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { AdminUser } from '@/types'
import type { useUserColumns } from './useUserColumns'
import { useUserFilters } from './useUserFilters'
import { useUserMetrics } from './useUserMetrics'
import { useUserQuotas } from './useUserQuotas'
import { useUserSort } from './useUserSort'

export function useUserList(table: ReturnType<typeof useUserColumns>) {
  const app = useAppStore()
  const auth = useAuthStore()
  const { t } = useI18n()
  const filters = useUserFilters(table.definitions)
  const sorting = useUserSort(table.columns)
  const quotas = useUserQuotas()
  const pageSize = 50
  const list = useInfiniteList<AdminUser>({
    pageSize, keyOf: row => row.id,
    fetchPage: (page, signal) => adminAPI.users.list(page, pageSize, {
      ...filters.applied, ...sorting.query.value, include_subscriptions: true
    }, { signal }),
    onLoaded(rows, operation) {
      if (operation === 'refresh') {
        quotas.reset()
        select(selection.selectedIds.value)
      }
      metrics.loaded(rows, operation)
    }
  })
  const users = list.items
  const metrics = useUserMetrics(users, table.definitions, () =>
    !table.hiddenColumns.has('live_usage') || !table.hiddenColumns.has('concurrency'))
  const selection = useTableSelection({ rows: users, getId: row => row.id })
  const byId = computed(() => new Map(users.value.map(row => [row.id, row])))
  function select(keys: Array<string | number>) {
    selection.setSelectedIds(keys.filter((id): id is number => typeof id === 'number' && byId.value.has(id)))
  }
  const deletable = computed(() => selection.selectedIds.value.filter(id => {
    const row = byId.value.get(id)
    return row && row.role !== 'admin'
  }))
  const error = computed(() => {
    if (!list.error.value) return ''
    const label = t('admin.users.failedToLoad')
    const detail = extractApiErrorMessage(list.error.value, label)
    return detail === label ? label : `${label} · ${detail}`
  })
  const busy = computed(() => list.loading.value || list.refreshing.value || list.loadingMore.value)
  function reload() {
    selection.clear()
    quotas.reset()
    metrics.reset()
    void list.reset()
  }
  watch([() => filters.applied, sorting.query], reload, { immediate: true })

  const changing = reactive(new Set<number>())
  let disposed = false
  onScopeDispose(() => { disposed = true })
  async function toggleStatus(user: AdminUser) {
    if (changing.has(user.id) || user.role === 'admin' || !auth.isAdmin) return
    changing.add(user.id)
    const next = user.status === 'active' ? 'disabled' : 'active'
    try {
      const updated = await adminAPI.users.toggleStatus(user.id, next)
      if (disposed) return
      app.showSuccess(t(next === 'active' ? 'admin.users.userEnabled' : 'admin.users.userDisabled'))
      // A mutation response lacks subscriptions, live usage and other list fields.
      const row = byId.value.get(user.id)
      if (row) Object.assign(row, { status: updated.status, updated_at: updated.updated_at })
      if (busy.value || filters.applied.status || sorting.query.value.sort_by === 'status') void list.refresh()
    } catch (cause) {
      if (!disposed) app.showError((cause as { response?: { data?: { detail?: string } } })?.response?.data?.detail || t('admin.users.failedToToggle'))
    } finally { changing.delete(user.id) }
  }
  function balanceChanged(user: AdminUser) {
    const row = byId.value.get(user.id)
    if (row) Object.assign(row, { balance: user.balance, updated_at: user.updated_at })
    void list.refresh()
  }
  function deleted(ids: number[]) {
    selection.removeMany(ids)
    const removed = new Set(ids)
    users.value = users.value.filter(row => !removed.has(row.id))
    void list.refresh()
  }
  function limitsChanged(ids: number[]) {
    selection.removeMany(ids)
    void list.refresh()
  }
  function attributesChanged() {
    void filters.attributes.reload()
    void list.refresh()
  }
  return { users, list, error, busy, filters, sorting, metrics, quotas, changing, toggleStatus,
    select, selectedIds: selection.selectedIds, clearSelection: selection.clear, deletable,
    balanceChanged, limitsChanged, deleted, attributesChanged }
}
