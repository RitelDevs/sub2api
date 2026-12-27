<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { GroupStats } from '@/api/admin/groups'
import type { ProxyStats } from '@/api/admin/proxies'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { formatAdaptiveMoney, formatAmount, formatTimestamp } from '@/utils/consoleDisplay'
import { messages } from './messages'
import type { StatsTarget } from './useRowStats'

const props = defineProps<{ target: StatsTarget }>()
const { t } = useI18n()
const { t: local } = useI18n({ useScope: 'local', messages })
type Result = { kind: 'group'; stats: GroupStats } | { kind: 'proxy'; stats: ProxyStats }
  | { kind: 'failure'; reason: 'missing' | 'expired' | 'forbidden' }

// The API accepts only the row ID. The keyed host and useDashboardRequest discard late responses.
const { data, loading, error, load } = useDashboardRequest<Result>(async () => {
  const { kind, id } = props.target
  try {
    if (kind === 'group') return { kind, stats: await adminAPI.groups.getStats(id) }
    return { kind, stats: await adminAPI.proxies.getStats(id) }
  } catch (cause) {
    const failure = cause as { status?: number; code?: string; response?: { status?: number } } | null
    const status = failure?.status ?? failure?.response?.status
    if (status === 401 || failure?.code === 'AUTH_SESSION_CHANGED') return { kind: 'failure', reason: 'expired' }
    if (status === 403) return { kind: 'failure', reason: 'forbidden' }
    if (status === 404) return { kind: 'failure', reason: 'missing' }
    throw cause
  }
})
function retry() { if (!loading.value) void load(true) }
onMounted(retry)

const isCount = (value: number) => Number.isSafeInteger(value) && value >= 0
const count = (value: number) => isCount(value) ? formatAmount(value, 0) : local('unavailable')
const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const group = computed(() => data.value?.kind === 'group' ? data.value.stats : null)
const proxy = computed(() => data.value?.kind === 'proxy' ? data.value.stats : null)
const observed = computed(() => {
  const stats = proxy.value
  return stats?.request_stats_status === 'observed' || stats?.request_stats_status === 'partial' ? stats : null
})
const state = computed(() => {
  if (loading.value) return 'loading'
  if (data.value?.kind === 'failure') return data.value.reason
  if (error.value || (!group.value && !proxy.value)) return 'error'
  if (group.value) {
    const stats = group.value
    return [stats.total_api_keys, stats.active_api_keys, stats.total_requests].every(isCount) && Number.isFinite(stats.total_cost)
      ? 'ready' : 'partial'
  }
  const stats = observed.value
  if (!stats) return proxy.value?.request_stats_status === 'no_data' ? 'no_data' : 'unavailable'
  const complete = [stats.total_accounts, stats.active_accounts, stats.total_requests, stats.successful_requests].every(isCount)
    && stats.total_requests > 0 && stats.success_rate_samples === stats.total_requests && stats.average_latency_samples === stats.total_requests
    && stats.successful_requests <= stats.success_rate_samples
    && Number.isFinite(stats.success_rate) && stats.success_rate >= 0 && stats.success_rate <= 100
    && Number.isFinite(stats.average_latency) && stats.average_latency >= 0
  return complete ? stats.request_stats_status : 'partial'
})
const windowLabel = computed(() => {
  const stats = proxy.value
  if (!stats?.request_stats_status) return ''
  const start = formatTimestamp(stats.request_window_start)
  const end = formatTimestamp(stats.request_window_end)
  return start && end ? `${start} – ${end}` : ''
})
interface Metric { key: string; value: string; note?: string; samples?: number }
const metrics = computed<Metric[]>(() => {
  const g = group.value
  if (g) return [
    { key: 'total_api_keys', value: count(g.total_api_keys) },
    { key: 'active_api_keys', value: count(g.active_api_keys) },
    { key: 'total_requests', value: count(g.total_requests), note: g.total_requests === 0 ? local('noUsage') : '' },
    { key: 'total_cost', value: Number.isFinite(g.total_cost) ? formatAdaptiveMoney(g.total_cost, 'USD', 2, 10) : local('unavailable'),
      note: g.total_requests > 0 && g.total_cost === 0 ? local('free') : '' },
  ]
  const p = proxy.value
  if (!p) return []
  const stats = observed.value
  const absent = local(state.value === 'no_data' ? 'no_data' : 'unavailable')
  function sampled(key: 'success_rate' | 'average_latency'): Metric {
    if (!stats) return { key, value: absent }
    const rate = key === 'success_rate'
    const samples = rate ? stats.success_rate_samples : stats.average_latency_samples
    if (samples === 0) return { key, samples, value: local('no_data') }
    const value = stats[key]
    if (!isCount(samples) || !Number.isFinite(value) || value < 0 || (rate && value > 100)) return { key, value: local('unavailable') }
    return {
      key, samples, value: (value > 0 && value < 0.01 ? '<0.01' : decimal.format(value)) + (rate ? '%' : ' ms'),
      note: rate && isCount(stats.successful_requests)
        ? local('completed', { done: count(stats.successful_requests), count: count(samples) })
        : local('samples', { count: count(samples) }),
    }
  }
  return [
    { key: 'total_accounts', value: count(p.total_accounts) },
    { key: 'active_accounts', value: count(p.active_accounts) },
    { key: 'total_requests', value: state.value === 'no_data' ? count(0) : stats ? count(stats.total_requests) : absent },
    sampled('success_rate'), sampled('average_latency'),
  ]
})
</script>

<template>
  <section :data-testid="`${target.kind}-stats-panel`" :data-row-id="target.id" :data-state="state" :aria-busy="loading" class="grid min-w-0 gap-4">
    <LoadingRegion v-if="loading"><div class="skeleton h-28"></div></LoadingRegion>
    <p v-else-if="!metrics.length" role="alert">{{ local(state === 'error' ? 'unavailable' : state) }}</p>
    <template v-else>
      <template v-for="(section, index) in [metrics.slice(0, 2), metrics.slice(2)]" :key="index">
        <div v-if="index === 1 && (proxy || state === 'partial')" role="status" class="flex flex-wrap items-center gap-2 text-sm">
          <span v-if="proxy" class="font-medium">{{ local('hour') }}</span>
          <StatusBadge :status="state" :tone="state === 'partial' || state === 'unavailable' ? 'warning' : 'neutral'" :label="local(state)" />
          <span v-if="windowLabel" class="text-ink-muted tabular-nums">{{ windowLabel }}</span>
        </div>
        <dl class="grid min-w-0 grid-cols-2 gap-2">
          <div v-for="metric in section" :key="metric.key" class="min-w-0 rounded-2xl bg-surface-2 px-4 py-3 [overflow-wrap:anywhere]"
            :class="{ 'col-span-2': proxy && metric.key === 'total_requests' }">
            <dt class="text-sm text-ink-muted">{{ local(metric.key === 'total_requests' ? `${target.kind}Requests` : metric.key) }}</dt>
            <dd class="mt-1 text-lg font-semibold tabular-nums" :data-stat="metric.key" :data-samples="metric.samples">{{ metric.value }}</dd>
            <dd v-if="metric.note" class="text-sm text-ink-muted">{{ metric.note }}</dd>
          </div>
        </dl>
      </template>
      <p class="text-sm text-ink-muted">{{ local(`${target.kind}Scope`) }}</p>
    </template>
    <button v-if="['error', 'partial', 'unavailable'].includes(state)" type="button" class="btn btn-secondary btn-sm justify-self-start"
      data-testid="stats-retry" @click="retry">{{ t('common.retry') }}</button>
  </section>
</template>
