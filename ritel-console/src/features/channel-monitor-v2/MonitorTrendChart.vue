<template>
  <section class="grid min-w-0 gap-3" :class="{ 'card card-body': !compact }" :aria-label="t('channelMonitorV2.chart.title')">
    <header v-if="!compact" class="flex flex-wrap items-baseline gap-x-4 gap-y-2">
      <AppHeading as="h2" variant="section">{{ t('channelMonitorV2.chart.title') }}</AppHeading>
      <span class="text-ink-muted">{{ bucketLabel }}</span>
      <button v-if="zoomed" type="button" class="btn btn-secondary btn-sm" @click="resetChartZoom">{{ t('channelMonitorV2.chart.resetZoom') }}</button>
      <span v-for="item in legend" :key="item.label" class="inline-flex items-center gap-2 text-sm text-ink-muted first-of-type:ml-auto"><i class="h-2.5 w-2.5 rounded-full" :style="{ background: item.color }" />{{ item.label }}</span>
    </header>
    <div v-if="loading" class="skeleton h-[300px]" role="status" aria-busy="true" :aria-label="t('common.loading')" />
    <div v-else-if="chartData" ref="chartRef" class="relative min-w-0" :class="compact ? 'h-40' : 'h-[280px] sm:h-[320px]'" @wheel="onChartWheel">
      <Line :data="chartData" :options="chartOptions" />
    </div>
    <EmptyState v-else :title="t('channelMonitorV2.chart.emptyTitle')" />
  </section>
</template>

<script setup lang="ts">
import AppHeading from '@/components/common/AppHeading.vue'
import { useI18n } from 'vue-i18n'
import { useChartTheme } from '@/utils/chartTheme'
import { computed, ref, watch } from 'vue'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'
import { Line } from 'vue-chartjs'
import EmptyState from '@/components/common/EmptyState.vue'
import type { MonitorCoverage, MonitorMetric, MonitorHealth } from '@/api/channelMonitorV2'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { hasMonitorSamples } from './monitorCards'
import { formatMonitorMs, formatMonitorPercent } from '@/features/channel-monitor-v2/monitorFormat'
import {
  applyWheelZoom,
  clientXRatio,
  isZoomed,
  resetZoom,
  sliceByZoom,
  type ZoomState,
} from '@/features/channel-monitor-v2/monitorZoom'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler)
const { t } = useI18n()
const chartTheme = useChartTheme()

const props = defineProps<{
  trend: Array<{ bucket_start: string; metrics: MonitorMetric; health: MonitorHealth }>
  coverage: MonitorCoverage | null
  loading?: boolean
  compact?: boolean
}>()

// canvas 认不得 CSS 变量，先取出当前主题的实际颜色。
const colors = computed(() => {
  void chartTheme.value
  const style = getComputedStyle(document.documentElement)
  const read = (token: string) => style.getPropertyValue(token).trim() || 'currentColor'
  return { error: read('--ritel-danger'), cache: read('--ritel-leaf'), ttft: read('--ritel-blue') }
})
const legend = computed(() => [
  { label: t('channelMonitorV2.chart.errorLegend'), color: 'var(--ritel-danger)' },
  { label: t('channelMonitorV2.chart.cacheLegend'), color: 'var(--ritel-leaf)' },
  { label: t('channelMonitorV2.chart.ttftLegend'), color: 'var(--ritel-blue)' },
])

const chartRef = ref<HTMLElement | null>(null)
const zoom = ref<ZoomState>(resetZoom())
const zoomed = computed(() => isZoomed(zoom.value))

const bucketLabel = computed(() => {
  const seconds = props.coverage?.bucket_seconds || 60
  const minutes = seconds / 60
  if (minutes < 60) return t('channelMonitorV2.bucket.minutes', { count: minutes })
  const hours = minutes / 60
  if (hours < 24) return t('channelMonitorV2.bucket.hours', { count: hours })
  return t('channelMonitorV2.bucket.days', { count: hours / 24 })
})

