import { computed, onMounted, onScopeDispose, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type { AdminGroup, GroupPlatform } from '@/types'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useListSearch } from '@/composables/useListSearch'
import { useTableColumns } from '@/composables/useTableColumns'
import type { Column } from '@/components/common/types'
import { formatAdaptiveMoney } from '@/utils/consoleDisplay'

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
  let timer: ReturnType<typeof setTimeout>
  const { search, appliedSearch, applySearch, onSearch } = useListSearch(() => {
    clearTimeout(timer)
    void list.reset()
  })
  const filters = reactive({ ...defaults(), search })
  const hasFilters = computed(() => Object.values(filters).some(value => value.trim()))
  let sortBy = 'sort_order'
  let sortOrder: 'asc' | 'desc' = 'asc'
  let toast: string | undefined
  const list = useInfiniteList<AdminGroup>({
    pageSize: 50, keyOf: row => row.id,
    async fetchPage(page, signal) {
      if (toast) { app.hideToast(toast); toast = undefined }
      try {
        return await adminAPI.groups.list(page, 50, {
          platform: filters.platform || undefined, status: filters.status || undefined,
          is_exclusive: !simple() && filters.exclusive ? filters.exclusive === 'true' : undefined,
          search: appliedSearch.value || undefined, sort_by: sortBy, sort_order: sortOrder,
        }, { signal })
      } catch (error) {
        if (!signal.aborted) toast = app.showError(t('admin.groups.failedToLoad'))
        throw error
      }
    },
  })
  function scheduleSearch() {
    clearTimeout(timer)
    timer = setTimeout(onSearch, 300, filters.search)
  }
  function sort(key: string, order: 'asc' | 'desc') {
    sortBy = key
    sortOrder = order
    return list.reset()
  }
  function clear() {
    Object.assign(filters, defaults())
    applySearch()
  }
  onMounted(list.reset)
  onScopeDispose(() => clearTimeout(timer))
  return { filters, hasFilters, list, scheduleSearch, applySearch, sort, clear, reload: list.reset }
}

export type GroupUsage = Awaited<ReturnType<typeof adminAPI.groups.getUsageSummary>>[number]
export const usageRows = [['today_cost', 'usageToday'], ['yesterday_cost', 'usageYesterday'], ['total_cost', 'usageTotal']] as const

export function formatGroupCost(cost?: number) {
  if (cost == null || !Number.isFinite(cost)) return null
  return formatAdaptiveMoney(cost, 'USD', 2, Math.abs(cost) < 0.01 ? 10 : 2)
}

function byGroup<T extends { group_id: number }>(items: T[]) {
  return new Map(items.filter(item => Number.isSafeInteger(item?.group_id)).map(item => [item.group_id, item]))
}

// Both main and expanded rows consume these summaries. Changing column order needs no refetch.
export function useGroupSummaries(rows: () => AdminGroup[], simple: () => boolean) {
  const usage = useDashboardRequest(async () => byGroup(await adminAPI.groups.getUsageSummary()))
  const capacity = useDashboardRequest(async () => byGroup(await adminAPI.groups.getCapacitySummary()))
  watch([rows, simple], ([groups, skip]) => {
    if (!groups.length || skip) {
      usage.reset()
      capacity.reset()
      return
    }
    void usage.load(true)
    void capacity.load(true)
  })
  const usageIssue = computed(() => {
    if (usage.error.value) return 'usageFailed'
    const totals = usage.data.value
    // Usage includes every group, even at zero cost. Capacity only covers active groups.
    const incomplete = totals && rows().some(({ id }) => {
      const row = totals.get(id)
      return !row || usageRows.some(([field]) => !Number.isFinite(row[field]))
    })
    return incomplete ? 'usageIncomplete' : null
  })
  function retry() {
    if (usageIssue.value) void usage.load(true)
    if (capacity.error.value) void capacity.load(true)
  }
  return {
    usage: usage.data, usageLoading: usage.loading, usageIssue,
    capacity: capacity.data, capacityFailed: capacity.error, retry
  }
}
