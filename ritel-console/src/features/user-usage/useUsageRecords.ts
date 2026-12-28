import { computed, onScopeDispose, reactive, shallowRef, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { usageAPI } from '@/api'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import type { UsageLog, UserErrorRequest } from '@/types'
import { publicUsage, publicFailure } from './usageLabels'
import { errorParams, recordPageSize, recordParams, type UsageQuery } from './usageQuery'

// Tables can append or retry. Only the query owner can replace a whole window.
function tableState<T>(list: ReturnType<typeof useInfiniteList<T>>) {
  const { items, loading, loadingMore, refreshing, error, hasMore, loadMore, retry } = list
  return { items, loading, loadingMore, refreshing, error, hasMore, loadMore, retry }
}

export function useUsageRecords(query: Readonly<Ref<UsageQuery>>) {
  const app = useAppStore()
  const auth = useAuthStore()
  const { t } = useI18n()
  let detailKey: number | undefined
  function matchesOwner(row: UsageLog, key?: number) {
    return row.user_id != null && row.user_id === auth.user?.id && (key == null || row.api_key_id === key)
  }
  const logs = useInfiniteList<UsageLog>({
    pageSize: recordPageSize, keyOf: row => row.id,
    async fetchPage(page, signal) {
      const result = await usageAPI.query(recordParams(query.value, page, recordPageSize), { signal })
      // Never mix another owner or key into the table. Legacy name-only rows have no IDs.
      const key = query.value.filters.api_key_id
      for (const row of result.items) {
        const expected = row.id === query.value.usageId ? detailKey ?? key : key
        if (row.user_id == null && row.api_key_id == null && row.id !== query.value.usageId) continue
        if (!matchesOwner(row, expected)) throw new Error('Usage scope changed')
      }
      return { ...result, items: result.items.map(publicUsage) }
    },
  })
  const errors = useInfiniteList<UserErrorRequest>({
    pageSize: recordPageSize, keyOf: row => row.id,
    async fetchPage(page, signal) {
      const result = await usageAPI.listMyErrorRequests(errorParams(query.value, page), { signal })
      return { ...result, items: result.items.map(publicFailure) }
    },
  })
  const current = computed(() => query.value.task === 'errors' ? errors : logs)
  const selected = shallowRef<UsageLog>()
  const rows = computed(() => {
    const detail = selected.value
    return detail && !logs.items.value.some(row => row.id === detail.id) ? [detail, ...logs.items.value] : logs.items.value
  })
  // Empty lists already announce their own load failure and retry action.
  watch(logs.error, error => { if (error && rows.value.length) app.showError(t('usage.failedToLoad')) })
  watch(errors.error, error => { if (error && errors.items.value.length) app.showError(t('usage.errors.failedToLoad')) })

  const detailFailed = shallowRef(false)
  let detailRequest: AbortController | undefined
  function clearDetail() {
    detailRequest?.abort()
    detailRequest = undefined
    detailKey = undefined
    selected.value = undefined
    detailFailed.value = false
  }
  onScopeDispose(clearDetail)

  // The requested ID lives in the query even before a row has arrived. History
  // changes that only open or close a receipt never invalidate loaded pages.
  async function showDetail(id?: number, key = query.value.filters.api_key_id) {
    clearDetail()
    if (!id) return
    // An unfiltered visit still belongs to the key of the checked receipt, including on retry.
    detailKey = key
    const loaded = logs.items.value.find(row => row.id === id && matchesOwner(row, key))
    if (loaded) {
      selected.value = loaded
      return
    }
    const controller = new AbortController()
    detailRequest = controller
    try {
      const result = await usageAPI.getById(id, { signal: controller.signal })
      if (controller.signal.aborted) return
      if (result?.id === id && matchesOwner(result, key)) selected.value = publicUsage(result)
      else detailFailed.value = true
    } catch {
      if (!controller.signal.aborted) detailFailed.value = true
    } finally {
      if (detailRequest === controller) detailRequest = undefined
    }
  }

  function clear() {
    clearDetail()
    logs.clear()
    errors.clear()
  }

  return {
    logs: reactive({
      ...tableState(logs), items: rows, selectedId: computed(() => selected.value?.id),
      detailFailed, retryDetail: () => showDetail(query.value.usageId, detailKey),
    }),
    errors: reactive(tableState(errors)),
    total: computed(() => current.value.total.value),
    pending: computed(() => current.value.loading.value || current.value.refreshing.value),
    load: (mode: 'reset' | 'refresh') => current.value[mode](),
    retry: () => { if (current.value.error.value) void current.value.retry() },
    showDetail, clear,
  }
}