// Keep empty slots in their real positions. Missing traffic is neither a zero
// error rate nor a data point that can be interpolated from its neighbours.
const visibleTrend = computed(() => {
  const byTime = new Map(props.trend.map(point => [Date.parse(point.bucket_start), point.metrics]))
  const start = Date.parse(props.coverage?.requested_start || '')
  const end = Date.parse(props.coverage?.requested_end || '')
  const step = (props.coverage?.bucket_seconds || 0) * 1000
  const count = step > 0 ? Math.ceil((end - start) / step) : 0
  const times = count > 0 && count <= 1000
    ? Array.from({ length: count }, (_, index) => start + index * step)
    : [...byTime.keys()]
  return sliceByZoom(times, zoom.value).map(time => {
    const metrics = byTime.get(time)
    return { time, metrics: metrics && hasMonitorSamples(metrics) ? metrics : null }
  })
})
const chartData = computed(() => {
  const points = visibleTrend.value
  if (!points.some(point => point.metrics)) return null
  const common = { fill: false, pointRadius: 2, pointHoverRadius: 4, pointHitRadius: 10, borderWidth: 2 }
  const { error, cache, ttft } = colors.value
  const rate = {
    ...common, yAxisID: 'yPct', borderColor: props.compact ? cache : error,
    label: t(props.compact ? 'channelMonitorV2.metrics.successRate' : 'channelMonitorV2.chart.errorDataset'),
    data: points.map(({ metrics }) => metrics ? (props.compact ? 1 - metrics.error_rate : metrics.error_rate) * 100 : null),
  }
  const latency = {
    ...common, yAxisID: 'yTtft', borderColor: ttft, label: t('channelMonitorV2.metrics.ttftP50'),
    data: points.map(({ metrics }) => metrics?.ttft.p50_ms ?? null),
  }
  const datasets = [rate, latency]
  if (!props.compact) datasets.splice(1, 0, {
    ...common, yAxisID: 'yPct', borderColor: cache, label: t('channelMonitorV2.chart.cacheDataset'),
    data: points.map(({ metrics }) => metrics ? metrics.cache_rate * 100 : null),
  })
  return {
    labels: points.map(({ time }) => formatTimestamp(time).slice(props.coverage?.bucket_seconds === 300 ? 11 : 5)),
    datasets,
  }
})

function onChartWheel(event: WheelEvent) {
  if (props.compact) return
  // Plain vertical wheel zooms X (narrower time range); shift/horizontal pans.
  event.preventDefault()
  const ratio = clientXRatio(event.clientX, chartRef.value)
  zoom.value = applyWheelZoom(zoom.value, event, ratio)
}

function resetChartZoom() {
  zoom.value = resetZoom()
}

watch(() => props.trend, () => {
  zoom.value = resetZoom()
})

const chartOptions = computed(() => {
  const { text, grid, tooltip } = chartTheme.value
  return {
    responsive: true,
    animation: false as const,
    maintainAspectRatio: false,
    interaction: { mode: 'index' as const, intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...tooltip,
        padding: 10,
        displayColors: true,
        callbacks: {
          label(ctx: { dataset: { label?: string; yAxisID?: string }; parsed: { y: number | null } }) {
            const label = ctx.dataset.label || ''
            const y = ctx.parsed.y
            if (y == null) return `${label}: -`
            if (ctx.dataset.yAxisID === 'yPct') {
              return `${label}: ${formatMonitorPercent(y / 100)}`
            }
            return `${label}: ${formatMonitorMs(y)}`
          },
        },
      },
    },
    scales: {
      x: {
        border: { color: chartTheme.value.grid },
        ticks: { color: text, maxRotation: 0, autoSkip: true, maxTicksLimit: 6, autoSkipPadding: 18, font: { size: 13 } },
        grid: { display: false },
      },
      yPct: {
        border: { color: chartTheme.value.grid },
        type: 'linear' as const,
        position: 'left' as const,
        min: 0,
        suggestedMax: 100,
        ticks: {
          color: props.compact ? colors.value.cache : text,
          maxTicksLimit: props.compact ? 4 : 8,
          font: { size: 13 },
          callback: (v: string | number) => `${v}%`,
        },
        grid: { color: grid },
        title: { display: !props.compact, text: t('channelMonitorV2.chart.percentAxis'), color: text, font: { size: 13 } },
      },
      yTtft: {
        border: { color: chartTheme.value.grid },
        type: 'linear' as const,
        position: 'right' as const,
        min: 0,
        ticks: {
          color: colors.value.ttft,
          maxTicksLimit: props.compact ? 4 : 8,
          font: { size: 13 },
          callback: (v: string | number) => formatMonitorMs(Number(v)),
        },
        grid: { display: false },
        title: { display: !props.compact, text: t('channelMonitorV2.metrics.ttftP50'), color: colors.value.ttft, font: { size: 13 } },
      },
    },
  }
})
</script>
