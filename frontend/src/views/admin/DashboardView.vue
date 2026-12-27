<template>
  <AppLayout :appearance="route?.query?.appearance === 'prism' ? 'prism' : undefined">
    <template #actions>
      <RefreshButton :disabled="chartsLoading" @click="loadDashboardStats" />
    </template>
    <div class="open-page admin-overview">
      <div v-if="snapshotError && !loading" role="alert" class="open-section flex flex-wrap items-center justify-between gap-4" data-testid="dashboard-load-error">
        <p>{{ t('admin.dashboard.failedToLoad') }}</p>
        <button type="button" class="btn btn-secondary" :disabled="chartsLoading" data-testid="dashboard-retry" @click="loadDashboardStats">{{ t('common.retry') }}</button>
      </div>
      <div v-if="loading" class="flex justify-center py-12"><LoadingSpinner /></div>
      <template v-else-if="stats">
        <div class="overview-tiles">
          <MetricTile icon="sparkles" shape="clover" tone="primary" :label="t('admin.dashboard.todayRequests')"
            :value="formatNumber(stats.today_requests)" :hint="`${t('common.total')} ${formatNumber(stats.total_requests)}`" />
          <MetricTile icon="users" shape="gem" tone="blue" pill :label="t('admin.dashboard.newUsersToday')"
            :value="`+${formatNumber(stats.today_new_users)}`" :hint="`${t('common.total')} ${formatNumber(stats.total_users)}`" />
          <MetricTile icon="key" :label="t('admin.dashboard.apiKeys')" :value="formatNumber(stats.total_api_keys)"
            :hint="`${t('admin.dashboard.active')} ${formatNumber(stats.active_api_keys)}`" />
          <MetricTile icon="server" shape="burst" :tone="stats.error_accounts ? 'orange' : 'neutral'"
            :label="t('admin.dashboard.accounts')" :value="formatNumber(stats.total_accounts)"
            :hint="`${t('admin.dashboard.ok')} ${formatNumber(stats.normal_accounts)}${stats.error_accounts ? ` · ${t('common.error')} ${formatNumber(stats.error_accounts)}` : ''}`" />
        </div>
        <RealtimeMetrics :revision="realtimeRevision" />
        <div class="admin-overview-secondary">
          <section v-for="period in periods" :key="period.label" class="open-metric">
            <AppHeading as="h2" variant="subsection">{{ period.label }}</AppHeading>
            <strong class="ritel-number-display" :title="formatNumber(period.tokens)">{{ formatTokens(period.tokens) }}</strong>
            <dl>
              <div v-for="field in (['actual', 'accountCost', 'standard'] as const)" :key="field">
                <dt>{{ t(`admin.dashboard.${field}`) }}</dt>
                <dd :title="t(`admin.dashboard.${field}`)">{{ period[field] == null ? '—' : `$${formatCost(period[field])}` }}</dd>
              </div>
            </dl>
          </section>
          <section class="open-metric">
            <AppHeading as="h2" variant="subsection">{{ t('admin.dashboard.performance') }}</AppHeading>
            <strong class="ritel-number-display">{{ formatTokens(stats.rpm) }} <small>RPM</small></strong>
            <dl>
              <div><dt>TPM</dt><dd>{{ formatTokens(stats.tpm) }}</dd></div>
              <div data-testid="account-concurrency" :title="t('admin.dashboard.accountConcurrencyHint')">
                <dt>{{ t('admin.dashboard.accountConcurrency') }}</dt>
                <dd><span>{{ accountConcurrency === null ? '—' : formatNumber(accountConcurrency) }}</span>
                  <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.dashboardAccountConcurrency" :user-id="authStore.user?.id" />
                </dd>
              </div>
              <div><dt>{{ t('admin.dashboard.avgResponse') }}</dt><dd>{{ formatDuration(stats.average_duration_ms) }}</dd></div>
              <div><dt>{{ t('admin.dashboard.activeUsers') }}</dt><dd>{{ formatNumber(stats.active_users) }}</dd></div>
            </dl>
          </section>
        </div>
        <div class="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <DateRangePicker v-model:start-date="startDate" v-model:end-date="endDate" data-field-role="filter"
            :aria-label="t('admin.dashboard.timeRange')" enable-time rolling24-hours :preset="selectedPreset" @change="onDateRangeChange" />
          <SegmentedControl :model-value="granularity" :options="granularityOptions" :label="t('admin.dashboard.granularity')"
            @update:model-value="granularity = $event; loadChartData()" />
        </div>
        <div class="overview-trends">
          <TokenUsageTrend :trend-data="trendData" :loading="chartsLoading" />
          <section class="open-section">
            <header class="mb-4 flex flex-wrap items-center justify-between gap-2">
              <AppHeading variant="subsection" as="h2">{{ t('admin.dashboard.userUsageTrend') }}</AppHeading>
              <SegmentedControl :model-value="userTrendMetric" :options="trendOptions" :label="t('admin.dashboard.userUsageTrend')" @update:model-value="setUserTrendMetric" />
            </header>
            <div class="relative h-72">
              <div v-if="userTrendLoading" class="grid h-full place-items-center"><LoadingSpinner /></div>
              <div v-else-if="userTrendError" class="flex h-full flex-wrap items-center justify-center gap-2" role="alert">
                {{ t('admin.dashboard.failedToLoad') }}
                <button type="button" class="btn btn-secondary" @click="loadUsersTrend">{{ t('common.retry') }}</button>
              </div>
              <Line v-else-if="userTrendChartData" :aria-label="t('admin.dashboard.userUsageTrend')" :data="userTrendChartData" :options="lineOptions" />
              <EmptyState v-else :title="t('admin.dashboard.noDataAvailable')" />
            </div>
          </section>
        </div>
        <ModelDistributionChart
          :model-stats="modelStats"
          :collapsed-rows="6"
          :enable-ranking-view="true"
          :ranking-items="rankingItems"
          :ranking-total-actual-cost="rankingTotalActualCost"
          :ranking-total-requests="rankingTotalRequests"
          :ranking-total-tokens="rankingTotalTokens"
          :loading="chartsLoading"
          :ranking-loading="rankingLoading"
          :ranking-error="rankingError"
          :start-date="startDate"
          :end-date="endDate"
          @ranking-click="goToUserUsage"
        />
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import RealtimeMetrics from '@/features/admin-dashboard/RealtimeMetrics.vue'

