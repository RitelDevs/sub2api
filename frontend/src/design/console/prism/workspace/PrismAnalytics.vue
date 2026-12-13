<template>
  <section class="prism-analytics" :aria-labelledby="`${uid}-title`">
    <header class="pa-header">
      <div>
        <div class="relative flex w-fit items-center pe-6">
          <h1 :id="`${uid}-title`">{{ text.title }}</h1>
          <div v-if="refreshing" class="pa-refresh absolute end-0 flex" :title="text.loading">
            <LoadingSpinner size="sm" color="secondary" />
          </div>
        </div>
        <p class="pa-period"><Icon name="calendar" size="xs" />{{ rangeText }}</p>
      </div>
      <div class="pa-toolbar">
        <div class="pa-range" role="group" :aria-label="text.range">
          <button
            v-for="option in usagePresets"
            :key="option"
            type="button"
            :aria-pressed="preset === option"
            @click="emit('range', option)"
          >
            {{ text[option] }}
          </button>
        </div>
        <button type="button" class="pa-records" @click="emit('records', {})">
          {{ text.records }} <Icon name="arrowRight" size="xs" />
        </button>
      </div>
    </header>
    <slot name="filters" />
    <slot />
    <div class="pa-surface" :data-measure="metric">
      <div class="pa-metrics" role="group" :aria-label="text.chart" :aria-busy="status('stats') === 'loading'">
        <button
          v-for="item in usageMetrics"
          :key="item"
          type="button"
          :aria-pressed="metric === item"
          :data-metric="item"
          :aria-label="stats ? `${text[item]} · ${format(total(item), item)}` : text[item]"
          @click="metric = item"
        >
          <span class="pa-metric-label"><i aria-hidden="true" />{{ text[item] }}</span>
          <strong :title="stats ? format(total(item), item) : undefined">{{ format(total(item), item, true) }}</strong>
        </button>
      </div>
      <p v-if="status('stats') === 'error'" class="pa-status" role="alert">
        {{ stats ? refreshFailed : text.failed }} <button type="button" @click="emit('retry', 'stats')">{{ text.retry }}</button>
      </p>
      <div class="pa-body">
        <section class="pa-trend" :aria-labelledby="`${uid}-trend`" :aria-busy="status('trend') === 'loading'">
          <div class="pa-section-title">
            <h2 :id="`${uid}-trend`">{{ text.chart }}</h2>
            <span :title="timezone ? `${text.server} · ${timezone}` : undefined"
              >{{ text[granularity] }}<template v-if="timezone"> · {{ timezone }}</template></span
            >
          </div>
          <p v-if="status('trend') === 'error'" :class="points.length ? 'pa-status' : 'pa-message'" role="alert">
            {{ points.length ? refreshFailed : text.failed }} <button type="button" @click="emit('retry', 'trend')">{{ text.retry }}</button>
          </p>
          <p v-else-if="!points.length && status('trend') === 'loading'" class="pa-message" role="status">{{ text.loading }}</p>
          <p v-else-if="!points.length" class="pa-message">{{ text.empty }}</p>
          <template v-if="points.length">
            <div class="pa-chart">
              <div class="pa-scale" aria-hidden="true">
                <i v-for="tick in ticks" :key="tick">{{ format(tick, metric, true) }}</i
                ><span v-for="tick in ticks" :key="tick" :style="{ bottom: `${(tick / ceiling) * 100}%` }">{{
                  format(tick, metric, true)
                }}</span>
              </div>
              <div class="pa-plot" @pointermove="track" @pointerdown="inspectAt">
                <div class="pa-grid" aria-hidden="true">
                  <i v-for="tick in ticks" :key="tick" :style="{ bottom: `${(tick / ceiling) * 100}%` }" />
                </div>
                <svg aria-hidden="true" viewBox="0 0 1000 200" preserveAspectRatio="none" focusable="false">
                  <defs>
                    <linearGradient :id="`${uid}-mist`" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stop-color="var(--pa-trace)" stop-opacity=".19" />
                      <stop offset="100%" stop-color="var(--pa-trace)" stop-opacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    v-for="(run, i) in lines"
                    :key="`area${i}`"
                    :d="`${run.d} L${run.end} 200 H${run.start} Z`"
                    :fill="`url(#${uid}-mist)`"
                  />
                  <path
                    v-for="(run, i) in lines"
                    :key="i"
                    :d="run.d"
                    fill="none"
                    stroke="var(--pa-trace)"
                    stroke-width="1.7"
                    vector-effect="non-scaling-stroke"
                  />
                </svg>
                <span
                  v-for="(p, column) in points"
                  :key="p.row.date"
                  class="pa-column"
                  aria-hidden="true"
                  :data-active="p.row.date === current?.row.date"
                  :style="{
                    left: `${p.x}%`,
                    width: `min(28px, ${p.width * 0.61}%)`,
                    '--level': Math.max(0, p.row[metric]) / ceiling,
                    '--delay': `${Math.round(135 * column / points.length)}ms`
                  }"
                >
                  <template v-if="stacked"
                    ><i
                      v-for="(part, index) in tokenParts(p.row)"
                      :key="index"
                      :class="`pa-piece-${index}`"
                      :style="{ flexGrow: part }" /></template
                  ><i v-else class="pa-mono-piece" />
                </span>
                <span v-if="current" class="pa-cursor" aria-hidden="true" :style="{ left: `${current.x}%` }"
                  ><i :style="{ bottom: `${(current.row[metric] / ceiling) * 100}%` }"
                /></span>
                <input
                  ref="chartInput"
                  class="pa-chart-input"
                  type="range"
                  :aria-label="text.read"
                  :aria-valuetext="currentLabel"
                  min="0"
                  :max="points.length - 1"
                  :value="index"
                  :disabled="points.length === 1"
                  @input="selectedDate = points[Number(($event.target as HTMLInputElement).value)].row.date"
                />
              </div>
              <div class="pa-x-axis" aria-hidden="true">
                <span v-for="entry in axis" :key="entry.index" :style="{ left: `${entry.x}%` }">{{
                  shortDate(entry.date)
                }}</span>
              </div>
            </div>
            <div v-if="stacked" class="pa-legend">
              <span v-for="(name, i) in ['input', 'output', 'cache'] as const" :key="name"
                ><i :class="`pa-piece-${i}`" />{{ text[name] }}</span
              >
            </div>
            <div v-if="current" class="pa-readout">
              <div>
                <time>{{ current.row.date }}</time
                ><b
                  >{{ format(current.row[metric], metric)
                  }}<small v-if="metric !== 'actual_cost'">{{ text[metric] }}</small></b
                >
              </div>
              <button
                v-if="bucketRecords && (!canReadDate || canReadDate(current.row.date))"
                type="button"
                @click="emit('records', { date: current.row.date })"
              >
                {{ text.period }} <Icon name="arrowRight" size="xs" />
              </button>
            </div>
          </template>
        </section>
        <section class="pa-models" :aria-labelledby="`${uid}-models`" :aria-busy="status('models') === 'loading'">
          <div class="pa-section-title">
            <h2 :id="`${uid}-models`">{{ text.ranking }}</h2>
            <span v-if="ranked.length">{{ ranked.length }}</span>
          </div>
          <p v-if="status('models') === 'error'" :class="ranked.length ? 'pa-status' : 'pa-message'" role="alert">
            {{ ranked.length ? refreshFailed : text.failed }} <button type="button" @click="emit('retry', 'models')">{{ text.retry }}</button>
          </p>
          <p v-else-if="!ranked.length && status('models') === 'loading'" class="pa-message" role="status">{{ text.loading }}</p>
          <p v-else-if="!ranked.length" class="pa-message">{{ text.noModels }}</p>
          <ol v-if="ranked.length" class="pa-ranking">
            <li v-for="entry in shown" :key="entry.model">
              <button
                type="button"
                :aria-label="`${entry.model} · ${format(entry[metric], metric)} · ${text.records}`"
                @click="emit('records', { model: entry.model })"
              >
                <span class="pa-rank-head">
                  <span class="pa-rank-name"><i :style="{ '--swatch': modelColor(entry.model) }" />{{ entry.model }}</span>
                  <span class="pa-share">{{ share(entry[metric]) }}</span>
                </span>
                <span class="pa-track" aria-hidden="true"
                  ><i
                    :style="{
                      transform: `scaleX(${modelTotal ? entry[metric] / modelTotal : 0})`,
                      '--swatch': modelColor(entry.model)
                    }" /></span
                ><small>{{ format(entry[metric], metric) }}</small>
              </button>
            </li>
          </ol>
          <button
            v-if="ranked.length > 6"
            type="button"
            class="pa-disclose"
            :aria-expanded="allModels"
            @click="allModels = !allModels"
          >
            {{ allModels ? text.less : `${text.more} (${ranked.length})` }} <Icon name="chevronDown" size="xs" />
          </button>
        </section>
      </div>
      <details
        v-if="points.length"
        class="pa-table"
        @toggle="showTable = ($event.target as HTMLDetailsElement).open"
      >
        <summary>
          {{ text.data }} <span>{{ points.length }}</span>
        </summary>
        <div v-if="showTable">
          <table>
            <thead>
              <tr>
                <th scope="col">{{ text.date }}</th>
                <th v-for="type in usageMetrics" :key="type" scope="col">{{ text[type] }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in points" :key="p.row.date">
                <th scope="row">{{ p.row.date }}</th>
                <td v-for="type in usageMetrics" :key="type">{{ format(p.row[type], type) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
      <div v-else-if="status('trend') !== 'ready'" class="pa-table pa-table-pending" aria-hidden="true" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import { usageCharge } from '@/components/user/dashboard/overviewRequests'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import {
  chartCeiling,
  prismUsageText,
  timeLayout,
  tokenParts,
  usageMetrics,
  usagePresets,
  type PrismAnalyticsSections,
  type PrismModelUsage,
  type PrismRecordFilter,
  type PrismTrendPoint,
  type PrismUsageMetric,
  type PrismUsagePreset,
  type PrismUsageTotals
} from './analytics'

const props = withDefaults(
  defineProps<{
    trend: readonly PrismTrendPoint[]
    models: readonly PrismModelUsage[]
    stats: PrismUsageTotals | null
    start: string
    end: string
    preset?: string | null
    granularity?: 'hour' | 'day'
    loading?: boolean
    failed?: boolean
    sections?: PrismAnalyticsSections
    bucketRecords?: boolean
    canReadDate?: (date: string) => boolean
    timezone?: string
  }>(),
  { granularity: 'day', bucketRecords: true }
)
const emit = defineEmits<{
  range: [preset: PrismUsagePreset]
  records: [filter: PrismRecordFilter]
  retry: [section: keyof PrismAnalyticsSections]
}>()
const uid = `pa-${useId()}`
const { locale } = useI18n()
const language = computed(() => locale?.value || 'en')
const text = computed(() => prismUsageText(language.value))
const refreshFailed = computed(() => consoleUiMessages(language.value).refreshFailed)
const metric = defineModel<PrismUsageMetric>('metric', { default: 'total_tokens' })
const selectedDate = ref(''),
  allModels = ref(false)
const showTable = ref(false)
const chartInput = ref<HTMLInputElement>()
const points = computed(() => timeLayout(props.trend, props.granularity))
const status = (section: keyof PrismAnalyticsSections) =>
  props.sections?.[section] ?? (props.loading ? 'loading' : props.failed ? 'error' : 'ready')
const refreshing = computed(() =>
  (props.stats && status('stats') === 'loading') ||
  (props.trend.length > 0 && status('trend') === 'loading') ||
  (props.models.length > 0 && status('models') === 'loading')
)
const peak = computed(() => points.value.reduce((max, p) => Math.max(max, p.row[metric.value]), 0))
const ceiling = computed(() => chartCeiling(peak.value, metric.value))
const ticks = computed(() => {
  const y = ceiling.value
  if (metric.value === 'actual_cost' && y < 4e-8) return [0, y]
  if (metric.value !== 'actual_cost' && y < 4) return Array.from({ length: y + 1 }, (_, i) => i)
  return [0, y / 4, y / 2, (y * 3) / 4, y].map((v) => (metric.value === 'actual_cost' ? v : Math.round(v)))
})
const index = computed(() => {
  const active = points.value.findIndex((p) => p.row.date === selectedDate.value)
  return active >= 0
    ? active
    : Math.max(
        0,
        points.value.findIndex((p) => p.row[metric.value] === peak.value)
      )
})
const current = computed(() => points.value[index.value])
const currentLabel = computed(() =>
  current.value
    ? `${current.value.row.date} · ${format(current.value.row[metric.value], metric.value)} ${text.value[metric.value]}`
    : ''
)
const stacked = computed(
  () =>
    metric.value === 'total_tokens' &&
    points.value.some((p) => p.row.total_tokens > 0) &&
    points.value.every((p) => p.row.total_tokens === 0 || tokenParts(p.row))
)
const lines = computed(() => {
  const runs: { d: string; start: string; end: string }[] = []
  let previousY = '0'
  for (const point of points.value) {
    const x = (10 * point.x).toFixed(2),
      y = (200 - (200 * point.row[metric.value]) / ceiling.value).toFixed(2)
    if (point.gap) runs.push({ d: `M${x},${y}`, start: x, end: x })
    else {
      const run = runs[runs.length - 1]
      const midpoint = (Number(run.end) + Number(x)) / 2
      run.d += ` C${midpoint},${previousY} ${midpoint},${y} ${x},${y}`
      run.end = x
    }
    previousY = y
  }
  return runs
})
const axis = computed(() => {
  const rows = points.value
  if (!rows.length) return []
  const indices = [0]
  for (let i = 1; i < rows.length - 1; i++)
    if (rows[i].x - rows[indices[indices.length - 1]].x >= 24 && rows[rows.length - 1].x - rows[i].x >= 17)
      indices.push(i)
  if (rows.length > 1) indices.push(rows.length - 1)
  return indices.map((i) => ({ index: i, x: Math.max(5, Math.min(95, rows[i].x)), date: rows[i].row.date }))
})
const fullNumber = computed(() => new Intl.NumberFormat(language.value, { maximumFractionDigits: 0 }))
const compactNumber = computed(
  () => new Intl.NumberFormat(language.value, { notation: 'compact', maximumFractionDigits: 1 })
)
const currency = computed(
  () =>
    new Intl.NumberFormat(language.value, {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: 8
    })
)
const percent = computed(
  () => new Intl.NumberFormat(language.value, { style: 'percent', maximumFractionDigits: 1 })
)
function format(value: number, field: PrismUsageMetric, compact = false) {
  if (!Number.isFinite(value)) return '—'
  if (field === 'actual_cost') {
    return compact && value >= 1000 ? `$${compactNumber.value.format(value)}` : usageCharge(value, currency.value)
  }
  return (compact && value >= 10000 ? compactNumber.value : fullNumber.value).format(value)
}
function total(field: PrismUsageMetric) {
  return (
    props.stats?.[
      field === 'requests' ? 'total_requests' : field === 'actual_cost' ? 'total_actual_cost' : 'total_tokens'
    ] ?? NaN
  )
}
function shortDate(value: string) {
  return props.granularity === 'hour' ? value.slice(11, 16) : value.slice(5, 10).replace('-', '/')
}
const rangeText = computed(() => {
  const formatter = new Intl.DateTimeFormat(language.value, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(props.start.includes('T') ? { hour: '2-digit', minute: '2-digit' } : {})
  })
  const date = (s: string) => new Date(s.includes('T') ? s : `${s}T00:00:00`)
  const a = date(props.start),
    b = date(props.end)
  return Number.isFinite(+a) && Number.isFinite(+b)
    ? `${formatter.format(a)} – ${formatter.format(b)}`
    : `${props.start} – ${props.end}`
})
function track(event: PointerEvent) {
  if (event.pointerType === 'touch' && event.type === 'pointermove') return
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const x = ((event.clientX - bounds.left) / bounds.width) * 100
  const closest = points.value.reduce(
    (result, p) => (Math.abs(p.x - x) < Math.abs(result.x - x) ? p : result),
    points.value[0]
  )
  if (closest) selectedDate.value = closest.row.date
}
function inspectAt(event: PointerEvent) {
  track(event)
  if (event.pointerType === 'mouse') chartInput.value?.focus({ preventScroll: true })
}
const ranked = computed(() =>
  props.models
    .filter((row) => row.model && Number.isFinite(row[metric.value]))
    .slice()
    .sort((a, b) => b[metric.value] - a[metric.value] || a.model.localeCompare(b.model))
)
const modelTotal = computed(() => ranked.value.reduce((sum, row) => sum + row[metric.value], 0))
const shown = computed(() => (allModels.value ? ranked.value : ranked.value.slice(0, 6)))
const colors = ['#8b80d0', '#4c9db7', '#64856b', '#b78063', '#7b96c8', '#ac729a', '#b0904d']
const modelTones = computed(
  () =>
    new Map(
      props.models
        .map((row) => row.model)
        .sort()
        .map((name, index) => [name, colors[index % colors.length]])
    )
)
const modelColor = (name: string) => modelTones.value.get(name)
const share = (n: number) => (modelTotal.value ? percent.value.format(n / modelTotal.value) : '—')
watch(
  () => [props.start, props.end],
  () => {
    selectedDate.value = ''
    allModels.value = false
  }
)
</script>

<style src="./analytics.css" />
