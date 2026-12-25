<template>
  <div class="usage-analysis">
    <section class="card usage-chart" :aria-label="text.chart" :aria-busy="status('trend') === 'loading'">
      <SegmentedControl v-model="metric" class="usage-metrics" :options="metricOptions" :label="text.metrics" :aria-busy="status('stats') === 'loading'">
        <template #default="{ option }">
          <span class="usage-metric" :data-metric="option.value">
            <span>{{ option.label }}</span><strong :title="stats ? format(total(option.value), option.value) : undefined">{{ format(total(option.value), option.value, true) }}</strong>
          </span>
        </template>
      </SegmentedControl>
      <p v-if="status('stats') === 'error'" class="usage-problem" role="alert">
        {{ stats ? refreshFailed : text.failed }}<button type="button" class="btn btn-sm btn-secondary" @click="emit('retry', 'stats')">{{ text.retry }}</button>
      </p>
      <header class="usage-chart-head">
        <p v-if="current"><strong class="usage-reading ritel-number-display">{{ format(current.row[metric] ?? NaN, metric) }}</strong><span>{{ current.label }}</span></p>
        <LoadingSpinner v-if="refreshing" size="sm" color="secondary" />
        <SegmentedControl class="usage-range" :model-value="preset ?? ''" :options="rangeOptions" :label="text.range" @update:model-value="emit('range', $event as UsagePreset)" />
      </header>
      <p v-if="status('trend') === 'error'" class="usage-problem" role="alert">
        {{ points.length ? refreshFailed : text.failed }}<button type="button" class="btn btn-sm btn-secondary" @click="emit('retry', 'trend')">{{ text.retry }}</button>
      </p>
      <div v-if="points.length" class="usage-plot" @keydown="moveSelection">
        <div :style="{ minWidth: `${points.length * 9}px` }">
          <DayBars ref="bars" v-model="selected" :points="points" :label="text.chart" :format="value => format(value, metric)">
            <template #fill="{ point }">
              <template v-if="stacked && point.parts">
                <i v-for="part in partNames" :key="part" :class="`usage-part is-${part}`" :style="{ flexGrow: point.parts[part] }" />
              </template>
            </template>
          </DayBars>
        </div>
      </div>
      <div v-else-if="status('trend') === 'loading'" class="usage-plot-skeleton" role="status" :aria-label="text.loading"><i v-for="height in [46, 70, 38, 92, 60, 78, 54]" :key="height" class="skeleton" :style="{ height: `${height}%` }" /></div>
      <EmptyState v-else-if="status('trend') !== 'error'" :title="text.empty" description="" icon="chart" />
      <footer v-if="points.length" class="usage-chart-foot">
        <ul v-if="stacked"><li v-for="part in partNames" :key="part"><i :class="`is-${part}`" />{{ text[part] }}</li></ul>
        <span v-if="stats?.average_duration_ms">{{ text.average }} {{ overviewDuration(Math.round(stats.average_duration_ms)) }}</span>
        <span v-if="timezone" class="usage-zone">{{ timezone }}</span>
      </footer>
    </section>

    <section class="usage-day card-tone-blue" aria-live="polite">
      <template v-if="current">
        <AppHeading as="h2" variant="section">{{ current.label }}</AppHeading>
        <ul v-if="current.parts" class="usage-composition">
          <li v-for="part in partNames" :key="part">
            <span class="usage-orb"><i :data-part="part" :style="{ '--size': orb(current.parts[part], current.row.total_tokens) }" /></span>
            <span><strong class="ritel-number-display" :title="current.parts[part].toLocaleString()">{{ format(current.parts[part], 'total_tokens', true) }}</strong>{{ text[part] }}<small v-if="part === 'cache' && current.row.cache_creation_tokens">{{ text.cacheRead }} {{ format(current.row.cache_read_tokens ?? NaN, 'total_tokens', true) }} · {{ text.cacheWrite }} {{ format(current.row.cache_creation_tokens, 'total_tokens', true) }}</small></span>
          </li>
        </ul>
        <dl>
          <div v-for="item in chartMetrics" :key="item"><dt>{{ text[item] }}</dt><dd>{{ format(current.row[item] ?? NaN, item) }}</dd></div>
        </dl>
        <button v-if="!canReadDate || canReadDate(current.key)" type="button" class="btn usage-day-open" @click="emit('records', { date: current.key })">{{ text.open }}</button>
      </template>
      <span v-else class="usage-day-mark" aria-hidden="true" />
    </section>

    <section class="usage-distribution" :aria-labelledby="`${uid}-distribution`" :aria-busy="status(distribution) === 'loading'">
      <header>
        <AppHeading :id="`${uid}-distribution`" as="h2" variant="section">{{ text.distribution }}</AppHeading>
        <SegmentedControl v-model="distribution" class="usage-by" :options="distributionOptions" :label="text.distribution" />
      </header>
      <p v-if="status(distribution) === 'error'" class="usage-problem" role="alert">
        {{ ranked.length ? refreshFailed : text.failed }}<button type="button" class="btn btn-sm btn-secondary" @click="emit('retry', distribution)">{{ text.retry }}</button>
      </p>
      <ol v-if="ranked.length" class="segmented usage-ranking">
        <li v-for="entry in shown" :key="entry.key" class="is-interactive">
          <button type="button" class="segmented-row usage-rank" :aria-label="`${entry.name} · ${format(entry.value, metric)} · ${text.records}`" @click="emit('records', entry.filter)">
            <BrandShape v-bind="markFor(entry.name)" :size="40"><ModelIcon v-if="distribution === 'models'" :model="entry.name" size="18px" /></BrandShape>
            <span class="usage-rank-name">{{ entry.name }}</span>
            <QuotaBar class="usage-rank-bar" :value="entry.share * 100" :label="entry.name" />
            <span class="usage-rank-value">{{ format(entry.value, metric, true) }}</span>
            <strong>{{ rankTotal ? percent.format(entry.share) : '—' }}</strong>
          </button>
        </li>
      </ol>
      <div v-else-if="status(distribution) === 'loading'" class="segmented" role="status" :aria-label="text.loading"><i v-for="n in 4" :key="n" class="usage-rank-skeleton" /></div>
      <p v-else-if="status(distribution) !== 'error'" class="usage-none">{{ text.empty }}</p>
      <button v-if="ranked.length > 8" type="button" class="btn btn-ghost btn-sm usage-more" :aria-expanded="all" @click="all = !all">{{ all ? text.less : `${text.more} (${ranked.length})` }}</button>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import DayBars from '@/components/brand/DayBars.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import { markFor } from '@/brand/shapes'