import { formatAmount as displayAmount } from '@/utils/consoleDisplay'

import { useMediaQuery } from '@vueuse/core'
import MetricTile from '@/components/brand/MetricTile.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import EmptyState from '@/components/common/EmptyState.vue'

import AppHeading from '@/components/common/AppHeading.vue'
import { getDatePresetRange, getGranularityForRange, getRolling24HourRange as getLast24HoursRangeDates } from '@/utils/dateRange'
import { useChartTheme } from '@/utils/chartTheme'
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter, useRoute } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const chartTheme = useChartTheme()
import { adminAPI } from '@/api/admin'
import type {
  DashboardStats,
  TrendDataPoint,
  ModelStat,
  UserUsageTrendPoint,
  UserSpendingRankingItem
} from '@/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import ModelDistributionChart from '@/components/charts/ModelDistributionChart.vue'
import TokenUsageTrend from '@/components/charts/TokenUsageTrend.vue'
import { useThemeChartColors } from '@/composables/useThemeChartColors'

import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler
} from 'chart.js'
import { Line } from 'vue-chartjs'

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler
)

const appStore = useAppStore()
const authStore = useAuthStore()
const router = useRouter()
const route = useRoute()
const stats = ref<DashboardStats | null>(null)
const accountConcurrency = ref<number | null>(null)
let accountConcurrencyLoadSeq = 0
const loading = ref(false)
const snapshotError = ref(false)
const chartsLoading = ref(false)
const userTrendLoading = ref(false)
const userTrendError = ref(false)
const rankingLoading = ref(false)
const rankingError = ref(false)

