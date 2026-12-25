<template>
  <div class="key-page">
    <PublicHeader>
      <template v-if="docUrl" #action>
        <a class="btn btn-icon btn-ghost" :href="docUrl" target="_blank" rel="noopener noreferrer" :aria-label="t('home.viewDocs')" :title="t('home.viewDocs')"><Icon name="book" size="md" /></a>
      </template>
    </PublicHeader>
    <main ref="workspace" class="key-usage-workspace open-page" :class="{ 'is-empty': !resultData }">
      <header v-if="resultData" class="key-section-title">
        <AppHeading variant="page">{{ words.title }}</AppHeading>
        <button type="button" class="btn btn-secondary" @click="resetPage">{{ words.change }}</button>
      </header>
      <section v-else class="card card-tone-primary key-query">
        <div class="key-title">
          <BrandShape shape="cookie9" :size="48" aria-hidden="true"><Icon name="key" size="lg" /></BrandShape>
          <AppHeading variant="page">{{ words.title }}</AppHeading>
        </div>
        <form class="key-form" autocomplete="off" @submit.prevent="queryKey">
          <div class="key-field">
            <input ref="keyField" type="password" class="input" :aria-label="t('keyUsage.enterApiKey')"
              :placeholder="t('keyUsage.placeholder')" autocomplete="off" autocapitalize="none" spellcheck="false"
              @keydown.enter.prevent="queryKey" @input="onInput" />
            <button v-if="hasInput" type="button" class="btn btn-icon btn-ghost" :aria-label="t('common.clear')" @click="clearKey"><Icon name="x" size="sm" /></button>
          </div>
          <button type="submit" :disabled="isQuerying" class="btn btn-primary">
            <Icon name="search" size="md" />{{ t(isQuerying ? 'keyUsage.querying' : 'keyUsage.query') }}
          </button>
        </form>
        <div class="key-options">
          <p class="key-privacy"><Icon name="lock" size="sm" />{{ t('keyUsage.privacyNote') }}</p>
          <label>{{ words.day }}<input class="input" type="date" v-model="day" :max="today" :disabled="isQuerying" /></label>
        </div>
        <p v-if="prompt" role="status">{{ prompt }}</p>
        <p v-if="failure" class="key-error" role="alert">{{ failure }}<button type="button" class="btn btn-secondary" @click="queryKey">{{ t('common.retry') }}</button></p>
      </section>
      <span class="sr-only" role="status">{{ resultData ? t('keyUsage.querySuccess') : '' }}</span>
      <template v-if="resultData">
        <section class="key-summary card card-tone-primary">
          <div class="key-overview">
            <div class="balance">
              <div class="flex flex-wrap items-center gap-3">{{ balance.label }}
                <StatusBadge v-if="statusInfo" :status="statusInfo.state" :label="statusInfo.statusText" :tone="statusInfo.isActive ? 'success' : 'warning'" />
              </div>
              <strong class="ritel-number-display">{{ balance.value }}</strong>
            </div>
            <dl v-if="resultData.usage" class="key-costs">
              <div v-for="cell in costs" :key="cell.label"><dt>{{ cell.label }}</dt><dd>{{ cell.value }}</dd></div>
            </dl>
            <p v-else>{{ t('usage.statsUnavailable') }}</p>
          </div>
          <dl v-if="detailRows.length" class="key-facts" :class="{ 'sr-only': resultData.balance != null && !resultData.subscription }">
            <div v-for="row in detailRows" :key="row.label"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div>
          </dl>
          <div v-if="ringItems.length" class="key-limits">
            <div v-for="(ring, index) in ringItems" :key="ring.title" class="key-quota">
              <div><span>{{ ring.title }}</span><strong>{{ ring.amount }}</strong></div>
              <QuotaBar role="meter" :label="ring.title" :value="ring.pct" :tone="ring.pct >= 100 ? 'danger' : ring.pct >= 90 ? 'orange' : 'primary'" />
              <p>{{ displayPcts[index] ?? ring.pct }}% {{ t('keyUsage.used') }}<span v-if="ring.resetAt">{{ formatResetTime(ring.resetAt) }}</span></p>
            </div>
          </div>
        </section>
        <KeyCharges :day="day" :charges="charges" :error="chargesError" @retry="requestRange(t('usage.costDetails'))" />
        <details v-if="usageStatCells.length" class="key-advanced">
          <summary>{{ t('keyUsage.tokenStats') }}</summary>
          <dl class="key-usage-statistics">
            <div v-for="cell in usageStatCells" :key="cell.label"><dt>{{ cell.label }}</dt><dd>{{ cell.value }}</dd></div>
          </dl>
        </details>
        <details class="key-advanced" :open="reopen === 'models'">
          <summary>{{ t('keyUsage.modelStats') }}</summary>
          <section class="key-history">
            <header class="key-section-title">
              <SegmentedControl :model-value="currentRange" :options="dateRanges" :label="t('keyUsage.dateRange')" :disabled="isQuerying" @update:model-value="setDateRange" />
            </header>
            <form v-if="currentRange === 'custom'" class="key-custom" novalidate @submit.prevent="applyCustomRange">
              <label><span class="input-label">{{ t('dates.startDate') }}</span><input v-model="customStartDate" class="input" type="date" required :max="customEndDate || undefined" /></label>
              <label><span class="input-label">{{ t('dates.endDate') }}</span><input v-model="customEndDate" class="input" type="date" required :min="customStartDate || undefined" /></label>
              <button type="submit" class="btn btn-secondary" :disabled="isQuerying">{{ t('keyUsage.apply') }}</button>
              <p v-if="invalidRange" class="input-error-text" role="alert">{{ t('keyUsage.invalidRange') }}</p>
            </form>
            <DataTable v-if="modelStats.length" :data="modelStats" :columns="modelColumns" :primary-columns="['model', 'requests', 'total_tokens', 'cost']" row-key="model" column-order-key="public-key-usage-models:v1">
              <template #cell-model="{ value }"><span v-if="value" class="key-model"><BrandShape v-bind="markFor(value)" :size="36" aria-hidden="true"><ModelIcon :model="value" /></BrandShape>{{ value }}</span><span v-else>—</span></template>
              <template #cell-requests="{ value }">{{ fmtNum(value) }}</template>
              <template #cell-input_tokens="{ value }">{{ fmtNum(value) }}</template>
              <template #cell-output_tokens="{ value }">{{ fmtNum(value) }}</template>
              <template #cell-cache_creation_tokens="{ value }">{{ fmtNum(value) }}</template>
              <template #cell-cache_read_tokens="{ value }">{{ fmtNum(value) }}</template>
              <template #cell-total_tokens="{ value }">{{ fmtNum(value) }}</template>
              <template #cell-cost="{ row }">{{ usd(row.actual_cost ?? row.cost) }}</template>
            </DataTable>
            <EmptyState v-else :title="t('keyUsage.noModelUsage')" description="" icon="chart" />
          </section>
        </details>
        <details class="key-advanced" :open="reopen === 'daily'">
          <summary>{{ t('keyUsage.dailyDetail') }}</summary>
          <section class="key-history">
            <header class="key-section-title">
              <SegmentedControl :model-value="dailyUsageDays" :options="dailyUsageOptions" :label="t('keyUsage.dailyDetail')" :disabled="isQuerying" @update:model-value="setDailyUsageDays" />
            </header>
            <DataTable v-if="dailyUsageRows.length" :data="dailyUsageRows" :columns="dailyColumns" :primary-columns="['date', 'requests', 'input_tokens', 'output_tokens', 'cost']" row-key="date" column-order-key="public-key-usage-daily:v1">
              <template #cell-requests="{ value }">{{ fmtNum(value) }}</template>
              <template #cell-input_tokens="{ value }">{{ fmtNum(value) }}</template>
              <template #cell-output_tokens="{ value }">{{ fmtNum(value) }}</template>
              <template #cell-cache_read_tokens="{ value }">{{ fmtNum(value) }}</template>
              <template #cell-cache_write_tokens="{ value }">{{ fmtNum(value) }}</template>
              <template #cell-cost="{ row }">{{ usd(row.actual_cost ?? row.cost) }}</template>
            </DataTable>
            <EmptyState v-else-if="resultData.daily_usage" :title="t('keyUsage.noDailyUsage')" description="" icon="chart" />
            <p v-else class="key-error" role="alert">{{ t('keyUsage.dailyUnavailable') }}<button type="button" class="btn btn-secondary" :disabled="isQuerying" @click="requestRange(t('keyUsage.dailyDetail'), 'daily')">{{ t('common.retry') }}</button></p>
          </section>
        </details>
      </template>
    </main>
  </div>
