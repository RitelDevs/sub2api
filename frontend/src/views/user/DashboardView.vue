<template>
  <AppLayout :show-page-title="false" appearance="prism">
    <PrismOverview :name="authStore.user?.username" :locale="locale" :days="days" :end-date="endDate" :now="now"
      :trend="displayTrend" :stats="stats" :balance="balance" :keys="quotaKeys" :simple="hideWallet" :states="prismStates"
      :refreshing="refreshing" :stale-summary="staleSummary"
      :wallet-href="!hideWallet && paymentEnabled ? '/purchase' : undefined"
      :spending-days="spendingDays" @spending-range="changeSpendingRange"
      @range="changeRange" @refresh="refreshAll(undefined, true)" @retry-summary="retrySummary" @retry-trend="retryTrend" @retry-keys="loadKeys">
      <template #connection>
        <UserDashboardQuickActions v-if="authStore.user" prism :recent-keys="connectableKeys" :groups="groups" :now="now"
          :loading="states.keys.loading" :error="states.keys.error" :groups-loading="states.groups.loading"
          :groups-error="states.groups.error" @retry="loadKeys" @retry-groups="loadGroups" @created="onKeyCreated" />
      </template>
      <template #recent>
        <UserDashboardRecentUsage prism :data="recentUsage" :errors="recentErrors" :loading="recentLoading" :error="recentError" @retry="retryRecent" />
      </template>
      <template #supplement>
        <details v-if="yesterdayRanks.length" id="dashboard-yesterday-rank" class="space-y-2">
          <summary class="cursor-pointer">{{ t('usageDiscount.viewYesterday') }}</summary>
          <PrivateUsageRankStrip v-for="rank in yesterdayRanks" :key="`${rank.group_id}:${rank.day}`" :snapshot="rank" />
        </details>
        <div v-if="showReferral" class="dashboard-prism-links">
          <router-link to="/affiliate"><span>{{ referralTitle }}</span><Icon name="arrowRight" size="xs" aria-hidden="true" /></router-link>
        </div>
      </template>
    </PrismOverview>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue'
import { useConsoleResume, type ConsoleResume } from '@/composables/useConsoleResume'
import { centralChecking } from '@/utils/centralAccount'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { browserTimezone } from '@/utils/consoleDisplay'
import { formatLocalDate } from '@/utils/dateRange'
import { dailySummary, overviewDates, validDailyActivity, type OverviewKey, type OverviewRange, type OverviewStates, type OverviewStats, type OverviewTrend, type SpendingRange } from '@/design/console/prism/workspace/overview'
import { useAuthStore } from '@/stores/auth'
import { readProfileBalance } from '@/composables/useProfileBalance'
import { useAppStore } from '@/stores/app'
import { usageAPI, type PrivateUsageRank } from '@/api/usage'
import { yesterdaySiteRankKey } from '@/navigation/consoleNavigation'
import PrivateUsageRankStrip from '@/components/user/dashboard/PrivateUsageRankStrip.vue'
import { keysAPI } from '@/api/keys'
import AppLayout from '@/components/layout/AppLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import UserDashboardQuickActions from '@/components/user/dashboard/UserDashboardQuickActions.vue'
import { useOverviewCopy } from '@/components/user/dashboard/overviewCopy'
import UserDashboardRecentUsage from '@/components/user/dashboard/UserDashboardRecentUsage.vue'
import { userGroupsAPI } from '@/api/groups'
import PrismOverview from '@/design/console/prism/workspace/PrismOverview.vue'
import type { ApiKey, Group, UsageLog, UserErrorRequest } from '@/types'