import { overviewDuration, usageCharge } from '@/components/user/dashboard/overviewRequests'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import {
  chartMetrics, tokenParts, usageBuckets, usagePresets, usageWords,
  type GroupUsage, type ModelUsage, type UsageMetric, type UsagePreset, type UsageRecordFilter, type UsageSections, type UsageTotals, type UsageTrendPoint,
} from './usageAnalytics'

const props = defineProps<{
  trend: readonly UsageTrendPoint[]; models: readonly ModelUsage[]; groups: readonly GroupUsage[]; stats: UsageTotals | null
  start: string; end: string; preset: string | null; granularity: 'hour' | 'day'; sections: UsageSections
  timezone?: string; canReadDate?: (date: string) => boolean
}>()
const emit = defineEmits<{ range: [preset: UsagePreset]; records: [filter: UsageRecordFilter]; retry: [section: keyof UsageSections] }>()
const metric = defineModel<UsageMetric>('metric', { default: 'total_tokens' })
const distribution = defineModel<'models' | 'groups'>('distribution', { default: 'models' })

const uid = useId()
const { locale } = useI18n()
const language = computed(() => locale?.value || 'en')
const text = computed(() => usageWords(language.value))
const refreshFailed = computed(() => consoleUiMessages(language.value).refreshFailed)
const status = (section: keyof UsageSections) => props.sections[section] ?? 'ready'
const refreshing = computed(() => (props.stats && status('stats') === 'loading') || (props.trend.length > 0 && status('trend') === 'loading') || (props.models.length > 0 && status('models') === 'loading'))
const metricOptions = computed(() => chartMetrics.map(value => ({ value, label: text.value[value] })))
const rangeOptions = computed(() => usagePresets.map(value => ({ value: value as string, label: text.value[value] })))
const distributionOptions = computed(() => (['models', 'groups'] as const).map(value => ({ value, label: text.value[value] })))
const partNames = ['cache', 'input', 'output'] as const