</template>

<script setup lang="ts">
import { browserTimezone, formatTimestamp as formatDate } from '@/utils/consoleDisplay'
import PublicHeader from '@/components/layout/PublicHeader.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import { markFor } from '@/brand/shapes'
import { usageCharge } from '@/components/user/dashboard/overviewRequests'
import { formatLocalDate, getDatePresetRange } from '@/utils/dateRange'
import type { ModelStat } from '@/types'
import AppHeading from '@/components/common/AppHeading.vue'
import { ref, shallowRef, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import Icon from '@/components/icons/Icon.vue'
import { sanitizeUrl } from '@/utils/url'
import DataTable from '@/components/common/DataTable.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import KeyCharges from '@/components/key-usage/KeyCharges.vue'
import { keyUsageWords } from '@/components/key-usage/words'
import { readUsage, readCharges, QueryFailure, type Charges } from '@/components/key-usage/requests'

const { t, locale } = useI18n()
const appStore = useAppStore()
const subscriptionFeatureEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription))

const words = computed(() => keyUsageWords(locale.value))
const docUrl = computed(() => sanitizeUrl(appStore.cachedPublicSettings?.doc_url || appStore.docUrl || ''))

const dailyColumns = computed(() => [
  { key: 'date', label: t('keyUsage.date') },
  { key: 'requests', label: t('keyUsage.requests') },
  { key: 'input_tokens', label: t('keyUsage.inputTokens') },
  { key: 'output_tokens', label: t('keyUsage.outputTokens') },
  { key: 'cost', label: t('keyUsage.cost') },
  { key: 'cache_read_tokens', label: t('keyUsage.cacheReadTokens') },
  { key: 'cache_write_tokens', label: t('keyUsage.cacheWriteTokens') },
])
const modelColumns = computed(() => [
  { key: 'model', label: t('keyUsage.model') },
  { key: 'requests', label: t('keyUsage.requests') },
  { key: 'total_tokens', label: t('keyUsage.totalTokens') },
  { key: 'cost', label: t('keyUsage.cost') },
  { key: 'input_tokens', label: t('keyUsage.inputTokens') },
  { key: 'output_tokens', label: t('keyUsage.outputTokens') },
  { key: 'cache_creation_tokens', label: t('keyUsage.cacheCreationTokens') },
  { key: 'cache_read_tokens', label: t('keyUsage.cacheReadTokens') },
])

