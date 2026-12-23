import { computed, onMounted, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type { AdminGroup, GroupPlatform } from '@/types'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useTableColumns } from '@/composables/useTableColumns'
import type { Column } from '@/components/common/types'

export function useGroupColumns(simple: () => boolean) {
  const { t } = useI18n()
  const column = (key: string, name = key, sortable = true): Column => ({ key, label: t(`admin.groups.columns.${name}`), sortable })
  const all = computed(() => [
    column('name'), column('status'), column('platform'), column('account_count', 'accounts'),
    ...simple() ? [] : [
      column('capacity', 'capacity', false), column('usage', 'usage', false), column('billing_type', 'billingType'),
      column('rate_multiplier', 'rateMultiplier'), column('is_exclusive', 'type'),
    ],
    column('id'), column('actions', 'actions', false),
  ])
  return useTableColumns('table-columns:groups:v1', all, {
    primary: ['name', 'status', 'platform', 'account_count', 'rate_multiplier', 'actions'],
    required: ['name', 'actions'],
  })
}

const defaults = () => ({
  search: '', platform: '' as GroupPlatform | '', status: '' as AdminGroup['status'] | '', exclusive: '',
})
export function useGroupList(simple: () => boolean) {
  const app = useAppStore()
  const { t } = useI18n()
  const filters = reactive(defaults())
  const hasFilters = computed(() => Object.values(filters).some(value => value.trim()))
  let sortBy = 'sort_order'
  let sortOrder: 'asc' | 'desc' = 'asc'
  let timer: ReturnType<typeof setTimeout>
  let toast: string | undefined
  const list = useInfiniteList<AdminGroup>({
    pageSize: 50, keyOf: row => row.id,
    async fetchPage(page, signal) {
      if (toast) { app.hideToast(toast); toast = undefined }
      try {
        return await adminAPI.groups.list(page, 50, {
          platform: filters.platform || undefined, status: filters.status || undefined,
          is_exclusive: !simple() && filters.exclusive ? filters.exclusive === 'true' : undefined,
          search: filters.search.trim() || undefined, sort_by: sortBy, sort_order: sortOrder,
        }, { signal })
      } catch (error) {
        if (!signal.aborted) toast = app.showError(t('admin.groups.failedToLoad'))
        throw error
      }
    },
  })
  function reload() {
    clearTimeout(timer)
    return list.reset()
  }
  function search() {
    clearTimeout(timer)
    timer = setTimeout(reload, 300)
  }
  function sort(key: string, order: 'asc' | 'desc') {
    sortBy = key
    sortOrder = order
    return reload()
  }
  function clear() {
    Object.assign(filters, defaults())
    return reload()
  }
  onMounted(reload)
  onScopeDispose(() => clearTimeout(timer))
  return { filters, hasFilters, list, search, sort, clear, reload }
}

export type GroupUsage = Awaited<ReturnType<typeof adminAPI.groups.getUsageSummary>>[number]
type Capacity = Awaited<ReturnType<typeof adminAPI.groups.getCapacitySummary>>[number]

// Both main and expanded rows consume these summaries. Changing column order needs no refetch.
export function useGroupSummaries(rows: () => AdminGroup[], simple: () => boolean) {
  const usage = shallowRef(new Map<number, GroupUsage>())
  const capacity = shallowRef(new Map<number, Capacity>())
  const loading = ref(false)
  const failed = ref(false)
  const revision = ref(0)
  watch([rows, simple, revision], ([groups, skip], _, cleanup) => {
    let current = true
    cleanup(() => { current = false })
    if (!groups.length || skip) return
    loading.value = true
    failed.value = false
    const fail = () => { if (current) failed.value = true }
    void adminAPI.groups.getUsageSummary().then(items => {
      if (current) usage.value = new Map(items.map(row => [row.group_id, row]))
    }).catch(fail).finally(() => { if (current) loading.value = false })
    void adminAPI.groups.getCapacitySummary().then(items => {
      if (current) capacity.value = new Map(items.map(row => [row.group_id, row]))
    }).catch(fail)
  })
  return { usage, capacity, loading, failed, retry: () => { revision.value++ } }
}
