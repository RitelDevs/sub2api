<template>
  <div class="key-page">
    <PublicHeader>
      <template v-if="docUrl" #action>
        <a class="btn btn-icon btn-ghost" :href="docUrl" target="_blank" rel="noopener noreferrer" :aria-label="t('home.viewDocs')" :title="t('home.viewDocs')"><Icon name="book" size="md" /></a>
      </template>
    </PublicHeader>
    <main class="key-usage-workspace open-page" :class="{ 'is-empty': !resultData && !isQuerying }">
      <section class="card card-tone-primary key-query">
        <div class="key-title">
          <BrandShape shape="cookie9" :size="56" aria-hidden="true"><Icon name="key" size="lg" /></BrandShape>
          <AppHeading variant="page">{{ t('keyUsage.title') }}</AppHeading>
        </div>
        <form class="key-form" autocomplete="off" @submit.prevent="queryKey()">
          <div class="key-field">
            <input ref="keyField" v-model="apiKey" :type="keyVisible ? 'text' : 'password'" class="input"
              :aria-label="t('keyUsage.enterApiKey')" :placeholder="t('keyUsage.placeholder')" autocomplete="off" autocapitalize="none" spellcheck="false"
              @keydown.enter.prevent="queryKey()" />
            <button v-if="apiKey" type="button" class="btn btn-icon btn-ghost" :aria-label="t('common.clear')" @click="clearKey"><Icon name="x" size="sm" /></button>
            <button type="button" class="btn btn-icon btn-ghost" :aria-label="t(keyVisible ? 'keyUsage.hideKey' : 'keyUsage.showKey')" :aria-pressed="keyVisible" @click="keyVisible = !keyVisible">
              <Icon :name="keyVisible ? 'eyeOff' : 'eye'" size="md" />
            </button>
          </div>
          <button type="submit" :disabled="isQuerying" class="btn btn-primary">
            <Icon name="search" size="md" />{{ t(isQuerying ? 'keyUsage.querying' : 'keyUsage.query') }}
          </button>
        </form>
        <p class="key-privacy"><Icon name="lock" size="sm" />{{ t('keyUsage.privacyNote') }}</p>
        <p v-if="errors.all" class="key-error" role="alert">{{ errors.all }}<button type="button" class="btn btn-secondary" @click="queryKey()">{{ t('common.retry') }}</button></p>
      </section>

      <LoadingRegion v-if="isQuerying && !resultData" class="open-page">
        <div class="skeleton h-40" /><div class="skeleton h-64" />
      </LoadingRegion>
      <span class="sr-only" role="status">{{ resultData && !isQuerying ? t('keyUsage.querySuccess') : '' }}</span>
      <template v-if="resultData">
        <div class="key-summary">
          <section v-if="statusInfo" class="card card-tone-blue key-account">
            <div class="key-section-title">
              <AppHeading variant="section">{{ statusInfo.label }}</AppHeading>
              <span class="badge" :class="statusInfo.isActive ? 'badge-success' : 'badge-warning'">{{ statusInfo.statusText }}</span>
            </div>
            <dl class="key-facts">
              <div v-for="row in detailRows" :key="row.label"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div>
            </dl>
            <div v-for="(ring, index) in ringItems" :key="ring.title" class="key-quota">
              <div><span>{{ ring.title }}</span><strong class="ritel-number-display">{{ ring.amount }}</strong></div>
              <template v-if="!ring.isBalance">
                <QuotaBar role="meter" :label="ring.title" :value="ring.pct" :tone="ring.pct >= 100 ? 'danger' : ring.pct >= 90 ? 'orange' : 'blue'" />
                <p>{{ displayPcts[index] ?? ring.pct }}% {{ t('keyUsage.used') }}<span v-if="ring.resetAt">{{ formatResetTime(ring.resetAt) }}</span></p>
              </template>
            </div>
          </section>
          <section v-if="usageStatCells.length" class="open-section">
            <AppHeading variant="section">{{ t('keyUsage.tokenStats') }}</AppHeading>
            <dl class="key-usage-statistics">
              <div v-for="cell in usageStatCells" :key="cell.label"><dt>{{ cell.label }}</dt><dd>{{ cell.value }}</dd></div>
            </dl>
          </section>
        </div>
        <section class="key-history" :aria-busy="pending === 'models'">
          <header class="key-section-title">
            <AppHeading variant="section">{{ t('keyUsage.modelStats') }}</AppHeading>
            <SegmentedControl :model-value="currentRange" :options="dateRanges" :label="t('keyUsage.dateRange')" :disabled="isQuerying" @update:model-value="setDateRange" />
          </header>
          <form v-if="currentRange === 'custom'" class="key-custom" novalidate @submit.prevent="applyCustomRange">
            <label><span class="input-label">{{ t('dates.startDate') }}</span><input v-model="customStartDate" class="input" type="date" required :max="customEndDate || undefined" /></label>
            <label><span class="input-label">{{ t('dates.endDate') }}</span><input v-model="customEndDate" class="input" type="date" required :min="customStartDate || undefined" /></label>
            <button type="submit" class="btn btn-secondary" :disabled="isQuerying">{{ t('keyUsage.apply') }}</button>
            <p v-if="invalidRange" class="input-error-text" role="alert">{{ t('keyUsage.invalidRange') }}</p>
          </form>
          <p v-if="errors.models" class="key-error" role="alert">{{ errors.models }}<button type="button" class="btn btn-secondary" @click="queryKey('models')">{{ t('common.retry') }}</button></p>
          <LoadingRegion v-else-if="pending === 'models'" class="skeleton h-40" />
          <DataTable v-else-if="modelStats.length" :data="modelStats" :columns="modelColumns" :primary-columns="['model', 'requests', 'total_tokens', 'cost']" row-key="model" column-order-key="public-key-usage-models:v1">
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
        <section class="key-history" :aria-busy="pending === 'daily'">
          <header class="key-section-title">
            <AppHeading variant="section">{{ t('keyUsage.dailyDetail') }}</AppHeading>
            <SegmentedControl :model-value="dailyUsageDays" :options="dailyUsageOptions" :label="t('keyUsage.dailyDetail')" :disabled="isQuerying" @update:model-value="setDailyUsageDays" />
          </header>
          <p v-if="errors.daily" class="key-error" role="alert">{{ errors.daily }}<button type="button" class="btn btn-secondary" @click="queryKey('daily')">{{ t('common.retry') }}</button></p>
          <LoadingRegion v-else-if="pending === 'daily'" class="skeleton h-40" />
          <DataTable v-else-if="dailyUsageRows.length" :data="dailyUsageRows" :columns="dailyColumns" :primary-columns="['date', 'requests', 'input_tokens', 'output_tokens', 'cost']" row-key="date" column-order-key="public-key-usage-daily:v1">
            <template #cell-requests="{ value }">{{ fmtNum(value) }}</template>
            <template #cell-input_tokens="{ value }">{{ fmtNum(value) }}</template>
            <template #cell-output_tokens="{ value }">{{ fmtNum(value) }}</template>
            <template #cell-cache_read_tokens="{ value }">{{ fmtNum(value) }}</template>
            <template #cell-cache_write_tokens="{ value }">{{ fmtNum(value) }}</template>
            <template #cell-cost="{ row }">{{ usd(row.actual_cost ?? row.cost) }}</template>
          </DataTable>
          <EmptyState v-else-if="resultData.daily_usage" :title="t('keyUsage.noDailyUsage')" description="" icon="chart" />
          <p v-else class="key-error" role="alert">{{ t('keyUsage.dailyUnavailable') }}<button type="button" class="btn btn-secondary" :disabled="isQuerying" @click="queryKey('daily')">{{ t('common.retry') }}</button></p>
        </section>
      </template>
    </main>
    <footer class="key-footer">
      <p>© {{ currentYear }} {{ siteName }}. {{ t('home.footer.allRightsReserved') }}</p>
      <a v-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer">{{ t('home.docs') }}</a>
      <a :href="githubUrl" target="_blank" rel="noopener noreferrer">GitHub</a>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { formatTimestamp as displayTimestamp } from '@/utils/consoleDisplay'