// ==================== Key Query State ====================

const workspace = ref<HTMLElement>()
const hasInput = ref(false)
const keyField = ref<HTMLInputElement>()
const isQuerying = ref(false)
const charges = shallowRef<Charges>()
const chargesError = ref('')
const failure = ref('')
const prompt = ref('')
const reopen = ref<'models' | 'daily'>()
let request: AbortController | undefined
interface KeyTotals {
  requests: number; input_tokens: number; output_tokens: number; total_tokens: number
  cache_creation_tokens: number; cache_read_tokens: number; actual_cost: number
}
interface KeyUsage {
  mode: string; isValid?: boolean; status?: string; planName?: string; balance?: number; remaining?: number
  quota?: { limit: number; used: number; remaining: number }
  rate_limits?: { window: string; limit: number; used: number; reset_at?: string }[]
  expires_at?: string; days_until_expiry?: number
  subscription?: { daily_usage_usd: number; daily_limit_usd?: number; weekly_usage_usd: number; weekly_limit_usd?: number; monthly_usage_usd: number; monthly_limit_usd?: number; expires_at?: string }
  usage?: { today: Partial<KeyTotals>; total: Partial<KeyTotals>; rpm: number; tpm: number; average_duration_ms?: number }
  daily_usage?: DailyUsageRow[]; model_stats?: ModelStat[]
}
const resultData = shallowRef<KeyUsage>()
const now = ref(new Date())
const today = computed(() => formatLocalDate(now.value))
const day = ref(today.value)
let resetTimer: ReturnType<typeof setInterval> | null = null

