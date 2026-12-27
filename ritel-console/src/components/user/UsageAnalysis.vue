<template>
  <div class="usage-analysis">
    <div class="usage-totals">
      <SegmentedControl v-model="metric" class="usage-metrics" :label="text.metrics" :options="metrics"
        test-id-prefix="metric" :aria-busy="status('stats') === 'loading'">
        <template #default="{ option }">
          <span :data-metric="option.value" class="metric-reading">
            <span>{{ option.label }} <Icon v-if="option.value === metric" name="checkCircle" size="sm" aria-hidden="true" /></span>
            <strong class="ritel-number-display" :title="format(total(option.value), option.value)">{{ format(total(option.value), option.value, true) }}</strong>
          </span>
        </template>
      </SegmentedControl>
      <p v-if="status('stats') === 'error'" class="usage-problem" role="alert">
        {{ stats ? refreshFailed : text.failed }}<button type="button" class="btn btn-sm btn-secondary" @click="emit('retry', 'stats')">{{ text.retry }}</button>
      </p>
    </div>
    <section class="card usage-chart" :class="{ 'single-point': points.length === 1 }" :aria-label="text.chart" :aria-busy="status('trend') === 'loading'">
      <header class="usage-chart-head">
        <AppHeading as="h2" variant="section">{{ text.chart }}</AppHeading>
        <LoadingSpinner v-if="refreshing" size="sm" color="secondary" />
        <select class="input native-select-pill" name="granularity" :aria-label="t('admin.dashboard.granularity')" :value="granularity"
          @change="emit('granularity', ($event.target as HTMLSelectElement).value as 'hour' | 'day')">
          <option value="day">{{ t('usage.personal.byDay') }}</option>
          <option value="hour">{{ t('usage.personal.byHour') }}</option>
        </select>
      </header>
      <p v-if="status('trend') === 'error'" class="usage-problem" role="alert">
        {{ points.length ? refreshFailed : text.failed }}<button type="button" class="btn btn-sm btn-secondary" @click="emit('retry', 'trend')">{{ text.retry }}</button>
      </p>
      <div v-if="points.length" ref="plot" class="usage-plot" @keydown="moveSelection">
        <div :style="{ minWidth: `${points.length * 10}px` }">
          <DayBars ref="bars" :height="224" v-model="selected" :points="points" :label="text.chart" :format="value => format(value, metric)">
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
      <div v-if="current" class="usage-day" aria-live="polite">
        <div class="usage-day-head">
          <p><span>{{ current.label }}</span><strong class="usage-reading ritel-number-display">{{ format(current.row[metric] ?? NaN, metric) }}</strong></p>
          <button v-if="!canReadDate || canReadDate(current.key)" type="button" class="btn btn-tonal usage-day-open" @click="emit('records', { date: current.key })">
            {{ text.open }}<Icon name="arrowRight" size="sm" aria-hidden="true" />
          </button>
        </div>
        <dl>
          <div v-for="item in chartMetrics.filter(field => field !== metric)" :key="item"><dt>{{ text[item] }}</dt><dd>{{ format(current.row[item] ?? NaN, item) }}</dd></div>
        </dl>
        <component :is="stacked ? 'div' : 'details'" v-if="current.parts">
          <summary v-if="!stacked">{{ t('usage.tokenDetails') }}</summary>
          <dl class="usage-composition" :aria-label="t('usage.tokenDetails')">
            <div v-for="part in partNames" :key="part">
              <dt><i :class="`is-${part}`" aria-hidden="true" />{{ text[part] }}</dt>
              <dd>{{ format(current.parts[part], 'total_tokens') }}</dd>
            </div>
          </dl>
          <p v-if="current.row.cache_creation_tokens" class="text-sm text-ink-muted">
            {{ text.cacheRead }} {{ format(current.row.cache_read_tokens ?? NaN, 'total_tokens') }} · {{ text.cacheWrite }} {{ format(current.row.cache_creation_tokens, 'total_tokens') }}
          </p>
        </component>
      </div>
      <footer v-if="points.length" class="usage-chart-foot">
        <ul v-if="stacked && !current?.parts"><li v-for="part in partNames" :key="part"><i :class="`is-${part}`" />{{ text[part] }}</li></ul>
        <span v-if="stats?.average_duration_ms">{{ text.average }} {{ overviewDuration(Math.round(stats.average_duration_ms)) }}</span>
        <span v-if="timezone" class="usage-zone">{{ timezone }}</span>
      </footer>
    </section>

    <section class="usage-distribution" :aria-labelledby="`${uid}-distribution`" :aria-busy="status(distribution) === 'loading'">
      <header>
        <AppHeading :id="`${uid}-distribution`" as="h2" variant="section">{{ t(`usage.personal.breakdown.${metric}`) }}</AppHeading>
        <select v-model="distribution" class="input native-select-pill usage-by" :aria-label="text.distribution">
          <option value="models">{{ text.models }}</option>
          <option value="groups">{{ text.groups }}</option>
        </select>
      </header>
      <p v-if="status(distribution) === 'error'" class="usage-problem" role="alert">
        {{ ranked.length ? refreshFailed : text.failed }}<button type="button" class="btn btn-sm btn-secondary" @click="emit('retry', distribution)">{{ text.retry }}</button>
      </p>
      <p v-if="!Number.isFinite(rankTotal)" class="mb-3 px-4 text-sm text-ink-muted" role="status">{{ text.missingPrices }}</p>
      <ol v-if="ranked.length" class="segmented usage-ranking">
        <li v-for="entry in shown" :key="entry.key" :class="{ 'is-interactive': entry.filter }">
          <button type="button" class="segmented-row usage-rank" :disabled="!entry.filter"
            :aria-label="entry.filter ? `${entry.name} · ${format(entry.value, metric)} · ${text.records}` : undefined"
            @click="entry.filter && emit('records', entry.filter)">
            <BrandShape v-bind="markFor(entry.name)" :size="40"><ModelIcon v-if="distribution === 'models'" :model="entry.name" size="18px" /></BrandShape>
            <span class="usage-rank-name">{{ entry.name }}</span>
            <QuotaBar v-if="rankTotal > 0" class="usage-rank-bar" :value="entry.value / rankTotal * 100" :label="entry.name" />
            <span class="usage-rank-value">{{ format(entry.value, metric, true) }}</span>
            <strong v-if="rankTotal > 0">{{ percent.format(entry.value / rankTotal) }}</strong>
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
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import DayBars from '@/components/brand/DayBars.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import Icon from '@/components/icons/Icon.vue'
import { containsApiKey } from '@/utils/maskApiKey'
import { markFor } from '@/brand/shapes'
import { overviewDuration, usageCharge } from '@/components/user/dashboard/overviewRequests'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import {
  chartMetrics, tokenParts, usageBuckets, usageWords,
  type GroupUsage, type ModelUsage, type UsageMetric, type UsageRecordFilter, type UsageSections, type UsageTotals, type UsageTrendPoint,
} from './usageAnalytics'