// Chart data
const trendData = ref<TrendDataPoint[]>([])
const modelStats = ref<ModelStat[]>([])
const userTrend = ref<UserUsageTrendPoint[]>([])
const userTrendMetric = ref<'tokens' | 'actual_cost'>('tokens')
const rankingItems = ref<UserSpendingRankingItem[]>([])
const rankingTotalActualCost = ref(0)
const rankingTotalRequests = ref(0)
const rankingTotalTokens = ref(0)
let chartLoadSeq = 0
let usersTrendLoadSeq = 0
let rankingLoadSeq = 0
const rankingLimit = 12


// Date range
const granularity = ref<'day' | 'hour'>('hour')
const selectedPreset = ref<string | null>('last24Hours')
const defaultRange = getLast24HoursRangeDates()
const startDate = ref(defaultRange.start)
const endDate = ref(defaultRange.end)


const granularityOptions = computed(() => [
  { value: 'day' as const, label: t('admin.dashboard.day') },
  { value: 'hour' as const, label: t('admin.dashboard.hour') }
])

const trendOptions = computed(() => [
  { value: 'tokens' as const, label: t('admin.dashboard.tokens') },
  { value: 'actual_cost' as const, label: t('admin.dashboard.actualSpending') }
])

const chartColors = useThemeChartColors()

// Line chart options (for user trend chart)
const compactCharts = useMediaQuery('(max-width: 640px)')
const lineOptions = computed(() => ({
  responsive: true,
  animation: false as const,
  maintainAspectRatio: false,
  elements: {
    line: { borderWidth: 2 },
    point: { radius: 1.5, hoverRadius: 4, hitRadius: 8 }
  },
  interaction: {
    intersect: false,
    mode: 'index' as const
  },
  plugins: {
    legend: {
      position: 'top' as const,
      labels: {
        color: chartColors.value.text,
        usePointStyle: true,
        pointStyle: 'circle',
        boxWidth: 7,
        boxHeight: 7,
        padding: 15,
        font: {
          size: 13
        }
      }
    },
    tooltip: {
      ...chartTheme.value.tooltip,
      itemSort: (a: any, b: any) => {
        const aValue = typeof a?.raw === 'number' ? a.raw : Number(a?.parsed?.y ?? 0)
        const bValue = typeof b?.raw === 'number' ? b.raw : Number(b?.parsed?.y ?? 0)
        return bValue - aValue
      },
      callbacks: {
        label: (context: any) => {
          return `${context.dataset.label}: ${formatUserTrendValue(Number(context.raw))}`
        }
      }
    }
  },
  scales: {
    x: {
      border: { color: chartTheme.value.grid },
      grid: {
        color: chartColors.value.grid
      },
      ticks: {
        maxTicksLimit: compactCharts.value ? 4 : 10,
        maxRotation: 0,
        color: chartColors.value.text,
        font: {
          size: 13
        }
      }
    },
    y: {
      border: { color: chartTheme.value.grid },
      grid: {
        color: chartColors.value.grid
      },
      ticks: {
        color: chartColors.value.text,
        font: {
          size: 13
        },
        callback: (value: string | number) => formatUserTrendValue(Number(value))
      }
    }
  }
}))

