<template>
  <section class="card card-body pulse-card">
    <header>
      <AppHeading as="h2" variant="section">{{ t('channelMonitorV2.matrix.title') }}</AppHeading>
      <span class="text-ink-muted">{{ bucketLabel }}</span>
      <button v-if="zoomed" type="button" class="btn btn-secondary btn-sm ml-auto" @click="resetMatrixZoom">{{ t('channelMonitorV2.matrix.resetZoom') }}</button>
    </header>

    <div v-if="rows.length" ref="scrollRef" class="matrix-scroll" :title="t('channelMonitorV2.matrix.wheelZoomX')" @wheel="onMatrixWheel">
      <div class="matrix-table" :class="{ 'has-tps': showThroughput }" :style="tableStyle">
        <div class="matrix-header matrix-row">
          <span>{{ t('channelMonitorV2.matrix.dimension') }}</span>
          <span>{{ t('channelMonitorV2.metrics.successRate') }}</span>
          <span>{{ t('channelMonitorV2.metrics.ttft') }}</span>
          <span v-if="showThroughput">{{ t('channelMonitorV2.metrics.tps') }}</span>
          <span>{{ t('channelMonitorV2.metrics.cacheRate') }}</span>
          <span class="pulse-axis"><i>{{ axisStart }}</i><i>{{ axisEnd }}</i></span>
        </div>
        <div v-for="entry in alignedRows" :key="rowKey(entry.row)" class="matrix-row">
          <div class="dimension-cell" :title="rowLabel(entry.row)">
            <span :class="['status-dot', cellClass(entry.row.health, entry.row.metrics.request_count)]"></span>
            <strong>{{ rowLabel(entry.row) }}</strong>
          </div>
          <span :data-label="t('channelMonitorV2.metrics.successRate')">{{ successRate(entry.row.metrics) }}</span>
          <span :data-label="t('channelMonitorV2.metrics.ttft')" :title="latencyPrivacy(entry.row.metrics.ttft)">{{ formatMs(entry.row.metrics.ttft.p50_ms) }}</span>
          <span v-if="showThroughput" :data-label="t('channelMonitorV2.metrics.tps')" :title="exactTps(entry.row.metrics.tpm)">{{ formatTps(entry.row.metrics.tpm) }}</span>
          <span :data-label="t('channelMonitorV2.metrics.cacheRate')">{{ formatPercent(entry.row.metrics.cache_rate) }}</span>
          <div class="pulse-track" :style="pulseStyle">
            <span
              v-for="slot in entry.slots"
              :key="slot.start"
              class="pulse-cell"
              :class="slot.bucket ? [cellClass(slot.bucket.health, slot.bucket.metrics.request_count), 'has-data'] : 'health-unknown'"
              tabindex="0"
              role="img"
              :aria-label="slot.bucket ? bucketTooltip(slot.bucket) : t('channelMonitorV2.matrix.noTrafficAt', { time: formatBucketRange(slot.start) })"
              @mouseenter="showTooltip($event, slot)"
              @mousemove="moveTooltip($event)"
              @mouseleave="hideTooltip"
              @focus="showTooltip($event, slot)"
              @blur="hideTooltip"
            ></span>
          </div>
        </div>
      </div>
    </div>
    <EmptyState v-else :title="t('channelMonitorV2.matrix.emptyTitle')" />

    <div v-if="rows.length" class="pulse-legend" :aria-label="t('channelMonitorV2.matrix.legendAria')">
      <span><i class="status-dot health-score10"></i>{{ t('channelMonitorV2.matrix.healthyLegend') }}</span>
      <span><i class="status-dot health-score6"></i>{{ t('channelMonitorV2.matrix.warningLegend') }}</span>
      <span><i class="status-dot health-score2"></i>{{ t('channelMonitorV2.matrix.criticalLegend') }}</span>
      <span><i class="status-dot health-unknown"></i>{{ t('channelMonitorV2.matrix.unknownLegend') }}</span>
    </div>

    <Teleport to="body">
      <div v-if="floatingTooltip.visible" class="pulse-tooltip" :style="{ left: `${floatingTooltip.x}px`, top: `${floatingTooltip.y}px` }" role="tooltip">
        <span v-for="(line, index) in floatingTooltip.lines" :key="`${index}:${line}`">{{ line }}</span>
      </div>
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import { useI18n } from 'vue-i18n'
import { computed, reactive, ref, watch } from 'vue'
import type {
  LatencyMetric,
  MonitorCoverage,
  MonitorHealth,
  MonitorMatrixBucket,
  MonitorMatrixRow,
  MonitorMetric,
} from '@/api/channelMonitorV2'
import EmptyState from '@/components/common/EmptyState.vue'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'
import {
  formatLatencyPrivacy,
  formatMonitorMs,
  formatMonitorPercent,
  formatMonitorSuccessRateFromError,
  formatMonitorThroughput,
  formatMonitorTokensPerSecond,
  tokensPerSecondFromTpm,
  healthModeScore,
  healthScoreClass,
} from '@/features/channel-monitor-v2/monitorFormat'
import {
  applyWheelZoom,
  clientXRatio,
  isZoomed,
  resetZoom,
  sliceByZoom,
  type ZoomState,
} from '@/features/channel-monitor-v2/monitorZoom'

