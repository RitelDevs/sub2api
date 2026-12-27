<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { OpsDashboardOverview, OpsMetricThresholds } from '@/api/admin/ops'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import DashboardFilters from '@/features/ops-dashboard/header/DashboardFilters.vue'
import HealthSummary from '@/features/ops-dashboard/header/HealthSummary.vue'
import LatencyMetric from '@/features/ops-dashboard/header/LatencyMetric.vue'
import RealtimeTraffic from '@/features/ops-dashboard/header/RealtimeTraffic.vue'
import SystemHealth from '@/features/ops-dashboard/header/SystemHealth.vue'
import { colors } from '@/features/ops-dashboard/header/metricColors'
import { useRequestMetrics } from '@/features/ops-dashboard/header/useRequestMetrics'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { formatNumber } from '@/utils/format'
import type { OpsRequestDetailsPreset } from './OpsRequestDetailsModal.vue'

interface Props {
  overview?: OpsDashboardOverview | null
  platform: string
  groupId: number | null
  timeRange: string
  loading: boolean
  lastUpdated: Date | null
  thresholds?: OpsMetricThresholds | null // 阈值配置
  autoRefreshEnabled?: boolean
  autoRefreshCountdown?: number
  fullscreen?: boolean
  customStartTime?: string | null
  customEndTime?: string | null
}

