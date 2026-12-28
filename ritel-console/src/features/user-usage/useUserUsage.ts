import { computed, shallowRef, watch } from 'vue'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'
import { matchingKey, requestModel } from '@/components/user/dashboard/overviewRequests'
import type { UsageRecordFilter } from '@/components/user/usageAnalytics'
import { isErrorLocation, isUsageDetailChange } from '@/router/usageNavigation'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { getGranularityForRange } from '@/utils/dateRange'
import { formatTimestamp } from '@/utils/consoleDisplay'
import type { UsageLog, UserErrorRequest } from '@/types'
import { errorIdFromQuery, isErrorDetailChange, usageIdFromQuery } from '@/views/user/usageLocation'
import {
  analysisScope, presetRange, readScope, readUsageQuery, writeUsageQuery,
  type Granularity, type RecordSort, type UsageTask, type UsageFilterChange, type UsagePeriod, type UsageQuery,
} from './usageQuery'
import { useUsageAnalysis } from './useUsageAnalysis'
import { useUsageExport } from './useUsageExport'
import { useUsageOptions } from './useUsageOptions'
import { rememberReceipt, revisitedReceipt } from './receiptLocation'
import { useUsageRecords } from './useUsageRecords'
import { useUsageRefresh, type RefreshMode } from './useUsageRefresh'