const authStore = useAuthStore()
const appStore = useAppStore()
const route = useRoute()
const dashboardRecord = route.matched.at(-1)
const { t, locale } = useI18n()
const days = ref<OverviewRange>(7)
const spendingDays = ref<SpendingRange>(7)
const trendWindow = (value: OverviewRange | SpendingRange): OverviewRange => value === 14 ? 30 : value
const rangeToFetch = computed(() => days.value < spendingDays.value ? trendWindow(spendingDays.value) : days.value)
let requestedDays: OverviewRange = 7
const loadedDays = ref(0)
const now = ref(Date.now())
let trendTimezone = browserTimezone()
const endDate = ref(formatLocalDate(new Date()))
const trend = ref<OverviewTrend[] | null>(null)
const paymentEnabled = computed(() => appStore.cachedPublicSettings?.payment_enabled !== false)
const hideWallet = computed(() => authStore.isSimpleMode || authStore.isObserver || appStore.backendModeEnabled)
const copy = useOverviewCopy()
const showReferral = computed(() => {
  const settings = appStore.cachedPublicSettings
  return !authStore.isSimpleMode && (settings?.affiliate_enabled || settings?.agent_reseller_enabled)
})
const referralPolicy = computed(() => {
  const settings = appStore.cachedPublicSettings
  const amount = (value?: number) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
  return { signup: amount(settings?.affiliate_signup_bonus), recharge: amount(settings?.affiliate_first_recharge_bonus), minimum: amount(settings?.affiliate_first_recharge_min_amount) }
})
const referralMoney = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(value)
const referralTitle = computed(() => referralPolicy.value.signup > 0 && referralPolicy.value.signup === referralPolicy.value.recharge
  ? copy.value.inviteBoth.replace('{bonus}', referralMoney(referralPolicy.value.signup)) : copy.value.invite)
const stats = ref<OverviewStats | null>(null)
const yesterday = computed(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(now.value - 86_400_000))
const currentRank = (entry: PrivateUsageRank) => Number.isSafeInteger(entry.rank) && entry.rank > 0 && entry.day === yesterday.value
const yesterdayRanks = computed(() => stats.value?.usage_discount_ranks?.filter(currentRank) ?? [])
provide(yesterdaySiteRankKey, computed(() => {
  const entry = stats.value?.yesterday_site_rank
  return entry && currentRank(entry) ? entry.rank : undefined
}))
const balance = computed(() => {
  const value = authStore.user?.balance
  return typeof value === 'number' && Number.isFinite(value) ? value : null
})
const recentKeys = ref<ApiKey[]>([])
const connectableKeys = computed(() => recentKeys.value.filter(key => key.key))
const quotaKeys = computed<OverviewKey[]>(() => recentKeys.value.map(key => ({
  id: key.id, name: key.name, status: key.status, expires_at: key.expires_at,
  quota: key.quota, quota_used: key.quota_used,
  rate_limit_5h: key.rate_limit_5h, usage_5h: key.usage_5h, reset_5h_at: key.reset_5h_at,
  rate_limit_1d: key.rate_limit_1d, usage_1d: key.usage_1d, reset_1d_at: key.reset_1d_at,
  rate_limit_7d: key.rate_limit_7d, usage_7d: key.usage_7d, reset_7d_at: key.reset_7d_at,
})))
const groups = ref<Group[]>([])
const recentUsage = ref<UsageLog[]>([])
const recentErrors = ref<UserErrorRequest[]>([])
const canViewErrors = computed(() => appStore.cachedPublicSettings?.allow_user_view_error_requests === true)
const sectionNames = ['stats', 'balance', 'keys', 'groups', 'recent', 'errors', 'trend'] as const
type Section = typeof sectionNames[number]
const states = reactive(Object.fromEntries(sectionNames.map(name => [name, { loading: true, error: false, generation: 0 }])) as Record<Section, { loading: boolean; error: boolean; generation: number }>)
const recentLoading = computed(() => states.recent.loading || states.errors.loading)
const recentError = computed(() => states.recent.error || states.errors.error)
const hasSummary = (data: OverviewStats | null) => Number.isFinite(data?.today_actual_cost) &&
  Number.isFinite(data?.today_tokens) && Number.isFinite(data?.today_requests)
const completeSummary = computed(() => hasSummary(stats.value))
const summaryError = computed(() => states.stats.error || (!states.stats.loading && !completeSummary.value))
const staleTrend = computed(() => states.trend.error && loadedDays.value >= requestedDays)
const staleSummary = computed(() => staleTrend.value || (states.stats.error && !!stats.value) ||
  (states.balance.error && balance.value !== null && !hideWallet.value))