// ==================== Date Range State ====================

type DateRangeKey = 'today' | '7d' | '30d' | 'custom'
const currentRange = ref<DateRangeKey>('today')
const appliedRange = ref<DateRangeKey>('today')
const appliedDates = ref({ start: '', end: '' })
const customStartDate = ref('')
const customEndDate = ref('')
const invalidRange = ref(false)
const dailyUsageDays = ref<7 | 30 | 90>(30)
const dateRanges = computed(() => [
  { value: 'today' as const, label: t('keyUsage.dateRangeToday') },
  { value: '7d' as const, label: t('keyUsage.dateRange7d') },
  { value: '30d' as const, label: t('keyUsage.dateRange30d') },
  { value: 'custom' as const, label: t('keyUsage.dateRangeCustom') },
])

const dailyUsageOptions = computed(() => [
  { value: 7 as const, label: t('keyUsage.dateRange7d') },
  { value: 30 as const, label: t('keyUsage.dateRange30d') },
  { value: 90 as const, label: t('keyUsage.dateRange90d') },
])

function setDateRange(key: DateRangeKey) {
  currentRange.value = key
  invalidRange.value = false
  if (key === 'custom') {
    const range = modelDates()
    customStartDate.value = range.start
    customEndDate.value = range.end
    return
  }
  appliedRange.value = key
  requestRange(`${t('keyUsage.modelStats')} · ${modelDates().start} – ${modelDates().end}`, 'models')
}

function applyCustomRange() {
  const start = customStartDate.value, end = customEndDate.value
  invalidRange.value = !start || !end || start > end
  if (invalidRange.value) return
  appliedRange.value = 'custom'
  appliedDates.value = { start, end }
  requestRange(`${t('keyUsage.modelStats')} · ${modelDates().start} – ${modelDates().end}`, 'models')
}

// The gateway includes both calendar dates. Only model statistics use these bounds.
function modelDates() {
  if (appliedRange.value === 'custom') return appliedDates.value
  return getDatePresetRange(({ today: 'today', '7d': '7days', '30d': '30days' })[appliedRange.value])!
}
function getDateParams() {
  const { start, end } = modelDates()
  return new URLSearchParams({ start_date: start, end_date: end, days: String(dailyUsageDays.value), timezone: browserTimezone() })
}
function setDailyUsageDays(days: 7 | 30 | 90) {
  dailyUsageDays.value = days
  requestRange(`${t('keyUsage.dailyDetail')} · ${t(`keyUsage.dateRange${days}d`)}`, 'daily')
}

// ==================== Ring Animation ====================


const displayPcts = ref<number[]>([])
let ringFrame: number | undefined
let ringTimer: ReturnType<typeof setTimeout> | undefined
let ringGeneration = 0
let viewDisposed = false

function cancelRingAnimation() {
  ringGeneration++
  if (ringFrame !== undefined) cancelAnimationFrame(ringFrame)
  if (ringTimer !== undefined) clearTimeout(ringTimer)
  ringFrame = undefined
  ringTimer = undefined
}

interface RingItem {
  title: string
  pct: number
  amount: string
  resetAt?: string | null
}

