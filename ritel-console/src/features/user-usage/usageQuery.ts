import type { LocationQuery } from 'vue-router'
import { chartMetrics, type UsageMetric } from '@/components/user/usageAnalytics'
import { usageViewForQuery } from '@/router/usageNavigation'
import type { UsageQueryParams, UserErrorListParams } from '@/types'
import { browserTimezone } from '@/utils/consoleDisplay'
import { getDatePresetRange, getGranularityForRange, getRolling24HourRange } from '@/utils/dateRange'
import { requestTypeToLegacyStream } from '@/utils/usageRequestType'
import { parseUsageLocation, usageLocationQuery } from '@/views/user/usageLocation'

export type UsageTask = 'analysis' | 'usage' | 'errors' | 'api'
export type Granularity = 'day' | 'hour'
export interface RecordSort {
  sort_by: string
  sort_order: 'asc' | 'desc'
}
export interface UsageQuery {
  task: UsageTask
  metric: UsageMetric
  breakdown: 'models' | 'groups'
  start: string
  end: string
  preset: string | null
  granularity: Granularity
  timezone: string
  filters: UsageQueryParams
  category: string
  status_code: number | null
  usageId?: number
  errorId?: number
  sort: RecordSort
  errorSort: RecordSort
}
export type UsageFilterChange = Partial<Pick<UsageQuery, 'category' | 'status_code'>> &
  Pick<UsageQueryParams, 'model' | 'api_key_id' | 'group_id' | 'request_type' | 'native_compaction_v2' | 'billing_type' | 'billing_mode'>
export interface UsagePeriod {
  startDate: string
  endDate: string
  preset: string | null
}

export const recordPageSize = 50
const defaultSort: RecordSort = { sort_by: 'created_at', sort_order: 'desc' }

// A rolling request uses the exact instant selected, including seconds and milliseconds.
export function presetRange(preset: string) {
  return preset === 'last24Hours' ? getRolling24HourRange() : getDatePresetRange(preset)
}

export function readUsageQuery(location: LocationQuery | undefined, allowErrors: boolean, previous?: UsageQuery): UsageQuery {
  const query = location ?? {}
  const view = usageViewForQuery(query, !!location)
  const fallback = view === 'analysis' ? '7days' : 'last24Hours'
  const parsed = parseUsageLocation(query, { ...presetRange(fallback)!, pageSize: recordPageSize })
  const task: UsageTask = view === 'analysis' ? 'analysis'
    : parsed.tab === 'api' ? 'api'
    : parsed.tab === 'errors' && allowErrors ? 'errors' : 'usage'
  const preset = typeof query.range === 'string' ? query.range : ''
  const range = presetRange(preset)
  const { start, end } = range ?? parsed
  // Only the table named by the link may consume its validated sort fields.
  const sort = { sort_by: parsed.sortBy, sort_order: parsed.sortOrder }
  return {
    task, start, end, timezone: browserTimezone(),
    breakdown: query.breakdown === 'groups' ? 'groups' : 'models',
    metric: chartMetrics.find(metric => metric === query.metric) ?? 'actual_cost',
    preset: range ? preset : parsed.customRange ? null : fallback,
    granularity: parsed.granularity ?? getGranularityForRange(start, end),
    filters: parsed.filters, category: parsed.category, status_code: parsed.statusCode,
    usageId: task === 'usage' ? parsed.usageId : undefined,
    errorId: task === 'errors' ? parsed.errorId : undefined,
    sort: parsed.tab === 'errors' ? previous?.sort ?? defaultSort : sort,
    errorSort: parsed.tab === 'errors' ? sort : previous?.errorSort ?? defaultSort,
  }
}

export function writeUsageQuery(state: UsageQuery) {
  const { task, start, end, granularity, filters, category, status_code, usageId } = state
  const sort = task === 'errors' ? state.errorSort : state.sort
  const query = usageLocationQuery({
    view: task === 'analysis' ? 'analysis' : 'records', tab: task === 'analysis' ? 'usage' : task,
    usageId, errorId: state.errorId, start, end, customRange: true, page: 1, pageSize: recordPageSize, granularity,
    sortBy: sort.sort_by, sortOrder: sort.sort_order, filters, category, statusCode: status_code,
  })
  if (state.preset) query.range = state.preset
  query.breakdown = state.breakdown
  if (state.metric !== 'actual_cost') query.metric = state.metric
  return query
}

export function usageParams({ start, end, timezone, filters }: UsageQuery): UsageQueryParams {
  const stream = filters.request_type ? requestTypeToLegacyStream(filters.request_type) : filters.stream
  return { ...filters, start_date: start, end_date: end, timezone, stream: stream ?? undefined }
}

export function recordParams(state: UsageQuery, page: number, pageSize: number): UsageQueryParams {
  return { page, page_size: pageSize, ...usageParams(state), ...state.sort }
}

export function errorParams(state: UsageQuery, page: number): UserErrorListParams {
  const { start, end, timezone, filters, category, status_code, errorSort } = state
  return {
    page, page_size: recordPageSize, start_date: start, end_date: end, timezone,
    model: filters.model?.trim() || undefined, api_key_id: filters.api_key_id ?? undefined,
    category: category || undefined, status_code: status_code ?? undefined, ...errorSort,
  }
}

// Model names are reusable across both tasks and while narrowing by model.
// Arrays normalize missing and cleared fields, while keeping 0 and false distinct.
function modelDimensions({ start, end, timezone, filters }: UsageQuery) {
  return [start, end, timezone, filters.api_key_id, filters.group_id, filters.request_type,
    filters.native_compaction_v2, filters.billing_type, filters.billing_mode]
}

export function modelScope(state: UsageQuery) {
  return JSON.stringify(modelDimensions(state))
}

export function analysisScope(state: UsageQuery) {
  return JSON.stringify([...modelDimensions(state), state.filters.model])
}

// A receipt or a different preset for the same dates does not change the list.
export function readScope(state: UsageQuery) {
  if (state.task === 'api') return 'api'
  if (state.task === 'errors') return JSON.stringify(errorParams(state, 1))
  const detail = state.task === 'analysis' ? state.granularity : state.sort
  return JSON.stringify([state.task, ...modelDimensions(state), state.filters.model, detail])
}
