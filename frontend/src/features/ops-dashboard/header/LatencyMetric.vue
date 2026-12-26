<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { OpsPercentiles } from '@/api/admin/ops'
import { upperLimitColor } from './metricColors'

const props = defineProps<{
  kind: 'duration' | 'ttft'
  metric?: OpsPercentiles
  limit?: number | null
}>()
const { t } = useI18n()
const method = computed(() => props.metric?.percentile_method ?? 'unavailable')

function label(percentile: string) {
  if (method.value === 'legacy_subwindow_approx') {
    const key = percentile === 'P95' || percentile === 'P99' ? 'subwindowMax' : 'weightedApprox'
    return t(`admin.ops.metricAccuracy.${key}`, { percentile })
  }
  if (method.value === 'partial_raw') return t('admin.ops.metricAccuracy.partialLabel', { percentile })
  return percentile
}
function value(ms?: number | null) {
  return method.value === 'unavailable' ? '--' : ms ?? '--'
}
function color(ms?: number | null) {
  return props.kind === 'ttft' ? upperLimitColor(ms ?? null, props.limit) : 'text-ink'
}
const rows = computed(() => [
  { label: label('P95'), ms: props.metric?.p95_ms },
  { label: label('P90'), ms: props.metric?.p90_ms },
  { label: label('P50'), ms: props.metric?.p50_ms },
  { label: 'Avg', ms: props.metric?.avg_ms },
  { label: 'Max', ms: props.metric?.max_ms }
])
</script>

<template>
  <div class="mt-2 flex flex-wrap items-baseline gap-2">
    <span class="ritel-number-display text-3xl" :class="color(metric?.p99_ms)">{{ value(metric?.p99_ms) }}</span>
    <span class="text-sm font-bold text-ink-muted">ms ({{ label('P99') }})</span>
  </div>
  <dl class="mt-3 grid gap-x-3 gap-y-1 text-sm" :class="method === 'raw_exact' ? 'grid-cols-2' : 'grid-cols-1'">
    <div v-for="row in rows" :key="row.label" class="flex flex-wrap items-baseline gap-x-1 text-ink-muted">
      <dt>{{ row.label }}</dt>
      <dd><strong :class="color(row.ms)">{{ value(row.ms) }}</strong> ms</dd>
    </div>
  </dl>
  <div class="mt-3 text-sm text-ink-muted" :data-testid="`${kind}-accuracy`" :title="t(`admin.ops.metricAccuracy.${method}`)">
    <div>{{ t('admin.ops.metricAccuracy.samples', { count: metric?.sample_count ?? '--' }) }}</div>
    <p v-if="method !== 'raw_exact'">{{ t(`admin.ops.metricAccuracy.${method}`) }}</p>
  </div>
</template>
