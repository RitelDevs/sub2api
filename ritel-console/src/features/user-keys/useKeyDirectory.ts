import { ref, computed, watch, onMounted, onScopeDispose } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { keysAPI } from '@/api'
import { useConsoleDestination } from '@/navigation/consoleContext'
import { useAppStore } from '@/stores/app'
import { useConsoleResume } from '@/composables/useConsoleResume'
import { useTableSelection } from '@/composables/useTableSelection'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { formatDateLocalInput, getBrowserTimeZone } from '@/utils/format'
import { getDatePresetRange } from '@/utils/dateRange'
import type { ApiKey } from '@/types'
import { isPersonalKey, redactManagedKey } from './keyAccess'
import { rateLimits } from './keyDraft'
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
  const usageDay = ref(defaultUsageRange.end)
  let usageTimezone = getBrowserTimeZone()
  const usageDates = ref(defaultUsageRange)
  // An explicitly applied 30-day filter also scopes requests. The initial default does not.
  const usageDatesChosen = ref(false)
  const requestDates = computed(() => usageDatesChosen.value ? usageDates.value : undefined)
  const usagePreset = ref<string | null>('30days')
  const onUsageDateRangeChange = (range: { startDate: string; endDate: string; preset: string | null }) => {
    if (!range.startDate || !range.endDate || range.startDate > range.endDate) {
      appStore.showError(t('keys.invalidUsageDateRange'))
      return
    }
    usageDates.value = { start: range.startDate, end: range.endDate }
    usageDatesChosen.value = true
    usagePreset.value = range.preset
    void resetApiKeys()
  }

  const keyPageSize = 50
  const usageRange = () => ({ start_date: usageDates.value.start, end_date: usageDates.value.end, timezone: usageTimezone })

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
      // A list request can straddle midnight. Its ordering may use the old period.
      if (refreshUsageCalendar()) return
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
  const { usageStats, pendingUsage, failedUsage, formatUsageCost } = usage
  function retryUsage() {
    if (!refreshUsageCalendar()) usage.retryUsage()
  }

  const analysisVisible = useConsoleDestination('/usage?view=analysis')
  function canAnalyze(id: number, field: 'today_actual_cost' | 'total_actual_cost') {
    if (!analysisVisible.value || !Number.isSafeInteger(id) || id <= 0) return false
    const key = findKey(id)
    return !!key && isPersonalKey(key) && Number.isFinite(usageStats.value[id]?.[field])
  }
  // Match the published daily reading until the local calendar refresh replaces it.
  const todayUsageDates = computed(() => ({ start: usageDay.value, end: usageDay.value }))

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
    // Manual refresh, sorting and pagination can precede the first timer tick of a new day.
    if (syncUsageCalendar() && load !== resetKeys) load = refreshKeys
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

  function syncUsageCalendar() {
    const time = new Date()
    const today = formatDateLocalInput(time)
    const timezone = getBrowserTimeZone()
    if (today === usageDay.value && timezone === usageTimezone) return false
    usageDay.value = today
    usageTimezone = timezone
    const preset = usagePreset.value && getDatePresetRange(usagePreset.value, time)
    if (preset) usageDates.value = preset
    // Even a fixed historical range includes a separate spending-today field.
    usage.reset()
    usageStats.value = {}
    return true
  }

  function refreshUsageCalendar() {
    if (!syncUsageCalendar()) return false
    void loadApiKeys()
    return true
  }

  let hidden = document.hidden
  function pauseUsage() {
    hidden = document.hidden
    usage.pause()
  }
  useEventListener(window, 'offline', pauseUsage)

  let checkedAt = now.value.getTime()
  async function refreshStats(reason: 'tick' | 'resume' | 'online' | 'stale') {
    if (document.hidden || navigator.onLine === false) return
    const resumed = hidden
    hidden = false
    const previousDay = quotaDay.value
    now.value = new Date()
    const since = checkedAt
    checkedAt = now.value.getTime()
    if (refreshUsageCalendar()) return
    // The batch endpoint only returns daily quotas. Re-read other windows once at expiry.
    const current = Array.from(records.value.values())
    const windowEnded = current.some(key => rateLimits.some(({ field, reset }) => {
      if (!(key[field] > 0) || !key[reset]) return false
      const at = Date.parse(key[reset])
      return since < at && at <= checkedAt
    }))
    if (reason === 'stale' || windowEnded) return void loadApiKeys()
    const newBudgetDay = previousDay !== quotaDay.value && current.some(key => key.rate_limit_1d > 0)
    if (reason === 'online' && listError.value) return void retryKeys()
    if (newBudgetDay) usage.reset()
    if (pendingUsage.value.size && (resumed || reason === 'online')) return usage.load([...pendingUsage.value.keys()])
    if (reason === 'online' && failedUsage.value.size) return retryUsage()
    if (loading.value || loadingMore.value || refreshing.value) return
    if (newBudgetDay || resumed || reason === 'tick') {
      const quotas = await usage.poll()
      if (newBudgetDay && quotas && current.some(key => key.rate_limit_1d > 0 && !quotas[key.id])) void loadApiKeys()
    }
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
    if (linkedOutsideList() !== null && !loading.value && !refreshing.value && !refreshUsageCalendar()) usage.load([key.id])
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
    usagePreset.value = '30days'
    usageDates.value = getDatePresetRange('30days')!
    usageDatesChosen.value = false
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
      if (++ticks % 5 === 0 || formatDateLocalInput(time) !== usageDay.value || beijingDay(time.getTime()) !== quotaDay.value) refreshStats('tick')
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
    usagePreset, usageDates, requestDates, onUsageDateRangeChange, canAnalyze, todayUsageDates,
    inspectedId, linkedKey, inspect, revealKey, inspectLinkedKey, cancelInspection, findKey, replaceKey, removeKey,
  }
}

export type KeyDirectory = ReturnType<typeof useKeyDirectory>