// The independent today read may finish before a slower series, or fill a
// missing day. Use the accepted reading consistently in both charts.
const displayTrend = computed(() => {
  const rows = trend.value
  const current = stats.value
  if (!rows || !current || !completeSummary.value) return rows
  const date = endDate.value
  const point = rows.find(row => row.date === date)
  if (point) {
    if (point.requests === current.today_requests && point.total_tokens === current.today_tokens && point.actual_cost === current.today_actual_cost) return rows
    // Explicitly incomplete buckets keep their per-chart error and retry state.
    if (!dailySummary(point)) return rows
  }
  return [...rows.filter(row => row.date !== date), {
    date, requests: current.today_requests, total_tokens: current.today_tokens, actual_cost: current.today_actual_cost,
  }]
})
const prismStates = computed<OverviewStates>(() => {
  const phase = (section: Section) => states[section].error ? 'error' : states[section].loading ? 'loading' : 'ready'
  // A shorter successful series can restore spending while activity still needs a retry.
  const coverage = (days: number) => loadedDays.value >= days ? 'ready' : states.trend.loading ? 'loading' : 'error'
  return {
    trend: coverage(spendingDays.value), activity: coverage(days.value),
    keys: phase('keys'), balance: phase('balance'), stats: summaryError.value ? 'error' : phase('stats'),
  }
})
let alive = true
let ownerGeneration = 0
const requests = new Map<Section, AbortController>()
function cancelRequests() {
  for (const request of requests.values()) request.abort()
  requests.clear()
}

async function load<T>(section: Section, fetch: (signal: AbortSignal) => Promise<T>, accept?: (data: T) => void) {
  const state = states[section]
  requests.get(section)?.abort()
  const controller = new AbortController()
  requests.set(section, controller)
  const generation = ++state.generation
  const owner = ownerGeneration
  state.loading = true
  state.error = false
  const current = () => alive && !controller.signal.aborted && owner === ownerGeneration && generation === state.generation
  try {
    const data = await fetch(controller.signal)
    if (current()) accept?.(data)
  } catch {
    if (current()) state.error = true
  } finally {
    if (requests.get(section) === controller) requests.delete(section)
    if (current()) state.loading = false
  }
}
let summaryFallback: ReturnType<typeof setTimeout> | undefined
let fallbackGeneration = 0
function cancelSummaryFallback() {
  clearTimeout(summaryFallback)
  summaryFallback = undefined
}
function loadStats(force = false) {
  cancelSummaryFallback()
  const timezone = browserTimezone()
  const today = formatLocalDate(new Date())
  return load('stats', signal => usageAPI.getDashboardTodayStats({ timezone, ...(force ? { nocache: 1 } : {}) }, { signal }), data => {
    if (today !== formatLocalDate(new Date()) || timezone !== browserTimezone()) throw new Error('Day changed')
    if (completeSummary.value && !hasSummary(data)) throw new Error('Incomplete daily summary')
    endDate.value = today
    stats.value = data
  })
}
const loadBalance = (initialProfile?: typeof route.meta.initialProfile) =>
  load('balance', () => readProfileBalance(authStore, initialProfile))
