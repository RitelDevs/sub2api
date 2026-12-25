import { ref, computed, watch, onMounted, onScopeDispose } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { keysAPI } from '@/api'
import { useAppStore } from '@/stores/app'
import { useConsoleResume } from '@/composables/useConsoleResume'
import { useTableSelection } from '@/composables/useTableSelection'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { formatDateLocalInput, getBrowserTimeZone } from '@/utils/format'
import { getDatePresetRange } from '@/utils/dateRange'
import type { ApiKey } from '@/types'
import { isPersonalKey, redactManagedKey } from './keyAccess'
import { beijingDay, dailyResetCountdown } from './dailyQuota'
import { useKeyUsage } from './useKeyUsage'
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
  const quotaDay = computed(() => beijingDay(now.value.getTime()))
  const dailyCountdown = computed(() => dailyResetCountdown(now.value.getTime()))
  const defaultUsageRange = getDatePresetRange('30days', now.value)!
  let usageDay = defaultUsageRange.end
  let usageTimezone = getBrowserTimeZone()
  const usageEndDate = ref(defaultUsageRange.end)
  const usageStartDate = ref(defaultUsageRange.start)
  const usagePreset = ref<string | null>('30days')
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

  const keyPageSize = 50
  const usageRange = () => ({ start_date: usageStartDate.value, end_date: usageEndDate.value, timezone: usageTimezone })

  const inspectedId = ref<number | null>(null)
  const linkedKey = ref<ApiKey | null>(null)
  const {
    items: apiKeys, loading, loadingMore, refreshing, error: listError, hasMore: hasMoreKeys,
    reset: resetKeys, refresh: refreshKeys, loadMore: appendKeys, retry: retryKeyPage,
  } = useInfiniteList<ApiKey>({
    pageSize: keyPageSize,
    keyOf: key => key.id,
    async fetchPage(page, listSignal) {
      if (page === 1) usage.reset()
      else usage.stopPoll()
      const result = await keysAPI.list(page, keyPageSize, {
        search: appliedSearch.value || undefined,
        status: filterStatus.value || undefined,
        group_id: filterGroupId.value === '' ? undefined : filterGroupId.value,
        sort_by: sortState.value.sort_by,
        sort_order: sortState.value.sort_order,
        ...(sortState.value.sort_by === 'usage' ? usageRange() : {}),
      }, { signal: listSignal })
      return { ...result, items: result.items.map(redactManagedKey) }
    },
    onLoaded(keys, operation) {
      // A failed multi-page refresh keeps the previous rows and their amounts together.
      if (operation === 'refresh') usageStats.value = {}
      usage.load(operation === 'append' ? keys.map(key => key.id) : [...records.value.keys()])
    },
  })

  // Include an inspected key outside the paged directory once, with list records taking priority.
  const records = computed(() => {
    const rows = new Map(apiKeys.value.map(key => [key.id, key]))
    const linked = linkedKey.value
    if (linked && !rows.has(linked.id)) rows.set(linked.id, linked)
    return rows
  })
  const findKey = (id: number) => records.value.get(id)
  const usage = useKeyUsage(records, usageRange)
  const { usageStats, pendingUsage, failedUsage, retryUsage, formatUsageCost } = usage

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

  let hidden = document.hidden
  function pauseUsage() {
    hidden = document.hidden
    usage.pause()
  }
  useEventListener(window, 'offline', pauseUsage)

  function refreshStats(reason: 'tick' | 'resume' | 'online' | 'stale') {
    if (document.hidden || navigator.onLine === false) return
    const resumed = hidden
    hidden = false
    const previousDay = quotaDay.value
    now.value = new Date()
    const newBudgetDay = previousDay !== quotaDay.value && Array.from(records.value.values()).some(key => key.rate_limit_1d > 0)
    if (refreshUsageCalendar()) return
    if (reason === 'stale') return void loadApiKeys()
    if (reason === 'online' && listError.value) return void retryKeys()
    if (newBudgetDay) usage.reset()
    if (pendingUsage.value.size && (resumed || reason === 'online')) return usage.load([...pendingUsage.value.keys()])
    if (reason === 'online' && failedUsage.value.size) return retryUsage()
    if (loading.value || loadingMore.value || refreshing.value) return
    if (newBudgetDay || resumed || reason === 'tick') void usage.poll()
  }
  useConsoleResume(refreshStats, pauseUsage)

  const resetApiKeys = () => updateKeyList(resetKeys)
  const loadMoreKeys = () => updateKeyList(appendKeys)
  const retryKeys = () => updateKeyList(retryKeyPage)
  watch(listError, error => { if (error) appStore.showError(t('keys.failedToLoad')) })

  const hasWorkbenchFilters = computed(() => Boolean(filterSearch.value || filterStatus.value || filterGroupId.value !== ''))

  /** 地址里的 ?key=<id>：直接打开这把密钥，它不一定在已加载的页里。 */
  const linkedOutsideList = () => linkedKey.value && !apiKeys.value.some(key => key.id === linkedKey.value!.id) ? linkedKey.value.id : null

  const { resolve, cancel: cancelInspection } = useKeyLookup()
  function inspect(id: number | null) {
    cancelInspection()
    if (linkedKey.value && id !== linkedKey.value.id) {
      const outside = linkedOutsideList()
      if (outside !== null) usage.forget(outside)
      linkedKey.value = null
    }
    inspectedId.value = id
  }

  // A newly created key may not be on the current page or match the current search.
  function revealKey(key: ApiKey) {
    inspect(key.id)
    linkedKey.value = redactManagedKey(key)
    if (linkedOutsideList() !== null && !loading.value && !refreshing.value) usage.load([key.id])
  }

  async function inspectLinkedKey(id: number) {
    inspect(null)
    try {
      const key = await resolve(id)
      if (!key) return
      revealKey(key)
      return findKey(id)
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

  function replaceKey(updated: ApiKey) {
    usage.stopPoll()
    const key = redactManagedKey(updated)
    apiKeys.value = apiKeys.value.map(row => row.id === key.id ? key : row)
    if (linkedKey.value?.id === key.id) linkedKey.value = key
    if (selectedIds.value.length) handleSelectionChange(selectedIds.value)
  }

  function removeKey(id: number) {
    apiKeys.value = apiKeys.value.filter(key => key.id !== id)
    if (selectedIds.value.length) handleSelectionChange(selectedIds.value)
    usage.forget(id)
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
  function clearWorkbenchFilters() {
    filterSearch.value = ''
    filterGroupId.value = ''
    filterStatus.value = ''
    sortState.value = { sort_by: 'usage', sort_order: 'desc' }
    const range = getDatePresetRange('30days', now.value)!
    usagePreset.value = '30days'
    usageStartDate.value = range.start
    usageEndDate.value = range.end
    resetApiKeys()
  }
  const handleSort = (key: string, order: 'asc' | 'desc') => {
    sortState.value.sort_by = key
    sortState.value.sort_order = order
    resetApiKeys()
  }

  onMounted(() => {
    void loadApiKeys()
    let ticks = 0
    resetTimer = setInterval(() => {
      if (document.hidden || navigator.onLine === false) return
      const time = new Date()
      if (++ticks % 5 === 0 || beijingDay(time.getTime()) !== quotaDay.value) refreshStats('tick')
      else now.value = time
    }, 1000)
  })
  onScopeDispose(() => {
    disposed = true
    if (resetTimer) clearInterval(resetTimer)
  })

  return {
    apiKeys, loading, loadingMore, refreshing, listError, hasMoreKeys, loadApiKeys, resetApiKeys, loadMoreKeys, retryKeys,
    filterSearch, appliedSearch, filterGroupId, filterStatus, hasWorkbenchFilters, sortState,
    applyPendingSearch, clearWorkbenchFilters, handleSort, onGroupFilterChange,
    selectedIds, selectedApiKeys, canBulkEdit, clearSelection, handleSelectionChange, toggleWorkbenchSelection, handleBulkUpdated,
    now, quotaDay, dailyCountdown, usageStats, pendingUsage, failedUsage, retryUsage, formatUsageCost,
    usagePreset, usageStartDate, usageEndDate, onUsageDateRangeChange,
    inspectedId, linkedKey, inspect, revealKey, inspectLinkedKey, cancelInspection, findKey, replaceKey, removeKey,
  }
}

export type KeyDirectory = ReturnType<typeof useKeyDirectory>