const props = defineProps<{
  trend: readonly UsageTrendPoint[]; models: readonly ModelUsage[]; groups: readonly GroupUsage[]; stats: UsageTotals | null
  start: string; end: string; granularity: 'hour' | 'day'; sections: UsageSections
  timezone?: string; canReadDate?: (date: string) => boolean
}>()
const emit = defineEmits<{ granularity: [value: 'day' | 'hour']; records: [filter: UsageRecordFilter]; retry: [section: keyof UsageSections] }>()
const metric = defineModel<UsageMetric>('metric', { default: 'actual_cost' })
const distribution = defineModel<'models' | 'groups'>('distribution', { default: 'models' })

const uid = useId()
const { t, locale } = useI18n()
const language = computed(() => locale?.value || 'en')
const text = computed(() => usageWords(language.value))
const metrics = computed(() => chartMetrics.map(value => ({ value, label: text.value[value] })))
const refreshFailed = computed(() => consoleUiMessages(language.value).refreshFailed)
const status = (section: keyof UsageSections) => props.sections[section] ?? 'ready'
const refreshing = computed(() => (props.stats && status('stats') === 'loading') || (props.trend.length > 0 && status('trend') === 'loading') || (props.models.length > 0 && status('models') === 'loading'))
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
const buckets = computed(() => usageBuckets(props.trend, props.granularity, props.start, props.end))
const points = computed(() => buckets.value.map(row => {
  const day = dayLabel.value.format(new Date(`${row.date.slice(0, 10)}T00:00:00Z`)), hour = props.granularity === 'hour' ? row.date.slice(11, 16) : ''
  const value = row[metric.value] ?? NaN
  const tick = hour ? hour.slice(0, 2) : buckets.value.length > 8 ? row.date.slice(8, 10) : row.date.slice(5, 10).split('-').map(Number).join('/')
  return { key: row.date, row, parts: tokenParts(row), label: [day, hour].filter(Boolean).join(' '), tick, value }
}))
const stacked = computed(() => metric.value === 'total_tokens' && points.value.some(point => point.parts))
const chosen = defineModel<string>('chosenDate', { required: true })
const peak = computed(() => points.value.reduce((best, point, index) => Number.isFinite(point.value) && (!Number.isFinite(points.value[best]?.value) || point.value > points.value[best].value) ? index : best, 0))
const selected = computed({
  get: () => { const at = points.value.findIndex(point => point.key === chosen.value); return at < 0 ? peak.value : at },
  set: index => { chosen.value = points.value[index]?.key ?? '' },
})
const bars = ref<{ shown: number } | null>(null)
const plot = ref<HTMLElement>()
watch([plot, selected], ([element, index]) => {
  if (!element || element.scrollWidth <= element.clientWidth) return
  const bar = element.querySelectorAll('.day-bar')[index]
  if (!bar) return
  const point = bar.getBoundingClientRect()
  const bounds = element.getBoundingClientRect()
  if (point.left < bounds.left || point.right > bounds.right) {
    element.scrollLeft += point.left - bounds.left - (bounds.width - point.width) / 2
  }
}, { flush: 'post' })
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
const ranked = computed(() => {
  const rows = distribution.value === 'models'
    ? props.models.map((row, index) => {
      const model = containsApiKey(row.model) ? undefined : row.model
      return { key: index, name: model || '—', value: row[metric.value] ?? NaN, filter: model ? { model } : undefined }
    })
    : props.groups.map(row => ({ key: String(row.group_id), name: row.group_name || `#${row.group_id}`, value: row[metric.value] ?? NaN, filter: Number.isSafeInteger(row.group_id) && row.group_id > 0 ? { group: row.group_id } : undefined }))
  // A missing standard cost is different from zero. Keep these rows reachable and
  // suppress percentages if the denominator would only include known rows.
  return rows.filter(row => row.name).sort((a, b) =>
    Number(Number.isFinite(b.value)) - Number(Number.isFinite(a.value)) || b.value - a.value || a.name.localeCompare(b.name))
})
const rankTotal = computed(() => ranked.value.reduce((sum, row) => sum + row.value, 0))
const all = ref(false)
const shown = computed(() => all.value ? ranked.value : ranked.value.slice(0, 8))
watch([() => props.start, () => props.end, distribution], () => { all.value = false })
</script>