function triggerRingAnimation(items: RingItem[]) {
  if (viewDisposed) return
  cancelRingAnimation()
  const generation = ringGeneration
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !items.length) {
    displayPcts.value = items.map(item => item.pct)
    return
  }
  displayPcts.value = items.map(() => 0)

  nextTick(() => {
    if (generation !== ringGeneration) return
    ringFrame = requestAnimationFrame(() => {
      ringFrame = undefined
      if (generation !== ringGeneration) return
      ringTimer = setTimeout(() => {
        ringTimer = undefined
        if (generation !== ringGeneration) return

        // Animate percentage numbers
        const duration = 1000
        const startTime = performance.now()
        const targets = items.map(item => item.pct)

        function tick() {
          ringFrame = undefined
          if (generation !== ringGeneration) return
          const elapsed = performance.now() - startTime
          const p = Math.min(elapsed / duration, 1)
          const ease = 1 - Math.pow(1 - p, 3)
          displayPcts.value = targets.map(target => Math.round(ease * target))
          if (p < 1) ringFrame = requestAnimationFrame(tick)
        }
        ringFrame = requestAnimationFrame(tick)
      }, 50)
    })
  })
}

// ==================== Computed Data ====================

const statusInfo = computed(() => {
  const data = resultData.value
  if (!data) return null

  const state = data.status === 'expired' || data.status === 'quota_exhausted' ? data.status
    : data.isValid === false ? 'inactive' : data.status ?? (data.mode === 'quota_limited' ? 'unknown' : 'active')
  const statuses: Record<string, string> = {
    active: t('keys.status.active'), inactive: t('keys.status.inactive'), expired: t('keys.status.expired'),
    quota_exhausted: t('keys.status.quota_exhausted'),
  }
  return {
    state,
    statusText: statuses[state] ?? t('common.unknown'), isActive: state === 'active',
  }
})

const ringItems = computed<RingItem[]>(() => {
  const data = resultData.value
  if (!data) return []

  const items: RingItem[] = []

  if (data.mode === 'quota_limited') {
    if (data.quota) {
      const pct = data.quota.limit > 0 ? Math.min(Math.round((data.quota.used / data.quota.limit) * 100), 100) : 0
      items.push({ title: t('keyUsage.totalQuota'), pct, amount: `${usd(data.quota.used)} / ${usd(data.quota.limit)}` })
    }
    if (data.rate_limits) {
      const windowLabels: Record<string, string> = { '5h': t('keyUsage.limit5h'), '1d': t('keyUsage.keyDailyQuota'), '7d': t('keyUsage.limit7d') }
      for (const rl of data.rate_limits) {
        const pct = rl.limit > 0 ? Math.min(Math.round((rl.used / rl.limit) * 100), 100) : 0
        items.push({
          title: windowLabels[rl.window] || rl.window,
          pct,
          amount: `${usd(rl.used)} / ${usd(rl.limit)}`,
          resetAt: rl.reset_at,
        })
      }
    }
  } else {
    if (data.subscription) {
      const sub = data.subscription
      const limits = [
        { label: t('keyUsage.limitDaily'), usage: sub.daily_usage_usd, limit: sub.daily_limit_usd },
        { label: t('keyUsage.limitWeekly'), usage: sub.weekly_usage_usd, limit: sub.weekly_limit_usd },
        { label: t('keyUsage.limitMonthly'), usage: sub.monthly_usage_usd, limit: sub.monthly_limit_usd },
      ]
      for (const l of limits) {
        if (l.limit != null && l.limit > 0) {
          const pct = Math.min(Math.round((l.usage / l.limit) * 100), 100)
          items.push({ title: l.label, pct, amount: `${usd(l.usage)} / ${usd(l.limit)}` })
        }
      }
    }
  }

  return items
})

