<template>
  <div class="board">
    <section v-if="!hideWallet" class="wallet" :aria-busy="states.balance === 'loading'">
      <span class="wallet-shape" aria-hidden="true" />
      <span class="font-semibold">{{ text.balance }}</span>
      <strong class="wallet-amount ritel-number-display" data-metric="balance">{{ balance === null ? '—' : formatMoney(balance) }}</strong>
      <template v-if="runway !== null">
        <span class="wallet-line"><span>{{ text.usedToday }} {{ cost }}</span></span>
        <WavyProgress :value="runway" :label="text.usedToday" />
      </template>
      <div class="wallet-actions">
        <router-link v-if="canTopUp" to="/purchase" class="btn btn-primary">{{ text.topUp }}</router-link>
        <router-link to="/billing?tab=redeem" class="btn wallet-second">{{ text.redeem }}</router-link>
      </div>
    </section>
    <div class="tiles" :class="{ 'is-full': hideWallet }" :aria-busy="states.stats === 'loading'">
      <MetricTile :label="text.cost" :value="cost" icon="dollar" shape="cookie9" tone="orange" to="/usage" data-metric="cost" />
      <MetricTile :label="text.request" :value="reading(stats?.today_requests)" :title="stats?.today_requests?.toLocaleString()" icon="sparkles" shape="clover" tone="blue" pill to="/usage?view=records" data-metric="requests" />
      <MetricTile :label="text.tokens" :value="reading(stats?.today_tokens)" :title="stats?.today_tokens?.toLocaleString()" icon="cube" shape="gem" to="/usage" data-metric="tokens" />
    </div>
    <p v-if="stale || states.stats === 'error' || states.balance === 'error'" class="board-alert" role="alert">
      {{ stale ? text.partial : text.error }}<button type="button" class="btn btn-sm btn-secondary" @click="$emit('retry-summary')">{{ text.retry }}</button>
    </p>

    <section class="card card-body spending" :aria-label="text.spending" :aria-busy="states.trend === 'loading'">
      <header>
        <p v-if="picked && states.trend === 'ready'"><strong class="ritel-number-display">{{ money(picked.value) }}</strong><span>{{ picked.label }}</span></p>
        <SegmentedControl v-model="range" :options="ranges" :label="text.range" />
      </header>
      <DayBars v-if="states.trend === 'ready'" ref="bars" v-model="selected" :points="points" :label="text.spending" :format="money" :height="250" />
      <div v-else-if="states.trend === 'error'" class="board-error" role="alert">{{ text.error }}<button type="button" class="btn btn-secondary btn-sm" @click="$emit('retry-trend')">{{ text.retry }}</button></div>
      <div v-else class="spending-skeleton" role="status" :aria-label="text.loading"><i v-for="n in range" :key="n" class="skeleton" /></div>
      <p v-if="missingCost" class="mt-3 text-sm text-ink-muted" role="status">{{ text.missingCost }} <button type="button" class="btn btn-ghost btn-sm" @click="$emit('retry-trend')">{{ text.retry }}</button></p>
    </section>

    <section class="card card-body quotas" aria-labelledby="overview-quotas">
      <header><AppHeading id="overview-quotas" as="h2" variant="section">{{ firstKey ? text.firstKey : text.quotas }}</AppHeading><router-link v-if="!firstKey" to="/keys" class="btn btn-ghost btn-sm">{{ text.manage }}</router-link></header>
      <div v-if="states.keys === 'error'" class="board-error" role="alert">{{ text.error }}<button type="button" class="btn btn-secondary btn-sm" @click="$emit('retry-keys')">{{ text.retry }}</button></div>
      <slot v-else-if="firstKey" name="first-key" />
      <ul v-else-if="keys.length">
        <li v-for="row in quotaRows" :key="row.key.id">
          <router-link :to="{ path: '/keys', query: { key: row.key.id } }" class="quota-row">
            <span><strong>{{ row.key.name }}</strong><small :class="{ 'is-issue': row.issue }">{{ row.label }}</small></span>
            <QuotaBar :value="row.percent" :label="`${row.key.name} ${row.label}`" :tone="row.issue ? 'danger' : row.percent < 20 ? 'orange' : 'primary'" />
          </router-link>
        </li>
      </ul>
      <div v-else role="status" :aria-label="text.loading" class="grid gap-6"><i v-for="n in 4" :key="n" class="skeleton h-11" /></div>
    </section>

    <div class="recent-slot"><slot name="recent" /></div>

    <section v-if="states.trend === 'ready'" class="activity" aria-labelledby="overview-activity">
      <AppHeading id="overview-activity" as="h2" variant="section">{{ text.activity }}</AppHeading>
      <p>{{ states.trend === 'ready' ? text.activitySummary(30, totalRequests.toLocaleString()) : text.loading }}</p>
      <div class="activity-grid">
        <router-link v-for="day in activity" :key="day.date" :to="{ path: '/usage', query: { view: 'records', start_date: day.date, end_date: day.date } }"
          :data-level="day.level" :style="{ '--size': day.size }" :title="text.dayRecords(day.label, day.requests.toLocaleString())" :aria-label="text.dayRecords(day.label, day.requests.toLocaleString())"><i /></router-link>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import DayBars from '@/components/brand/DayBars.vue'