// User trend chart data
const userTrendChartData = computed(() => {
  if (!userTrend.value?.length) return null

  const getDisplayName = (point: UserUsageTrendPoint): string => {
    const username = point.username?.trim()
    if (username) {
      return username
    }

    const email = point.email?.trim()
    if (email) {
      return email
    }

    return t('admin.redeem.userPrefix', { id: point.user_id })
  }

  // Group by user_id to avoid merging different users with the same display name
  const userGroups = new Map<number, { name: string; data: Map<string, number> }>()
  const allDates = new Set<string>()

  userTrend.value.forEach((point) => {
    allDates.add(point.date)
    const key = point.user_id
    if (!userGroups.has(key)) {
      userGroups.set(key, { name: getDisplayName(point), data: new Map() })
    }
    userGroups.get(key)!.data.set(point.date, userTrendMetric.value === 'tokens' ? point.tokens : point.actual_cost)
  })

  const sortedDates = Array.from(allDates).sort()
  const colors = chartColors.value.series

  const datasets = Array.from(userGroups.values()).map((group, idx) => ({
    label: group.name,
    data: sortedDates.map((date) => group.data.get(date) || 0),
    borderColor: colors[idx % colors.length],
    pointBackgroundColor: colors[idx % colors.length],
    backgroundColor: `${colors[idx % colors.length]}20`,
    fill: false,
    tension: 0.3
  }))

  return {
    labels: sortedDates,
    datasets
  }
})

// Format helpers
const formatUserTrendValue = (value: number): string =>
  userTrendMetric.value === 'tokens' ? formatTokens(value) : `$${formatCost(value)}`

const formatTokens = (value: number | undefined): string => {
  if (value === undefined || value === null) return '0'
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2)}B`
  } else if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`
  } else if (value >= 1_000) {
    return `${(value / 1_000).toFixed(2)}K`
  }
  return value.toLocaleString()
}

const toFiniteNumber = (value: unknown): number => {
  const numberValue = Number(value)
  return Number.isFinite(numberValue) ? numberValue : 0
}

const formatNumber = (value: number | null | undefined): string => {
  return toFiniteNumber(value).toLocaleString()
}

const formatCost = (value: number | null | undefined): string => { return displayAmount(value) }

