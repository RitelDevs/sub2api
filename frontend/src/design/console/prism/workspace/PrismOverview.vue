<template>
  <section class="po-home" :aria-labelledby="titleId" :data-motion="scene === 'full'" @click="navigate">
    <div class="ag-v2-studio-stack po-stack">
      <header class="ag-v2-greeting-row">
        <h1 :id="titleId" data-testid="home-greeting">{{ greeting }}<template v-if="name">{{ chinese ? '，' : ', ' }}<span :title="name">{{ name }}</span></template></h1>
        <slot name="connection" />
      </header>
      <div class="po-priorities">
        <SpectrumPane :motion="scene === 'full'" :palette="palette">
          <div class="po-metrics" :class="{ 'po-simple': simple }">
            <component
              :is="metric.href ? 'a' : 'div'"
              v-for="metric in metrics"
              :key="metric.id"
              :data-summary="metric.id"
              :aria-busy="metric.loading"
              :href="metric.href"
            >
              <span>{{ metric.label }} <small v-if="metric.id === 'wallet'">USD</small><Icon v-if="metric.href" name="chevronRight" size="xs" /></span>
              <strong v-if="metric.loading && metric.value === '—'" class="po-placeholder" :aria-label="copy.loading"></strong>
              <strong v-else class="ritel-number-display" :style="{ '--digits': metric.value.length }"><template v-if="metric.id === 'wallet' && metric.value.startsWith('$')"><i>$</i>{{ metric.value.slice(1) }}</template><template v-else>{{ metric.value }}</template></strong>
            </component>
          </div>
          <div v-if="staleSummary || states?.stats === 'error' || (!simple && states?.balance === 'error')" class="po-retry" role="alert">
            {{ staleSummary ? refreshFailed : copy.error }} <button type="button" @click="retrySummary">{{ copy.retry }}</button>
          </div>
          <div class="po-spending" :aria-busy="trendState === 'loading'">
            <header class="po-spending-head">
              <h2><a :href="analysisHref">{{ copy.spending }} <strong v-if="spending && trendState === 'ready'" :key="period">{{ money(spending.total) }}</strong><Icon name="chevronRight" size="xs" /></a></h2>
              <SpectrumSwitch :model-value="period" :options="periodOptions" :label="copy.spendingRange"
                :motion="scene === 'full'" @update:model-value="changePeriod" />
            </header>
            <SpectrumChart v-if="spending" :points="spending.points" :locale="locale" :motion="scene === 'full'"
              :inert="trendState !== 'ready' || undefined" @inspect="inspectDay" />
            <p v-else class="po-notice" :role="trendState === 'loading' ? 'status' : 'alert'">
              {{ trendState === 'ready' ? copy.missingCost : stateText(trendState) }}
              <button v-if="trendState === 'error' || trendState === 'ready'" type="button" @click="retryTrend(period)">{{ copy.retry }}</button>
            </p>
          </div>
        </SpectrumPane>
      </div>
      <div class="po-lower">
        <div v-if="$slots.recent" class="po-recent po-panel" data-companion-ledge><slot name="recent" /></div>
        <a v-else class="po-link po-records" :href="recordsHref">{{ copy.records }} <Icon name="arrowRight" size="xs" /></a>
        <section class="po-quotas po-panel" data-companion-ledge :aria-label="copy.quotas">
          <header class="po-quota-head">
            <h2>{{ copy.quotas }}</h2>
            <select v-model="quotaWindow" class="po-quota-window" :aria-label="copy.period">
              <option v-for="choice in quotaWindows" :key="choice.id" :value="choice.id">{{ choice.label }}</option>
            </select>
          </header>
          <p v-if="keyState === 'error' || !readings.length" class="po-notice" :class="{ 'po-keys-loading': keyState === 'loading' }" :role="keyState === 'error' ? 'alert' : 'status'">
            {{ readings.length ? refreshFailed : keyState === 'ready' ? copy.noKeys : stateText(keyState) }}
            <button v-if="keyState === 'error'" type="button" @click="$slots.connection ? emit('retry-keys') : emit('refresh')">{{ copy.retry }}</button>
          </p>
          <ul v-if="readings.length" class="po-quota-list" :aria-busy="keyState === 'loading'">
            <li v-for="{ key, reading } in readings" :key="key.id">
              <a :href="oneKeyLink(key.id)" :data-key="key.id" class="po-key-link">
                <span class="po-key-row">
                  <Icon name="key" size="xs" />
                  <span :title="key.name">{{ key.name }}</span>
                  <strong>{{ readingLabel(reading) }}</strong>
                </span>
                <span class="po-track" aria-hidden="true">
                  <span v-if="reading.kind === 'finite'" :data-warn="reading.percent < 15" :style="{ transform: `scaleX(${reading.percent / 100})` }" />
                </span>
              </a>
            </li>
          </ul>
          <a class="po-link" :href="keysHref">{{ copy.keys }} <Icon name="arrowRight" size="xs" /></a>
        </section>
      </div>
      <section class="po-activity po-panel" data-companion-ledge :aria-label="copy.activity" data-testid="studio-bento-chassis">
            <div class="ag-v2-bento-heat-zone">
              <header class="ag-v2-bento-head"><h2>{{ copy.activity }}</h2>
                <div class="ag-v2-seg-ctrl po-switch" role="group" :aria-label="copy.range">
                  <button v-for="value in ranges" :key="value" type="button" class="ag-v2-seg-btn" :data-active="days === value" :aria-pressed="days === value" @click="emit('range', value)"><span>{{ value }}{{ chinese ? '' : ' ' }}{{ copy.days }}</span></button>
                </div>
              </header>
              <p v-if="activityState !== 'ready'" class="po-notice" :role="activityState === 'error' ? 'alert' : 'status'">{{ stateText(activityState) }} <button v-if="activityState === 'error'" type="button" @click="retryTrend(days)">{{ copy.retry }}</button></p>
              <div v-else class="ag-v2-heat-wrap">
                <div class="ag-v2-heat-grid" :data-days="days" :aria-label="copy.activity" @mouseleave="hovered = ''">
                  <span v-for="n in leadingCells" :key="`before-${n}`" class="ag-v2-heat-cell po-outside" aria-hidden="true" />
                  <a v-for="(day, index) in calendar" :key="day.date" class="ag-v2-heat-cell" :href="dateLink(day.date)" :aria-label="dayLabel(day)" :title="dayLabel(day)" :data-date="day.date" :data-level="intensity(day.requests)" :tabindex="day.date === cursor ? 0 : -1" @focus="cursor = day.date; hovered = day.date" @blur="hovered = ''" @mouseenter="hovered = day.date" @keydown="moveFocus($event, index)" />
                  <span v-for="n in trailingCells" :key="`after-${n}`" class="ag-v2-heat-cell po-outside" aria-hidden="true" />
                </div>
              </div>
            </div>
            <div v-if="activityState === 'ready'" class="ag-v2-bento-scale-zone">
              <p class="ag-v2-hero-metric"><span class="ag-v2-hero-num" :title="fullNumber.format(totals.requests)">{{ compact.format(totals.requests) }}</span> {{ copy.requestUnit }} <span class="ag-v2-scale-note">{{ compact.format(totals.tokens) }} {{ copy.tokens }}</span></p>
              <p class="ag-v2-scale-sub po-caption">{{ hoverPoint ? dayLabel(hoverPoint) : totals.active ? `${calendar[0].date} — ${end} · ${copy.activeDays} ${totals.active}` : copy.noRequests }}</p>
              <div class="po-day-jump"><input type="date" v-model="touchDay" :min="calendar[0].date" :max="end" :aria-label="copy.pickDay" /><a v-if="touchDay >= calendar[0].date && touchDay <= end" :href="dateLink(touchDay)">{{ copy.dayRecords }} ↗</a></div>
            </div>
      </section>
      <div class="po-meta">
        <time :datetime="end">{{ dateFormat.format(localDay(end)) }}</time>
        <button type="button" :disabled="refreshing" :aria-busy="refreshing" @click="emit('refresh')"><Icon name="refresh" size="xs"/>{{ copy.refresh }}</button>
      </div>
      <slot name="supplement" />
      <slot name="composer"><PrismCommandDock v-if="!$slots.connection" /></slot>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, inject, ref, useId, watch } from 'vue'
