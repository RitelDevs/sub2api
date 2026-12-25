import { computed, onMounted, reactive, ref, shallowRef, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { SubscriptionBulkActionResult } from '@/api/admin/subscriptions'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useTableColumns } from '@/composables/useTableColumns'
import { useTableSelection } from '@/composables/useTableSelection'
import { useAppStore } from '@/stores/app'
import type { Group, UserSubscription } from '@/types'
import { MAX_TARGETS, type SubscriptionUser } from './subscriptions'

export const requiredColumns = ['id', 'user', 'actions']

export function useSubscriptionColumns() {
  const { t } = useI18n()
  return useTableColumns('table-columns:subscriptions:v1', () => [
    { key: 'user', label: t('admin.subscriptions.columns.user'), sortable: false, minWidth: 210, weight: 1.6 },
    { key: 'status', label: t('admin.subscriptions.columns.status'), sortable: true },
    { key: 'usage', label: t('admin.subscriptions.columns.usage'), sortable: false, minWidth: 296, weight: 2.4 },
    { key: 'expires_at', label: t('admin.subscriptions.columns.expires'), sortable: true, width: 172 },
    { key: 'group', label: t('admin.subscriptions.columns.group'), sortable: false, width: 164 },
    { key: 'actions', label: t('admin.subscriptions.columns.actions'), sortable: false, width: 148 }
  ], { required: requiredColumns, primary: ['user', 'usage', 'expires_at', 'group'] })
}

const pageSize = 50

export function useSubscriptionList(contextUserId: Ref<number | undefined>) {
  const { t } = useI18n()
  const app = useAppStore()
  const filters = reactive({ status: 'active' as UserSubscription['status'] | '', group_id: '', platform: '' })
  const user = shallowRef<SubscriptionUser | null>(null)
  const groups = shallowRef<Group[]>([])
  const groupsFailed = ref(false)
  let sortBy = 'created_at'
  let sortOrder: 'asc' | 'desc' = 'desc'

  const list = useInfiniteList<UserSubscription>({
    pageSize,
    keyOf: row => row.id,
    async fetchPage(page, signal) {
      try {
        return await adminAPI.subscriptions.list(page, pageSize, {
          status: filters.status || undefined,
          group_id: filters.group_id ? Number(filters.group_id) : undefined,
          platform: filters.platform || undefined,
          user_id: user.value?.id,
          sort_by: sortBy,
          sort_order: sortOrder
        }, { signal })
      } catch (error) {
        if (!signal.aborted) app.showError(t('admin.subscriptions.failedToLoad'))
        throw error
      }
    }
  })
  const selection = useTableSelection({ rows: list.items, getId: row => row.id })
  const selectedRows = computed(() => list.items.value.filter(row => selection.isSelected(row.id)))

  function select(keys: Array<string | number>) {
    const loaded = new Set(list.items.value.map(row => row.id))
    const ids = new Set<number>()
    for (const key of keys) {
      if (typeof key === 'number' && loaded.has(key)) ids.add(key)
      if (ids.size === MAX_TARGETS) break
    }
    selection.setSelectedIds([...ids])
  }

  function completeBulk(result: SubscriptionBulkActionResult) {
    selection.removeMany(result.results.filter(item => item.success).map(item => item.subscription_id))
    return list.refresh()
  }

  function reload() {
    selection.clear()
    return list.reset()
  }

  function sort(key: string, order: 'asc' | 'desc') {
    sortBy = key
    sortOrder = order
    return reload()
  }

  function filterUser(next: SubscriptionUser | null) {
    user.value = next
    return reload()
  }

  // Query the exact ID immediately. A slow label lookup must never replace a newer filter.
  watch(contextUserId, async id => {
    const target = id ? { id, email: '' } : null
    if (id) filters.status = ''
    void filterUser(target)
    if (!id) return
    try {
      const { email } = await adminAPI.users.getById(id, true)
      if (user.value === target) user.value = { id, email }
    } catch { /* Keep #id available for deleted users. */ }
  }, { immediate: true })

  async function loadGroups() {
    groupsFailed.value = false
    try {
      groups.value = await adminAPI.groups.getAll()
    } catch {
      groupsFailed.value = true
    }
  }
  onMounted(loadGroups)

  return {
    list: reactive(list), filters, user, filterUser, sort, reload, groups, groupsFailed, loadGroups,
    selectedIds: selection.selectedIds, selectedRows, select, clearSelection: selection.clear, completeBulk
  }
}