const balance = computed(() => {
  const data = resultData.value
  if (data?.balance != null && !data.subscription) return { label: t('keyUsage.walletBalance'), value: usd(data.balance) }
  const remaining = data?.quota?.remaining ?? data?.remaining
  if (remaining == null && data?.rate_limits?.length) {
    const tightest = data.rate_limits.reduce((a, b) => a.limit - a.used < b.limit - b.used ? a : b)
    return { label: `${t('keyUsage.remainingQuota')} · ${tightest.window}`, value: usd(Math.max(0, tightest.limit - tightest.used)) }
  }
  return { label: t('keyUsage.remainingQuota'), value: data?.subscription && remaining === -1 ? t('subscriptionProgress.unlimited') : usd(remaining) }
})

const detailRows = computed(() => {
  const data = resultData.value
  const rows: { label: string; value: string }[] = []
  if (!data) return rows
  if (data.mode === 'quota_limited') {
    if (data.expires_at) {
      const days = data.days_until_expiry
      const left = days === 0 ? t('keyUsage.todayExpires') : days != null && days > 0 ? t('keyUsage.daysLeft', { days }) : ''
      rows.push({ label: t('keyUsage.expiresAt'), value: [formatDate(data.expires_at), left].filter(Boolean).join(' ') })
    }
  } else {
    const wallet = data.balance != null && !data.subscription
    rows.push({
      label: t(subscriptionFeatureEnabled.value ? 'keyUsage.subscriptionType' : 'keyUsage.billingType'),
      value: wallet ? t('keyUsage.walletBalance') : data.planName || '—',
    })
    if (data.subscription?.expires_at) rows.push({ label: t('keyUsage.subscriptionExpires'), value: formatDate(data.subscription.expires_at) })
  }
  return rows
})

interface StatCell {
  label: string
  value: string
}

const costs = computed(() => [
  { label: t('keyUsage.todayCost'), value: usd(resultData.value?.usage?.today?.actual_cost) },
  { label: t('keyUsage.totalCost'), value: usd(resultData.value?.usage?.total?.actual_cost) },
])

const usageStatCells = computed<StatCell[]>(() => {
  const usage = resultData.value?.usage
  if (!usage) return []

  const today: Partial<KeyTotals> = usage.today ?? {}
  const total: Partial<KeyTotals> = usage.total ?? {}

  return [
    { label: t('keyUsage.todayRequests'), value: fmtNum(today.requests) },
    { label: t('keyUsage.todayInputTokens'), value: fmtNum(today.input_tokens) },
    { label: t('keyUsage.todayOutputTokens'), value: fmtNum(today.output_tokens) },
    { label: t('keyUsage.todayTokens'), value: fmtNum(today.total_tokens) },
    { label: t('keyUsage.todayCacheCreation'), value: fmtNum(today.cache_creation_tokens) },
    { label: t('keyUsage.todayCacheRead'), value: fmtNum(today.cache_read_tokens) },
    { label: t('keyUsage.rpmTpm'), value: `${fmtNum(usage.rpm)} / ${fmtNum(usage.tpm)}` },
    { label: t('keyUsage.totalRequests'), value: fmtNum(total.requests) },
    { label: t('keyUsage.totalInputTokens'), value: fmtNum(total.input_tokens) },
    { label: t('keyUsage.totalOutputTokens'), value: fmtNum(total.output_tokens) },
    { label: t('keyUsage.totalTokensLabel'), value: fmtNum(total.total_tokens) },
    { label: t('keyUsage.totalCacheCreation'), value: fmtNum(total.cache_creation_tokens) },
    { label: t('keyUsage.totalCacheRead'), value: fmtNum(total.cache_read_tokens) },
    { label: t('keyUsage.avgDuration'), value: usage.average_duration_ms != null ? `${Math.round(usage.average_duration_ms)} ms` : '-' },
  ]
})

const modelStats = computed(() => resultData.value?.model_stats ?? [])

interface DailyUsageRow {
  date: string
  requests: number
  input_tokens: number
  output_tokens: number
  cache_read_tokens: number
  cache_write_tokens: number
  cost: number
  actual_cost?: number
}

const dailyUsageRows = computed<DailyUsageRow[]>(() => {
  const rows = resultData.value?.daily_usage
  return Array.isArray(rows) ? rows : []
})