import { routerKey } from 'vue-router'
import PrismCommandDock from './PrismCommandDock.vue'
import SpectrumChart from './SpectrumChart.vue'
import SpectrumPane from './SpectrumPane.vue'
import SpectrumSwitch from './SpectrumSwitch.vue'
import { usePrismPreferences } from '../preferences'
import Icon from '@/components/icons/Icon.vue'
import { formatLocalDate } from '@/utils/dateRange'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import { calendarDays, keyAccessIssue, overviewDates, overviewWords, quotaReading, spendingRanges, type OverviewKey, type OverviewRange, type OverviewStates, type OverviewStats, type OverviewTrend, type QuotaWindow, type SpendingRange } from './overview'

const props = withDefaults(defineProps<{
  name?: string; locale?: string; now?: number; days?: OverviewRange; endDate?: string; trend?: OverviewTrend[] | null; keys?: OverviewKey[] | null
  stats?: OverviewStats | null; balance?: number | null; simple?: boolean; states?: OverviewStates; spendingDays?: SpendingRange
  refreshing?: boolean; staleSummary?: boolean
  recordsHref?: string; keysHref?: string; walletHref?: string; usageHref?: (date: string) => string; keyHref?: (id: number) => string
}>(), { name: '', locale: 'en', days: 90, recordsHref: '/usage?appearance=prism&view=records', keysHref: '/keys?appearance=prism' })
const emit = defineEmits<{ range: [days: OverviewRange]; 'spending-range': [days: SpendingRange]; 'retry-trend': [days: OverviewRange | SpendingRange]; 'retry-keys': []; 'retry-summary': []; refresh: [] }>()
const { palette, scene } = usePrismPreferences()
const titleId = useId()
const router = inject(routerKey, null)
function navigate(event: MouseEvent) {
  if (!router || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]')
  const href = link?.getAttribute('href')
  if (!href?.startsWith('/') || href.startsWith('//') || link?.target || link?.hasAttribute('download')) return
  event.preventDefault()
  void router.push(href)
}
const ranges: OverviewRange[] = [7, 30, 90]
const end = computed(() => props.endDate || formatLocalDate(new Date()))
const copy = computed(() => overviewWords(props.locale))
const chinese = computed(() => /^zh/i.test(props.locale))
const greeting = computed(() => {
  const hour = new Date(props.now ?? Date.now()).getHours()
  return hour < 12 ? copy.value.morning : hour < 18 ? copy.value.afternoon : copy.value.evening
})
const localDay = (date: string) => new Date(`${date}T12:00:00`)
const dateFormat = computed(() => new Intl.DateTimeFormat(props.locale, { weekday: 'long', month: 'long', day: 'numeric' }))
const fullNumber = computed(() => new Intl.NumberFormat(props.locale))
const compact = computed(() => new Intl.NumberFormat(props.locale, { notation: 'compact', maximumFractionDigits: 1 }))
const percent = computed(() => new Intl.NumberFormat(props.locale, { style: 'percent', maximumFractionDigits: 1 }))
const currency = (digits: number) => new Intl.NumberFormat(props.locale, {
  style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: digits,
})
const standardMoney = computed(() => currency(6))
const microMoney = computed(() => currency(10))
function money(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return '—'
  const formatter = value !== 0 && Math.abs(value) < .000001 ? microMoney.value : standardMoney.value
  return formatter.format(value)
}
const trendState = computed(() => props.states?.trend ?? (Array.isArray(props.trend) ? 'ready' : 'unknown'))
const activityState = computed(() => props.states?.activity ?? trendState.value)
const keyState = computed(() => props.states?.keys ?? (Array.isArray(props.keys) ? 'ready' : 'unknown'))
const refreshFailed = computed(() => consoleUiMessages(props.locale).refreshFailed)
const stateText = (s: string) => s === 'error' ? copy.value.error : s === 'loading' ? copy.value.loading : copy.value.unknown
const calendar = computed(() => calendarDays(end.value, props.days, props.trend ?? []))
const localPeriod = ref<SpendingRange>(7)
const period = computed(() => props.spendingDays ?? localPeriod.value)
const periodOptions = computed(() => spendingRanges.map(value => ({ value, label: `${value} ${copy.value.days}` })))
const analysisHref = computed(() => {
  if (props.recordsHref.startsWith('#')) return '#analytics'
  const start = overviewDates(end.value, period.value)[0]
  const preset = period.value === 14 ? '' : `&range=${period.value}days`
  return `/usage?appearance=prism&view=analysis&start_date=${start}&end_date=${end.value}${preset}`
})
function changePeriod(value: number) {
  const next = spendingRanges.find(days => days === value)
  if (!next || next === period.value) return
  localPeriod.value = next
  emit('spending-range', next)
}
function retryTrend(days: OverviewRange | SpendingRange) {
  if (props.spendingDays === undefined) emit('refresh')
  else emit('retry-trend', days)
}
function retrySummary() {
  if (props.spendingDays === undefined) emit('refresh')
  else emit('retry-summary')
}
type SpendingSeries = { points: { date: string; cost: number }[]; total: number }
const spending = computed<SpendingSeries | undefined>(previous => {
  if (!props.trend || trendState.value === 'error') return undefined
  if (trendState.value === 'loading') return previous
  const daily = calendarDays(end.value, period.value, props.trend)
  if (daily.some(day => !Number.isFinite(day.actual_cost))) return undefined
  const points = daily.map(day => ({ date: day.date, cost: day.actual_cost }))
  return { points, total: points.reduce((sum, point) => sum + point.cost, 0) }
})
const trailingCells = computed(() => props.days === 7 ? 0 : (7 - localDay(end.value).getDay()) % 7)
const leadingCells = computed(() => (7 - (props.days + trailingCells.value) % 7) % 7)
const totals = computed(() => calendar.value.reduce((sum, point) => ({ active: sum.active + Number(point.requests > 0), requests: sum.requests + point.requests, tokens: sum.tokens + point.total_tokens, max: Math.max(sum.max, point.requests) }), { active: 0, requests: 0, tokens: 0, max: 0 }))
const intensity = (value: number) => value === 0 ? 0 : Math.min(5, Math.ceil(5 * Math.log1p(value) / Math.log1p(Math.max(totals.value.max, 1))))
const dayLabel = (point: OverviewTrend) => `${point.date} · ${fullNumber.value.format(point.requests)} ${copy.value.request} · ${fullNumber.value.format(point.total_tokens)} ${copy.value.tokens}`
const hovered = ref('')
const cursor = ref(end.value)
const touchDay = ref(end.value)
watch([end, () => props.days], () => { cursor.value = end.value; touchDay.value = end.value; hovered.value = '' })
const hoverPoint = computed(() => calendar.value.find(day => day.date === hovered.value))
const dateLink = (day: string) => props.usageHref?.(day) ?? `/usage?appearance=prism&view=records&start_date=${day}&end_date=${day}`
function inspectDay(date: string) {
  if (trendState.value !== 'ready') return
  const href = dateLink(date)
  if (router) void router.push(href)
  else window.location.assign(href)
}
const oneKeyLink = (id: number) => props.keyHref?.(id) ?? `/usage?appearance=prism&view=records&api_key_id=${id}`
function moveFocus(event: KeyboardEvent, index: number) {
  const step = props.days === 7 ? 1 : 7
  const change: Record<string, number> = { ArrowLeft: -step, ArrowRight: step, ArrowUp: -1, ArrowDown: 1, Home: -index, End: props.days - index - 1 }
  if (!(event.key in change)) return
  event.preventDefault()
  const next = calendar.value[Math.min(props.days - 1, Math.max(0, index + change[event.key]))].date
  const grid = (event.currentTarget as HTMLElement).parentElement
  grid?.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus()
}
const quotaWindow = ref<QuotaWindow>('5h')
const quotaWindows = computed(() => [
  { id: '5h', label: copy.value.hours },
  ...(props.keys?.some(key => key.rate_limit_1d != null) ? [{ id: '1d', label: copy.value.day }] : []),
  { id: '7d', label: copy.value.week },
  { id: 'total', label: copy.value.total },
])
watch(quotaWindows, choices => {
  if (!choices.some(choice => choice.id === quotaWindow.value)) quotaWindow.value = '5h'
})
const readings = computed(() => (props.keys ?? []).slice(0, 3).map(key => {
  const issue = keyAccessIssue(key, props.now)
  const reading = issue === 'inactive' || issue === 'expired' || (issue === 'total' && quotaWindow.value !== 'total')
    ? { kind: 'unavailable' as const, label: copy.value.issues[issue] }
    : quotaReading(key, quotaWindow.value, props.now)
  return { key, reading }
}))
function readingLabel(reading: typeof readings.value[number]['reading']) {
  if (reading.kind === 'unavailable') return reading.label
  if (reading.kind === 'finite') return percent.value.format(reading.percent / 100)
  return reading.kind === 'unlimited' ? copy.value.noLimit : copy.value.unknown
}
const metrics = computed(() => {
  const s = props.stats
  const loading = props.states?.stats === 'loading'
  const today = chinese.value ? copy.value.today : `${copy.value.today} · `
  const todayHref = dateLink(end.value)
  return [
    ...(!props.simple ? [{
      id: 'wallet', label: props.walletHref ? `${copy.value.balance} · ${copy.value.topUp}` : copy.value.balance,
      value: money(props.balance), href: props.walletHref, loading: props.states?.balance === 'loading',
    }] : []),
    { id: 'cost', label: today + copy.value.cost, value: money(s?.today_actual_cost), href: todayHref, loading },
    { id: 'calls', label: today + copy.value.request, value: Number.isFinite(s?.today_requests) ? fullNumber.value.format(s!.today_requests) : '—', href: todayHref, loading },
    { id: 'tokens', label: today + (chinese.value ? ' ' : '') + copy.value.tokens, value: Number.isFinite(s?.today_tokens) ? fullNumber.value.format(s!.today_tokens) : '—', href: todayHref, loading },
  ]
})
</script>