<style scoped>
.usage-analysis { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); align-items: start; gap: var(--ritel-gap); }
.usage-totals { grid-column: 1 / -1; }
.usage-metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px; }
.usage-metrics :deep(button) { min-width: 0; justify-content: start; padding: 20px clamp(14px, 1.8vw, 28px); border-radius: 12px; background: var(--ritel-surface-2); text-align: start; white-space: normal; }
.usage-metrics :deep(button:first-child) { border-start-start-radius: var(--ritel-radius-card); border-end-start-radius: var(--ritel-radius-card); }
.usage-metrics :deep(button:last-child) { border-start-end-radius: var(--ritel-radius-card); border-end-end-radius: var(--ritel-radius-card); }
.usage-metrics :deep(button[aria-checked=true]) { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.metric-reading { display: grid; gap: 3px; min-width: 0; width: 100%; overflow-wrap: anywhere; }
.metric-reading > span { display: flex; align-items: center; gap: 6px; font-size: .9375rem; }
.metric-reading svg { flex: none; }
.metric-reading strong { font-size: clamp(1.625rem, 2.25vw, 2.5rem); line-height: 1.2; }
.usage-chart { min-width: 0; padding: 22px 26px; }
.usage-chart-head, .usage-day-head, .usage-distribution header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.usage-chart-head h2, .usage-distribution h2 { margin-right: auto; }
.usage-problem { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-top: 12px; padding: 8px 12px 8px 20px; border-radius: 26px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
.usage-plot { overflow-x: auto; margin-inline: -14px; padding-inline: 14px; }
/* A single interval has no neighbours to compare. Pair its bar with the reading. */
.single-point { display: grid; grid-template-columns: clamp(48px, 15%, 78px) minmax(0, 1fr); column-gap: 24px; align-items: center; }
.single-point > :is(header, footer, .usage-problem) { grid-column: 1 / -1; }
.single-point .usage-plot :deep(.day-track) { height: 120px; }
.single-point .usage-plot :deep(.day-marker) { max-width: 36px; right: -8px; }
.single-point .usage-plot :deep(.day-ticks) { margin-top: 5px; }
.usage-part { flex: 1 1 0; min-height: 0; background: var(--ritel-surface-4); }
.usage-part + .usage-part { border-top: 3px solid var(--ritel-surface-2); }
.usage-part.is-input { background: var(--ritel-line); }
.usage-part.is-output { background: var(--ritel-muted); }
.day-bar[data-active] .is-cache, .usage-composition .is-cache, .usage-chart-foot .is-cache { background: var(--ritel-primary-mid); }
.day-bar[data-active] .is-input, .usage-composition .is-input, .usage-chart-foot .is-input { background: var(--ritel-primary-soft); }
.day-bar[data-active] .is-output, .usage-composition .is-output, .usage-chart-foot .is-output { background: var(--ritel-primary); }
.usage-plot-skeleton { display: flex; height: 258px; align-items: flex-end; gap: 12px; margin-top: 22px; }
.usage-plot-skeleton i { flex: 1; border-radius: 30px 30px 12px 12px; }
.usage-chart-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 20px; margin-top: 8px; color: var(--ritel-muted); font-size: .875rem; }
.usage-chart-foot ul { display: flex; gap: 16px; }
.usage-composition dt, .usage-chart-foot li { display: flex; align-items: center; gap: 8px; }
.usage-composition i, .usage-chart-foot li i { width: 12px; height: 12px; border-radius: 4px; }
.usage-zone { margin-left: auto; }
.usage-day { display: grid; gap: 12px; margin-top: 20px; }
.usage-day-head { justify-content: space-between; }
.usage-day-head p { display: grid; min-width: 0; }
.usage-day-head p span, .usage-day dt { color: var(--ritel-muted); font-size: .875rem; }
.usage-reading { font-size: 2.125rem; line-height: 1.2; overflow-wrap: anywhere; }
.usage-day dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.usage-day dd { font-weight: 600; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.usage-day summary { color: var(--ritel-primary); font-size: .9375rem; font-weight: 600; }
.usage-day .usage-composition { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; padding: 10px; border-radius: var(--ritel-radius-field); background: var(--ritel-surface-2); }
.usage-composition > div { min-width: 0; }
.usage-composition + p { margin-top: 8px; }
.usage-distribution { min-width: 0; }
.usage-distribution header { margin: 16px 8px 16px 20px; }
.usage-distribution > .usage-problem { margin-bottom: 14px; }
.usage-rank { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 4px 14px; padding: 12px 18px; }
.usage-rank:has(.usage-rank-bar) > .brand-shape { grid-row: span 2; }
.usage-rank-name { min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
.usage-rank-bar { grid-area: 2 / 2; }
.usage-rank-value { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
.usage-rank strong { grid-area: 2 / 3; font-size: .875rem; text-align: right; color: var(--ritel-muted); font-weight: 500; }
.usage-rank-skeleton { height: 70px; background: var(--ritel-surface-2); }
.usage-more { margin-top: 8px; }
.usage-none { padding: 28px; border-radius: 26px; background: var(--ritel-surface-2); color: var(--ritel-muted); text-align: center; }
@media (max-width: 515px) {
  .single-point .usage-day { display: contents; }
  .single-point .usage-day > :not(.usage-day-head) { grid-column: 1 / -1; margin-top: 10px; }
  .single-point .usage-day-head { flex-direction: column; align-items: start; }
  .single-point .usage-day-head p { display: grid; flex: none; }
}
@media (max-width: 1100px) and (min-width: 961px), (max-width: 815px) {
  .usage-analysis { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 767px) {
  .usage-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
  .usage-metrics :deep(button) { padding: 12px 16px; border-radius: 10px; }
  .usage-metrics :deep(button:first-child) { border-radius: 28px 10px 10px; }
  .usage-metrics :deep(button:nth-child(2)) { border-start-end-radius: 28px; }
  .usage-metrics :deep(button:nth-child(3)) { border-end-start-radius: 28px; }
  .usage-metrics :deep(button:last-child) { border-radius: 10px 10px 28px; }
  .metric-reading > span, .usage-day dd, .usage-rank-value { font-size: .875rem; }
  .metric-reading strong { font-size: clamp(1.25rem, 5.9vw, 1.625rem); }
  .usage-chart { padding: 16px 18px; border-radius: 28px; }
  .usage-chart-head { gap: 6px; }
  .usage-chart-head h2 { font-size: 1.125rem; }
  .usage-chart-head select { font-size: .875rem; }
  .usage-plot :deep(.day-track) { height: 130px; margin-top: 18px; }
  .usage-plot :deep(.day-marker) { max-width: 40px; margin-bottom: -20px; right: -10px; }
  .usage-plot :deep(.day-ticks) { font-size: .8125rem; }
  .usage-day { margin-top: 6px; }
  .usage-day-head p { display: flex; flex: 1 1 110px; flex-wrap: wrap; align-items: baseline; gap: 2px 6px; }
  .usage-day-head p span { font-size: .8125rem; }
  .usage-day dl { gap: 6px; }
  .usage-reading { font-size: 1.625rem; }
  .usage-day-open { min-height: 44px; padding-inline: 14px; font-size: .9375rem; }
  .usage-rank { gap: 4px 10px; padding: 12px 14px; }
}
</style>