function retrySummary() {
  const trendError = !states.trend.loading && (states.trend.error || loadedDays.value < rangeToFetch.value)
  if (trendError && summaryError.value) refreshReadings(true)
  else if (trendError) void loadTrend(rangeToFetch.value, true)
  else if (summaryError.value) void loadStats(true)
  if (!hideWallet.value && states.balance.error && !centralChecking.value) void loadBalance()
}
const loadKeys = () => load('keys', signal => keysAPI.list(1, 3, { sort_by: 'created_at', sort_order: 'desc' }, { signal }), data => {
  recentKeys.value = data.items.slice(0, 3)
  if (!connectableKeys.value.length) void loadGroups()
})
const loadGroups = () => load('groups', userGroupsAPI.getAvailable, data => { groups.value = data })
function loadTrend(range = rangeToFetch.value, force = false) {
  const current = new Date()
  const today = formatLocalDate(current)
  const endExclusive = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1).getTime()
  const timezone = browserTimezone()
  if (endDate.value !== today || trendTimezone !== timezone) {
    trend.value = null
    loadedDays.value = 0
    stats.value = null
    if (!states.stats.loading) void loadStats(force)
  }
  trendTimezone = timezone
  endDate.value = today
  requestedDays = range
  const dates = overviewDates(endDate.value, requestedDays)
  const owner = ownerGeneration
  const summaryGeneration = states.stats.generation
  return load('trend', async signal => {
    const result = await usageAPI.getDashboardTrend({
      start_date: dates[0], end_date: today, granularity: 'day', timezone,
      ...(force ? { nocache: 1 } : {}),
    }, { signal })
    if (today !== formatLocalDate(new Date()) || timezone !== browserTimezone() ||
        (result.start_date != null && result.start_date !== dates[0]) ||
        (result.start_time != null && Date.parse(result.start_time) !== new Date(`${dates[0]}T00:00:00`).getTime()) ||
        (result.end_time != null && Date.parse(result.end_time) !== endExclusive) ||
        (result.end_date != null && result.end_date !== today) || (result.granularity != null && result.granularity !== 'day') ||
        !validDailyActivity(result.trend, dates)) {
      throw new Error('Invalid daily usage series')
    }
    return result.trend
  }, points => {
    trend.value = points
    loadedDays.value = requestedDays
    // A newer independent read takes priority over the older trend request.
    const newerSummary = summaryGeneration !== states.stats.generation
    if (newerSummary && !states.stats.loading && !summaryError.value) return
    const summary = dailySummary(points.find(row => row.date === today))
    if (!summary) {
      if (summaryFallback !== undefined) void loadStats()
      return
    }
    cancelSummaryFallback()
    stats.value = summary
    states.stats.error = false
    // A complete reading retires the automatic fallback, but never a newer explicit retry.
    if (!newerSummary || states.stats.generation === fallbackGeneration) {
      requests.get('stats')?.abort()
      states.stats.loading = false
    }
  }).then(() => {
    if (alive && owner === ownerGeneration && states.trend.error && summaryFallback !== undefined) void loadStats()
  })
}
function retryTrend(period: OverviewRange | SpendingRange) {
  if (states.trend.loading) return
  void loadTrend(loadedDays.value >= rangeToFetch.value ? rangeToFetch.value : trendWindow(period), true)
}
function ensureTrendRange(selected: OverviewRange) {
  const needed = rangeToFetch.value
  if (endDate.value !== formatLocalDate(new Date()) || trendTimezone !== browserTimezone()) {
    void loadTrend()
    return
  }
  if (needed <= loadedDays.value) {
    if (needed <= requestedDays && requestedDays <= loadedDays.value) return
    requests.get('trend')?.abort()
    states.trend.loading = false
    // Leaving a failed extension clears its error. A failed refresh still affects the cached dates.
    if (requestedDays > loadedDays.value) states.trend.error = false
    return
  }
  // Reuse a pending wider read. After an outage, only fetch the newly selected window.
  if (requestedDays > needed) void loadTrend()
  else if (states.trend.loading && requestedDays >= selected) return
  else if (selected > loadedDays.value && (!states.trend.error || requestedDays !== selected)) void loadTrend(selected)
}
function changeSpendingRange(value: SpendingRange) {
  if (value === spendingDays.value || !authStore.user) return
  spendingDays.value = value
  ensureTrendRange(trendWindow(value))
}
function changeRange(value: OverviewRange) {
  if (value === days.value || !authStore.user) return
  days.value = value
  ensureTrendRange(value)
}
const recentParams = { page: 1, page_size: 5, sort_by: 'created_at', sort_order: 'desc' } as const
const loadRecent = () => load('recent', signal => usageAPI.query(recentParams, { signal }), data => {
  recentUsage.value = data.items
})
function loadErrors() {
  if (!canViewErrors.value || !authStore.user) {
    requests.get('errors')?.abort()
    recentErrors.value = []
    states.errors.loading = false
    states.errors.error = false
    return
  }
  return load('errors', signal => usageAPI.listMyErrorRequests(recentParams, { signal }), data => {
    recentErrors.value = data.items
  })
}
function retryRecent() {
  if (states.recent.error) void loadRecent()
  if (states.errors.error) void loadErrors()
}
function onKeyCreated(key: ApiKey) {
  // Invalidate an older list response before putting the successfully created key first.
  requests.get('keys')?.abort()
  states.keys.generation++
  states.keys.loading = false
  states.keys.error = false
  recentKeys.value = [key, ...recentKeys.value.filter(item => item.id !== key.id)].slice(0, 3)
  void loadStats()
}
function refreshReadings(force = false) {
  cancelSummaryFallback()
  states.stats.generation++
  states.stats.loading = true
  states.stats.error = false
  requests.get('stats')?.abort()
  summaryFallback = setTimeout(() => {
    void loadStats(force)
    fallbackGeneration = states.stats.generation
  }, 350)
  // Same-day refreshes keep the covered range. Owner and date changes clear the series.
  if (!trend.value) loadedDays.value = 0
  void loadTrend(rangeToFetch.value, force)
}
function refreshAll(initialProfile?: typeof route.meta.initialProfile, force = false) {
  if (!authStore.user) {
    cancelSummaryFallback()
    return
  }
  void loadKeys()
  void loadRecent()
  void loadErrors()
  refreshReadings(force)
  states.groups.loading = false
  if (hideWallet.value) states.balance.loading = false
  else void loadBalance(initialProfile)
}
const refreshing = computed(() => sectionNames.some(name => states[name].loading))
watch([() => authStore.user?.id, () => authStore.sessionIdentity, hideWallet], () => {
  ownerGeneration++
  cancelRequests()
  // A destination with a different theme can invalidate this view before unmount.
  if (route.matched.at(-1) !== dashboardRecord) {
    cancelSummaryFallback()
    return
  }
  stats.value = null; recentKeys.value = []; groups.value = []; recentUsage.value = []; recentErrors.value = []; trend.value = null
  for (const section of sectionNames) { states[section].loading = true; states[section].error = false }
  refreshAll()
}, { flush: 'sync' })
watch(canViewErrors, loadErrors, { flush: 'sync' })
// A successful session recovery can also resolve a failed wallet refresh.
watch(() => authStore.user, profile => {
  if (Number.isFinite(profile?.balance)) states.balance.error = false
})

