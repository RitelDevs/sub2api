<template>
  <div class="board" :class="{ 'is-quiet': quiet, 'has-errors': hasErrors, 'is-starting': starting, 'is-new': firstKey && starting, 'without-wallet': hideWallet }">
    <slot v-if="firstKey" name="first-key" :onboarding="starting" />
    <section v-else-if="starting && nextKey" class="start" aria-labelledby="start-title" data-testid="start-using">
      <BrandShape shape="clover" tone="solid" :size="60" aria-hidden="true"><Icon name="link" size="xl" /></BrandShape>
      <AppHeading id="start-title" as="h2" variant="section">{{ copy.connectFirst }}</AppHeading>
      <p class="created"><Icon name="checkCircle" aria-hidden="true" /><span class="sr-only">{{ copy.keyCreated }}</span>{{ nextKey.name }}</p>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="btn btn-primary" data-testid="continue-setup" aria-haspopup="dialog" @click="$emit('resume', nextKey.id)">
          {{ copy.steps }} <Icon name="arrowRight" aria-hidden="true" />
        </button>
        <router-link v-if="hasConnect" :to="connection(nextKey.id)" class="btn btn-ghost" data-testid="change-app">{{ copy.changeApp }}</router-link>
      </div>
    </section>

    <div v-if="!hideWallet || !quiet" class="summary">
      <section v-if="!hideWallet" class="wallet" :aria-busy="states.balance === 'loading'">
        <div class="wallet-art" aria-hidden="true"><i /><i /><i /></div>
        <router-link to="/billing" class="wallet-link">
          <span>{{ copy.balance }} <Icon name="chevronRight" size="sm" aria-hidden="true" /></span>
          <strong class="wallet-amount ritel-number-display" data-metric="balance">{{ balance === null ? '—' : formatMoney(balance) }}</strong>
        </router-link>
        <div class="wallet-actions">
          <router-link v-if="canTopUp" to="/purchase?tab=recharge" class="btn" :class="starting ? 'btn-tonal' : 'btn-primary'">{{ copy.topUp }}</router-link>
          <router-link to="/billing?tab=redeem" class="btn wallet-second">{{ text.redeem }}</router-link>
        </div>
      </section>
      <div v-if="!quiet" class="readings" :aria-busy="states.stats === 'loading'">
        <component v-for="item in readings" :key="item.key" :is="item.to ? 'router-link' : 'div'" :to="item.to" :data-metric="item.key" :title="item.title">
          <span>{{ item.label }}</span>
          <strong class="metric-value ritel-number-display">{{ item.value }}</strong>
        </component>
      </div>
    </div>
    <p v-if="stale || states.stats === 'error' || states.balance === 'error'" class="board-alert" role="alert">
      {{ stale ? text.partial : text.error }}<button type="button" class="btn btn-sm btn-secondary" @click="$emit('retry-summary')">{{ copy.retry }}</button>
    </p>

    <div v-if="!quiet || hasErrors" class="recent-slot">
      <slot name="recent" />
    </div>

    <section v-if="!firstKey" class="card card-body quotas" aria-labelledby="overview-quotas">
      <header>
        <AppHeading id="overview-quotas" as="h2" variant="section">{{ text.quotas }}</AppHeading>
        <router-link v-if="hasKeys" to="/keys" class="btn btn-ghost btn-sm">{{ text.manage }} <Icon name="arrowRight" size="sm" aria-hidden="true" /></router-link>
      </header>
      <div v-if="states.keys === 'error'" class="board-error" role="alert">{{ text.error }}<button type="button" class="btn btn-secondary btn-sm" @click="$emit('retry-keys')">{{ copy.retry }}</button></div>
      <ul v-else-if="keys.length">
        <li v-for="row in quotaRows" :key="row.key.id">
          <component :is="hasKeys ? 'router-link' : 'div'" :to="hasKeys ? { path: '/keys', query: { key: row.key.id } } : undefined" class="quota-row">
            <BrandShape v-bind="markFor(row.key.name)" :size="42" aria-hidden="true"><Icon name="key" /></BrandShape>
            <span class="key-info">
              <span class="key-line">
                <strong>{{ row.key.name }}</strong>
                <StatusBadge v-if="row.issue" :status="row.issue" :tone="row.issue === 'inactive' ? 'neutral' : 'danger'" :label="row.label" />
                <template v-else>
                  <StatusBadge v-if="row.low" status="warning" :label="text.lowQuota" />
                  <small>{{ row.label }}</small>
                </template>
              </span>
              <QuotaBar v-if="row.percent !== null" :value="row.percent" :label="`${row.key.name} ${row.label}`" :tone="row.low ? 'orange' : 'primary'" />
              <time v-if="row.reset" :datetime="row.reset">{{ t('dashboard.platformQuota.resetsAt', { time: formatTimestamp(row.reset) }) }}</time>
            </span>
            <Icon v-if="hasKeys" name="chevronRight" size="sm" aria-hidden="true" />
          </component>
        </li>
      </ul>
      <div v-else role="status" :aria-label="copy.loading" class="grid gap-6"><i v-for="n in 3" :key="n" class="skeleton h-11" /></div>
      <router-link v-if="hasConnect && !starting && nextKey" :to="quiet ? connection(nextKey.id) : '/connect'" class="btn btn-tonal connect-action">
        <Icon name="link" aria-hidden="true" />{{ copy.connectApp }}
      </router-link>
    </section>

    <section v-if="!quiet" class="card card-body spending" :aria-label="text.spending" :aria-busy="states.trend === 'loading'">
      <header>
        <AppHeading as="h2" variant="section">{{ text.spending }}</AppHeading>
        <SegmentedControl v-model="range" :options="ranges" :label="text.range" />
        <p v-if="picked && states.trend === 'ready'" class="day-reading">
          <strong class="ritel-number-display">{{ money(picked.value) }}</strong><span>{{ picked.label }}</span>
          <router-link v-if="hasRecords" :to="records(picked.key)" class="btn btn-ghost btn-sm">{{ copy.viewRequests }} <Icon name="arrowRight" size="sm" aria-hidden="true" /></router-link>
        </p>
      </header>
      <DayBars v-if="states.trend === 'ready'" ref="bars" v-model="selected" :points="points" :label="text.spending" :format="money" :height="152" />
      <div v-else-if="states.trend === 'error'" class="board-error" role="alert">{{ text.error }}<button type="button" class="btn btn-secondary btn-sm" @click="$emit('retry-trend')">{{ copy.retry }}</button></div>
      <div v-else class="spending-skeleton" role="status" :aria-label="copy.loading"><i v-for="n in range" :key="n" class="skeleton" /></div>
      <p v-if="missingCost" class="mt-3 text-sm text-ink-muted" role="status">{{ text.missingCost }} <button type="button" class="btn btn-ghost btn-sm" @click="$emit('retry-trend')">{{ copy.retry }}</button></p>
      <details v-if="states.trend === 'ready'" class="activity">
        <summary><Icon name="calendar" size="sm" class="mr-2" aria-hidden="true" />{{ text.activitySummary(30, totalRequests.toLocaleString(locale)) }}</summary>
        <div class="activity-grid">
          <component v-for="day in activity" :key="day.date" :is="hasRecords ? 'router-link' : 'span'" :to="hasRecords ? records(day.date) : undefined"
            :role="hasRecords ? undefined : 'img'" :data-level="day.level" :style="{ '--size': day.size }"
            :title="text.dayRecords(day.label, day.requests.toLocaleString(locale))" :aria-label="text.dayRecords(day.label, day.requests.toLocaleString(locale))">
            <i aria-hidden="true" /><span>{{ Number(day.date.slice(-2)) }}</span>
          </component>
        </div>
      </details>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useConsoleDestination } from '@/navigation/consoleContext'