const formatDuration = (ms: number): string => {
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(2)}s`
  }
  return `${Math.round(ms)}ms`
}

const periods = computed(() => {
  const data = stats.value
  if (!data) return []
  return [
    { label: t('admin.dashboard.todayTokens'), tokens: data.today_tokens, actual: data.today_actual_cost, accountCost: data.today_account_cost, standard: data.today_cost },
    { label: t('admin.dashboard.totalTokens'), tokens: data.total_tokens, actual: data.total_actual_cost, accountCost: data.total_account_cost, standard: data.total_cost }
  ]
})

const goToUserUsage = (item: UserSpendingRankingItem) => {
  void router.push({
    path: '/admin/usage',
    query: {
      user_id: String(item.user_id),
      start_date: startDate.value,
      end_date: endDate.value
    }
  })
}

// Date range change handler
const onDateRangeChange = (range: {
  startDate: string
  endDate: string
  preset: string | null
}) => {
  selectedPreset.value = range.preset
  startDate.value = range.startDate
  endDate.value = range.endDate
  granularity.value = getGranularityForRange(range.startDate, range.endDate)
  loadChartData()
}

// Load data
const loadDashboardSnapshot = async (includeStats: boolean) => {
  const currentSeq = ++chartLoadSeq
  if (includeStats && !stats.value) {
    loading.value = true
  }
  chartsLoading.value = true
  snapshotError.value = false
  try {
    const response = await adminAPI.dashboard.getSnapshotV2({
      start_date: startDate.value,
      end_date: endDate.value,
      granularity: granularity.value,
      include_stats: includeStats,
      include_trend: true,
      include_model_stats: true,
      include_group_stats: false,
      include_users_trend: false
    })
    if (currentSeq !== chartLoadSeq) return
    if (includeStats && response.stats) {
      stats.value = response.stats
    }
    if (includeStats && !response.stats) snapshotError.value = true
    trendData.value = response.trend || []
    modelStats.value = response.models || []
  } catch (error) {
    if (currentSeq !== chartLoadSeq) return
    snapshotError.value = true
    appStore.showError(t('admin.dashboard.failedToLoad'))
    console.error('Error loading dashboard snapshot:', error)
  } finally {
    if (currentSeq === chartLoadSeq) {
      loading.value = false
      chartsLoading.value = false
    }
  }
}

const setUserTrendMetric = (metric: 'tokens' | 'actual_cost') => {
  if (userTrendMetric.value === metric) return
  userTrendMetric.value = metric
  userTrend.value = []
  loadUsersTrend()
}

const loadUsersTrend = async () => {
  const currentSeq = ++usersTrendLoadSeq
  userTrendLoading.value = true
  userTrendError.value = false
  try {
    const response = await adminAPI.dashboard.getUserUsageTrend({
      start_date: startDate.value,
      end_date: endDate.value,
      granularity: granularity.value,
      limit: 12,
      metric: userTrendMetric.value
    })
    if (currentSeq !== usersTrendLoadSeq) return
    userTrend.value = response.trend || []
  } catch (error) {
    if (currentSeq !== usersTrendLoadSeq) return
    userTrendError.value = true
    console.error('Error loading users trend:', error)
    userTrend.value = []
  } finally {
    if (currentSeq === usersTrendLoadSeq) {
      userTrendLoading.value = false
    }
  }
}

const loadUserSpendingRanking = async () => {
  const currentSeq = ++rankingLoadSeq
  rankingLoading.value = true
  rankingError.value = false
  try {
    const response = await adminAPI.dashboard.getUserSpendingRanking({
      start_date: startDate.value,
      end_date: endDate.value,
      limit: rankingLimit
    })
    if (currentSeq !== rankingLoadSeq) return
    rankingItems.value = response.ranking || []
    rankingTotalActualCost.value = response.total_actual_cost || 0
    rankingTotalRequests.value = response.total_requests || 0
    rankingTotalTokens.value = response.total_tokens || 0
  } catch (error) {
    if (currentSeq !== rankingLoadSeq) return
    console.error('Error loading user spending ranking:', error)
    rankingItems.value = []
    rankingTotalActualCost.value = 0
    rankingTotalRequests.value = 0
    rankingTotalTokens.value = 0
    rankingError.value = true
  } finally {
    if (currentSeq === rankingLoadSeq) {
      rankingLoading.value = false
    }
  }
}

const loadAccountConcurrency = async () => {
  const currentSeq = ++accountConcurrencyLoadSeq
  accountConcurrency.value = null
  try {
    const { current_concurrency: count } = await adminAPI.accounts.getConcurrencySummary()
    if (currentSeq !== accountConcurrencyLoadSeq) return
    accountConcurrency.value = Number.isSafeInteger(count) && count >= 0 ? count : null
  } catch {
    if (currentSeq === accountConcurrencyLoadSeq) accountConcurrency.value = null
  }
}

const realtimeRevision = ref(0)
const loadDashboardStats = async () => {
  if (chartsLoading.value) return
  realtimeRevision.value++
  const range = selectedPreset.value === 'last24Hours' ? getLast24HoursRangeDates() : selectedPreset.value ? getDatePresetRange(selectedPreset.value) : null
  if (range) { startDate.value = range.start; endDate.value = range.end }
  await Promise.all([
    loadDashboardSnapshot(true),
    loadAccountConcurrency(),
    loadUsersTrend(),
    loadUserSpendingRanking()
  ])
}

const loadChartData = async () => {
  await Promise.all([
    loadDashboardSnapshot(false),
    loadUsersTrend(),
    loadUserSpendingRanking()
  ])
}

onMounted(() => {
  loadDashboardStats()
})
</script>

<style scoped>
.overview-tiles, .admin-overview-secondary, .overview-trends { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ritel-gap); }
.open-metric { border-radius: var(--ritel-radius-card); }
.open-metric strong { display: block; margin: 6px 0 12px; font-size: 2rem; overflow-wrap: anywhere; }
.open-metric small { font: 500 .875rem var(--ritel-font-body); }
dl { display: grid; gap: 4px; font-size: .9375rem; }
dl > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; }
dt { color: var(--ritel-muted); }
dd { font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
@media (min-width: 600px) { .overview-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 768px) { .admin-overview-secondary { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 1120px) { .overview-tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
@media (min-width: 1280px) { .overview-trends { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