function usd(value: number | null | undefined): string {
  return usageCharge(value)
}

function fmtNum(val: number | null | undefined): string {
  if (val == null) return '-'
  return val.toLocaleString(locale.value, { maximumFractionDigits: 0 })
}

function clearKey() {
  if (keyField.value) keyField.value.value = ''
  hasInput.value = false
}

function cancelQuery() {
  request?.abort()
  request = undefined
  isQuerying.value = false
  cancelRingAnimation()
  resultData.value = undefined
  charges.value = undefined
  chargesError.value = failure.value = ''
}

function onInput() {
  if (isQuerying.value) cancelQuery()
  hasInput.value = !!keyField.value?.value
  failure.value = ''
}

function resetPage() {
  clearKey()
  cancelQuery()
  prompt.value = ''
  day.value = formatLocalDate(new Date())
  reopen.value = undefined
  currentRange.value = appliedRange.value = 'today'
  dailyUsageDays.value = 30
  invalidRange.value = false
  nextTick(() => keyField.value?.focus())
}

function requestRange(label: string, target?: 'models' | 'daily') {
  reopen.value = target
  cancelQuery()
  prompt.value = `${label} · ${words.value.again}`
  nextTick(() => keyField.value?.focus())
}

function errorText(error: unknown, fallback: string) {
  if (error instanceof QueryFailure) {
    if (error.status === 401 || error.status === 403) return words.value.invalid
    if (error.status === 429) return words.value.limited
    return `${fallback} (${error.status})`
  }
  return fallback
}

async function queryKey() {
  if (isQuerying.value) return
  const key = keyField.value?.value.trim()
  clearKey()
  if (!key) {
    appStore.showInfo(t('keyUsage.enterApiKey'))
    keyField.value?.focus()
    return
  }
  now.value = new Date()
  if (!day.value) day.value = today.value
  if (day.value > today.value) {
    failure.value = `${words.value.day} ≤ ${today.value}`
    return
  }
  cancelQuery()
  const controller = new AbortController()
  request = controller
  isQuerying.value = true
  const { signal } = controller
  const summary = readUsage<KeyUsage>(key, getDateParams(), signal)
  void readCharges(key, day.value, signal).then(data => {
    if (!signal.aborted) charges.value = data
  }).catch(error => {
    if (!signal.aborted) chargesError.value = errorText(error, t('usage.failedToLoad'))
  })
  try {
    const data = await summary
    if (signal.aborted) return
    if (!data?.mode) throw new Error()
    resultData.value = data
    prompt.value = ''
    triggerRingAnimation(ringItems.value)
    if (reopen.value) nextTick(() => {
      if (!signal.aborted) workspace.value?.querySelector('details[open]')?.scrollIntoView?.({ block: 'start' })
    })
  } catch (error) {
    if (signal.aborted) return
    cancelQuery()
    failure.value = errorText(error, t('keyUsage.queryFailedRetry'))
    keyField.value?.focus()
  } finally {
    if (request === controller) isQuerying.value = false
  }
}

// ==================== Lifecycle ====================