import PublicHeader from '@/components/layout/PublicHeader.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import { markFor } from '@/brand/shapes'
import { usageCharge } from '@/components/user/dashboard/overviewRequests'
import { getDatePresetRange } from '@/utils/dateRange'
import type { ModelStat } from '@/types'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { ref, shallowRef, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import Icon from '@/components/icons/Icon.vue'
import { buildGatewayUrl } from '@/api/client'
import { sanitizeUrl } from '@/utils/url'
import { BRAND_NAME } from '@/utils/branding'

const DataTable = shallowRef<typeof import('@/components/common/DataTable.vue')['default']>()

const { t, locale } = useI18n()
const appStore = useAppStore()
const subscriptionFeatureEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription))

// ==================== Site Settings (same as HomeView) ====================

const siteName = BRAND_NAME
const docUrl = computed(() => sanitizeUrl(appStore.cachedPublicSettings?.doc_url || appStore.docUrl || ''))
const githubUrl = 'https://github.com/Wei-Shaw/sub2api'

const currentYear = computed(() => new Date().getFullYear())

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

const apiKey = ref('')
const keyVisible = ref(false)
const keyField = ref<HTMLInputElement>()
type Section = 'all' | 'daily' | 'models'
const pending = ref<Section>()
const isQuerying = computed(() => !!pending.value)
const errors = ref<Partial<Record<Section, string>>>({})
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
  void queryKey('models')
}

