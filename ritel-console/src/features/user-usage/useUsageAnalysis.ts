import { computed, reactive, shallowRef, watch, type Ref } from 'vue'
import { usageAPI } from '@/api'
import { usageMetrics, type UsageSections } from '@/components/user/usageAnalytics'
import { useUsageSections } from '@/composables/useUsageSections'
import type { GroupStat, ModelStat, TrendDataPoint, UsageStatsResponse } from '@/types'
import { parseDateBoundary } from '@/utils/dateRange'
import { usageTrendRecordRange } from '@/utils/usageRate'
import { analysisScope, usageParams, type Granularity, type UsageQuery } from './usageQuery'

type Section = keyof UsageSections

function requireReadings<T extends TrendDataPoint | GroupStat | ModelStat>(rows: T[] | undefined, hasKey: (row: T) => boolean) {
  if (!Array.isArray(rows) || !rows.every(row => hasKey(row) && usageMetrics.every(metric => Number.isFinite(row[metric])))) {
    throw new Error('Incomplete usage series')
  }
  return rows
}

export function useUsageAnalysis(query: Readonly<Ref<UsageQuery>>, rememberModels: (rows: ModelStat[]) => void) {
  const { analyticsErrors: errors, analyticsRequests: requests, loadSection, cancelSection, cancelSections } = useUsageSections<Section>()
  const stats = shallowRef<UsageStatsResponse | null>(null)
  const trend = shallowRef<TrendDataPoint[]>([])
  const models = shallowRef<ModelStat[]>([])
  const groups = shallowRef<GroupStat[]>()
  const chosenDate = shallowRef('')
  const distribution = computed(() => query.value.breakdown)
  let lastScope: string | undefined
  let trendGranularity: Granularity | undefined

  const recordRange = computed(() => {
    const { start, end, granularity, timezone } = query.value
    const context = { window: { start, end, now: Date.now() }, granularity, serverTimezone: timezone }
    const ranges = new Map<string, ReturnType<typeof usageTrendRecordRange>>()
    return (date: string) => {
      if (!ranges.has(date)) ranges.set(date, usageTrendRecordRange(date, context))
      return ranges.get(date)
    }
  })

  function status(section: Section) {
    return requests.has(section) ? 'loading' : errors.has(section) ? 'error' : 'ready'
  }
  const props = computed(() => {
    const { start, end, granularity, timezone } = query.value
    const sections: UsageSections = { stats: status('stats'), trend: status('trend'), models: status('models'), groups: status('groups') }
    return {
      start, end, granularity, timezone, sections,
      stats: stats.value, trend: trend.value, models: models.value, groups: groups.value ?? [],
      canReadDate: (date: string) => !!recordRange.value(date),
    }
  })

  function loadStats(force: boolean) {
    const state = query.value
    const params = usageParams(state)
    // Historical reads share the initiating HTTP request. Live reads must bypass that cache.
    const live = force || state.preset === 'last24Hours' || parseDateBoundary(state.end, true).getTime() > Date.now()
    return loadSection('stats', signal => live
      ? usageAPI.getStats({ ...params, nocache: 1 }, undefined, { signal })
      : usageAPI.getStats(params), data => {
      if (![data?.total_requests, data?.total_tokens, data?.total_actual_cost].every(Number.isFinite)) {
        throw new Error('Incomplete usage totals')
      }
      stats.value = data
    })
  }

  function loadModels(force: boolean) {
    const params = usageParams(query.value)
    return loadSection('models', signal => usageAPI.getDashboardModels({
      ...params, model_source: 'requested', ...(force ? { nocache: 1 } : {}),
    }, { signal }), response => {
      models.value = requireReadings(response.models, row => typeof row?.model === 'string')
      // A filtered ranking must not replace the full list of sibling choices.
      if (!params.model) rememberModels(models.value)
    })
  }

  function loadChart(section: 'trend' | 'groups', force: boolean) {
    const state = query.value
    return loadSection(section, signal => usageAPI.getDashboardSnapshotV2({
      ...usageParams(state), granularity: state.granularity,
      include_trend: section === 'trend', include_group_stats: section === 'groups', include_model_stats: false,
      ...(force ? { nocache: 1 } : {}),
    }, { signal }), snapshot => {
      const error = snapshot.partial_errors?.[section]
      if (error) throw new Error(error)
      if (section === 'trend') {
        trend.value = requireReadings(snapshot.trend, row => typeof row?.date === 'string' && row.date.length > 0)
      } else {
        groups.value = requireReadings(snapshot.groups, row => Number.isFinite(row?.group_id))
      }
    })
  }

  watch(distribution, value => {
    if (value !== 'groups') return cancelSection('groups')
    if (lastScope !== undefined && query.value.task === 'analysis' && (!groups.value || errors.has('groups')) && !requests.has('groups')) {
      void loadChart('groups', false)
    }
  })

  function retry(section?: Section) {
    for (const failed of errors) {
      if (section && failed !== section) continue
      if (failed === 'groups' && distribution.value !== 'groups') continue
      if (failed === 'stats') void loadStats(false)
      else if (failed === 'models') void loadModels(false)
      else void loadChart(failed, false)
    }
  }

  function clear() {
    cancelSections()
    lastScope = undefined
    chosenDate.value = ''
    stats.value = null
    trend.value = []
    models.value = []
    groups.value = undefined
  }

  function load(force = false, trendOnly = false) {
    const scope = analysisScope(query.value)
    // Keep one matching snapshot across drill-downs and refresh failures.
    if (trendGranularity !== query.value.granularity) {
      trend.value = []
      chosenDate.value = ''
    }
    trendGranularity = query.value.granularity
    if (trendOnly && lastScope === scope) {
      void loadChart('trend', force)
      return
    }
    if (scope !== lastScope) clear()
    else cancelSections()
    lastScope = scope
    void loadModels(force)
    void loadStats(force)
    void loadChart('trend', force)
    if (distribution.value === 'groups') void loadChart('groups', force)
    else groups.value = undefined
  }

  return {
    panel: reactive({ props, retry, chosenDate }),
    pending: computed(() => requests.size > 0),
    rangeFor: (date: string) => recordRange.value(date),
    load, retry, leave: cancelSections, clear,
  }
}