<style scoped>
.po-home {
  container: overview / inline-size;
  width: min(100%, 1180px);
  margin: 0 auto 32px;
  color: var(--foreground, var(--console-text));
  --po-sans: var(--console-font, var(--ag-v2-font-sans, system-ui));
  --po-numbers: var(--ritel-ui, system-ui, sans-serif);
  --po-motion: var(--prism-spring-ease, cubic-bezier(.2, .92, .25, 1));
}
.po-home .po-stack { max-width: 100%; transform: none; gap: 0; }
.po-home .ag-v2-greeting-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  min-height: 48px;
  gap: 14px;
  position: relative;
  z-index: 3;
}
.po-home .ag-v2-greeting-row h1 {
  margin: 0;
  min-width: 0;
  white-space: normal;
  font: 400 38px/1.25 var(--ritel-display, Georgia, serif);
  letter-spacing: 0;
}
.po-home h1 span {
  display: inline-block;
  max-width: 100%;
  vertical-align: bottom;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 1.13em;
}
.po-home h2, .po-home p, .po-home ul { margin: 0; }
.po-home h2 { font: 550 17px/1.4 var(--po-sans); }
.po-home .ag-v2-bento-head { flex-wrap: wrap; }
.po-home .po-outside { opacity: .42; pointer-events: none; }
.po-home .ag-v2-heat-grid { grid-template-columns: none; grid-auto-columns: minmax(0, 1fr); }
.po-home .ag-v2-heat-grid[data-days='7'] { grid-template-rows: auto; gap: 6px; }
.po-home .ag-v2-heat-grid .ag-v2-heat-cell { aspect-ratio: auto; height: 15px; }
.po-home .ag-v2-heat-grid[data-days='7'] .ag-v2-heat-cell { height: 28px; }
.po-home .ag-v2-heat-cell:focus-visible { z-index: 3; outline: 2px solid var(--foreground); outline-offset: 1px; }
.po-home a:focus-visible, .po-home button:focus-visible, .po-home select:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.po-lower, .po-activity {
  display: grid;
  grid-template-columns: minmax(0, 1.88fr) minmax(260px, 1fr);
  gap: clamp(24px, 3.5cqi, 48px);
  margin: 24px 0 0;
}
.po-lower > *, .po-activity > * { min-width: 0; }
.po-panel {
  border: 1px solid var(--console-line);
  border-radius: var(--console-radius, 12px);
  background: var(--console-panel);
  padding: clamp(18px, 2.2vw, 24px);
}
.po-activity { align-items: center; }
@media (min-width: 900px) {
  .po-lower, .po-activity { gap: 48px; margin-top: 44px; }
}
.po-activity .ag-v2-bento-heat-zone, .po-activity .ag-v2-bento-scale-zone { padding: 0; border: 0; }
.po-quota-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px 12px; min-height: 44px; margin-bottom: 5px; }
.po-quota-window { min-width: 64px; max-width: 100%; min-height: 32px; border: 0; padding: 2px; color: var(--secondary-foreground); background: transparent; font: 500 12px var(--po-sans); cursor: pointer; }
.po-quota-window option { background: var(--surface-1); }
.po-quota-list { padding: 0; list-style: none; }
.po-quota-list li { --bar: #9ab8e4; }
.po-quota-list li:nth-child(2) { --bar: #bc9fe5; }
.po-quota-list li:nth-child(3) { --bar: #74c7b7; }
[data-theme='light'] .po-quota-list li { --bar: #5173aa; }
[data-theme='light'] .po-quota-list li:nth-child(2) { --bar: #9167bf; }
[data-theme='light'] .po-quota-list li:nth-child(3) { --bar: #348577; }
.po-key-link { display: grid; gap: 11px; padding: 10px 0 13px; color: inherit; text-decoration: none; }
.po-key-row { display: flex; align-items: center; gap: 9px; min-width: 0; font: 500 13px/1.5 var(--po-sans); }
.po-key-row svg { color: var(--bar); flex: none; }
.po-key-row > span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.po-key-row strong { margin-inline-start: auto; font: 500 12px var(--po-numbers); font-variant-numeric: lining-nums tabular-nums; white-space: nowrap; }
.po-track, .po-track span { display: block; height: 4px; border-radius: 2px; }
.po-track { background: var(--console-line); }
.po-track span { transform-origin: left; background: linear-gradient(90deg, color-mix(in srgb, var(--bar) 55%, transparent), var(--bar)); }
.po-track [data-warn='true'] { --bar: var(--warning); }
.po-quotas > .po-link { margin-top: 9px; }
.po-notice, .po-retry, .po-meta { color: var(--muted-foreground); font-size: 12px; }
.po-notice { min-height: 50px; padding-block: 8px; }
.po-keys-loading { min-height: calc(3 * (1.5 * 13px + 23px + 11px + 4px)); }
.po-notice button, .po-retry button {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  padding-inline: 6px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.po-notice button, .po-retry button, .po-link:hover { text-decoration: underline; text-underline-offset: 3px; }
.po-link { display: inline-flex; align-items: center; gap: 6px; min-height: 34px; color: var(--secondary-foreground); width: fit-content; text-decoration: none; font: 500 12px/1.4 var(--po-sans); }
.po-meta, .po-meta button { display: flex; align-items: center; gap: 6px; }
.po-meta { justify-content: flex-end; flex-wrap: wrap; gap: 16px; margin-top: 16px; }
.po-meta button { border: 0; background: transparent; color: var(--secondary-foreground); padding: 4px 0; min-height: 36px; cursor: pointer; }
.po-meta button:disabled { color: var(--muted-foreground); cursor: progress; }
.po-priorities { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; min-width: 0; }
.po-priorities .spectrum-pane { margin-top: 36px; }
.po-priorities .spectrum-pane[data-motion='true'] { margin-top: 56px; }
.po-priorities :deep(.spectrum-body) {
  padding: 30px 0 12px;
  --po-inset: 34px;
  --ink: var(--foreground, var(--console-text));
  --muted: var(--muted-foreground, var(--console-muted));
  --line: var(--border-etched, var(--console-line));
  --bg: var(--surface-1, var(--console-bg));
  --spectrum-height: 218px;
}
.po-metrics {
  display: grid;
  grid-template-columns: 1.48fr 1fr .88fr .96fr;
  align-items: center;
  margin: 0 var(--po-inset) 23px;
  padding-bottom: 26px;
  border-bottom: 1px solid var(--console-line);
}
.po-metrics.po-simple { grid-template-columns: 1.5fr 1fr 1fr; }
.po-metrics > * {
  container-type: inline-size;
  display: grid;
  gap: 9px;
  min-width: 0;
  color: inherit;
  text-decoration: none;
  --metric-size: 32px;
}
.po-metrics > * + * { padding: 2px 9px 2px clamp(22px, 3.5cqi, 50px); border-inline-start: 1px solid var(--console-line); }
.po-metrics [data-summary='wallet'] { --metric-size: 60px; padding-inline-end: 12px; }
.po-metrics span { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 6px; color: var(--secondary-foreground); font: 500 13px/1.45 var(--po-sans); }
.po-metrics small { font: 11px var(--po-numbers); color: var(--muted-foreground); }
.po-metrics strong {
  white-space: nowrap;
  font: 500 min(var(--metric-size), calc(156cqi / var(--digits))) / calc(var(--metric-size) * 1.12) var(--ritel-display, Georgia, serif);
  font-variant-numeric: lining-nums proportional-nums;
  letter-spacing: 0;
}
.po-metrics [data-summary='wallet'] strong { line-height: var(--metric-size); }
.po-metrics .po-placeholder { --digits: 1; display: flex; align-items: center; height: 1lh; }
.po-placeholder::before {
  content: '';
  display: block;
  width: min(68%, 4em);
  height: .6em;
  border-radius: 4px;
  background: color-mix(in srgb, var(--console-text) 10%, transparent);
}
.po-metrics i { font-style: normal; font-size: .58em; vertical-align: 16%; margin-inline-end: 2px; color: var(--secondary-foreground); }
.po-retry { padding: 0 var(--po-inset) 12px; }
.po-spending-head, .po-spending-head a { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 10px; }
.po-spending-head { justify-content: space-between; padding-inline: var(--po-inset); }
.po-spending-head a { font: 500 14px/1.45 var(--po-sans); color: inherit; text-decoration: none; min-height: 36px; }
.po-spending-head strong { font: 500 14px var(--po-numbers); font-variant-numeric: lining-nums tabular-nums; color: var(--secondary-foreground); min-width: 7ch; white-space: nowrap; }
.po-spending .po-notice { min-height: calc(var(--spectrum-height) + 32px); display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 6px; padding-inline: var(--po-inset); }
.po-spending .spend-chart[inert] { opacity: .35; }
.po-records { display: block; margin-left: auto; font-size: 13px; }
.po-day-jump { display: none; }
@media (hover: hover) and (pointer: fine) {
  .po-key-link:hover, .po-metrics a:hover span, .po-spending-head a:hover, .po-meta button:hover { color: var(--console-accent-ink); }
}
@media (prefers-reduced-motion: no-preference) {
  .po-home[data-motion='true'] .po-track span { transition: transform 440ms var(--po-motion); animation: po-quota 540ms 140ms cubic-bezier(.23,1,.32,1) backwards; }
  .po-home[data-motion='true'] .po-spending-head strong { animation: po-spend 260ms cubic-bezier(.18,.86,.24,1); }
  .po-home[data-motion='true'] :is(.po-metrics, .po-spending-head, .po-link) svg { transition: transform 320ms var(--po-motion); }
  .po-home[data-motion='true'] :is(.po-metrics a, .po-spending-head a, .po-link):hover svg { transform: translateX(3px); }
}
@keyframes po-quota { from { transform: scaleX(0); } }
@keyframes po-spend { from { opacity: .45; transform: translateY(4px); } }
@container overview (max-width: 1000px) {
  .po-priorities :deep(.spectrum-body) { --po-inset: 24px; --spectrum-height: 178px; }
  .po-metrics > * { --metric-size: 25px; }
  .po-metrics > * + * { padding-inline-start: 18px; }
  .po-metrics [data-summary='wallet'] { --metric-size: 49px; }
  .po-lower, .po-activity { gap: 32px; grid-template-columns: minmax(0, 1.7fr) minmax(240px, 1fr); }
}
@container overview (max-width: 790px) {
  .po-lower, .po-activity { grid-template-columns: minmax(0, 1fr); gap: 20px; margin-top: 20px; }
  .po-panel { padding: 16px; }
  .po-home .ag-v2-seg-btn, .po-quota-window, .po-meta button, .po-link { min-height: 36px; }
  .po-home .ag-v2-greeting-row { gap: 10px; min-height: 40px; }
  .po-home .ag-v2-greeting-row h1 { font-size: 28px; }
  .po-home h2 { font-size: 16px; }
  .po-priorities :deep(.spectrum-body) { padding: 20px 0 6px; --po-inset: 18px; --spectrum-height: 158px; }
  .po-metrics, .po-metrics.po-simple { grid-template-columns: 1.1fr 1fr 1fr; gap: 15px 8px; margin-bottom: 14px; padding-bottom: 19px; }
  .po-metrics > * + * { padding: 0; border: 0; }
  .po-metrics > * { --metric-size: 18px; gap: 5px; }
  .po-metrics [data-summary='wallet'] { grid-column: 1 / -1; --metric-size: 46px; gap: 6px; }
  .po-metrics [data-summary]:not([data-summary='wallet']) span { font-size: 11px; }
  .po-metrics [data-summary]:not([data-summary='wallet']) svg, .po-spending-head svg { display: none; }
  .po-spending-head { padding-inline: 16px; gap: 5px; display: grid; grid-template-columns: minmax(0, 1fr) auto; }
  .po-spending-head a, .po-spending-head strong { font-size: 12px; gap: 6px; }
}
@container overview (max-width: 440px) {
  .po-priorities :deep(.spectrum-body) { --spectrum-height: 142px; }
  .po-metrics span { font-size: 11px; gap: 3px; }
  .po-metrics, .po-metrics.po-simple { grid-template-columns: 1.18fr .89fr 1.05fr; }
}
@container overview (max-width: 340px) {
  .po-home .ag-v2-greeting-row h1 { font-size: 22px; }
  .po-priorities :deep(.spectrum-body) { --po-inset: 13px; }
  .po-metrics > * { --metric-size: 16px; }
  .po-metrics, .po-metrics.po-simple { grid-template-columns: 1fr 1fr; }
  .po-metrics [data-summary='cost'] { grid-column: 1 / -1; }
  .po-metrics [data-summary='wallet'] { --metric-size: 40px; }
  .po-spending-head { padding-inline: 12px; }
  .po-spending-head a { display: grid; gap: 2px; }
}
@media (pointer: coarse) {
  .po-home .ag-v2-seg-btn, .po-quota-window, .po-meta button { min-height: 32px; }
  .po-day-jump { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; font-size: 12px; }
  .po-day-jump input { min-height: 36px; max-width: 100%; background: var(--surface-1); color: inherit; border: 1px solid var(--border-etched); border-radius: 4px; padding-inline: 5px; }
  .po-day-jump a { display: inline-flex; align-items: center; min-height: 36px; text-underline-offset: 3px; }
}
@media (prefers-reduced-motion: reduce) { .po-home .ag-v2-heat-cell { animation: none !important; transition: none !important; } }
@media (forced-colors: active) { .po-home a[data-date] { outline: 1px solid ButtonText; } .po-home .po-outside { opacity: .2; } }
</style>