function applyCustomRange() {
  const start = customStartDate.value, end = customEndDate.value
  invalidRange.value = !start || !end || start > end
  if (invalidRange.value) return
  appliedRange.value = 'custom'
  appliedDates.value = { start, end }
  void queryKey('models')
}

// The gateway includes both calendar dates. Only model statistics use these bounds.
function modelDates() {
  if (appliedRange.value === 'custom') return appliedDates.value
  return getDatePresetRange(({ today: 'today', '7d': '7days', '30d': '30days' })[appliedRange.value])!
}
function getDateParams() {
  const { start, end } = modelDates()
  return new URLSearchParams({ start_date: start, end_date: end, days: String(dailyUsageDays.value), timezone: getBrowserTimezone() })
}
function setDailyUsageDays(days: 7 | 30 | 90) {
  dailyUsageDays.value = days
  void queryKey('daily')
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
  isBalance?: boolean
  resetAt?: string | null
}

function triggerRingAnimation(items: RingItem[]) {
  if (viewDisposed) return
  cancelRingAnimation()
  const generation = ringGeneration
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || items.every(item => item.isBalance)) {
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
        const targets = items.map(item => item.isBalance ? 0 : item.pct)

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

  const state = data.isValid === false ? 'inactive' : data.status ?? (data.mode === 'quota_limited' ? 'unknown' : 'active')
  const statuses: Record<string, string> = {
    active: t('keys.status.active'), inactive: t('keys.status.inactive'), expired: t('keys.status.expired'),
    quota_exhausted: t('keys.status.quota_exhausted'),
  }
  return {
    label: data.mode === 'quota_limited' ? t('keyUsage.quotaMode') : t('keyUsage.detailInfo'),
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
    if (!data.subscription && data.balance != null) {
      items.push({ title: t('keyUsage.walletBalance'), pct: 0, amount: usd(data.balance), isBalance: true })
    }
  }

  return items
})