type HealthMode = 'overall' | 'success' | 'ttft' | 'cache'
const { t, locale } = useI18n()
const { providerLabel } = useChannelMonitorFormat()

const props = withDefaults(
  defineProps<{
    rows: MonitorMatrixRow[]
    coverage: MonitorCoverage
    healthMode: HealthMode
    /** When false, RPM/TPM are omitted from tooltips (user scale privacy). */
    showThroughput?: boolean
    showGroupDetails?: boolean
  }>(),
  { showThroughput: true, showGroupDetails: true },
)

type AlignedSlot = { start: string; bucket?: MonitorMatrixBucket }

const floatingTooltip = reactive({
  visible: false,
  x: 0,
  y: 0,
  lines: [] as string[],
})

const scrollRef = ref<HTMLElement | null>(null)
const zoom = ref<ZoomState>(resetZoom())
const zoomed = computed(() => isZoomed(zoom.value))

const allBucketStarts = computed(() => {
  // X-axis always spans the UI-selected range [requested_start, requested_end).
  // Partial backfill leaves empty cells until coverage_start/data_through fill in.
  const step = Math.max(60, props.coverage.bucket_seconds) * 1000
  const requestedStart = new Date(props.coverage.requested_start).getTime()
  const requestedEndRaw = props.coverage.requested_end
    ? new Date(props.coverage.requested_end).getTime()
    : NaN
  // Fallback for older payloads without requested_end.
  const dataThrough = new Date(props.coverage.data_through).getTime()
  const end = Number.isFinite(requestedEndRaw) && requestedEndRaw > requestedStart
    ? requestedEndRaw
    : dataThrough
  if (![requestedStart, end].every(Number.isFinite) || requestedStart >= end) return []
  const starts: string[] = []
  for (let cursor = Math.floor(requestedStart / step) * step; cursor < end; cursor += step) {
    starts.push(new Date(cursor).toISOString())
  }
  return starts
})
/** Visible bucket window after X zoom (cursor-centered), not always the tail. */
const bucketStarts = computed(() => sliceByZoom(allBucketStarts.value, zoom.value))
const tableStyle = computed(() => ({
  '--bucket-count': String(Math.max(1, bucketStarts.value.length)),
  minWidth: zoomed.value ? `calc(260px + ${pulseMinWidth.value})` : '0',
}))
const pulseMinWidth = computed(() => {
  const count = Math.max(1, bucketStarts.value.length)
  if (!zoomed.value) return '0px'
  // Zoom in = fewer columns + wider min cell (span shrinks → intensity grows).
  const intensity = Math.min(12, Math.round((1 - zoom.value.span) / 0.08))
  const width = 6 + intensity * 4
  const gap = intensity >= 4 ? 3 : 2
  return `${count * width + Math.max(0, count - 1) * gap}px`
})
const pulseStyle = computed(() => {
  const count = Math.max(1, bucketStarts.value.length)
  const intensity = zoomed.value ? Math.min(12, Math.round((1 - zoom.value.span) / 0.08)) : 0
  const gapPx = !zoomed.value ? (count > 24 ? 1 : 2) : intensity >= 4 ? 3 : 2
  const heightPx = 28
  // Unzoomed: equal flex fractions. Zoomed: enforce growing min width so blocks lengthen.
  const minCell = !zoomed.value ? '0' : `${6 + intensity * 4}px`
  return {
    gridTemplateColumns: `repeat(${count}, minmax(${minCell}, 1fr))`,
    gap: `${gapPx}px`,
    height: `${heightPx}px`,
    minWidth: pulseMinWidth.value,
  }
})
const axisStart = computed(() =>
  bucketStarts.value.length ? formatAxisTime(bucketStarts.value[0]) : ''
)
const axisEnd = computed(() =>
  bucketStarts.value.length ? formatAxisTime(bucketStarts.value[bucketStarts.value.length - 1]) : ''
)
const bucketLabel = computed(() => {
  const minutes = props.coverage.bucket_seconds / 60
  if (minutes < 60) return t('channelMonitorV2.bucket.minutes', { count: minutes })
  const hours = minutes / 60
  if (hours < 24) return t('channelMonitorV2.bucket.hours', { count: hours })
  return t('channelMonitorV2.bucket.days', { count: hours / 24 })
})

