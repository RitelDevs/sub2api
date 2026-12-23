<template>
  <component
    :is="enableTimingDetails ? 'button' : 'div'"
    :type="enableTimingDetails ? 'button' : undefined"
    class="grid grid-cols-[0.25rem_max-content_max-content] items-baseline gap-x-2 gap-y-0.5 text-left text-sm"
    :class="{ 'hover:opacity-80': enableTimingDetails }"
    :aria-label="enableTimingDetails ? t('requestTiming.title') : undefined"
    @click="enableTimingDetails && $emit('open')"
  >
    <span
      data-testid="latency-bar"
      class="col-start-1 row-start-1 w-1 self-stretch rounded-full bg-gradient-to-b from-30% via-50% to-70%"
      :class="[
        showCacheRate ? 'row-span-4' : 'row-span-3',
        LATENCY_BAR_FROM_CLASSES[health.first],
        LATENCY_BAR_VIA_CLASSES[health.duration],
        LATENCY_BAR_TO_CLASSES[health.tps],
      ]"
      :style="cacheRateBarStyle"
      aria-hidden="true"
    />
    <template v-for="reading in readings" :key="reading.position">
      <span class="usage-muted col-start-2" :class="reading.position">
        {{ reading.label }}<span v-if="reading.legacy" class="sr-only">{{ reading.legacy }}</span>
      </span>
      <span
        class="col-start-3"
        :class="[reading.position, reading.severity ? ['font-medium tabular-nums', LATENCY_TEXT_CLASSES[reading.severity]] : 'usage-muted']"
        :data-testid="reading.testId"
        :title="reading.title"
      >{{ reading.value ?? '-' }}</span>
    </template>
  </component>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UsageLog } from '@/types'
import {
  LATENCY_BAR_FROM_CLASSES, LATENCY_BAR_TO_CLASSES, LATENCY_BAR_VIA_CLASSES, LATENCY_TEXT_CLASSES,
  durationSeverity, firstTokenSeverity, tpsSeverity, type LatencySeverity,
} from '@/utils/latencyHealth'
import { formatUsageOutputTps, usageOutputTps } from '@/utils/usageTps'
import { cacheRateDisplay, formatDuration } from './usageTableFormat'

const props = defineProps<{ row: UsageLog; enableTimingDetails: boolean; showCacheRate: boolean }>()
defineEmits<{ open: [] }>()
const { t } = useI18n()

// Only measured server boundaries include the recorded queue overlap. TPS always uses the original duration.
const timing = computed(() => {
  const { row } = props
  const server = row.queue_timing?.status === 'measured' ? row.queue_timing : null
  return {
    measured: server !== null,
    first: server ? server.server_first_token_ms : row.first_token_ms,
    duration: server ? server.server_duration_ms : row.duration_ms,
    tps: usageOutputTps(row),
  }
})
const health = computed(() => {
  const { first, duration, tps } = timing.value
  const total = durationSeverity(duration ?? 0)
  return {
    first: first == null ? total : firstTokenSeverity(first),
    duration: total,
    tps: tps == null ? total : tpsSeverity(tps),
  }
})

interface Reading {
  position: string
  label: string
  value?: string | null
  severity?: LatencySeverity
  title?: string
  legacy?: string
  testId?: string
}

const readings = computed(() => {
  const { measured, first, duration, tps } = timing.value
  const fullLabels = !props.enableTimingDetails && measured
  const legacy = !props.enableTimingDetails && !measured
  const rows: Reading[] = [
    {
      position: 'row-start-1', label: t(fullLabels ? 'usage.latencyFirstToken' : 'usage.latencyFirstTokenShort'),
      legacy: legacy ? t('requestTiming.legacyFirst') : undefined,
      value: formatDuration(first), severity: first == null ? undefined : health.value.first,
      title: t(measured && first != null ? 'usage.latencyFirstTokenHint' : 'requestTiming.legacyFirst'),
    },
    {
      position: 'row-start-2', label: t(fullLabels ? 'usage.latencyDuration' : 'usage.latencyDurationShort'),
      legacy: legacy ? t('requestTiming.legacyTotal') : undefined,
      value: formatDuration(duration), severity: health.value.duration,
      title: t(measured ? 'usage.latencyDurationHint' : 'requestTiming.legacyTotal'),
    },
    {
      position: 'row-start-3', label: t('usage.latencyTps'), testId: 'latency-tps',
      value: formatUsageOutputTps(props.row), severity: tps == null ? undefined : health.value.tps,
      title: tps == null ? undefined : t('usage.latencyTpsHint'),
    },
  ]
  if (props.showCacheRate) {
    const cache = cacheRateDisplay(props.row, t)
    rows.push({
      position: 'row-start-4', label: t('usage.latencyCacheRate'), testId: 'latency-cache-rate',
      value: cache?.value, severity: cache ? 'good' : undefined, title: cache?.title,
    })
  }
  return rows
})

// Preserve the three health stops when the fourth, always green cache row is visible.
const barColors: Record<LatencySeverity, string> = {
  good: '#10b981', warn: '#fbbf24', slow: '#f97316', critical: '#ef4444',
}
const cacheRateBarStyle = computed(() => {
  if (!props.showCacheRate) return undefined
  const first = barColors[health.value.first]
  const duration = barColors[health.value.duration]
  const tps = barColors[health.value.tps]
  const cache = barColors.good
  return {
    backgroundImage: `linear-gradient(to bottom, ${first} 22.5%, ${duration} 37.5%, ${tps} 52.5%, ${tps} 75%, ${cache} 75%, ${cache} 100%)`,
  }
})
</script>

<style scoped>
.usage-muted { color: var(--ritel-muted); }
</style>