// Wake at the next visible boundary, including local midnight on 23/25-hour days.
let clockTimer: ReturnType<typeof setTimeout> | undefined
function syncClock(reason?: ConsoleResume) {
  clearTimeout(clockTimer)
  if (document.hidden || !authStore.user || route.matched.at(-1) !== dashboardRecord) return
  const current = new Date()
  now.value = current.getTime()
  const today = formatLocalDate(current)
  const timezone = browserTimezone()
  const dayChanged = today !== endDate.value || timezone !== trendTimezone
  if (dayChanged) {
    endDate.value = today
    trendTimezone = timezone
    stats.value = null
    trend.value = null
  }
  if (reason === 'stale') {
    // Central session revalidation already refreshes the profile on return.
    refreshAll(centralChecking.value ? 'loaded' : undefined)
  } else {
    if (dayChanged) refreshReadings()
    if (reason === 'online') {
      retrySummary()
      if (states.keys.error) void loadKeys()
      else if (states.groups.error && !connectableKeys.value.length) void loadGroups()
      retryRecent()
    }
  }
  const hour = current.getHours()
  const nextHour = hour < 12 ? 12 : hour < 18 ? 18 : 24
  let next = new Date(current.getFullYear(), current.getMonth(), current.getDate(), nextHour).getTime()
  for (const key of recentKeys.value) {
    for (const time of [key.expires_at, key.reset_5h_at, key.reset_1d_at, key.reset_7d_at]) {
      if (!time) continue
      const boundary = Date.parse(time)
      if (boundary > now.value && boundary < next) next = boundary
    }
  }
  clockTimer = setTimeout(syncClock, next - now.value)
}
watch(recentKeys, () => syncClock())
useConsoleResume(syncClock, () => clearTimeout(clockTimer))
onMounted(() => {
  refreshAll(route.meta.initialProfile)
  syncClock()
})
onBeforeUnmount(() => {
  alive = false
  ownerGeneration++
  clearTimeout(clockTimer)
  cancelSummaryFallback()
  cancelRequests()
})
</script>

<style scoped>
.dashboard-prism-links{display:flex;flex-wrap:wrap;gap:12px 18px;margin-top:18px;font-size:.85rem;color:var(--console-muted)}.dashboard-prism-links a{display:inline-flex;align-items:center;gap:6px;min-height:36px;color:inherit;text-decoration:none;text-underline-offset:3px;transition:color 150ms ease}.dashboard-prism-links a:hover{color:var(--console-accent-ink);text-decoration:underline}
</style>