import AppHeading from '@/components/common/AppHeading.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import DayBars from '@/components/brand/DayBars.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import { markFor } from '@/brand/shapes'
import Icon from '@/components/icons/Icon.vue'
import { useOverviewCopy } from './overviewCopy'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import { formatMoney, formatTimestamp } from '@/utils/consoleDisplay'
import { usageTone } from '@/features/user-keys/keyDraft'
import { calendarDays, keyAccessIssue, overviewWords, spendingRanges, tightestQuota, type OverviewKey, type OverviewStates, type OverviewStats, type OverviewTrend, type SpendingRange } from './overview'

const props = defineProps<{
  endDate: string; now: number; trend: OverviewTrend[] | null; stats: OverviewStats | null; balance: number | null; keys: OverviewKey[]
  quiet: boolean; hasErrors: boolean; hideWallet: boolean; canTopUp: boolean; states: OverviewStates; stale: boolean
}>()
defineEmits<{ resume: [id: number]; 'retry-summary': []; 'retry-trend': []; 'retry-keys': [] }>()
const { locale, t } = useI18n()
const copy = useOverviewCopy()
const text = computed(() => overviewWords(locale.value))
const hasAnalysis = useConsoleDestination('/usage?view=analysis', true)
const hasRecords = useConsoleDestination('/usage?view=records', true)
const hasKeys = useConsoleDestination('/keys', true)
const hasConnect = useConsoleDestination('/connect', true)

