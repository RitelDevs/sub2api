<template>
  <AppLayout :title="title">
    <div v-if="authorized && requestedSetupId && states.groups.loading" role="status" class="skeleton h-11">{{ copy.loading }}</div>
    <div v-if="authorized && recentKeys.length && setupGroupError" role="alert" class="mb-3 flex flex-wrap items-center gap-3">
      <span class="input-error-text">{{ setupGroupError }}</span>
      <button type="button" class="btn btn-secondary btn-sm" @click="loadGroups(requestedSetupId)">{{ copy.retry }}</button>
    </div>
    <OverviewBoard v-if="authorized" :end-date="endDate" :now="now" :trend="displayTrend" :stats="stats" :balance="balance" :keys="quotaKeys" :hide-wallet="hideWallet"
      :quiet="quiet" :has-errors="recentErrors.length > 0" :can-top-up="!hideWallet && paymentEnabled" :states="boardStates" :stale="staleSummary" @retry-summary="retrySummary" @retry-trend="retryTrend" @retry-keys="loadKeys" @resume="resumeSetup">
      <template #first-key="{ onboarding }">
        <FirstKey :onboarding="onboarding" :groups="groups" :groups-loading="states.groups.loading" :groups-error="states.groups.error"
          @retry-groups="loadGroups" @created="onKeyCreated" />
      </template>
      <template #recent>
        <UserDashboardRecentUsage :key="`${authStore.user?.id}:${authStore.sessionIdentity}`"
          :today="endDate" :data="recentUsage" :errors="recentErrors" :first-failure="quiet && recentErrors.length > 0"
          :loading="recentLoading" :error="recentError" @retry="retryRecent" />
      </template>
    </OverviewBoard>
    <div v-else-if="authStore.isSessionPending" class="skeleton h-20" role="status">{{ copy.loading }}</div>
    <div v-if="authorized && (yesterdayRanks.length || showReferral)" class="dashboard-more">
      <details v-if="yesterdayRanks.length" id="dashboard-yesterday-rank" class="card card-body">
        <summary class="font-semibold">{{ t('usageDiscount.viewYesterday') }}</summary>
        <PrivateUsageRankStrip v-for="rank in yesterdayRanks" :key="`${rank.group_id}:${rank.day}`" :snapshot="rank" />
      </details>
      <router-link v-if="showReferral" to="/affiliate" class="dashboard-invite">
        <BrandShape shape="heart" tone="solid" size="var(--invite-icon, 56px)"><Icon name="gift" size="lg" aria-hidden="true" /></BrandShape>
        <strong>{{ referralTitle }}</strong><Icon name="arrowRight" size="lg" aria-hidden="true" />
      </router-link>
    </div>
    <!-- 建好第一把密钥后，“首把密钥”卡片会让位给额度列表，所以接入弹窗放在页面上。 -->
    <UseKeyModal v-if="connecting" show :checking-access="states.groups.loading" :initial-client="quickClient(connecting.group?.platform)" :api-key="connecting.key" :key-record="connecting" :public-settings="appStore.cachedPublicSettings" :base-url="baseUrl" :platform="connecting.group?.platform ?? null" :allow-messages-dispatch="connecting.group?.allow_messages_dispatch" @close="connecting = null" />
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
import { dailySummary, overviewDates, overviewWords, validDailyActivity, type OverviewKey, type OverviewStates, type OverviewStats, type OverviewTrend } from '@/components/user/dashboard/overview'
import { useAuthStore } from '@/stores/auth'
import { readProfileBalance } from '@/composables/useProfileBalance'
import { useAppStore } from '@/stores/app'
import { usageAPI, type PrivateUsageRank } from '@/api/usage'
import { yesterdaySiteRankKey } from '@/navigation/consoleNavigation'
import PrivateUsageRankStrip from '@/components/user/dashboard/PrivateUsageRankStrip.vue'
import { keysAPI } from '@/api/keys'
import { isConnectKeyUsable, quickClient } from '@/data/connectHub'
import { availableSetupGroupIds, hasAvailablePrimaryGroup, requiresSetupGroup } from '@/features/user-keys/keyAccess'
import AppLayout from '@/components/layout/AppLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import UseKeyModal from '@/components/keys/UseKeyModal.vue'
import { useKeyConnectionCopy } from '@/components/keys/keyConnectionCopy'
import FirstKey from '@/components/user/dashboard/FirstKey.vue'
import OverviewBoard from '@/components/user/dashboard/OverviewBoard.vue'
import { useOverviewCopy } from '@/components/user/dashboard/overviewCopy'
import { overviewKeyName } from '@/components/user/dashboard/overviewRequests'
import UserDashboardRecentUsage from '@/components/user/dashboard/UserDashboardRecentUsage.vue'
import { userGroupsAPI } from '@/api/groups'
import type { ApiKey, Group, UsageLog, UserErrorRequest } from '@/types'