interface Emits {
  (e: 'update:platform', value: string): void
  (e: 'update:group', value: number | null): void
  (e: 'update:timeRange', value: string): void
  (e: 'update:customTimeRange', startTime: string, endTime: string): void
  (e: 'openRequestDetails', preset?: OpsRequestDetailsPreset): void
  (e: 'openErrorDetails', kind: 'request' | 'upstream'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const { t } = useI18n()
const metrics = useRequestMetrics(props)
const definitions = computed(() => [
  [t('admin.ops.realtime.title'), 'qps'],
  ...metrics.value.map(metric => [metric.label, metric.help]),
  [t('admin.ops.outputTps'), 'outputTps'],
  ['CPU', 'cpu'], [t('admin.ops.memory'), 'memory'], [t('admin.ops.db'), 'db'], ['Redis', 'redis'],
  [t('admin.ops.goroutines'), 'goroutines'], [t('admin.ops.jobs'), 'jobs']
])

function applyCustomRange(start: string, end: string) {
  // The dashboard needs both timestamps before it builds the custom query.
  emit('update:customTimeRange', start, end)
  emit('update:timeRange', 'custom')
}

function openDetails(metric: typeof metrics.value[number]) {
  if ('preset' in metric) emit('openRequestDetails', metric.preset)
  else emit('openErrorDetails', metric.key)
}
</script>

<template>
  <div class="open-page ops-overview">
    <DashboardFilters
      v-if="!fullscreen"
      :platform="platform" :group-id="groupId" :time-range="timeRange"
      :custom-start-time="customStartTime" :custom-end-time="customEndTime"
      @platform="emit('update:platform', $event)" @group="emit('update:group', $event)"
      @range="emit('update:timeRange', $event)" @custom="applyCustomRange"
    >
      <div class="refresh-state text-sm text-ink-muted">
        <span role="status">{{ loading ? t('admin.ops.loadingText') : lastUpdated ? formatTimestamp(lastUpdated) : t('admin.ops.noData') }}</span>
        <span v-if="autoRefreshEnabled" role="timer"> · {{ t('admin.ops.autoRefreshRemaining', { seconds: autoRefreshCountdown }) }}</span>
      </div>
    </DashboardFilters>

    <div v-show="overview" class="ops-lead">
      <HealthSummary v-if="overview" :overview="overview" :fullscreen="fullscreen" />
      <RealtimeTraffic :platform="platform" :group-id="groupId" :time-range="timeRange" :last-updated="lastUpdated" />
    </div>

    <template v-if="overview">
      <div class="ops-metrics">
        <section
          v-for="metric in metrics" :key="metric.key" class="open-section"
          :class="{ speed: metric.key === 'duration' || metric.key === 'ttft' }" :data-metric="metric.key"
        >
          <header>
            <h2 class="font-semibold">{{ metric.label }}</h2>
            <button
              v-if="!fullscreen" class="btn btn-ghost btn-sm" type="button" aria-haspopup="dialog"
              :aria-label="`${metric.label} · ${t('admin.ops.requestDetails.details')}`" @click="openDetails(metric)"
            >{{ t('admin.ops.requestDetails.details') }}</button>
          </header>
          <LatencyMetric
            v-if="metric.key === 'duration' || metric.key === 'ttft'" :kind="metric.key"
            :metric="overview[metric.key]" :limit="thresholds?.ttft_p99_ms_max"
          />
          <template v-else>
            <div v-if="metric.key !== 'requests'" class="ritel-number-display mt-2 text-3xl" :class="metric.color">
              {{ metric.value == null ? '-' : `${metric.value.toFixed(metric.key === 'sla' ? 3 : 2)}%` }}
            </div>
            <QuotaBar
              v-if="metric.key === 'sla' && metric.value != null" class="mt-3" :value="metric.value"
              :label="metric.label" :tone="metric.color === colors.critical ? 'danger' : 'blue'"
            />
            <dl class="mt-3 space-y-1 text-sm">
              <div v-for="[label, value] in metric.rows" :key="label" class="flex justify-between gap-2">
                <dt class="text-ink-muted">{{ label }}</dt>
                <dd class="font-bold">{{ value }}</dd>
              </div>
            </dl>
          </template>
        </section>

        <section class="open-section speed" data-testid="output-tps-card">
          <header><AppHeading as="h2" variant="minor">{{ t('admin.ops.outputTps') }}</AppHeading></header>
          <div class="mt-2 flex flex-wrap items-baseline gap-2">
            <span class="ritel-number-display text-3xl" data-testid="output-tps-p50">{{ overview.output_tps?.p50?.toFixed(1) ?? '—' }}</span>
            <span class="text-sm font-bold text-ink-muted">tok/s (P50)</span>
          </div>
          <dl class="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-sm text-ink-muted">
            <div v-for="key in ['p5', 'p10', 'avg'] as const" :key="key" class="flex flex-wrap items-baseline gap-x-1">
              <dt>{{ key === 'avg' ? 'Avg' : key.toUpperCase() }}</dt>
              <dd><strong class="text-ink" :data-testid="`output-tps-${key}`">{{ overview.output_tps?.[key]?.toFixed(1) ?? '—' }}</strong> tok/s</dd>
            </div>
          </dl>
          <p class="mt-3 text-sm text-ink-muted" data-testid="output-tps-samples">
            {{ t('admin.ops.outputTpsSamples', { count: overview.output_tps == null ? '—' : formatNumber(overview.output_tps.sample_count) }) }}
          </p>
        </section>
      </div>
      <SystemHealth :metrics="overview.system_metrics" :jobs="overview.job_health" :fullscreen="fullscreen" />
      <details v-if="!fullscreen" class="text-sm">
        <summary class="w-fit rounded-2xl font-semibold">{{ t('latencyObservability.definitions') }}</summary>
        <p class="pt-3 text-ink-muted" data-testid="usage-count-semantics">{{ t('admin.ops.metricAccuracy.usageSemantics') }}</p>
        <dl class="grid gap-4 py-3 sm:grid-cols-2 xl:grid-cols-3">
          <div v-for="[name, key] in definitions" :key="key">
            <dt class="font-semibold">{{ name }}</dt>
            <dd class="text-ink-muted">{{ t(`admin.ops.tooltips.${key}`) }}</dd>
          </div>
        </dl>
      </details>
    </template>
  </div>
</template>

<style scoped>
.ops-overview { overflow-wrap: anywhere; }
.refresh-state { grid-column: 1 / -1; }
.ops-lead, .ops-metrics { display: grid; gap: var(--ritel-gap); grid-template-columns: minmax(0, 1fr); }
.ops-metrics > section { padding: 18px 20px 22px; }
.ops-metrics header { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 40px; }
.ops-metrics header button { flex-shrink: 0; padding-inline: 10px; }
.ops-overview :deep(.btn-sm) { min-width: 44px; min-height: 44px; }
@media (min-width: 680px) {
  .ops-lead { grid-template-columns: minmax(min(42%, 18rem), 1fr) minmax(0, 1.8fr); }
  .ops-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ops-metrics > :last-child { grid-column: 1 / -1; }
}
@media (min-width: 1100px) {
  .refresh-state { grid-column: auto; align-self: center; padding-top: 24px; text-align: end; }
}
@media (min-width: 1240px) {
  .ops-metrics { grid-template-columns: repeat(12, minmax(0, 1fr)); }
  .ops-metrics > section { grid-column: span 3; }
  .ops-metrics > .speed { grid-column: span 4; }
}
</style>
