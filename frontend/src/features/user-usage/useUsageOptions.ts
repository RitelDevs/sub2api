import { computed, onScopeDispose, reactive, shallowRef, watch, type Ref } from 'vue'
import { keysAPI, usageAPI, userGroupsAPI } from '@/api'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useUsageSections } from '@/composables/useUsageSections'
import type { ApiKey, Group, ModelStat } from '@/types'
import { modelScope, usageParams, type UsageQuery } from './usageQuery'

export type UsageOptions = ReturnType<typeof useUsageOptions>['fields']

export function useUsageOptions(
  query: Readonly<Ref<UsageQuery>>,
  pending: Readonly<Ref<boolean>>,
  session: Readonly<Ref<string>>,
) {
  const keys = useInfiniteList<{ value: number; label: string }>({
    pageSize: 100,
    keyOf: option => option.value,
    async fetchPage(page, signal) {
      const data = await keysAPI.list(page, 100, undefined, { signal })
      return { ...data, items: data.items.map(key => ({ value: key.id, label: key.name })) }
    },
  })
  const keysLoading = computed(() => keys.loading.value || keys.loadingMore.value)
  let keyMenuOpen = false
  function openKeys() {
    if (pending.value) return
    keyMenuOpen = true
    void keys.loadMore()
  }
  function closeKeys() {
    keyMenuOpen = false
    keys.cancel()
  }
  // Publish each page as it arrives. Resume a failed or cancelled append at that page.
  watch(keys.page, () => { if (keyMenuOpen) void keys.loadMore() })

  const summary = shallowRef<Pick<ApiKey, 'id' | 'name'>>()
  const keyLabel = computed(() => {
    const id = query.value.filters.api_key_id
    if (!id) return ''
    return keys.items.value.find(key => key.value === id)?.label || (summary.value?.id === id ? summary.value.name : `#${id}`)
  })
  // Deep links only need one name. An open directory supplies its own labels.
  const missingKey = computed(() => {
    const id = query.value.filters.api_key_id
    if (!id || pending.value || query.value.task === 'api' || keysLoading.value || !keys.hasMore.value) return undefined
    const known = summary.value?.id === id || keys.items.value.some(option => option.value === id)
    return known ? undefined : id
  })
  watch([missingKey, session], async ([id], _, onCleanup) => {
    if (!id) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    try {
      const key = await keysAPI.getById(id, { signal: controller.signal })
      if (!controller.signal.aborted) summary.value = { id: key.id, name: key.name }
    } catch { /* Keep the ID visible for a deleted key. */ }
  }, { immediate: true })

  const groups = shallowRef<Group[]>()
  const groupRequest = shallowRef<AbortController>()
  const groupFailed = shallowRef(false)
  function cancelGroups() {
    groupRequest.value?.abort()
    groupRequest.value = undefined
  }
  onScopeDispose(cancelGroups)
  async function loadGroups() {
    if (pending.value || groups.value || groupRequest.value) return
    const controller = new AbortController()
    groupRequest.value = controller
    groupFailed.value = false
    try {
      const data = await userGroupsAPI.getAvailable(controller.signal)
      if (!controller.signal.aborted) groups.value = data
    } catch {
      if (!controller.signal.aborted) groupFailed.value = true
    } finally {
      if (groupRequest.value === controller) groupRequest.value = undefined
    }
  }

  // Records only need names. Keep this request separate from the analysis ranking,
  // so closing the menu can never interrupt a visible chart.
  const { analyticsRequests, analyticsErrors, loadSection, cancelSections, cancelSection } = useUsageSections<'models'>()
  const modelNames = shallowRef<string[]>()
  function rememberModels(rows: ModelStat[]) {
    modelNames.value = rows.map(row => row.model)
  }
  function invalidateModels() {
    cancelSections()
    modelNames.value = undefined
  }
  watch(() => modelScope(query.value), invalidateModels, { flush: 'sync' })
  function openModels() {
    if (pending.value || query.value.task !== 'usage' || modelNames.value || analyticsRequests.size) return
    void loadSection('models', signal => usageAPI.getDashboardModels({
      ...usageParams(query.value), model: undefined, model_source: 'requested',
    }, { signal }), response => {
      if (!Array.isArray(response.models) || !response.models.every(row => typeof row?.model === 'string')) {
        throw new Error('Incomplete model choices')
      }
      rememberModels(response.models)
    })
  }

  function sync() {
    const { task, filters } = query.value
    if (task === 'api' || task === 'errors') cancelGroups()
    else if (filters.group_id) void loadGroups()
    cancelSections()
  }
  watch(() => query.value.task, closeKeys, { flush: 'sync' })

  // Retain the disclosure across records, errors and the API guide.
  const expanded = shallowRef(false)
  const advancedCount = computed(() => {
    const { request_type, native_compaction_v2, billing_type, billing_mode } = query.value.filters
    return [request_type, native_compaction_v2, billing_type, billing_mode].filter(value => value != null).length
  })
  watch(advancedCount, count => { if (count) expanded.value = true }, { immediate: true })
  function toggleAdvanced(open: boolean) { expanded.value = open }

  const failures = computed(() => {
    const failed = []
    if (keys.error.value) failed.push({ field: 'key', message: 'keys.failedToLoad', retry: keys.retry } as const)
    if (query.value.task !== 'errors' && groupFailed.value) {
      failed.push({ field: 'group', message: 'admin.groups.failedToLoad', retry: loadGroups } as const)
    }
    if (query.value.task === 'usage' && analyticsErrors.has('models')) {
      failed.push({ field: 'model', message: 'usage.modelOptionsUnavailable', retry: openModels } as const)
    }
    return failed
  })
  function retry() {
    for (const failure of failures.value) void failure.retry()
  }
  function clear() {
    closeKeys()
    keys.clear()
    summary.value = undefined
    cancelGroups()
    groups.value = undefined
    groupFailed.value = false
    invalidateModels()
  }
  return {
    fields: reactive({
      keys: keys.items, keyLabel, keysLoading, openKeys, closeKeys,
      groups, groupsLoading: computed(() => !!groupRequest.value), loadGroups,
      modelNames, modelsLoading: computed(() => analyticsRequests.has('models')),
      openModels, closeModels: () => cancelSection('models'),
      failures, retry, expanded, advancedCount, toggleAdvanced,
    }),
    sync, clear, invalidateModels, rememberModels, retry,
  }
}