function formatResetTime(resetAt: string | null | undefined): string {
  if (!resetAt) return ''
  const diff = new Date(resetAt).getTime() - now.value.getTime()
  if (!Number.isFinite(diff)) return ''
  if (diff < 60000) return t('keyUsage.resetNow')
  const days = Math.floor(diff / 86400000)
  const hours = Math.floor((diff % 86400000) / 3600000)
  const mins = Math.floor((diff % 3600000) / 60000)
  const time = days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${mins}m` : `${mins}m`
  return t('userSubscriptions.resetIn', { time })
}

onMounted(() => {
  if (!appStore.publicSettingsLoaded) {
    appStore.fetchPublicSettings()
  }
  window.addEventListener('pagehide', resetPage)
  resetTimer = setInterval(() => { now.value = new Date() }, 60000)
})

onBeforeUnmount(() => {
  window.removeEventListener('pagehide', resetPage)
  clearKey()
  request?.abort()
  viewDisposed = true
  cancelRingAnimation()
  if (resetTimer) clearInterval(resetTimer)
})
</script>

<style scoped>
.key-page { display: flex; min-height: 100dvh; flex-direction: column; }
.key-usage-workspace { width: min(100% - 48px, 1060px); margin: 24px auto 60px; }
.is-empty { max-width: 700px; margin-block: auto; padding-block: 28px 96px; }
.key-query, .key-summary { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; padding: clamp(24px, 4vw, 36px); }
.key-title, .key-section-title, .key-options, .key-options label, .key-privacy, .key-error, .key-model, .key-form, .key-custom, .key-overview, .key-facts, .key-facts > div { display: flex; align-items: center; gap: 12px; }
.key-title h1 { font-size: clamp(1.75rem, 4vw, 2.5rem); line-height: 1.2; }
.key-section-title h1 { font-size: clamp(1.6rem, 3vw, 2rem); }
.key-field { display: flex; min-width: 0; flex: 1; align-items: center; border-radius: var(--ritel-radius-field); background: var(--ritel-bg); }
.key-field .input { min-width: 0; flex: 1; background: transparent; color: var(--ritel-fg); }
.key-field .btn { flex: none; }
.key-options, .key-privacy { gap: 8px; font-size: .875rem; }
.key-options input { width: auto; min-height: 44px; background: var(--ritel-bg); }
.key-options, .key-section-title, .key-error, .key-overview { flex-wrap: wrap; justify-content: space-between; }
.key-error { padding: 12px 16px; border-radius: var(--ritel-radius-tile); background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); overflow-wrap: anywhere; }
.key-summary { overflow-wrap: anywhere; font-variant-numeric: tabular-nums; gap: 12px; padding-block: 24px; }
.balance strong { display: block; font-size: clamp(2rem, 4vw, 3.25rem); line-height: 1.2; }
.key-costs, .key-limits, .key-usage-statistics { display: grid; gap: 16px 28px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.key-costs { width: min(100%, 440px); }
.key-costs dd { font-size: 1.5rem; font-weight: 650; }
.key-facts, .key-facts > div { flex-wrap: wrap; gap: 4px 12px; font-size: .875rem; }
.key-facts dd { font-weight: 600; }
.key-limits { grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); margin-top: 8px; }
.key-quota { display: grid; gap: 6px; align-content: end; font-size: .875rem; }
.key-quota > div, .key-quota p { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 10px; }
.key-records { margin-block: 10px; }
.key-advanced { padding: 6px 18px; border-radius: var(--ritel-radius-menu); background: var(--ritel-surface); }
.key-advanced summary { font-weight: 650; }
.key-usage-statistics { grid-template-columns: repeat(4, minmax(0, 1fr)); padding-block: 16px; overflow-wrap: anywhere; }
.key-usage-statistics dt { color: var(--ritel-muted); font-size: .875rem; }
.key-history { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; padding-block: 12px; }
.key-custom { align-items: flex-end; flex-wrap: wrap; }
.key-model { display: inline-flex; font-weight: 600; overflow-wrap: anywhere; }
@media (max-width: 720px) {
  .key-usage-workspace { width: calc(100% - 28px); }
  .key-query, .key-summary { padding: 22px 20px; }
  .key-options label { order: -1; width: 100%; justify-content: space-between; }
  .key-form { flex-direction: column; align-items: stretch; }
  .key-field { flex: auto; }
  .key-costs dd { font-size: 1.125rem; }
  .key-limits { gap: 10px; }
  .key-usage-statistics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .key-custom label { flex: 1 1 146px; min-width: 0; }
  .key-custom .input { min-width: 0; padding-inline: 10px; }
  .key-custom .btn, .key-history :deep(.button-group) { width: 100%; }
  .key-history :deep(.button-group > button) { flex: 1 0 auto; padding-inline: 9px; }
}
</style>