const integer = computed(() => new Intl.NumberFormat(language.value, { maximumFractionDigits: 0 }))
const compact = computed(() => new Intl.NumberFormat(language.value, { notation: 'compact', maximumSignificantDigits: 4 }))
const currency = computed(() => new Intl.NumberFormat(language.value, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 8 }))
const cents = computed(() => new Intl.NumberFormat(language.value, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' }))
const percent = computed(() => new Intl.NumberFormat(language.value, { style: 'percent', maximumFractionDigits: 1 }))
function format(value: number, field: UsageMetric, short = false) {
  if (!Number.isFinite(value)) return '—'
  if (field === 'actual_cost' || field === 'cost') return value >= 1 ? cents.value.format(value) : usageCharge(value, currency.value)
  return (short && value >= 10_000 ? compact.value : integer.value).format(value)
}
const totals = { total_tokens: 'total_tokens', requests: 'total_requests', actual_cost: 'total_actual_cost', cost: 'total_cost' } as const
const total = (field: UsageMetric) => props.stats?.[totals[field]] ?? NaN

const dayLabel = computed(() => new Intl.DateTimeFormat(language.value, { month: 'long', day: 'numeric', timeZone: 'UTC' }))
const points = computed(() => usageBuckets(props.trend, props.granularity, props.start, props.end).map(row => {
  const day = dayLabel.value.format(new Date(`${row.date.slice(0, 10)}T00:00:00Z`)), hour = props.granularity === 'hour' ? row.date.slice(11, 16) : ''
  const value = row[metric.value] ?? 0
  return { key: row.date, row, parts: tokenParts(row), label: [day, hour].filter(Boolean).join(' '), tick: hour || row.date.slice(5, 10).split('-').map(Number).join('/'), value: Number.isFinite(value) ? value : 0 }
}))
const stacked = computed(() => metric.value === 'total_tokens' && points.value.some(point => point.parts))
const chosen = ref('')
const peak = computed(() => points.value.reduce((best, point, index) => point.value > (points.value[best]?.value ?? 0) ? index : best, 0))
const selected = computed({
  get: () => { const at = points.value.findIndex(point => point.key === chosen.value); return at < 0 ? peak.value : at },
  set: index => { chosen.value = points.value[index]?.key ?? '' },
})
const bars = ref<{ shown: number } | null>(null)
const current = computed(() => points.value[bars.value?.shown ?? selected.value] ?? points.value[selected.value])
function moveSelection(event: KeyboardEvent) {
  const target = event.target
  if (!(target instanceof HTMLButtonElement) || !target.matches('.day-bar')) return
  const track = target.parentElement
  if (!track) return
  const buttons = Array.from(track.querySelectorAll<HTMLButtonElement>('.day-bar'))
  const index = buttons.indexOf(target)
  const destinations: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buttons.length - 1 }
  if (typeof destinations[event.key] !== 'number') return
  event.preventDefault()
  selected.value = Math.max(0, Math.min(buttons.length - 1, destinations[event.key]))
  buttons[selected.value]?.focus()
}
const orb = (value: number, sum: number) => `${Math.round(28 + Math.sqrt(value / sum) * 72)}%`

const ranked = computed(() => {
  const rows = distribution.value === 'models'
    ? props.models.map(row => ({ key: row.model, name: row.model, value: row[metric.value] ?? NaN, filter: { model: row.model } as UsageRecordFilter }))
    : props.groups.map(row => ({ key: String(row.group_id), name: row.group_name || `#${row.group_id}`, value: row[metric.value] ?? NaN, filter: { group: row.group_id || undefined } as UsageRecordFilter }))
  const known = rows.filter(row => row.name && Number.isFinite(row.value))
  const sum = known.reduce((all, row) => all + row.value, 0)
  return known.map(row => ({ ...row, share: sum ? row.value / sum : 0 })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
})
const rankTotal = computed(() => ranked.value.reduce((sum, row) => sum + row.value, 0))
const all = ref(false)
const shown = computed(() => all.value ? ranked.value : ranked.value.slice(0, 8))
watch([() => props.start, () => props.end, () => props.granularity], () => { chosen.value = '' })
watch([() => props.start, () => props.end, distribution], () => { all.value = false })
</script>

<style scoped>
.usage-analysis { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: var(--ritel-gap); }
.usage-chart { min-width: 0; grid-column: span 8; padding: 26px 28px; }
.usage-metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); overflow: visible; }
.usage-metrics :deep(> button) { min-height: 76px; padding-inline: 8px; border-radius: 14px; }
.usage-metrics :deep(> button:first-child) { border-radius: 26px 14px 14px 26px; }
.usage-metrics :deep(> button:last-child) { border-radius: 14px 26px 26px 14px; }
.usage-metrics :deep(> button[aria-checked='true']) { border-radius: 28px; }
.usage-metric { display: grid; min-width: 0; line-height: 1.3; }
.usage-metric span { font-size: .875rem; font-weight: 500; }
.usage-metric strong { overflow: hidden; font-size: 1.375rem; text-overflow: ellipsis; }
.usage-problem { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-top: 14px; padding: 10px 12px 10px 20px; border-radius: 26px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
.usage-chart-head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 22px; }
.usage-chart-head p { display: flex; min-width: 0; flex-wrap: wrap; align-items: baseline; gap: 2px 14px; }
.usage-chart-head p span { color: var(--ritel-muted); }
.usage-reading { font-size: 2.25rem; line-height: 1.2; }
.usage-range { margin-left: auto; }
.usage-plot { overflow-x: auto; margin-inline: -14px; padding-inline: 14px; }
.usage-part { flex: 1 1 0; min-height: 0; background: var(--ritel-surface-4); }
.usage-part + .usage-part { border-top: 3px solid var(--ritel-surface-2); }
.usage-part.is-input { background: var(--ritel-line); }
.usage-part.is-output { background: var(--ritel-muted); }
.day-bar[data-active] .is-cache, .usage-chart-foot .is-cache { background: var(--ritel-primary-mid); }
.day-bar[data-active] .is-input, .usage-chart-foot .is-input { background: var(--ritel-primary-soft); }
.day-bar[data-active] .is-output, .usage-chart-foot .is-output { background: var(--ritel-primary); }
.usage-plot-skeleton { display: flex; height: 302px; align-items: flex-end; gap: 12px; margin-top: 22px; }
.usage-plot-skeleton i { flex: 1; border-radius: 30px 30px 12px 12px; }
.usage-chart-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 20px; margin-top: 16px; color: var(--ritel-muted); font-size: .875rem; }
.usage-chart-foot ul { display: flex; gap: 16px; }
.usage-chart-foot li { display: flex; align-items: center; gap: 8px; }
.usage-chart-foot li i { width: 12px; height: 12px; border-radius: 4px; }
.usage-zone { margin-left: auto; }
.usage-day { display: flex; min-width: 0; grid-column: span 4; flex-direction: column; gap: 18px; padding: 28px; border-radius: 40px; }
.usage-composition { display: grid; gap: 14px; }
.usage-composition li { display: flex; align-items: center; gap: 18px; }
.usage-composition li > span:last-child { display: grid; min-width: 0; }
.usage-composition strong { font-size: 1.5rem; }
.usage-composition small { font-size: .8125rem; opacity: .8; }
.usage-orb { display: grid; width: 96px; height: 76px; flex: none; place-items: center; }
.usage-orb i { width: calc(var(--size) * .92); aspect-ratio: 1; background: var(--ritel-blue-mid); clip-path: var(--ritel-shape-cookie12); transition: width var(--ritel-move-slow); }
.usage-orb i[data-part='input'] { background: var(--ritel-blue); clip-path: var(--ritel-shape-clover8); }
.usage-orb i[data-part='output'] { background: var(--ritel-dot); clip-path: var(--ritel-shape-cookie4); }
.usage-day dl { display: grid; gap: 6px; margin-top: auto; }
.usage-day dl div { display: flex; justify-content: space-between; gap: 12px; }
.usage-day dd { font-weight: 600; overflow-wrap: anywhere; }
.usage-day-open { background: var(--ritel-blue-mid); color: var(--ritel-on-blue-container); }
.usage-day-mark { width: 60%; aspect-ratio: 1; margin: auto; background: var(--ritel-blue-mid); clip-path: var(--ritel-shape-cookie12); opacity: .6; }
.usage-distribution { min-width: 0; grid-column: 1 / -1; }
.usage-distribution header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin: 12px 0 14px 20px; }
.usage-distribution > .usage-problem { margin-bottom: 14px; }
.usage-rank strong { width: 4rem; text-align: right; }
.usage-rank-name { flex: 0 1 26%; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
.usage-rank-bar { flex: 1; width: auto; }
.usage-rank-value { width: 7.5rem; color: var(--ritel-muted); text-align: right; }
.usage-rank-skeleton { height: 60px; animation: pulse 2s ease-in-out infinite; }
.usage-more { margin-top: 8px; }
.usage-none { padding: 28px; border-radius: 26px; background: var(--ritel-surface-2); color: var(--ritel-muted); text-align: center; }
@media (max-width: 1240px) {
  .usage-chart, .usage-day { grid-column: 1 / -1; }
  .usage-composition { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 767px) {
  .usage-chart { padding: 18px 16px 20px; border-radius: 32px; }
  .usage-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .usage-metrics :deep(> button) { min-height: 68px; border-radius: 14px !important; }
  .usage-metrics :deep(> button[aria-checked='true']) { border-radius: 26px !important; }
  .usage-metric strong { font-size: 1.1875rem; }
  .usage-range { width: 100%; }
  .usage-reading { font-size: 1.875rem; }
  .usage-composition { grid-template-columns: minmax(0, 1fr); }
  .usage-day { padding: 24px; border-radius: 32px; }
  .usage-rank { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 6px 12px; padding: 12px 16px; }
  .usage-rank > .brand-shape { grid-row: span 2; }
  .usage-rank-bar { grid-area: 2 / 2; }
  .usage-rank-value { width: auto; font-size: .875rem; }
  .usage-rank strong { width: auto; grid-area: 2 / 3; font-size: .875rem; }
}
</style>