const detailRows = computed(() => {
  const data = resultData.value
  const rows: { label: string; value: string }[] = []
  if (!data) return rows
  if (data.mode === 'quota_limited') {
    if (data.quota) rows.push({ label: t('keyUsage.remainingQuota'), value: usd(data.quota.remaining) })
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
    if (!wallet && data.remaining != null) rows.push({ label: t('keyUsage.remainingQuota'), value: usd(data.remaining) })
    if (data.subscription?.expires_at) rows.push({ label: t('keyUsage.subscriptionExpires'), value: formatDate(data.subscription.expires_at) })
  }
  return rows
})

interface StatCell {
  label: string
  value: string
}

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
    { label: t('keyUsage.todayCost'), value: usd(today.actual_cost) },
    { label: t('keyUsage.rpmTpm'), value: `${fmtNum(usage.rpm)} / ${fmtNum(usage.tpm)}` },
    { label: t('keyUsage.totalRequests'), value: fmtNum(total.requests) },
    { label: t('keyUsage.totalInputTokens'), value: fmtNum(total.input_tokens) },
    { label: t('keyUsage.totalOutputTokens'), value: fmtNum(total.output_tokens) },
    { label: t('keyUsage.totalTokensLabel'), value: fmtNum(total.total_tokens) },
    { label: t('keyUsage.totalCacheCreation'), value: fmtNum(total.cache_creation_tokens) },
    { label: t('keyUsage.totalCacheRead'), value: fmtNum(total.cache_read_tokens) },
    { label: t('keyUsage.totalCost'), value: usd(total.actual_cost) },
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

function formatDate(iso: string | null | undefined): string { return displayTimestamp(iso) }

function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

// ==================== API Query ====================

function clearKey() {
  apiKey.value = ''
  keyVisible.value = false
  keyField.value?.focus()
}

watch(apiKey, () => {
  request?.abort()
  cancelRingAnimation()
  pending.value = undefined
  resultData.value = undefined
  errors.value = {}
  currentRange.value = appliedRange.value = 'today'
  dailyUsageDays.value = 30
  invalidRange.value = false
}, { flush: 'sync' })

async function queryKey(section: Section = 'all') {
  if (isQuerying.value) return
  const key = apiKey.value.trim()
  if (!key) {
    appStore.showInfo(t('keyUsage.enterApiKey'))
    keyField.value?.focus()
    return
  }
  keyVisible.value = false
  const controller = new AbortController()
  request = controller
  pending.value = section
  if (section === 'all') errors.value = {}
  else delete errors.value[section]
  try {
    const res = await fetch(`${buildGatewayUrl('/v1/usage')}?${getDateParams()}`, {
      headers: { Authorization: 'Bearer ' + key }, signal: controller.signal, cache: 'no-store',
    })
    if (!res.ok) {
      const body = await res.json().catch(() => null)
      const message = body?.error?.message || body?.message
      throw new Error(typeof message === 'string' && !message.includes(key) ? message : `${t('keyUsage.queryFailed')} (${res.status})`)
    }
    const data: KeyUsage = await res.json()
    if (controller.signal.aborted) return
    if (!data?.mode) throw new Error(t('keyUsage.queryFailedRetry'))
    if (!DataTable.value && (data.daily_usage?.length || data.model_stats?.length)) {
      DataTable.value = (await import('@/components/common/DataTable.vue')).default
    }
    if (controller.signal.aborted) return
    // One history selector must not replace the other table, including on partial responses.
    if (section === 'daily' && resultData.value) resultData.value = { ...resultData.value, daily_usage: data.daily_usage }
    else if (section === 'models' && resultData.value) resultData.value = { ...resultData.value, model_stats: data.model_stats }
    else {
      resultData.value = data
      now.value = new Date()
      triggerRingAnimation(ringItems.value)
    }
  } catch (err) {
    if (controller.signal.aborted) return
    if (section === 'all') resultData.value = undefined
    errors.value[section] = err instanceof Error && !(err instanceof TypeError || err instanceof SyntaxError) ? err.message : t('keyUsage.queryFailedRetry')
  } finally {
    if (request === controller) {
      pending.value = undefined
      request = undefined
    }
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
  resetTimer = setInterval(() => { now.value = new Date() }, 60000)
})