export function useUserUsage(route?: RouteLocationNormalizedLoaded, router?: Router) {
  const app = useAppStore()
  const auth = useAuthStore()
  const pending = computed(() => Boolean(auth.isSessionPending))
  const session = computed(() => JSON.stringify([auth.user?.id, auth.sessionIdentity]))
  const allowErrors = computed(() => app.cachedPublicSettings?.allow_user_view_error_requests ?? false)
  const query = shallowRef(readUsageQuery(route?.query, allowErrors.value))
  // Only remounts from another page use the checked receipt. Within the page,
  // explicit detail links and their Back/Forward sequence retain precedence.
  const reviewed = (row: UsageLog) => {
    if (!pending.value && auth.sessionIdentity && row.user_id === auth.user?.id) {
      rememberReceipt(row, query.value, session.value, route?.fullPath)
    }
  }
  const resume = !pending.value && auth.sessionIdentity ? revisitedReceipt(query.value, session.value, route?.fullPath) : undefined
  if (resume) query.value = { ...query.value, usageId: resume.id }
  const options = useUsageOptions(query, pending, session)
  const analysis = useUsageAnalysis(query, options.rememberModels)
  const records = useUsageRecords(query)
  const csv = useUsageExport(query, records.total)
  const busy = computed(() => pending.value || (query.value.task === 'analysis' ? analysis.pending.value : records.pending.value))
  const calendar = useUsageRefresh(query, (next, mode, source) => {
    if (pending.value) return
    // Detail loads are independent of list pagination. Retire both on a new day.
    if (mode === 'reset' && next.usageId) {
      void records.showDetail()
      next = { ...next, usageId: undefined }
      if (source !== 'manual' && router && route) {
        void router.replace({ path: route.path, query: { ...route.query, usage_id: undefined }, hash: route.hash })
      }
    }
    query.value = next
    if (source === 'manual') syncLocation()
    read(mode, source === 'manual' || source === 'final')
  })

  // A single task owns the current read. A retry leaves successful sections and
  // all pending pages alone. The API guide owns no reads, even on reconnect.
  function read(mode: RefreshMode, force = false, trendOnly = false) {
    const { task } = query.value
    if (pending.value) return
    if (mode === 'reset') options.sync()
    if (task === 'api') return
    if (mode === 'retry') {
      if (task === 'analysis') analysis.retry()
      else records.retry()
      options.retry()
      return
    }
    calendar.markRead()
    if (task === 'analysis') analysis.load(force, trendOnly)
    else {
      if (task === 'usage' && mode === 'refresh') options.invalidateModels()
      void records.load(mode)
    }
  }

  let pendingLocation: { fullPath: string } | undefined
  function syncLocation() {
    if (!router) return
    const location = { path: '/usage', query: writeUsageQuery(query.value), hash: route?.hash }
    const target = router.resolve(location)
    // A duplicate push cancels a different navigation still waiting on a guard.
    if (!pendingLocation && target.fullPath === route?.fullPath) return
    pendingLocation = target
    void router.push(location).finally(() => {
      if (pendingLocation === target) pendingLocation = undefined
    })
  }

  // Commit all fields before starting a read. URL changes and local actions take
  // the same path, but only local actions create history entries.
  function apply(next: UsageQuery, source: 'action' | 'history' | 'session' = 'action') {
    const previous = query.value
    const changedTask = previous.task !== next.task
    if (changedTask) {
      if (previous.task === 'analysis') analysis.leave()
      else records.clear()
    }
    query.value = next
    if (source === 'action') syncLocation()
    if (pending.value) return
    const changedScope = readScope(previous) !== readScope(next)
    if (changedScope || source === 'session') {
      const trendOnly = source !== 'session' && !changedTask && next.task === 'analysis' && analysisScope(previous) === analysisScope(next)
      read('reset', false, trendOnly)
    }
    const keyChanged = previous.filters.api_key_id !== next.filters.api_key_id
    if (next.task === 'usage' && (source === 'session' || previous.usageId !== next.usageId || keyChanged)) {
      void records.showDetail(next.usageId)
    }
  }

  function changeTab(task: UsageTask) {
    if (query.value.task === task || (task === 'errors' && !allowErrors.value)) return
    apply({ ...query.value, task, usageId: undefined, errorId: undefined })
  }

  // Leave the list URL untouched except for the record ID. Back can then
  // restore the exact rolling window, loaded pages and original scroll offset.
  let openedDetail: string | undefined
  function inspectError(errorId?: number) {
    if (query.value.task !== 'errors' || !allowErrors.value || query.value.errorId === errorId) return
    if (!router || !route) {
      query.value = { ...query.value, errorId }
      return
    }
    const location = { path: route.path, query: { ...route.query, error_id: errorId }, hash: route.hash }
    if (errorId) {
      openedDetail = router.resolve(location).fullPath
      void router.push(location)
    } else if (openedDetail === route.fullPath) {
      openedDetail = undefined
      router.back()
    } else {
      // A direct link has no guaranteed predecessor in this app.
      void router.replace(location)
    }
  }

  // A failure ID is not a usage ID. Compare records for the same local day,
  // using only the model and a known key, never an inferred key name or charge.
  function openRelated(row: UsageLog | UserErrorRequest) {
    const day = formatTimestamp(row.created_at, true)
    const task = query.value.task === 'errors' ? 'usage' : 'errors'
    if (!day || (task === 'errors' && !allowErrors.value)) return
    const key = 'api_key_id' in row ? matchingKey(row)?.id : query.value.filters.api_key_id
    apply({
      ...query.value, task, start: day, end: day, preset: null, granularity: 'hour',
      filters: { api_key_id: key || undefined, model: requestModel(row) },
      category: '', status_code: null, errorId: undefined, usageId: undefined,
    })
    document.getElementById('console-main')?.focus({ preventScroll: true })
  }

  function openRecords(filter: UsageRecordFilter) {
    const range = filter.date ? analysis.rangeFor(filter.date) : null
    if (filter.date && !range) return
    const filters = { ...query.value.filters }
    if (filter.model) filters.model = filter.model
    if (filter.group) filters.group_id = filter.group
    apply({ ...query.value, task: 'usage', filters, usageId: undefined, ...(range && { ...range, preset: null }) })
    document.getElementById('console-main')?.focus({ preventScroll: true })
  }

  function setFilter(change: UsageFilterChange) {
    const state = query.value
    const { category = state.category, status_code = state.status_code, ...fields } = change
    const next = { ...state, filters: { ...state.filters, ...fields }, category, status_code }
    // A cleared select emits null and the same URL parses as undefined.
    if (readScope(state) !== readScope(next)) apply({ ...next, usageId: undefined, errorId: undefined })
  }

  function reset() {
    const state = query.value
    const preset = state.task === 'analysis' ? '7days' : 'last24Hours'
    const range = presetRange(preset)!
    apply({
      ...state, ...range, preset, granularity: getGranularityForRange(range.start, range.end),
      usageId: undefined, errorId: undefined,
      ...(state.task === 'errors'
        ? { filters: { ...state.filters, model: undefined, api_key_id: undefined }, category: '', status_code: null }
        : { filters: { native_compaction_v2: null, billing_type: null, billing_mode: null } }),
    })
  }

  function setPeriod({ startDate: start, endDate: end, preset }: UsagePeriod) {
    const state = query.value
    if (state.start === start && state.end === end) {
      if (preset !== state.preset) apply({ ...state, preset })
      return
    }
    apply({ ...state, start, end, preset, granularity: getGranularityForRange(start, end), usageId: undefined, errorId: undefined })
  }
  function setMetric(metric: UsageQuery['metric']) {
    if (metric !== query.value.metric) apply({ ...query.value, metric })
  }
  function setBreakdown(breakdown: UsageQuery['breakdown']) {
    if (breakdown !== query.value.breakdown) apply({ ...query.value, breakdown })
  }
  function setGranularity(granularity: Granularity) {
    if (query.value.granularity !== granularity) apply({ ...query.value, granularity })
  }
  function sort(sort_by: string, sort_order: RecordSort['sort_order']) {
    const field = query.value.task === 'errors' ? 'errorSort' : 'sort'
    apply({ ...query.value, [field]: { sort_by, sort_order } })
  }

  watch(() => route?.query, (next, previous) => {
    if (pendingLocation && route?.fullPath === pendingLocation.fullPath) return
    if (next && previous && query.value.task === 'errors' && isErrorDetailChange(next, previous)) {
      query.value = { ...query.value, errorId: errorIdFromQuery(next) }
    } else if (next && previous && isUsageDetailChange(next, previous)) {
      apply({ ...query.value, usageId: usageIdFromQuery(next) }, 'history')
    } else apply(readUsageQuery(next, allowErrors.value, query.value), 'history')
  })
  watch(allowErrors, enabled => {
    if (!enabled && query.value.task === 'errors') changeTab('usage')
    else if (enabled && isErrorLocation(route?.query ?? {})) {
      apply(readUsageQuery(route?.query, true, query.value), 'history')
    }
  })
  watch([pending, session], () => {
    openedDetail = undefined
    records.clear()
    analysis.clear()
    options.clear()
    csv.clear()
    if (!pending.value) apply(readUsageQuery(route?.query, allowErrors.value), 'session')
  })
  if (!pending.value) {
    read('reset')
    if (query.value.usageId) void records.showDetail(query.value.usageId, resume?.key)
  }

  return {
    query, allowErrors, busy, options: options.fields, analysis: analysis.panel, csv,
    logs: records.logs, errors: records.errors, total: records.total,
    reviewed, changeTab, openRecords, openRelated, inspectError, sort, setFilter, reset, setPeriod, setMetric, setBreakdown, setGranularity,
    refresh: calendar.refresh,
  }
}
