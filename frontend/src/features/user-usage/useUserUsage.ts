import { computed, shallowRef, watch } from 'vue'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'
import type { UsagePreset, UsageRecordFilter } from '@/components/user/usageAnalytics'
import { isErrorLocation, isUsageDetailChange } from '@/router/usageNavigation'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { getGranularityForRange, getRolling24HourRange } from '@/utils/dateRange'
import { usageIdFromQuery } from '@/views/user/usageLocation'
import {
  analysisScope, presetRange, readScope, readUsageQuery, writeUsageQuery,
  type Granularity, type RecordSort, type RecordTab, type UsageFilterChange, type UsagePeriod, type UsageQuery,
} from './usageQuery'
import { useUsageAnalysis } from './useUsageAnalysis'
import { useUsageExport } from './useUsageExport'
import { useUsageOptions } from './useUsageOptions'
import { useUsageRecords } from './useUsageRecords'
import { useUsageRefresh, type RefreshMode } from './useUsageRefresh'

export function useUserUsage(route?: RouteLocationNormalizedLoaded, router?: Router) {
  const app = useAppStore()
  const auth = useAuthStore()
  const pending = computed(() => Boolean(auth.isSessionPending))
  const session = computed(() => JSON.stringify([auth.user?.id, auth.sessionIdentity]))
  const allowErrors = computed(() => app.cachedPublicSettings?.allow_user_view_error_requests ?? false)
  const query = shallowRef(readUsageQuery(route?.query, allowErrors.value))
  const options = useUsageOptions(query, pending, session)
  const analysis = useUsageAnalysis(query, options.rememberModels)
  const records = useUsageRecords(query)
  const csv = useUsageExport(query, records.total)
  const busy = computed(() => pending.value || (query.value.task === 'analysis' ? analysis.pending.value : records.pending.value))
  const calendar = useUsageRefresh(query, (next, mode, manual) => {
    if (pending.value) return
    query.value = next
    if (manual) syncLocation()
    read(mode, manual)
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

  let pendingPath: string | undefined
  function syncLocation() {
    if (!router) return
    const location = { path: '/usage', query: writeUsageQuery(query.value), hash: route?.hash }
    const { fullPath } = router.resolve(location)
    if (fullPath === route?.fullPath) return
    pendingPath = fullPath
    void router.push(location).finally(() => {
      if (pendingPath === fullPath) pendingPath = undefined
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
    if (next.task === 'usage' && (source === 'session' || previous.usageId !== next.usageId)) {
      void records.showDetail(next.usageId)
    }
  }

  function changeTab(task: RecordTab) {
    if (query.value.task === task || (task === 'errors' && !allowErrors.value)) return
    apply({ ...query.value, task, usageId: undefined })
  }

  function openAnalysis() {
    apply({ ...query.value, task: 'analysis', usageId: undefined })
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
    if (readScope(state) !== readScope(next)) apply({ ...next, usageId: undefined })
  }

  function reset() {
    const state = query.value
    const range = getRolling24HourRange()
    apply({
      ...state, ...range, preset: 'last24Hours', granularity: 'hour', usageId: undefined,
      filters: { native_compaction_v2: null, billing_type: null, billing_mode: null },
      ...(state.task === 'errors' && { category: '', status_code: null }),
    })
  }

  function setPeriod({ startDate: start, endDate: end, preset }: UsagePeriod) {
    const state = query.value
    if (state.start === start && state.end === end) {
      if (preset !== state.preset) apply({ ...state, preset })
      return
    }
    apply({ ...state, start, end, preset, granularity: getGranularityForRange(start, end), usageId: undefined })
  }
  function choosePreset(preset: UsagePreset) {
    const range = presetRange(preset)
    if (range) setPeriod({ startDate: range.start, endDate: range.end, preset })
  }
  function setGranularity(granularity: Granularity) {
    if (query.value.granularity !== granularity) apply({ ...query.value, granularity })
  }
  function sort(sort_by: string, sort_order: RecordSort['sort_order']) {
    const field = query.value.task === 'errors' ? 'errorSort' : 'sort'
    apply({ ...query.value, [field]: { sort_by, sort_order } })
  }

  watch(() => route?.query, (next, previous) => {
    if (pendingPath && route?.fullPath === pendingPath) return
    if (next && previous && isUsageDetailChange(next, previous)) {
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
    records.clear()
    analysis.clear()
    options.clear()
    csv.clear()
    if (!pending.value) apply(readUsageQuery(route?.query, allowErrors.value), 'session')
  })
  if (!pending.value) {
    read('reset')
    if (query.value.usageId) void records.showDetail(query.value.usageId)
  }

  return {
    query, allowErrors, busy, options: options.fields, analysis: analysis.panel, csv,
    logs: records.logs, errors: records.errors, total: records.total,
    changeTab, openAnalysis, openRecords, sort, setFilter, reset, setPeriod, choosePreset, setGranularity,
    refresh: calendar.refresh,
  }
}