// 汉语按万、亿进位，英语按 K、M；都交给 Intl。
const compact = computed(() => new Intl.NumberFormat(locale.value, { notation: 'compact', maximumSignificantDigits: 4 }))
const reading = (value?: number) => value == null ? '—' : value < 10_000 ? value.toLocaleString(locale.value) : compact.value.format(value)
const money = (value: number) => !Number.isFinite(value) ? '—' : value > 0 && value < .01 ? '<$0.01' : formatMoney(value)
// 接口可能只给出一部分读数，缺的显示横线。
const cost = computed(() => Number.isFinite(props.stats?.today_actual_cost) ? money(props.stats!.today_actual_cost) : '—')
const records = (date: string) => ({ path: '/usage', query: { view: 'records', start_date: date, end_date: date } })
const connection = (key: number) => ({ path: '/connect', query: { key } })
const readings = computed(() => [
  { key: 'cost', label: copy.value.cost, value: cost.value, to: hasAnalysis.value ? '/usage?view=analysis&range=today' : undefined },
  { key: 'requests', label: copy.value.requests, value: reading(props.stats?.today_requests), title: props.stats?.today_requests?.toLocaleString(locale.value), to: hasRecords.value ? records(props.endDate) : undefined },
  { key: 'tokens', label: copy.value.tokens, value: reading(props.stats?.today_tokens), title: props.stats?.today_tokens?.toLocaleString(locale.value), to: hasAnalysis.value ? '/usage?view=analysis&range=today&metric=total_tokens' : undefined },
])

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
const nextKey = computed(() => props.states.keys === 'ready' && props.keys.find(key => key.canConnect && !keyAccessIssue(key, props.now)))
const starting = computed(() => props.quiet && !props.hasErrors && (firstKey.value || !!nextKey.value))
const quotaRows = computed(() => props.keys.map(key => {
  const issue = keyAccessIssue(key, props.now)
  const quota = issue ? null : tightestQuota(key, props.now)
  const finite = quota && typeof quota !== 'string' ? quota : null
  const percent = finite?.percent ?? null
  const low = percent !== null && usageTone(100 - percent, 100) === 'orange'
  const window = issue ?? (low && finite?.window)
  const reset = window === '5h' || window === '1d' || window === '7d' ? key[`reset_${window}_at`] : null
  const label = issue ? text.value.issues[issue]
    : finite ? [text.value.windows[finite.window], text.value.left(money(finite.left))].filter(Boolean).join(' · ')
    : quota === 'unlimited' ? text.value.noLimit : text.value.unknown
  const priority = issue === 'inactive' ? 3 : issue ? 0 : low ? 1 : 2
  return { key, issue, percent, low, label, priority, reset: reset && Date.parse(reset) > props.now ? reset : null }
}).sort((a, b) => a.priority - b.priority))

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
.board { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(360px, 1fr); grid-template-areas: 'summary summary' 'notice notice' 'recent keys' 'spending spending'; column-gap: 24px; align-items: start; }
.board > * { min-width: 0; margin-bottom: var(--ritel-gap); }
.board > :last-child { margin-bottom: 0; }
@media (min-width: 761px) {
  .is-starting { grid-template-areas: 'start summary' 'start keys' 'notice notice'; grid-template-rows: auto 1fr auto; }
  .is-new { grid-template-areas: 'start summary' 'start tools' 'notice notice'; }
  .is-quiet.has-errors { grid-template-areas: 'recent summary' 'recent keys' 'notice notice'; grid-template-rows: auto 1fr auto; }
  .is-quiet:not(.is-starting):not(.has-errors) { grid-template-areas: 'keys summary' 'notice notice'; }
  .is-quiet.without-wallet:not(.has-errors) { grid-template-areas: 'start start' 'keys keys' 'notice notice'; }
  .is-new.without-wallet:has(> .setup-tools) { grid-template-areas: 'start tools' 'notice notice'; }
  .is-new > *, .is-starting:not(.without-wallet) > .start { margin-bottom: 0; }
  .is-new:has(> .setup-tools) .summary { margin-bottom: var(--ritel-gap); }
  .is-starting .board-alert { margin-top: var(--ritel-gap); }
}
.start { grid-area: start; display: grid; align-self: stretch; align-content: center; gap: 16px; justify-items: start; padding: clamp(20px, 3vw, 36px); border-radius: var(--ritel-radius-card); background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.start h2 { font-size: clamp(1.625rem, 2.4vw, 2.25rem); }
.start .created { display: flex; align-items: center; gap: 6px; max-width: 100%; overflow-wrap: anywhere; }
.summary { grid-area: summary; display: grid; grid-template-columns: minmax(290px, 2fr) minmax(0, 3fr); align-items: center; overflow: clip; border-radius: var(--ritel-radius-card); background: var(--ritel-surface-1); }
.summary:has(> :only-child), .is-starting .summary { grid-template-columns: minmax(0, 1fr); }
.wallet { position: relative; isolation: isolate; display: grid; gap: 18px; padding: 24px 30px; overflow: clip; border-radius: var(--ritel-radius-card); background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.wallet-art { position: absolute; z-index: -1; width: 170px; aspect-ratio: 1; right: -22px; top: -14px; transform: rotate(14deg); pointer-events: none; }
.wallet-art i { position: absolute; inset: 0; clip-path: var(--ritel-shape-cookie12); background: var(--ritel-primary-mid); }
.wallet-art i:nth-child(2) { inset: 19%; background: var(--ritel-primary-container); clip-path: var(--ritel-shape-clover); }
.wallet-art i:nth-child(3) { inset: 41%; background: var(--ritel-dot); clip-path: var(--ritel-shape-circle); }
.wallet-link { display: grid; justify-self: start; min-width: 0; gap: 2px; }
.wallet-link span { display: flex; align-items: center; gap: 4px; font-weight: 600; }
.wallet-link:hover span { text-decoration: underline; }
.wallet-amount { font-size: clamp(2.2rem, 3.5vw, 3.5rem); line-height: 1.15; letter-spacing: -.03em; overflow-wrap: anywhere; }
.wallet-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.wallet-second { background: var(--ritel-primary-mid); color: var(--ritel-on-primary-container); }
.readings { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 14px; }
.readings > * { min-width: 0; display: grid; padding: 16px 6px; place-content: center; gap: 6px; border-radius: var(--ritel-radius-tile); }
.readings a:hover { background: var(--ritel-surface-2); }
.readings span { font-weight: 500; color: var(--ritel-text-muted); }
.metric-value { font-size: clamp(1.6rem, 2.55vw, 2.65rem); line-height: 1.25; overflow-wrap: anywhere; }
.board-alert { grid-area: notice; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 10px 12px 10px 24px; border-radius: var(--ritel-radius-menu); background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
.board-error { display: flex; min-height: 140px; flex-direction: column; align-items: center; justify-content: center; gap: 14px; }
.quotas { grid-area: keys; }
.recent-slot { grid-area: recent; }
.quotas header, .spending header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.quotas header { margin-bottom: 10px; }
.quota-row { display: flex; align-items: center; gap: 12px; min-height: 68px; margin-inline: -10px; padding: 10px; border-radius: var(--ritel-radius-tile); }
a.quota-row:hover { background: var(--ritel-surface-2); }
.key-info { display: grid; grid-template-columns: minmax(0, 1fr); flex: 1; min-width: 0; gap: 6px; overflow-wrap: anywhere; }
.key-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
.key-line strong { font-weight: 600; }
.key-line .badge { white-space: normal; padding-inline: 9px; }
.key-line small { margin-left: auto; }
.key-line small, .key-info time { color: var(--ritel-text-muted); font-size: .875rem; font-variant-numeric: tabular-nums; }
.connect-action { margin-top: 16px; width: 100%; }
.spending { grid-area: spending; display: grid; grid-template-columns: minmax(220px, 1fr) minmax(0, 2.4fr); gap: 12px 32px; align-items: center; }
.spending header { flex-direction: column; align-items: flex-start; min-width: 0; }
.spending .day-reading { display: flex; align-items: baseline; gap: 4px 12px; flex-wrap: wrap; }
.spending .day-reading strong { font-size: 2rem; line-height: 1.2; overflow-wrap: anywhere; }
.spending .day-reading span { color: var(--ritel-text-muted); }
.day-reading a { margin-left: -12px; }
.spending-skeleton { display: flex; height: 174px; gap: 10px; }
.spending-skeleton i { flex: 1; border-radius: var(--ritel-radius-pill); }
.activity, .spending > p { grid-column: 1 / -1; }
.activity summary { color: var(--ritel-text-muted); }
.activity-grid { display: grid; grid-template-columns: repeat(15, 1fr); gap: 4px; margin-top: 10px; }
.activity-grid > * { display: grid; justify-items: center; gap: 4px; padding-block: 8px; border-radius: var(--ritel-radius-field); font-size: .875rem; }
.activity-grid i { display: block; width: 32px; height: 32px; transform: scale(var(--size)); background: var(--ritel-blue-mid); clip-path: var(--ritel-shape-circle); }
.activity-grid [data-level='0'] i { opacity: .55; }
.activity-grid [data-level='2'] i { background: var(--ritel-blue); clip-path: var(--ritel-shape-cookie9); }
.activity-grid [data-level='3'] i { background: var(--ritel-dot); clip-path: var(--ritel-shape-clover8); }
.activity-grid a:hover { background: var(--ritel-surface-2); }
@media (max-width: 1140px) {
  .board { grid-template-columns: minmax(0, 1.3fr) minmax(315px, 1fr); column-gap: var(--ritel-gap); }
  .activity-grid { grid-template-columns: repeat(10, minmax(0, 1fr)); }
  .readings span { font-size: .875rem; }
  .wallet-art { width: 130px; }
}
@media (max-width: 760px) {
  .board { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'start' 'tools' 'summary' 'notice' 'recent' 'keys' 'spending'; }
  .summary, .spending { grid-template-columns: minmax(0, 1fr); }
  .wallet { padding: 18px 20px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
  .wallet-amount { font-size: 1.75rem; }
  .wallet-actions .btn { padding-inline: 14px; }
  .wallet-art { display: none; }
  .is-starting .start { gap: 12px; }
  .is-starting .start > .brand-shape { display: none; }
  .is-quiet.has-errors .recent-slot { grid-area: summary; }
  .is-quiet.has-errors .summary { grid-area: recent; }
  .readings { padding: 4px 6px; }
  .readings > * { align-content: end; justify-items: center; padding: 14px 2px; gap: 2px; text-align: center; }
  .readings span { font-size: .8125rem; }
  .metric-value { font-size: clamp(1.125rem, 4.9vw, 1.625rem); }
  .spending header { flex-direction: row; align-items: center; }
  .spending :deep([role="radio"]) { padding-inline: 12px; }
  .spending .day-reading { width: 100%; align-items: center; }
  .day-reading a { margin-left: auto; }
  .spending header strong { font-size: 1.5rem; }
  .activity-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); }
}
@media (max-width: 380px) {
  .wallet, .quotas, .spending { padding-inline: 16px; }
  .wallet-actions .btn { padding-inline: 10px; min-height: 44px; font-size: .9375rem; }
  .spending :deep([role="radio"]) { padding-inline: 8px; }
  .activity-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); }
}
</style>