onUnmounted(() => {
  request?.abort()
  viewDisposed = true
  cancelRingAnimation()
  if (resetTimer) clearInterval(resetTimer)
})
</script>

<style scoped>
.key-page { display: flex; min-height: 100dvh; flex-direction: column; }
.key-usage-workspace { width: min(100% - 48px, 1280px); margin: 32px auto; }
.key-usage-workspace.is-empty { max-width: 760px; margin-block: auto; padding-block: 36px; }
.key-query { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding: clamp(24px, 4vw, 44px); }
.key-title, .key-section-title, .key-privacy, .key-error, .key-model, .key-form, .key-custom, .key-footer { display: flex; align-items: center; gap: 12px; }
.key-title { gap: 18px; margin-bottom: 10px; }
.key-title h1 { font-size: clamp(1.75rem, 4vw, 2.75rem); line-height: 1.2; }
.key-field { display: flex; min-width: 0; flex: 1; align-items: center; padding-right: 4px; border-radius: var(--ritel-radius-field); background: var(--ritel-bg); }
.key-field:focus-within { outline: 2px solid var(--ritel-primary); outline-offset: 2px; }
.key-field .input { min-width: 0; flex: 1; padding-right: 4px; background: transparent; color: var(--ritel-fg); }
.key-field .btn { width: 44px; height: 44px; flex: none; }
.key-privacy { gap: 8px; font-size: .875rem; }
.key-privacy svg { flex: none; }
.key-summary { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 7fr); gap: var(--ritel-gap); }
.key-summary > :only-child { grid-column: 1 / -1; }
.key-account { display: grid; min-width: 0; align-content: start; gap: 22px; padding: 26px 28px; }
.key-section-title, .key-error { flex-wrap: wrap; justify-content: space-between; }
.key-error { padding: 14px 18px; border-radius: 22px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); overflow-wrap: anywhere; }
.key-facts, .key-quota { display: grid; gap: 8px; }
.key-facts:empty { display: none; }
.key-facts > div, .key-quota > div, .key-quota p { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 10px; }
.key-quota strong { font-size: 1.25rem; overflow-wrap: anywhere; }
.key-quota p { font-size: .875rem; }
.key-usage-statistics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 22px 14px; margin-top: 24px; }
.key-usage-statistics dt { color: var(--ritel-muted); font-size: .875rem; }
.key-summary dd { font-weight: 650; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.key-history { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; margin-top: 16px; }
.key-history header { padding-inline: 16px; }
.key-custom { align-items: flex-end; flex-wrap: wrap; justify-content: flex-end; padding-inline: 16px; }
.key-model { display: inline-flex; font-weight: 600; overflow-wrap: anywhere; }
.key-footer { flex-wrap: wrap; justify-content: center; gap: 4px 20px; margin-top: auto; padding: 20px; color: var(--ritel-muted); font-size: .875rem; text-align: center; }
.key-footer a { display: inline-flex; min-height: 44px; align-items: center; }
.key-footer a:hover { color: var(--ritel-primary); }
@media (max-width: 1080px) { .key-summary { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 720px) {
  .key-usage-workspace { width: calc(100% - 28px); margin-block: 16px; }
  .key-page :deep(.public-logo img) { max-width: 100%; height: auto; }
  .key-query, .key-account { padding: 24px 20px; }
  .key-title { gap: 12px; }
  .key-form { flex-direction: column; align-items: stretch; }
  .key-field { flex: auto; }
  .key-usage-statistics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .key-history header, .key-custom { padding-inline: 4px; }
  .key-custom label { flex: 1 1 146px; min-width: 0; }
  .key-custom .input { min-width: 0; padding-inline: 10px; }
  .key-custom .btn { width: 100%; }
  .key-history :deep(.button-group > button) { flex: 1 0 auto; padding-inline: 9px; }
  .key-history :deep(.button-group) { width: 100%; }
  .key-footer p { width: 100%; }
}
</style>