const authStore = useAuthStore()
const appStore = useAppStore()
const route = useRoute()
const dashboardRecord = route.matched.at(-1)
const authorized = computed(() => !authStore.isSessionPending && authStore.isAuthenticated && !!authStore.user?.id)
const { t, locale } = useI18n()
/** 一次读三十天，图上切换天数不再发请求。 */
const trendDays = 30
const now = ref(Date.now())
let trendTimezone = browserTimezone()
const endDate = ref(formatLocalDate(new Date()))
const trend = ref<OverviewTrend[] | null>(null)
const paymentEnabled = computed(() => appStore.cachedPublicSettings?.payment_enabled !== false && appStore.cachedPublicSettings?.payment_balance_disabled !== true)
const hideWallet = computed(() => Boolean(authStore.isSimpleMode || authStore.isObserver || appStore.backendModeEnabled))
const copy = useOverviewCopy()
const kc = useKeyConnectionCopy()
const words = computed(() => overviewWords(locale.value))
const title = computed(() => {
  const hour = new Date(now.value).getHours()
  const greeting = hour < 5 || hour >= 18 ? words.value.evening : hour < 12 ? words.value.morning : words.value.afternoon
  const name = authorized.value && authStore.user?.username
  return name ? `${greeting}${locale.value.startsWith('zh') ? '，' : ', '}${name}` : greeting
})
const showReferral = computed(() => {
  const settings = appStore.cachedPublicSettings
  return !hideWallet.value && (settings?.affiliate_enabled || settings?.agent_reseller_enabled)
})
const referralPolicy = computed(() => {
  const settings = appStore.cachedPublicSettings
  const amount = (value?: number) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
  return { signup: amount(settings?.affiliate_signup_bonus), recharge: amount(settings?.affiliate_first_recharge_bonus), minimum: amount(settings?.affiliate_first_recharge_min_amount) }
})
const referralMoney = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(value)
const referralTitle = computed(() => {
  const { signup, recharge, minimum } = referralPolicy.value
  if (!appStore.cachedPublicSettings?.affiliate_enabled || !recharge) return copy.value.inviteAction
  if (minimum) return copy.value.inviteRechargeMinimum.replace('{minimum}', referralMoney(minimum)).replace('{bonus}', referralMoney(recharge))
  return signup === recharge ? copy.value.inviteBoth.replace('{bonus}', referralMoney(signup)) : copy.value.inviteAction
})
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
const groups = ref<Group[]>([])
const groupIds = computed(() => availableSetupGroupIds(groups.value))
const requestedSetupId = ref<number>()
const setupGroupError = computed(() => {
  if (states.groups.error) return kc.value.groupReadError
  if (requestedSetupId.value && !states.groups.loading) return kc.value.primaryUnavailable
  return ''
})
const quotaKeys = computed<OverviewKey[]>(() => recentKeys.value.map(key => ({
  id: key.id, name: overviewKeyName(key.name, key.key?.trim()) || `#${key.id}`, status: key.status, expires_at: key.expires_at,
  canConnect: isConnectKeyUsable(key, now.value) && key.group?.platform !== 'typesafe' &&
    !states.groups.loading && !states.groups.error && hasAvailablePrimaryGroup(key, groupIds.value),
  quota: key.quota, quota_used: key.quota_used,
  rate_limit_5h: key.rate_limit_5h, usage_5h: key.usage_5h, reset_5h_at: key.reset_5h_at,
  rate_limit_1d: key.rate_limit_1d, usage_1d: key.usage_1d, reset_1d_at: key.reset_1d_at,
  rate_limit_7d: key.rate_limit_7d, usage_7d: key.usage_7d, reset_7d_at: key.reset_7d_at,
})))
const connecting = ref<ApiKey | null>(null)
const baseUrl = computed(() => appStore.cachedPublicSettings?.api_base_url || window.location.origin)
const recentUsage = ref<UsageLog[]>([])
const recentErrors = ref<UserErrorRequest[]>([])
const canViewErrors = computed(() => appStore.cachedPublicSettings?.allow_user_view_error_requests === true)
const sectionNames = ['stats', 'balance', 'keys', 'groups', 'recent', 'errors', 'trend'] as const
type Section = typeof sectionNames[number]
const states = reactive(Object.fromEntries(sectionNames.map(name => [name, { loading: true, error: false, generation: 0 }])) as Record<Section, { loading: boolean; error: boolean; generation: number }>)
const recentLoading = computed(() => states.recent.loading || states.errors.loading)
const recentError = computed(() => states.recent.error || states.errors.error)
// A missing or failed response must not be mistaken for a first visit.
const quiet = computed(() => !recentLoading.value && !recentError.value && !recentUsage.value.length &&
  !states.keys.loading && !states.keys.error && !recentKeys.value.some(key => key.last_used_at) &&
  !states.stats.error && !states.trend.error && !states.stats.loading && !states.trend.loading &&
  stats.value?.today_requests === 0 && stats.value.today_actual_cost === 0 && stats.value.today_tokens === 0 &&
  trend.value?.every(day => day.requests === 0 && day.total_tokens === 0 && day.actual_cost === 0) === true)
