<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PriorityCandidate, PriorityPerformanceScope } from '@/api/admin/priorityScheduling'
import { measuredMinutes } from './priorityDisplay'

const props = defineProps<{
  row: PriorityCandidate
  scope: PriorityPerformanceScope
  part: 'speed' | 'errors' | 'details'
  unavailable: boolean
}>()
const { t } = useI18n()
const metrics = computed(() => props.row.performance)
const http = computed(() => {
  const evidence = metrics.value?.upstream_error
  return evidence?.source === 'process_local_http_responses' ? evidence : undefined
})
const errorMinutes = computed(() => props.scope === 'model' ? props.row.error_window_minutes : measuredMinutes(metrics.value))
const errorRate = computed(() => {
  const e = http.value
  if (!e || !Number.isSafeInteger(e.total) || e.total <= 0 ||
    !Number.isSafeInteger(e.failures) || e.failures < 0 || e.failures > e.total || !Number.isFinite(e.percent)) return null
  return 100 * e.failures / e.total
})

function metric(value: number | null | undefined, samples: number | undefined, unit: string) {
  if (!Number.isSafeInteger(samples) || !samples || samples < 0 || value == null || !Number.isFinite(value) ||
    value < 0 || (unit === '%' && value > 100)) return '—'
  return unit === 's' ? `${(value / 1000).toFixed(2)}s` : `${value.toFixed(1)}${unit}`
}
</script>

<template>
  <span v-if="unavailable || metrics?.statistics_status === 'unavailable'" class="text-muted">{{ t('accountPerformance.unavailable') }}</span>
  <span v-else-if="metrics?.statistics_status === 'pending' || (!metrics && row.history_status === 'loading')" class="text-muted">{{ t('accountPerformance.preparing') }}</span>
  <span v-else-if="!metrics" class="text-muted">{{ t('accountPerformance.uncollected') }}</span>
  <template v-else-if="part === 'speed'">
    <span v-if="!metrics.ttft_samples && !metrics.tps_samples" class="text-sm text-muted">{{ t('priorityScheduling.performanceScope.noUsage') }}</span>
    <div v-else class="grid grid-cols-2 gap-2 text-sm tabular-nums">
      <div data-metric="ttft">
        TTFT {{ metric(metrics.avg_ttft_ms, metrics.ttft_samples, 's') }}
        <p class="cell-note">{{ metrics.ttft_samples ?? '—' }} {{ t('priorityScheduling.samples') }}</p>
      </div>
      <div data-metric="tps">
        TPS {{ metric(metrics.avg_tps, metrics.tps_samples, '') }}
        <p class="cell-note">{{ metrics.tps_samples ?? '—' }} {{ t('priorityScheduling.samples') }}</p>
      </div>
    </div>
  </template>
  <div v-else-if="part === 'errors'" data-metric="upstream" class="text-sm tabular-nums">
    <span v-if="errorRate == null" class="text-muted">{{ t(http?.total === 0 ? 'priorityScheduling.errorNoSamples' : 'accountPerformance.uncollected') }}</span>
    <template v-else>{{ errorRate.toFixed(1) }}% · {{ http?.failures }} / {{ http?.total }}</template>
    <p v-if="http" class="cell-note">
      {{ t('accountPerformance.localSample') }}
      <template v-if="errorMinutes && errorMinutes > 0"> · {{ errorMinutes }} {{ t('common.minutes') }}</template>
    </p>
  </div>
  <div v-else class="space-y-1 text-sm tabular-nums">
    <p data-metric="cache">
      {{ t('accountPerformance.avgCache') }} {{ metric(metrics.avg_cache_percent, metrics.cache_samples, '%') }} ·
      {{ metrics.cache_samples ?? '—' }} {{ t('priorityScheduling.samples') }}
    </p>
    <p data-metric="degradation">
      {{ t('priorityScheduling.performanceScope.accountQuality') }} {{ metric(metrics.degradation_percent, metrics.quality_samples, '%') }} ·
      {{ metrics.quality_samples ?? '—' }} {{ t('priorityScheduling.samples') }}
    </p>
    <p v-if="scope === 'model' && errorRate != null && row.error_rate != null && row.error_smoothed_rate != null">
      {{ t('priorityScheduling.performanceScope.smoothed') }} {{ (100 * row.error_smoothed_rate).toFixed(1) }}%
    </p>
    <p v-if="http?.window_complete === false" class="text-muted">{{ t('accountPerformance.partialHistory') }}</p>
    <p v-if="metrics.paused">{{ t('accountPerformance.paused') }}</p>
  </div>
</template>