/** Shared ISO start → column index for the visible window (rebuilt when zoom/coverage changes). */
const bucketStartIndex = computed(() => {
  const map = new Map<string, number>()
  bucketStarts.value.forEach((start, index) => map.set(start, index))
  return map
})

/** Pre-aligned sparse slots per row so wheel zoom does not rebuild Maps every paint. */
const alignedRows = computed(() => {
  const starts = bucketStarts.value
  const indexByStart = bucketStartIndex.value
  return props.rows.map((row) => {
    const slots: AlignedSlot[] = starts.map((start) => ({ start }))
    for (const bucket of row.buckets || []) {
      const key = new Date(bucket.bucket_start).toISOString()
      const index = indexByStart.get(key)
      if (index != null) slots[index] = { start: starts[index], bucket }
    }
    return { row, slots }
  })
})

function onMatrixWheel(event: WheelEvent) {
  const track = scrollRef.value
  const target = event.target as HTMLElement | null
  const pulse = target?.closest('.pulse-track') as HTMLElement | null
  const overMatrix = Boolean(target?.closest('.matrix-scroll'))
  // Plain vertical wheel over the matrix zooms X (narrower range → wider cells).
  // Shift+wheel or horizontal delta pans; leave non-matrix page scroll alone.
  const isPan = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)
  if (!overMatrix && !pulse) return
  // When not zoomed and user scrolls vertically outside pulse, still zoom if over matrix body.
  if (!overMatrix && !isPan) return
  event.preventDefault()
  const ratioEl = pulse || track
  const ratio = clientXRatio(event.clientX, ratioEl)
  zoom.value = applyWheelZoom(zoom.value, event, ratio)
}

function resetMatrixZoom() {
  zoom.value = resetZoom()
}

watch(
  () => [
    props.coverage.requested_start,
    props.coverage.requested_end,
    props.coverage.coverage_start,
    props.coverage.data_through,
    props.coverage.bucket_seconds,
  ],
  () => {
    zoom.value = resetZoom()
  },
)

function cellClass(health: MonitorHealth, requestCount: number): string {
  return healthScoreClass(health, props.healthMode, requestCount)
}

function rowLabel(row: MonitorMatrixRow): string {
  const parts = [providerLabel(row.platform) || row.platform]
  if (row.group_name || row.group_id) parts.push(props.showGroupDetails !== false ? row.group_name || `#${row.group_id}` : t('consoleFields.channel', { id: row.group_id }))
  if (row.model) parts.push(row.model === '__other__' ? t('channelMonitorV2.otherModels') : row.model)
  return parts.join(' / ')
}

function rowKey(row: MonitorMatrixRow): string {
  return [row.platform, row.group_id || 0, row.model || ''].join(':')
}

function successRate(metrics: MonitorMetric): string {
  // Empty traffic: no request count and no throughput signal.
  // When throughput is hidden for privacy, still show success from error_rate.
  const noCount = metrics.request_count <= 0
  const noTP = (metrics.rpm || 0) <= 0 && (metrics.tpm || 0) <= 0
  if (noCount && noTP && props.showThroughput) return '-'
  return formatMonitorSuccessRateFromError(metrics.error_rate)
}

function formatScore(health: MonitorHealth): string {
  const score = healthModeScore(health, props.healthMode)
  if (score == null) return '—'
  return `${Math.round(score)}`
}

function bucketTooltip(bucket: MonitorMatrixBucket): string {
  return bucketTooltipLines(bucket).join('\n')
}

function bucketTooltipLines(bucket: MonitorMatrixBucket): string[] {
  const metrics = bucket.metrics
  const lines = [
    formatBucketRange(bucket.bucket_start),
    t('channelMonitorV2.matrix.scoreLine', { score: formatScore(bucket.health) }),
    t('channelMonitorV2.metrics.successRateValue', { value: successRate(metrics) }),
    t('channelMonitorV2.metrics.ttftValue', { value: latencyPrivacy(metrics.ttft) }),
  ]
  if (props.showThroughput) {
    lines.push(t('channelMonitorV2.metrics.tpsValue', { value: formatTps(metrics.tpm) }))
  }
  lines.push(
    t('channelMonitorV2.metrics.cacheRateValue', { value: formatPercent(metrics.cache_rate) }),
    t('channelMonitorV2.metrics.errorRateValue', { value: formatPercent(metrics.error_rate) }),
  )
  if (props.showThroughput) {
    lines.push(t('channelMonitorV2.metrics.rpmValue', { value: formatRate(metrics.rpm) }))
  }
  lines.push(t('channelMonitorV2.metrics.durationValue', { value: latencyPrivacy(metrics.duration) }))
  return lines
}
function emptyTooltipLines(start: string): string[] {
  return [formatBucketRange(start), t('channelMonitorV2.matrix.noTraffic')]
}