const hasSummary = (data: OverviewStats | null) => Number.isFinite(data?.today_actual_cost) &&
  Number.isFinite(data?.today_tokens) && Number.isFinite(data?.today_requests)
const completeSummary = computed(() => hasSummary(stats.value))
const summaryError = computed(() => states.stats.error || (!states.stats.loading && !completeSummary.value))
const staleTrend = computed(() => states.trend.error && !!trend.value)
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
const boardStates = computed<OverviewStates>(() => {
  const phase = (section: Section) => states[section].error ? 'error' : states[section].loading ? 'loading' : 'ready'
  return {
    trend: trend.value ? 'ready' : states.trend.loading ? 'loading' : 'error',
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
  const trendError = !states.trend.loading && (states.trend.error || !trend.value)
  if (trendError && summaryError.value) refreshReadings(true)
  else if (trendError) void loadTrend(true)
  else if (summaryError.value) void loadStats(true)
  if (!hideWallet.value && states.balance.error && !centralChecking.value) void loadBalance()
}
function loadKeys() {
  // An open setup needs a fresh decision even if the recent list stalls or fails.
  const rechecking = !!connecting.value && requiresSetupGroup(connecting.value)
  if (rechecking) void loadGroups()
  return load('keys', signal => keysAPI.list(1, 4, { sort_by: 'created_at', sort_order: 'desc' }, { signal }), data => {
    recentKeys.value = data.items.slice(0, 4)
    if (!rechecking && (!recentKeys.value.length || recentKeys.value.some(key => isConnectKeyUsable(key)))) void loadGroups()
  })
}
function loadGroups(targetId?: number) {
  requestedSetupId.value = targetId
  return load('groups', userGroupsAPI.getAvailable, data => {
    if (!Array.isArray(data)) throw new Error('Invalid group catalog')
    groups.value = data
    if (!targetId) return
    const key = recentKeys.value.find(row => row.id === targetId)
    if (key && isConnectKeyUsable(key) && hasAvailablePrimaryGroup(key, groupIds.value)) {
      connecting.value = key
      requestedSetupId.value = undefined
    }
  })
}
// Revalidation must not remount a valid panel or reopen one the user closed.
watch([groupIds, () => states.groups.error], () => {
  const key = connecting.value
  if (!key || !requiresSetupGroup(key)) return
  if (!states.groups.error && isConnectKeyUsable(key) && hasAvailablePrimaryGroup(key, groupIds.value)) return
  requestedSetupId.value = key.id
  connecting.value = null
})
function loadTrend(force = false) {
  const current = new Date()
  const today = formatLocalDate(current)
  const endExclusive = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1).getTime()
  const timezone = browserTimezone()
  if (endDate.value !== today || trendTimezone !== timezone) {
    trend.value = null
    stats.value = null
    if (!states.stats.loading) void loadStats(force)
  }
  trendTimezone = timezone
  endDate.value = today
  const dates = overviewDates(endDate.value, trendDays)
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
function retryTrend() {
  if (!states.trend.loading) void loadTrend(true)
}
const recentParams = { page: 1, page_size: 5, sort_by: 'created_at', sort_order: 'desc' } as const
const loadRecent = () => load('recent', signal => usageAPI.query(recentParams, { signal }), data => {
  recentUsage.value = data.items
})
function loadErrors() {
  if (!canViewErrors.value || !authorized.value) {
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
function resumeSetup(id: number) {
  const key = recentKeys.value.find(row => row.id === id)
  if (!key || !isConnectKeyUsable(key)) return void loadKeys()
  void loadGroups(id)
}
function onKeyCreated(key: ApiKey) {
  if (!authorized.value) return
  // Invalidate an older list response before putting the successfully created key first.
  requests.get('keys')?.abort()
  states.keys.generation++
  states.keys.loading = false
  states.keys.error = false
  recentKeys.value = [key, ...recentKeys.value.filter(item => item.id !== key.id)].slice(0, 4)
  if (requiresSetupGroup(key)) resumeSetup(key.id)
  else connecting.value = key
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
  void loadTrend(force)
}
function refreshAll(initialProfile?: typeof route.meta.initialProfile, force = false) {
  if (!authorized.value) {
    cancelSummaryFallback()
    return
  }
  if (!requests.has('groups')) states.groups.loading = false
  void loadKeys()
  void loadRecent()
  void loadErrors()
  refreshReadings(force)
  if (hideWallet.value) states.balance.loading = false
  else void loadBalance(initialProfile)
}
watch([authorized, () => authStore.user?.id, () => authStore.sessionIdentity, hideWallet], () => {
  ownerGeneration++
  requestedSetupId.value = undefined
  cancelRequests()
  // A destination with a different theme can invalidate this view before unmount.
  if (route.matched.at(-1) !== dashboardRecord) {
    cancelSummaryFallback()
    return
  }
  stats.value = null; recentKeys.value = []; groups.value = []; recentUsage.value = []; recentErrors.value = []; trend.value = null; connecting.value = null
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
  if (document.hidden || !authorized.value || route.matched.at(-1) !== dashboardRecord) return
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
    if (reason && connecting.value && requiresSetupGroup(connecting.value) && !states.groups.loading) void loadGroups()
    if (reason === 'online') {
      retrySummary()
      if (states.keys.error) void loadKeys()
      else if (states.groups.error && !recentKeys.value.length) void loadGroups()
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
.dashboard-more { display: grid; gap: var(--ritel-gap); margin-top: var(--ritel-gap); }
.dashboard-invite { display: flex; min-height: 88px; align-items: center; gap: 18px; padding: 16px 28px 16px 20px; border-radius: var(--ritel-radius-card); background: var(--ritel-violet-container); color: var(--ritel-on-violet-container); font-size: 1.125rem; transition: border-radius var(--ritel-move-fast); }
.dashboard-invite:active { border-radius: 20px; }
.dashboard-invite strong { flex: 1; font-weight: 650; }
.dashboard-invite > svg { transition: transform var(--ritel-move-fast); }
.dashboard-invite:hover > svg { transform: translateX(6px); }
@media (max-width: 760px) {
  .dashboard-invite { --invite-icon: 40px; min-height: 64px; padding: 10px 20px; font-size: 1rem; gap: 12px; }
}
</style>
