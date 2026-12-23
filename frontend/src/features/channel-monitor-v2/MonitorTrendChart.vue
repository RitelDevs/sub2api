<template>
  <section class="card card-body grid min-w-0 gap-4">
    <header class="flex flex-wrap items-baseline gap-x-4 gap-y-2">
      <AppHeading as="h2" variant="section">{{ t('channelMonitorV2.chart.title') }}</AppHeading>
      <span class="text-ink-muted">{{ bucketLabel }}</span>
      <button v-if="zoomed" type="button" class="btn btn-secondary btn-sm" @click="resetChartZoom">{{ t('channelMonitorV2.chart.resetZoom') }}</button>
      <span v-for="item in legend" :key="item.label" class="inline-flex items-center gap-2 text-sm text-ink-muted first-of-type:ml-auto"><i class="h-2.5 w-2.5 rounded-full" :style="{ background: item.color }" />{{ item.label }}</span>
    </header>
    <div v-if="loading" class="skeleton h-[300px]" role="status" aria-busy="true" :aria-label="t('common.loading')" />
    <div v-else-if="chartData" ref="chartRef" class="h-[280px] sm:h-[320px]" @wheel="onChartWheel">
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
const { t, locale } = useI18n()
const chartTheme = useChartTheme()

const props = defineProps<{
  trend: Array<{ bucket_start: string; metrics: MonitorMetric; health: MonitorHealth }>
  coverage: MonitorCoverage | null
  loading?: boolean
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

const chartData = computed(() => {
  const points = visibleTrend.value
  if (!points.length) return null
  const labels = points.map((p) =>
    new Intl.DateTimeFormat(locale.value || undefined, {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(p.bucket_start))
  )
  const errorRates = smoothTrend(points.map((p) => (p.metrics.error_rate || 0) * 100))
  const cacheRates = smoothTrend(points.map((p) => (p.metrics.cache_rate || 0) * 100))
  const ttftP50 = smoothTrend(points.map((p) => p.metrics.ttft?.p50_ms ?? null))
  return {
    labels,
    datasets: [
      {
        label: t('channelMonitorV2.chart.errorDataset'),
        data: errorRates,
        borderColor: colors.value.error,
        yAxisID: 'yPct',
        tension: 0.4,
        cubicInterpolationMode: 'monotone' as const,
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHitRadius: 10,
        borderWidth: 3,
      },
      {
        label: t('channelMonitorV2.chart.cacheDataset'),
        data: cacheRates,
        borderColor: colors.value.cache,
        yAxisID: 'yPct',
        tension: 0.4,
        cubicInterpolationMode: 'monotone' as const,
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHitRadius: 10,
        borderWidth: 3,
      },
      {
        label: t('channelMonitorV2.chart.ttftDataset'),
        data: ttftP50,
        borderColor: colors.value.ttft,
        yAxisID: 'yTtft',
        tension: 0.4,
        cubicInterpolationMode: 'monotone' as const,
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHitRadius: 10,
        borderWidth: 3,
        spanGaps: true,
      },
    ],
  }
})

/** Window the series by zoom state around the cursor — not always the last N points. */
const visibleTrend = computed(() => sliceByZoom(props.trend || [], zoom.value))

function onChartWheel(event: WheelEvent) {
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

function smoothTrend(values: Array<number | null>): Array<number | null> {
  if (values.length <= 2) return values
  return values.map((value, index) => {
    if (value == null) return null
    const neighbors = values.slice(Math.max(0, index - 1), Math.min(values.length, index + 2))
      .filter((item): item is number => item != null)
    if (!neighbors.length) return value
    return neighbors.reduce((sum, item) => sum + item, 0) / neighbors.length
  })
}

const chartOptions = computed(() => {
  const { text, grid, tooltip } = chartTheme.value
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index' as const, intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...tooltip,
        padding: 10,
        displayColors: true,
        callbacks: {
          label(ctx: { dataset: { label?: string }; parsed: { y: number | null } }) {
            const label = ctx.dataset.label || ''
            const y = ctx.parsed.y
            if (y == null) return `${label}: -`
            if (label === t('channelMonitorV2.chart.errorDataset') || label === t('channelMonitorV2.chart.cacheDataset')) {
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
        ticks: { color: text, maxRotation: 0, autoSkip: true, maxTicksLimit: 8, autoSkipPadding: 10, font: { size: 12 } },
        grid: { display: false },
      },
      yPct: {
        border: { color: chartTheme.value.grid },
        type: 'linear' as const,
        position: 'left' as const,
        min: 0,
        suggestedMax: 100,
        ticks: {
          color: text,
          font: { size: 12 },
          callback: (v: string | number) => `${v}%`,
        },
        grid: { color: grid },
        title: { display: true, text: t('channelMonitorV2.chart.percentAxis'), color: text, font: { size: 12 } },
      },
      yTtft: {
        border: { color: chartTheme.value.grid },
        type: 'linear' as const,
        position: 'right' as const,
        min: 0,
        ticks: {
          color: colors.value.ttft,
          font: { size: 12 },
          callback: (v: string | number) => formatMonitorMs(Number(v)),
        },
        grid: { display: false },
        title: { display: true, text: t('channelMonitorV2.metrics.ttftP50'), color: colors.value.ttft, font: { size: 12 } },
      },
    },
  }
})
</script>