import MetricTile from '@/components/brand/MetricTile.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import WavyProgress from '@/components/brand/WavyProgress.vue'
import { formatMoney } from '@/utils/consoleDisplay'
import { calendarDays, keyAccessIssue, overviewWords, spendingRanges, tightestQuota, type OverviewKey, type OverviewStates, type OverviewStats, type OverviewTrend, type SpendingRange } from './overview'

const props = defineProps<{
  endDate: string; now: number; trend: OverviewTrend[] | null; stats: OverviewStats | null; balance: number | null; keys: OverviewKey[]
  hideWallet: boolean; canTopUp: boolean; states: OverviewStates; stale: boolean
}>()
defineEmits<{ 'retry-summary': []; 'retry-trend': []; 'retry-keys': [] }>()
const { locale } = useI18n()
const text = computed(() => overviewWords(locale.value))

// 汉语按万、亿进位，英语按 K、M；都交给 Intl。
const compact = computed(() => new Intl.NumberFormat(locale.value, { notation: 'compact', maximumSignificantDigits: 4 }))
const reading = (value?: number) => value == null ? '—' : value < 10_000 ? value.toLocaleString(locale.value) : compact.value.format(value)
const money = (value: number) => !Number.isFinite(value) ? '—' : value > 0 && value < .01 ? '<$0.01' : `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
// 接口可能只给出一部分读数，缺的显示横线。
const cost = computed(() => Number.isFinite(props.stats?.today_actual_cost) ? money(props.stats!.today_actual_cost) : '—')
/** 余额里还剩多少没被今天用掉。用量太小时不画，免得只剩一个点。 */
const runway = computed(() => {
  const spent = props.stats?.today_actual_cost ?? 0
  const share = props.balance !== null && props.balance > 0 ? spent / (spent + props.balance) * 100 : 0
  return share >= 3 ? share : null
})

const range = ref<SpendingRange>(7)
const ranges = computed(() => spendingRanges.map(value => ({ value, label: text.value.days(value) })))
const dayLabel = computed(() => new Intl.DateTimeFormat(locale.value, { month: 'long', day: 'numeric' }))
const days = computed(() => calendarDays(props.endDate, range.value, props.trend ?? []))
const points = computed(() => days.value.map(day => {
  const date = new Date(`${day.date}T12:00:00`)
  return { key: day.date, label: dayLabel.value.format(date), tick: `${date.getMonth() + 1}/${date.getDate()}`, value: day.actual_cost >= 0 && Number.isFinite(day.actual_cost) ? day.actual_cost : NaN }
}))
const missingCost = computed(() => props.states.trend === 'ready' && points.value.some(day => !Number.isFinite(day.value)))
const selected = ref(range.value - 1)
watch([range, () => props.endDate], () => { selected.value = range.value - 1 })
const bars = ref<{ shown: number } | null>(null)
const picked = computed(() => points.value[bars.value?.shown ?? selected.value])

const firstKey = computed(() => props.states.keys === 'ready' && !props.keys.length)
const quotaRows = computed(() => props.keys.map(key => {
  const issue = keyAccessIssue(key, props.now)
  const quota = tightestQuota(key, props.now)
  if (issue) return { key, issue, percent: 0, label: text.value.issues[issue] }
  if (typeof quota === 'string') return { key, issue, percent: quota === 'unlimited' ? 100 : 0, label: quota === 'unlimited' ? text.value.noLimit : text.value.unknown }
  return { key, issue, percent: quota.percent, label: [text.value.windows[quota.window], text.value.left(money(quota.left))].filter(Boolean).join(' ') }
}))

const month = computed(() => calendarDays(props.endDate, 30, props.trend ?? []))
const totalRequests = computed(() => month.value.reduce((sum, day) => sum + day.requests, 0))
const activity = computed(() => {
  const top = Math.max(...month.value.map(day => day.requests), 1)
  return month.value.map(day => {
    const share = day.requests / top
    return { ...day, label: dayLabel.value.format(new Date(`${day.date}T12:00:00`)), level: day.requests === 0 ? 0 : share < .34 ? 1 : share < .8 ? 2 : 3, size: `${Math.round(38 + share * 54)}%` }
  })
})
</script>

<style scoped>
.board { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: var(--ritel-gap); }
.wallet { position: relative; display: flex; min-height: 292px; grid-column: span 5; flex-direction: column; overflow: hidden; padding: 26px 28px; border-radius: 40px; background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); isolation: isolate; }
.wallet-shape { position: absolute; z-index: -1; top: -70px; right: -50px; width: 260px; height: 260px; background: var(--ritel-primary-mid); clip-path: var(--ritel-shape-cookie12); opacity: .55; animation: ritel-turn 60s linear infinite; }
.wallet-amount { margin-bottom: auto; font-size: clamp(2.75rem, 5.2vw, 4.5rem); line-height: 1.15; letter-spacing: -.03em; overflow-wrap: anywhere; }
.wallet-line { margin: 12px 0 6px; font-variant-numeric: tabular-nums; }
.wallet-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 18px; }
.wallet-second { background: var(--ritel-primary-mid); color: var(--ritel-on-primary-container); }
.tiles { display: grid; grid-column: span 7; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ritel-gap); }
.tiles.is-full { grid-column: 1 / -1; }
.board-alert { display: flex; flex-wrap: wrap; grid-column: 1 / -1; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 10px 12px 10px 24px; border-radius: 28px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
.board-error { display: flex; min-height: 160px; flex-direction: column; align-items: center; justify-content: center; gap: 14px; }
.spending { grid-column: span 8; }
.quotas { grid-column: span 4; }
.spending header, .quotas header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 22px; }
.spending header p { display: flex; align-items: baseline; gap: 14px; }
.spending header strong { font-size: 2.25rem; line-height: 1.2; }
.spending header span { color: var(--ritel-muted); }
.spending-skeleton { display: flex; height: 280px; align-items: stretch; gap: 12px; }
.spending-skeleton i { flex: 1; border-radius: 32px; }
.quotas ul { display: grid; gap: 12px; }
.quota-row { display: grid; gap: 10px; margin-inline: -12px; padding: 12px; border-radius: 20px; transition: background-color var(--ritel-duration-fx); }
.quota-row:hover { background: var(--ritel-surface-2); }
.quota-row > span:first-child { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.quota-row strong { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.quota-row small { flex: none; color: var(--ritel-muted); font-size: .9375rem; font-variant-numeric: tabular-nums; }
.quota-row .is-issue { color: var(--ritel-danger); }
.recent-slot { min-width: 0; grid-column: span 7; }
.activity { align-self: start; grid-column: span 5; padding: 26px 28px; border-radius: 40px; background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.activity-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; margin-top: 18px; }
.activity-grid a { display: grid; aspect-ratio: 1; place-items: center; border-radius: 22px; }
.activity-grid i { width: var(--size); height: var(--size); background: var(--ritel-blue-mid); clip-path: var(--ritel-shape-circle); transition: clip-path .5s, transform var(--ritel-move-def); }
.activity-grid [data-level='0'] i { opacity: .55; }
.activity-grid [data-level='2'] i { background: var(--ritel-blue); clip-path: var(--ritel-shape-cookie9); }
.activity-grid [data-level='3'] i { background: var(--ritel-dot); clip-path: var(--ritel-shape-clover8); }
.activity-grid a:hover i { transform: rotate(45deg) scale(1.15); }
@media (max-width: 1240px) {
  .wallet, .tiles, .spending, .quotas, .recent-slot, .activity { grid-column: 1 / -1; }
  .activity-grid { grid-template-columns: repeat(10, 1fr); }
}
@media (max-width: 640px) {
  .wallet { min-height: 260px; padding: 24px; }
  .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tiles > :first-child { grid-column: 1 / -1; }
  .tiles > :not(:first-child) { flex-direction: column; justify-content: center; gap: 8px; padding: 20px 10px; text-align: center; }
  .spending header strong { font-size: 1.875rem; }
  .activity { padding: 24px; }
  .activity-grid { grid-template-columns: repeat(6, 1fr); }
}
@media (prefers-reduced-motion: reduce) { .wallet-shape { animation: none; } }
</style>