function showTooltip(event: MouseEvent | FocusEvent, slot: AlignedSlot) {
  floatingTooltip.lines = slot.bucket ? bucketTooltipLines(slot.bucket) : emptyTooltipLines(slot.start)
  floatingTooltip.visible = true
  positionTooltip(event)
}

function moveTooltip(event: MouseEvent) {
  if (!floatingTooltip.visible) return
  positionTooltip(event)
}

function hideTooltip() {
  floatingTooltip.visible = false
}

// 提示框居中在指针上方，左右各留出半个框的宽度。
function keepInside(x: number) {
  return Math.max(150, Math.min(window.innerWidth - 150, x))
}

function positionTooltip(event: MouseEvent | FocusEvent) {
  if ('clientX' in event) {
    floatingTooltip.x = keepInside(event.clientX)
    floatingTooltip.y = Math.min(window.innerHeight - 12, Math.max(12, event.clientY)) - 12
    return
  }
  const target = event.target as HTMLElement | null
  const rect = target?.getBoundingClientRect()
  if (!rect) return
  floatingTooltip.x = keepInside(rect.left + rect.width / 2)
  floatingTooltip.y = rect.top - 10
}

function latencyPrivacy(metric: LatencyMetric) {
  return formatLatencyPrivacy(metric.p50_ms, metric.p90_ms, metric.avg_ms, metric.p95_ms)
}

function formatPercent(value: number) {
  return formatMonitorPercent(value)
}

function formatRate(value: number) {
  return formatMonitorThroughput(value)
}

function formatTps(tpm: number | null | undefined) {
  return formatMonitorTokensPerSecond(tpm)
}

function exactTps(tpm: number | null | undefined) {
  const tps = tokensPerSecondFromTpm(tpm)
  return Intl.NumberFormat(locale.value || undefined, { maximumFractionDigits: 3 }).format(tps)
}

function formatMs(value: number | null) {
  return formatMonitorMs(value)
}

function formatAxisTime(value: string) {
  return new Intl.DateTimeFormat(locale.value || undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function formatBucketRange(value: string) {
  const start = new Date(value)
  const end = new Date(start.getTime() + props.coverage.bucket_seconds * 1000)
  return `${formatAxisTime(start.toISOString())} - ${new Intl.DateTimeFormat(locale.value || undefined, { hour: '2-digit', minute: '2-digit' }).format(end)}`
}
</script>

<style scoped src="./health.css"></style>
<style scoped>
.pulse-card { display: grid; min-width: 0; gap: 18px; }
header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 14px; }
.matrix-scroll { max-width: 100%; max-height: min(60vh, 560px); overflow: auto; }
.matrix-row { --columns: minmax(170px, 1.3fr) 76px 76px 76px; display: grid; grid-template-columns: var(--columns) minmax(120px, 3fr); align-items: center; gap: 12px 16px; min-height: 52px; font-variant-numeric: tabular-nums; }
.has-tps .matrix-row { --columns: minmax(170px, 1.3fr) 76px 76px 84px 76px; }
.matrix-header { position: sticky; z-index: 1; top: 0; min-height: 36px; background: var(--ritel-surface-1); color: var(--ritel-muted); font-size: .875rem; }
.pulse-axis { display: flex; justify-content: space-between; gap: 12px; }
.pulse-axis i { font-style: normal; }
.dimension-cell { display: flex; min-width: 0; align-items: center; gap: 10px; }
.dimension-cell strong { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.pulse-track { display: grid; min-width: 0; }
.pulse-cell { min-width: 0; border-radius: 6px; }
.pulse-cell.has-data { cursor: help; }
.pulse-cell.has-data:is(:hover, :focus-visible) { transform: scaleY(1.14); }
.pulse-legend { display: flex; flex-wrap: wrap; gap: 6px 20px; color: var(--ritel-muted); font-size: .875rem; }
.pulse-legend span { display: inline-flex; align-items: center; gap: 8px; }
.pulse-tooltip { position: fixed; z-index: 100; display: grid; width: max-content; max-width: 288px; padding: 14px 18px; border-radius: 22px; background: var(--ritel-surface-2); box-shadow: var(--ritel-lift); font-size: .875rem; pointer-events: none; transform: translate(-50%, -100%); }
.pulse-tooltip span:first-child { font-weight: 600; }
@media (max-width: 767px) {
  .matrix-scroll { max-height: none; }
  .matrix-table { min-width: 0 !important; }
  .matrix-header { display: none; }
  .matrix-row, .has-tps .matrix-row { grid-template-columns: repeat(auto-fit, minmax(72px, 1fr)); padding-block: 14px; }
  .dimension-cell, .pulse-track { grid-column: 1 / -1; }
  .matrix-row > [data-label]::before { display: block; color: var(--ritel-muted); font-size: .8125rem; content: attr(data-label); }
}
</style>
