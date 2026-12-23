import { ref, computed, watch, onMounted, onScopeDispose } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { keysAPI, usageAPI } from '@/api'
import type { BatchApiKeyUsageStats } from '@/api/usage'
import { useAppStore } from '@/stores/app'
import { useConsoleResume } from '@/composables/useConsoleResume'
import { useTableSelection } from '@/composables/useTableSelection'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { formatDateLocalInput, getBrowserTimeZone } from '@/utils/format'
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'
import { getDatePresetRange } from '@/utils/dateRange'
import { usageCharge } from '@/components/user/dashboard/overviewRequests'
import type { ApiKey } from '@/types'
import { isPersonalKey } from './keyAccess'
import { useKeyLookup } from './useKeyLookup'

export function useKeyDirectory() {
  const { t } = useI18n()
  const appStore = useAppStore()
  let disposed = false
  const sortState = ref({
    sort_by: 'usage',
    sort_order: 'desc' as 'asc' | 'desc'
  })

  // Filter state
  const filterSearch = ref('')
  const appliedSearch = ref('')
  const filterStatus = ref('')
  const filterGroupId = ref<string | number>('')

  const now = ref(new Date())
  let resetTimer: ReturnType<typeof setInterval> | null = null
  const usageStats = ref<Record<string, BatchApiKeyUsageStats>>({})
  const pendingUsage = ref(new Map<number, symbol>())
  const failedUsage = ref(new Set<number>())
  let usageController = new AbortController()
  const defaultUsageRange = getDatePresetRange('30days', now.value)!
  let usageDay = defaultUsageRange.end
  let usageTimezone = getBrowserTimeZone()
  const usageEndDate = ref(defaultUsageRange.end)
  const usageStartDate = ref(defaultUsageRange.start)
  const usagePreset = ref<string | null>('30days')
  const formatUsageCost = (keyID: number, field: 'today_actual_cost' | 'total_actual_cost', digits = 4) => {
    const value = usageStats.value[keyID]?.[field]
    if (value == null || !Number.isFinite(value)) return '—'
    // Use receipt precision only when the normal display would round a charge to zero.
    if (value > 0 && value < 0.5 / 10 ** digits) return usageCharge(value)
    return '$' + formatDisplayAmount(value, digits)
  }
  const onUsageDateRangeChange = (range: { startDate: string; endDate: string; preset: string | null }) => {
    if (!range.startDate || !range.endDate || range.startDate > range.endDate) {
      appStore.showError(t('keys.invalidUsageDateRange'))
      return
    }
    usageStartDate.value = range.startDate
    usageEndDate.value = range.endDate
    usagePreset.value = range.preset
    void resetApiKeys()
  }

  const isAbortError = (error: unknown) => {
    if (!error || typeof error !== 'object') return false
    const { name, code } = error as { name?: string; code?: string }
    return name === 'AbortError' || code === 'ERR_CANCELED'
  }

  const keyPageSize = 50
  const usageBatchSize = 100 // Maximum IDs accepted by dashboard/api-keys-usage.
  const usageRange = () => ({ start_date: usageStartDate.value, end_date: usageEndDate.value, timezone: usageTimezone })

  async function loadKeyUsage(keyIds: number[], range: ReturnType<typeof usageRange>) {
    const { signal } = usageController
    const batch = Symbol()
    const isCurrent = (id: number) => !signal.aborted && pendingUsage.value.get(id) === batch
    for (const id of keyIds) {
      pendingUsage.value.set(id, batch)
      failedUsage.value.delete(id)
      delete usageStats.value[id]
    }
    try {
      const { stats } = await usageAPI.getDashboardApiKeysUsage(keyIds, { signal, ...range })
      for (const id of keyIds) {
        if (!isCurrent(id)) continue
        const row = stats?.[id]
        if (row) usageStats.value[id] = row
        if (!Number.isFinite(row?.today_actual_cost) || !Number.isFinite(row?.total_actual_cost)) {
          failedUsage.value.add(id)
        }
      }
    } catch (error) {
      if (isAbortError(error)) return
      const failed = keyIds.filter(isCurrent)
      if (!failed.length) return
      for (const id of failed) failedUsage.value.add(id)
      console.error('Failed to load usage stats:', error)
      appStore.showError(t('keys.failedToLoadUsage'))
    } finally {
      for (const id of keyIds) if (isCurrent(id)) pendingUsage.value.delete(id)
    }
  }

  function loadUsageBatches(ids: number[]) {
    const range = usageRange()
    for (let offset = 0; offset < ids.length; offset += usageBatchSize) {
      void loadKeyUsage(ids.slice(offset, offset + usageBatchSize), range)
    }
  }
  const retryUsage = () => loadUsageBatches(Array.from(failedUsage.value))

  const {
    items: apiKeys, loading, loadingMore, refreshing, error: listError, hasMore: hasMoreKeys,
    reset: resetKeys, refresh: refreshKeys, loadMore: appendKeys, retry: retryKeyPage,
  } = useInfiniteList<ApiKey>({
    pageSize: keyPageSize,
    keyOf: key => key.id,
    fetchPage: (page, listSignal) => {
      if (page === 1) {
        usageController.abort()
        usageController = new AbortController()
        pendingUsage.value.clear()
        failedUsage.value.clear()
      }
      return keysAPI.list(page, keyPageSize, {
        search: appliedSearch.value || undefined,
        status: filterStatus.value || undefined,
        group_id: filterGroupId.value === '' ? undefined : filterGroupId.value,
        sort_by: sortState.value.sort_by,
        sort_order: sortState.value.sort_order,
        ...(sortState.value.sort_by === 'usage' ? usageRange() : {}),
      }, { signal: listSignal })
    },
    onLoaded(keys, operation) {
      // A failed multi-page refresh keeps the previous rows and their amounts together.
      if (operation === 'refresh') usageStats.value = {}
      const linked = operation === 'refresh' ? linkedOutsideList() : null
      loadUsageBatches([...keys.map(key => key.id), ...(linked === null ? [] : [linked])])
    },
  })

  const personalKeys = computed(() => apiKeys.value.filter(isPersonalKey))
  const { selectedIds, isSelected, setSelectedIds, toggle, clear: clearSelection, removeMany } = useTableSelection({
    rows: personalKeys, getId: key => key.id,
  })
  const selectedApiKeys = computed(() => personalKeys.value.filter(key => isSelected(key.id)))
  const canBulkEdit = computed(() => selectedApiKeys.value.length > 0 && !loading.value && filterSearch.value === appliedSearch.value)
  function handleSelectionChange(ids: Array<string | number>) {
    const visible = new Set(personalKeys.value.map(key => key.id))
    setSelectedIds(ids.map(Number).filter(id => visible.has(id)))
  }
  function toggleWorkbenchSelection(id: number) {
    if (personalKeys.value.some(key => key.id === id)) toggle(id)
  }
  function handleBulkUpdated(succeededIds: number[]) {
    removeMany(succeededIds)
    void loadApiKeys()
  }

  async function updateKeyList(load: () => Promise<void>) {
    // A draft typed during the debounce belongs to a new window, never to page N of the old one.
    if (filterSearch.value !== appliedSearch.value) {
      appliedSearch.value = filterSearch.value
      load = resetKeys
    }
    if (load === resetKeys) {
      clearSelection()
      inspect(null)
      pendingUsage.value.clear()
      usageStats.value = {}
    }
    const previousLink = linkedKey.value
    await load()
    if (disposed || loading.value || loadingMore.value || refreshing.value) return
    if (selectedIds.value.length) handleSelectionChange(selectedIds.value)
    if (load === refreshKeys && previousLink && previousLink === linkedKey.value) void refreshLinkedKey()
  }
  const loadApiKeys = () => updateKeyList(refreshKeys)

  function refreshUsageCalendar() {
    if (document.hidden) return
    now.value = new Date()
    const today = formatDateLocalInput(now.value)
    const timezone = getBrowserTimeZone()
    if (today === usageDay && timezone === usageTimezone) return
    usageDay = today
    usageTimezone = timezone
    const preset = usagePreset.value && getDatePresetRange(usagePreset.value, now.value)
    if (preset) {
      usageStartDate.value = preset.start
      usageEndDate.value = preset.end
    }
    // Even a fixed historical range includes a separate spending-today field.
    usageStats.value = {}
    void loadApiKeys()
    return true
  }

  useConsoleResume(reason => {
    if (!refreshUsageCalendar()) {
      if (reason === 'stale') void loadApiKeys()
      if (reason === 'online') {
        if (listError.value) void retryKeys()
        if (failedUsage.value.size) retryUsage()
      }
    }
  })

  const resetApiKeys = () => updateKeyList(resetKeys)
  const loadMoreKeys = () => updateKeyList(appendKeys)
  const retryKeys = () => updateKeyList(retryKeyPage)
  watch(listError, error => { if (error) appStore.showError(t('keys.failedToLoad')) })

  const hasWorkbenchFilters = computed(() => Boolean(filterSearch.value || filterStatus.value || filterGroupId.value !== ''))

  /** 地址里的 ?key=<id>：直接打开这把密钥，它不一定在已加载的页里。 */
  const inspectedId = ref<number | null>(null)
  const linkedKey = ref<ApiKey | null>(null)
  const findKey = (id: number) => apiKeys.value.find(item => item.id === id) ?? (linkedKey.value?.id === id ? linkedKey.value : undefined)
  const linkedOutsideList = () => linkedKey.value && !apiKeys.value.some(key => key.id === linkedKey.value!.id) ? linkedKey.value.id : null

  const { resolve, cancel: cancelInspection } = useKeyLookup()
  function inspect(id: number | null) {
    cancelInspection()
    if (id !== linkedKey.value?.id) linkedKey.value = null
    inspectedId.value = id
  }

  async function inspectLinkedKey(id: number) {
    inspect(null)
    try {
      const key = await resolve(id)
      if (!key) return
      linkedKey.value = key
      inspectedId.value = id
      if (linkedOutsideList() !== null && !loading.value) loadUsageBatches([id])
    } catch {
      appStore.showError(t('keys.failedToLoad'))
    }
  }

  async function refreshLinkedKey() {
    const id = linkedOutsideList()
    if (id === null) return
    try {
      const updated = await resolve(id)
      if (updated) linkedKey.value = updated
    } catch {
      inspect(null)
    }
  }

  function replaceKey(key: ApiKey) {
    apiKeys.value = apiKeys.value.map(row => row.id === key.id ? key : row)
    if (linkedKey.value?.id === key.id) linkedKey.value = key
    if (selectedIds.value.length) handleSelectionChange(selectedIds.value)
  }

  function removeKey(id: number) {
    apiKeys.value = apiKeys.value.filter(key => key.id !== id)
    if (selectedIds.value.length) handleSelectionChange(selectedIds.value)
    delete usageStats.value[id]
    pendingUsage.value.delete(id)
    failedUsage.value.delete(id)
    if (linkedKey.value?.id === id || inspectedId.value === id) inspect(null)
    void loadApiKeys()
  }

  const onGroupFilterChange = (value: string | number | boolean | null) => {
    filterGroupId.value = typeof value === 'number' || typeof value === 'string' ? value : ''
    resetApiKeys()
  }

  function applyPendingSearch() {
    if (filterSearch.value !== appliedSearch.value) resetApiKeys()
  }
  const applyWorkbenchSearch = useDebounceFn((value: string) => {
    if (!disposed && filterSearch.value === value) applyPendingSearch()
  }, 300)
  function updateWorkbenchSearch(value: string) {
    filterSearch.value = value
    void applyWorkbenchSearch(value)
  }
  function clearWorkbenchFilters() {
    filterSearch.value = ''
    filterGroupId.value = ''
    filterStatus.value = ''
    resetApiKeys()
  }
  const handleSort = (key: string, order: 'asc' | 'desc') => {
    sortState.value.sort_by = key
    sortState.value.sort_order = order
    resetApiKeys()
  }

  onMounted(() => {
    void loadApiKeys()
    resetTimer = setInterval(refreshUsageCalendar, 60000)
  })
  onScopeDispose(() => {
    disposed = true
    usageController.abort()
    if (resetTimer) clearInterval(resetTimer)
  })

  return {
    apiKeys, loading, loadingMore, refreshing, listError, hasMoreKeys, loadApiKeys, resetApiKeys, loadMoreKeys, retryKeys,
    filterSearch, appliedSearch, filterGroupId, filterStatus, hasWorkbenchFilters, sortState,
    applyPendingSearch, updateWorkbenchSearch, clearWorkbenchFilters, handleSort, onGroupFilterChange,
    selectedIds, selectedApiKeys, canBulkEdit, clearSelection, handleSelectionChange, toggleWorkbenchSelection, handleBulkUpdated,
    now, usageStats, pendingUsage, failedUsage, retryUsage, formatUsageCost,
    usagePreset, usageStartDate, usageEndDate, onUsageDateRangeChange,
    inspectedId, linkedKey, inspect, inspectLinkedKey, cancelInspection, findKey, replaceKey, removeKey,
  }
}

export type KeyDirectory = ReturnType<typeof useKeyDirectory>
