<template>
  <AppLayout>
    <div class="open-page">
      <div class="monitor-tools">
        <SegmentedControl :model-value="filter.range" :options="ranges" :label="t('channelMonitorV2.timeRange')" @update:model-value="setRange" />
        <template v-if="analytics">
          <FilterMultiSelect v-model="filter.platforms" :label="t('channelMonitorV2.filters.platform')" :all-label="t('channelMonitorV2.filters.allPlatforms')" :options="platformOptions" />
          <FilterMultiSelect v-model="selectedGroupIds" :label="t('channelMonitorV2.filters.group')" :all-label="t('channelMonitorV2.filters.allGroups')" :options="groupOptions" />
          <FilterMultiSelect v-model="filter.models" :label="t('channelMonitorV2.filters.model')" :all-label="t('channelMonitorV2.filters.allModels')" :options="modelOptions" />
        </template>
        <button v-if="hasDimensionFilter" type="button" class="btn btn-ghost btn-sm" @click="clearDimensions">{{ t('channelMonitorV2.clearFilters') }}</button>
        <div class="monitor-tools-end">
          <span v-if="snapshot?.coverage.data_through" class="tabular-nums text-ink-muted">{{ t('channelMonitorV2.updatedTo', { time: formatTime(snapshot.coverage.data_through) }) }}</span>
          <span v-if="snapshot && !snapshot.coverage.coverage_complete && !bootstrapActive" class="badge badge-warning">{{ t('channelMonitorV2.partialCoverage') }}</span>
          <button type="button" class="btn btn-secondary btn-sm" data-testid="monitor-layout-toggle" @click="analytics = !analytics">{{ t(analytics ? 'channelMonitorV2.cards.showCards' : 'channelMonitorV2.cards.showAnalytics') }}</button>
          <RefreshButton class="btn-sm" :spinning="loading || refreshing" :disabled="loading" @click="reload(false)" />
        </div>
      </div>

      <p v-if="loadFailed" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4">
        {{ t('channelMonitorV2.loadFailed') }}<button type="button" class="btn btn-secondary" :disabled="loading" @click="reload(false)">{{ t('common.retry') }}</button>
      </p>
      <!-- 第一次启用时后台补历史数据，补齐 30 天后自动消失 -->
      <section v-if="bootstrapActive" class="card card-tone-blue grid gap-3 p-6" role="status" aria-live="polite">
        <p class="flex flex-wrap justify-between gap-2"><strong>{{ t('channelMonitorV2.bootstrap.title') }}</strong><span class="tabular-nums">{{ t('channelMonitorV2.bootstrap.progress', { percent: bootstrapPercent }) }}</span></p>
        <WavyProgress :value="bootstrapPercent" :label="t('channelMonitorV2.bootstrap.working')" />
      </section>

      <MonitorStatusCards
        v-if="!analytics"
        :show-group-details="isAdmin"
        :items="matrix?.items || []"
        :coverage="matrix?.coverage"
        :loading="loading"
        :countdown="countdown"
        :now="clockNow"
        :platform-order="cardPlatformOrder"
        :timeline-mode="cardTimelineMode"
      />
      <template v-else>
        <section v-if="snapshot" class="open-metric-strip" :aria-label="t('channelMonitorV2.summaryAria')">
          <MetricCell
            :label="t('channelMonitorV2.metrics.successRate')"
            :value="formatPercent(1 - snapshot.metrics.error_rate)"
            :detail="t('channelMonitorV2.metrics.errorRateValue', { value: formatPercent(snapshot.metrics.error_rate) })"
            :state="snapshot.health.error_rate"
          />
          <MetricCell
            :label="t('channelMonitorV2.metrics.ttftP50')"
            :value="formatMs(snapshot.metrics.ttft.p50_ms)"
            :detail="latencyKpiSecondary(snapshot.metrics.ttft)"
            :title="latencyDetail(snapshot.metrics.ttft)"
            :state="ttftCellState(snapshot.health.ttft, snapshot.metrics.ttft)"
          />
          <MetricCell
            v-if="showThroughput"
            :label="t('channelMonitorV2.metrics.tps')"
            :value="formatTps(snapshot.metrics.tpm)"
            detail=""
            :title="exactTps(snapshot.metrics.tpm)"
          />
          <MetricCell
            :label="t('channelMonitorV2.metrics.cacheRate')"
            :value="formatPercent(snapshot.metrics.cache_rate)"
            detail=""
            :state="snapshot.health.cache || snapshot.health.overall"
          />
          <MetricCell
            v-if="showThroughput"
            :label="t('channelMonitorV2.metrics.rpm')"
            :value="formatRate(snapshot.metrics.rpm)"
            detail=""
            :title="exactRate(snapshot.metrics.rpm)"
          />
        </section>
        <section v-else-if="loading" class="open-metric-strip" aria-hidden="true">
          <div v-for="i in (showThroughput ? 5 : 4)" :key="i" class="skeleton h-28 !rounded-[28px]" />
        </section>

        <section class="grid min-w-0 gap-3">
          <div class="monitor-tools">
            <SegmentedControl v-model="trendView" :options="trendOptions" :label="t('channelMonitorV2.trendView.label')" />
            <template v-if="trendView === 'pulse'">
              <SegmentedControl v-model="healthMode" :options="healthModeOptions" :label="t('channelMonitorV2.healthMode.label')" />
              <Select v-model="matrixGroupBy" :aria-label="t('channelMonitorV2.groupBy.label')" :options="matrixGroupOptions" :placeholder="t('channelMonitorV2.groupBy.label')" class="w-52" />
            </template>
          </div>
          <MonitorTrendChart v-if="trendView === 'line'" :trend="snapshot?.trend || []" :coverage="snapshot?.coverage || null" :loading="loading && !snapshot" />
          <RelayPulseMatrix v-else-if="matrix" :show-group-details="isAdmin" :rows="matrixRows" :coverage="matrix.coverage" :health-mode="healthMode" :show-throughput="showThroughput" />
          <div v-else-if="loading" class="skeleton h-80 !rounded-[36px]" role="status" aria-busy="true" :aria-label="t('common.loading')" />
        </section>

        <section class="card card-body grid min-w-0 gap-4">
          <div class="button-group is-scrollable" role="tablist" :aria-label="t('channelMonitorV2.tabs.aria')">
            <button v-for="item in tabs" :key="item.value" type="button" role="tab" :aria-selected="activeTab === item.value" @click="activeTab = item.value">{{ item.label }}</button>
          </div>

          <LoadingRegion v-if="tabLoading && activeRowsEmpty" class="grid gap-1"><div v-for="i in 4" :key="i" class="skeleton h-14" /></LoadingRegion>
          <EmptyState v-else-if="activeRowsEmpty" :title="bootstrapActive ? t('channelMonitorV2.bootstrap.title') : t('channelMonitorV2.empty.title')" />

          <div v-else-if="activeTab === 'errors'" class="segmented" :aria-busy="tabLoading">
            <div v-for="row in errorRows" :key="row.category" :class="row.ignored ? 'text-ink-muted' : ''">
              <button type="button" class="segmented-row" :aria-expanded="expandedErrors.has(row.category)" @click="toggleError(row.category)">
                <span class="min-w-0 flex-1 truncate font-medium sm:flex-none sm:basis-52">{{ errorLabel(row.category) }}<span v-if="row.ignored" class="badge badge-gray ml-2">{{ t('channelMonitorV2.ignored') }}</span></span>
                <QuotaBar class="hidden min-w-0 flex-1 sm:flex" :value="row.rate * 100" :label="errorLabel(row.category)" />
                <span class="w-16 shrink-0 text-right tabular-nums">{{ formatPercent(row.rate) }}</span>
                <Icon name="chevronDown" size="sm" :class="expandedErrors.has(row.category) ? 'rotate-180' : ''" />
              </button>
              <div v-if="expandedErrors.has(row.category)" class="grid gap-3 px-5 pb-5">
                <template v-if="isAdmin && (row.details || []).length">
                  <div v-for="(detail, index) in row.details || []" :key="`${row.category}:${index}:${detail.message}`">
                    <p class="flex flex-wrap gap-x-3 text-ink-muted">
                      <strong class="text-ink">{{ detail.platform ? providerLabel(detail.platform) : '-' }} · {{ detail.model || '-' }}</strong>
                      <span v-if="detail.status_code">{{ t('channelMonitorV2.errorDetail.http', { code: detail.status_code }) }}</span>
                      <span v-if="detail.upstream_status_code">{{ t('channelMonitorV2.errorDetail.upstream', { code: detail.upstream_status_code }) }}</span>
                      <span class="ml-auto tabular-nums">×{{ detail.count }}</span>
                    </p>
                    <p class="break-words">{{ detail.message || detail.error_type || t('channelMonitorV2.errorDetail.noMessage') }}</p>
                  </div>
                </template>
                <p v-else class="text-ink-muted">{{ t('channelMonitorV2.errorDetail.empty') }}</p>
              </div>
            </div>
          </div>

          <div v-else class="table-container" :aria-busy="tabLoading">
            <table class="table monitor-table">
              <thead>
                <tr>
                  <template v-if="activeTab === 'models'"><th>{{ t('channelMonitorV2.table.platformModel') }}</th></template>
                  <template v-else><th class="w-20">{{ t('channelMonitorV2.table.rank') }}</th><th>{{ t('channelMonitorV2.table.user') }}</th></template>
                  <th>{{ t('channelMonitorV2.metrics.successRate') }}</th>
                  <th>{{ t('channelMonitorV2.metrics.ttftP50') }}</th>
                  <th v-if="showThroughput">{{ t('channelMonitorV2.metrics.tps') }}</th>
                  <th>{{ t('channelMonitorV2.metrics.cacheRate') }}</th>
                  <th v-if="showThroughput">{{ t('channelMonitorV2.metrics.rpm') }}</th>
                </tr>
              </thead>
              <tbody v-if="activeTab === 'models'">
                <tr v-for="row in modelRows" :key="`${row.platform}:${row.model}`" class="cursor-pointer" @click="drillModel(row)">
                  <td>
                    <span class="flex items-center gap-3">
                      <span :class="statusDot(row.health)" aria-hidden="true"></span>
                      <button type="button" class="text-left font-semibold hover:underline" :aria-label="`${providerLabel(row.platform)} / ${row.platform} / ${row.model}`" @click.stop="drillModel(row)">{{ row.model === '__other__' ? t('channelMonitorV2.otherModels') : row.model }}</button>
                      <span class="text-ink-muted">{{ providerLabel(row.platform) }}</span>
                    </span>
                  </td>
                  <td :data-label="t('channelMonitorV2.metrics.successRate')">{{ formatPercent(1 - row.metrics.error_rate) }}</td>
                  <td :data-label="t('channelMonitorV2.metrics.ttftP50')" :title="latencyDetail(row.metrics.ttft)">{{ formatMs(row.metrics.ttft.p50_ms) }}</td>
                  <td :data-label="t('channelMonitorV2.metrics.tps')" v-if="showThroughput" :title="exactTps(row.metrics.tpm)">{{ formatTps(row.metrics.tpm) }}</td>
                  <td :data-label="t('channelMonitorV2.metrics.cacheRate')">{{ formatPercent(row.metrics.cache_rate) }}</td>
                  <td :data-label="t('channelMonitorV2.metrics.rpm')" v-if="showThroughput">{{ formatRate(row.metrics.rpm) }}</td>
                </tr>
              </tbody>
              <tbody v-else>
                <tr v-for="row in userRows" :key="row.user_id || row.display_label" :aria-current="row.is_self ? 'true' : undefined">
                  <td :data-label="t('channelMonitorV2.table.rank')"><MonitorRankBadge :rank="row.rank" /></td>
                  <td :data-label="t('channelMonitorV2.table.user')"><strong>{{ row.display_label }}</strong><span v-if="row.is_self" class="badge badge-primary ml-2">{{ t('channelMonitorV2.currentUser') }}</span></td>
                  <td :data-label="t('channelMonitorV2.metrics.successRate')">{{ formatPercent(1 - row.metrics.error_rate) }}</td>
                  <td :data-label="t('channelMonitorV2.metrics.ttftP50')" :title="latencyDetail(row.metrics.ttft)">{{ formatMs(row.metrics.ttft.p50_ms) }}</td>
                  <td :data-label="t('channelMonitorV2.metrics.tps')" v-if="showThroughput" :title="exactTps(row.metrics.tpm)">{{ formatTps(row.metrics.tpm) }}</td>
                  <td :data-label="t('channelMonitorV2.metrics.cacheRate')">{{ formatPercent(row.metrics.cache_rate) }}</td>
                  <td :data-label="t('channelMonitorV2.metrics.rpm')" v-if="showThroughput">{{ formatRate(row.metrics.rpm) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { useI18n } from 'vue-i18n'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import WavyProgress from '@/components/brand/WavyProgress.vue'
import Select from '@/components/common/Select.vue'
import FilterMultiSelect from '@/features/channel-monitor-v2/FilterMultiSelect.vue'
import MonitorStatusCards from '@/features/channel-monitor-v2/MonitorStatusCards.vue'
import { monitorRefreshSeconds } from '@/features/channel-monitor-v2/monitorCards'
import { monitorCardPlatformOrder } from '@/features/channel-monitor-v2/monitorFormat'
import MetricCell from '@/features/channel-monitor-v2/MetricCell.vue'
import MonitorRankBadge from '@/features/channel-monitor-v2/MonitorRankBadge.vue'
import MonitorTrendChart from '@/features/channel-monitor-v2/MonitorTrendChart.vue'
import RelayPulseMatrix from '@/features/channel-monitor-v2/RelayPulseMatrix.vue'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'
import { extractApiErrorMessage } from '@/utils/apiError'
import { isChannelMonitorThroughputHidden, isChannelMonitorUserRankingHidden } from '@/utils/featureFlags'
import * as api from '@/api/channelMonitorV2'
import type {
  HealthState,
  MonitorDimensions,
  MonitorErrorRow,
  MonitorFilter,
  MonitorHealth,
  MonitorMatrixGroupBy,
  MonitorMatrixResponse,
  MonitorModelRow,
  MonitorRange,
  MonitorSnapshot,
  MonitorUserRow,
} from '@/api/channelMonitorV2'
import {
  formatLatencyKpiSecondary,
  formatLatencyPrivacy,
  formatMonitorMs,
  formatMonitorPercent,
  formatMonitorThroughput,
  formatMonitorTokensPerSecond,
  tokensPerSecondFromTpm,
  healthScoreClass,
  monitorErrorCategoryLabel,
  ttftDisplayState,
} from '@/features/channel-monitor-v2/monitorFormat'

type Tab = 'models' | 'errors' | 'users'
type HealthMode = 'overall' | 'success' | 'ttft' | 'cache'
type TrendView = 'pulse' | 'line'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const appStore = useAppStore()
const { t, te, locale } = useI18n()
const { providerLabel } = useChannelMonitorFormat()
const analytics = ref(false)
const clockNow = ref(Date.now())
const nextRefreshAt = ref(0)
const countdown = computed(() => Math.max(0, Math.ceil((nextRefreshAt.value - clockNow.value) / 1000)))
let clockTimer: ReturnType<typeof setInterval> | undefined
const isAdmin = computed(() => authStore.isAdmin)
/** Admins always see RPM/TPM; users honor the hide-throughput system setting. */
const showThroughput = computed(() => isAdmin.value || !isChannelMonitorThroughputHidden())
/** Admins always see ranking; users honor the hide-user-ranking system setting. */
const showUserRanking = computed(() => isAdmin.value || !isChannelMonitorUserRankingHidden())

const ranges = computed(() => [
  { value: '90m' as MonitorRange, label: t('channelMonitorV2.ranges.90m') },
  { value: '24h' as MonitorRange, label: t('channelMonitorV2.ranges.24h') },
  { value: '7d' as MonitorRange, label: t('channelMonitorV2.ranges.7d') },
  { value: '30d' as MonitorRange, label: t('channelMonitorV2.ranges.30d') },
])
const tabs = computed(() => {
  const items: Array<{ value: Tab; label: string }> = [
    { value: 'models', label: t('channelMonitorV2.tabs.models') },
    { value: 'errors', label: t('channelMonitorV2.tabs.errors') },
  ]
  if (showUserRanking.value) {
    items.push({ value: 'users', label: t('channelMonitorV2.tabs.users') })
  }
  return items
})
const matrixGroupOptions = computed(() => [
  { value: 'platform' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platform') },
  { value: 'platform_group' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platformGroup') },
  { value: 'platform_model' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platformModel') },
  { value: 'platform_group_model' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platformGroupModel') },
])
const trendOptions = computed(() => [
  { value: 'pulse' as TrendView, label: t('channelMonitorV2.trendView.pulse') },
  { value: 'line' as TrendView, label: t('channelMonitorV2.trendView.line') },
])
const healthModeOptions = computed(() => [
  { value: 'overall' as HealthMode, label: t('channelMonitorV2.healthMode.overall') },
  { value: 'success' as HealthMode, label: t('channelMonitorV2.healthMode.success') },
  { value: 'ttft' as HealthMode, label: t('channelMonitorV2.healthMode.ttft') },
  { value: 'cache' as HealthMode, label: t('channelMonitorV2.healthMode.cache') },
])

const filter = ref<MonitorFilter>({
  range: parseRange(route.query.range),
  platforms: csv(route.query.platform),
  groupIds: csv(route.query.group).map(Number).filter(Boolean),
  models: csv(route.query.model),
})
const activeTab = ref<Tab>(parseTab(route.query.tab, showUserRanking.value))
const matrixGroupBy = ref<MonitorMatrixGroupBy>(parseMatrixGroupBy(route.query.group_by))
const healthMode = ref<HealthMode>(parseHealthMode(route.query.health_mode))
const trendView = ref<TrendView>(parseTrendView(route.query.trend_view))
const dimensions = ref<MonitorDimensions>({ platforms: [], groups: [], models: [] })
const snapshot = ref<MonitorSnapshot | null>(null)
// Dimensions load only in analytics mode. Cards are the default view, so their
// order comes from the snapshot config fetched with the matrix.
const cardPlatformOrder = computed(() => monitorCardPlatformOrder(snapshot.value?.config?.platforms))
const cardTimelineMode = computed(() => snapshot.value?.config?.card_timeline_mode === 'samples' ? 'samples' : 'windows')
const matrix = ref<MonitorMatrixResponse | null>(null)
const modelRows = ref<MonitorModelRow[]>([])
const errorRows = ref<MonitorErrorRow[]>([])
const userRows = ref<MonitorUserRow[]>([])
const loadFailed = ref(false)
const loading = ref(false)
const tabLoading = ref(false)
const refreshing = ref(false)
const expandedErrors = ref(new Set<string>())
let controller: AbortController | null = null
let sequence = 0
let autoRefreshTimer: number | null = null

const hasDimensionFilter = computed(
  () => filter.value.platforms.length + filter.value.groupIds.length + filter.value.models.length > 0
)
// Full platform catalog (never pruned). Groups/models cascade by selected platforms
// so choosing a platform narrows the other pickers without collapsing platforms.
const platformOptions = computed(() =>
  (dimensions.value.platforms || []).map((item) => ({
    value: item.value,
    label: providerLabel(item.value) || item.label,
  }))
)
const selectedPlatforms = computed(() => new Set(filter.value.platforms))
const groupOptions = computed(() =>
  (dimensions.value.groups || [])
    .filter(
      (item) =>
        selectedPlatforms.value.size === 0 ||
        !item.platform ||
        selectedPlatforms.value.has(item.platform),
    )
    .map((item) => ({
      value: String(item.id),
      label: isAdmin.value
        ? item.platform ? `${providerLabel(item.platform)} / ${item.name || `#${item.id}`}` : item.name || `#${item.id}`
        : `${providerLabel(item.platform || '')} · ${t('consoleFields.channel', { id: item.id })}`,
    }))
)
const modelOptions = computed(() =>
  (dimensions.value.models || [])
    .filter(
      (item) =>
        selectedPlatforms.value.size === 0 ||
        !item.platform ||
        selectedPlatforms.value.has(item.platform),
    )
    .map((item) => ({
      value: item.value,
      label: item.platform ? `${providerLabel(item.platform)} / ${item.label}` : item.label,
    }))
)
const selectedGroupIds = computed({
  get: () => filter.value.groupIds.map(String),
  set: (value: string[]) => {
    filter.value.groupIds = value.map(Number).filter((id) => Number.isInteger(id) && id > 0)
  },
})
// Soft-prune group/model selections that fall outside the platform cascade.
// Do NOT wipe when options are temporarily empty (loading); only drop invalid ids.
watch(
  [groupOptions, modelOptions],
  () => {
    if (groupOptions.value.length > 0) {
      const allowed = new Set(groupOptions.value.map((item) => item.value))
      const next = filter.value.groupIds.filter((id) => allowed.has(String(id)))
      if (next.length !== filter.value.groupIds.length) {
        filter.value.groupIds = next
      }
    }
    if (modelOptions.value.length > 0) {
      const allowed = new Set(modelOptions.value.map((item) => item.value))
      const next = filter.value.models.filter((model) => allowed.has(model))
      if (next.length !== filter.value.models.length) {
        filter.value.models = next
      }
    }
  },
  { flush: 'post' },
)
const activeRowsEmpty = computed(() =>
  activeTab.value === 'models'
    ? modelRows.value.length === 0
    : activeTab.value === 'errors'
      ? errorRows.value.length === 0
      : userRows.value.length === 0
)
/** First-upgrade backfill toward 90m/24h/7d/30d; banner hides when backend omits bootstrap. */
const bootstrapActive = computed(() => Boolean(snapshot.value?.coverage?.bootstrap?.active))
const bootstrapPercent = computed(() => {
  const raw = snapshot.value?.coverage?.bootstrap?.progress_percent
  if (typeof raw !== 'number' || Number.isNaN(raw)) return 0
  return Math.min(100, Math.max(0, Math.round(raw)))
})
const matrixRows = computed(() => {
  const items = matrix.value?.items || []
  // platform_group views should only show real groups, never bare platform placeholders.
  if (matrixGroupBy.value === 'platform_group' || matrixGroupBy.value === 'platform_group_model') {
    return items.filter((row) => row.group_id != null && Number(row.group_id) > 0)
  }
  return items
})

function csv(value: unknown) {
  return typeof value === 'string' ? value.split(',').filter(Boolean) : []
}
function parseRange(value: unknown): MonitorRange {
  return ['90m', '24h', '7d', '30d'].includes(String(value)) ? (value as MonitorRange) : '90m'
}
function parseMatrixGroupBy(value: unknown): MonitorMatrixGroupBy {
  const allowed: MonitorMatrixGroupBy[] = [
    'platform',
    'platform_group',
    'platform_model',
    'platform_group_model',
  ]
  return allowed.includes(value as MonitorMatrixGroupBy)
    ? (value as MonitorMatrixGroupBy)
    : 'platform_group'
}
function parseTab(value: unknown, allowUsers: boolean): Tab {
  const allowed: Tab[] = allowUsers ? ['models', 'errors', 'users'] : ['models', 'errors']
  return allowed.includes(value as Tab) ? (value as Tab) : 'models'
}
function parseHealthMode(value: unknown): HealthMode {
  const allowed: HealthMode[] = ['overall', 'success', 'ttft', 'cache']
  return allowed.includes(value as HealthMode) ? (value as HealthMode) : 'overall'
}
function parseTrendView(value: unknown): TrendView {
  return value === 'line' ? 'line' : 'pulse'
}
function syncQuery() {
  void router.replace({
    query: {
      range: filter.value.range,
      platform: filter.value.platforms.join(',') || undefined,
      group: filter.value.groupIds.join(',') || undefined,
      model: filter.value.models.join(',') || undefined,
      group_by: matrixGroupBy.value,
      health_mode: healthMode.value,
      trend_view: trendView.value === 'line' ? 'line' : undefined,
      tab: activeTab.value,
    },
  })
}
/** Dimensions catalog: range only — never re-filtered by platform/group/model selection. */
async function loadDimensions(signal?: AbortSignal, id = sequence) {
  if (!analytics.value) return
  const rangeOnly: MonitorFilter = {
    range: filter.value.range,
    platforms: [],
    groupIds: [],
    models: [],
  }
  const next = await api.getDimensions(rangeOnly, isAdmin.value, signal)
  if (id !== sequence) return
  dimensions.value = next
}

async function loadMetrics(signal?: AbortSignal, id = sequence) {
  const [nextSnapshot, nextMatrix] = await Promise.all([
    api.getSnapshot(filter.value, isAdmin.value, signal),
    api.getMatrix(filter.value, analytics.value ? matrixGroupBy.value : 'platform_group', isAdmin.value, signal, { recentSamples: !analytics.value }),
  ])
  if (id !== sequence) return
  snapshot.value = nextSnapshot
  matrix.value = nextMatrix
  scheduleAutoRefresh()
  await loadTab(signal, id)
}

async function reload(silent = true) {
  controller?.abort()
  const request = new AbortController()
  controller = request
  const id = ++sequence
  loadFailed.value = false
  refreshing.value = true
  if (!silent) loading.value = true
  try {
    // Catalog + metrics in parallel; catalog ignores dimension filters so options never shrink.
    await Promise.all([
      loadDimensions(request.signal, id),
      loadMetrics(request.signal, id),
    ])
  } catch (error) {
    if (id === sequence && !request.signal.aborted && (error as { name?: string }).name !== 'CanceledError') {
      loadFailed.value = true
      appStore.showError(extractApiErrorMessage(error, t('channelMonitorV2.loadFailed')))
    }
  } finally {
    if (id === sequence) {
      loading.value = false
      tabLoading.value = false
      refreshing.value = false
    }
  }
}

/** When only range changes, still refresh dimensions; dimension filters only re-load metrics. */
async function reloadMetricsOnly(silent = true) {
  controller?.abort()
  const request = new AbortController()
  controller = request
  const id = ++sequence
  loadFailed.value = false
  refreshing.value = true
  if (!silent) loading.value = true
  try {
    await loadMetrics(request.signal, id)
  } catch (error) {
    if (id === sequence && !request.signal.aborted && (error as { name?: string }).name !== 'CanceledError') {
      loadFailed.value = true
      appStore.showError(extractApiErrorMessage(error, t('channelMonitorV2.loadFailed')))
    }
  } finally {
    if (id === sequence) {
      loading.value = false
      tabLoading.value = false
      refreshing.value = false
    }
  }
}
let tabSequence = 0
async function loadTab(signal?: AbortSignal, id = sequence) {
  if (!analytics.value) return
  const tabRequest = ++tabSequence
  tabLoading.value = true
  try {
    if (activeTab.value === 'models') {
      const result = await api.getModels(filter.value, isAdmin.value, signal)
      if (id === sequence && tabRequest === tabSequence) modelRows.value = result.items || []
    } else if (activeTab.value === 'errors') {
      const result = await api.getErrors(filter.value, isAdmin.value, signal)
      if (id === sequence && tabRequest === tabSequence) errorRows.value = result.items || []
    } else if (showUserRanking.value) {
      const result = await api.getUsers(filter.value, isAdmin.value, signal)
      if (id === sequence && tabRequest === tabSequence) userRows.value = result.items || []
    } else {
      userRows.value = []
    }
  } catch (error) {
    if (id !== sequence || tabRequest !== tabSequence || signal?.aborted) return
    const e = error as { name?: string; code?: string }
    if (e?.name === 'AbortError' || e?.name === 'CanceledError' || e?.code === 'ERR_CANCELED') return
    appStore.showError(extractApiErrorMessage(error, t('channelMonitorV2.detailLoadFailed')))
  } finally {
    if (id === sequence && tabRequest === tabSequence) tabLoading.value = false
  }
}
function setRange(value: MonitorRange) {
  filter.value.range = value
}
function clearDimensions() {
  // Replace arrays so deep watch always fires and metrics reload full window.
  filter.value = {
    ...filter.value,
    platforms: [],
    groupIds: [],
    models: [],
  }
}
function scheduleAutoRefresh() {
  if (autoRefreshTimer) {
    window.clearInterval(autoRefreshTimer)
    autoRefreshTimer = null
  }
  const seconds = monitorRefreshSeconds(
    snapshot.value?.config?.refresh_interval_seconds,
    matrixRows.value,
    bootstrapActive.value,
  )
  clockNow.value = Date.now()
  nextRefreshAt.value = clockNow.value + seconds * 1000
  autoRefreshTimer = window.setInterval(() => {
    if (!document.hidden && !loading.value && !refreshing.value) {
      void reload(true)
    }
  }, seconds * 1000)
}
function drillModel(row: MonitorModelRow) {
  filter.value.platforms = [row.platform]
  filter.value.models = [row.model]
}
function formatRate(value: number) {
  return formatMonitorThroughput(value)
}
function exactRate(value: number) {
  return Intl.NumberFormat(locale.value || undefined, { maximumFractionDigits: 2 }).format(value || 0)
}
function formatTps(tpm: number | null | undefined) {
  return formatMonitorTokensPerSecond(tpm)
}
function exactTps(tpm: number | null | undefined) {
  return Intl.NumberFormat(locale.value || undefined, { maximumFractionDigits: 3 }).format(
    tokensPerSecondFromTpm(tpm),
  )
}
function formatPercent(value: number) {
  return formatMonitorPercent(value)
}
function formatMs(value: number | null) {
  return formatMonitorMs(value)
}
function ttftCellState(state: HealthState | undefined, metric: { p50_ms: number | null; sample_count?: number }) {
  return ttftDisplayState(state, metric)
}
function latencyDetail(metric: {
  p50_ms: number | null
  p90_ms?: number | null
  p95_ms: number | null
  avg_ms?: number | null
}) {
  return formatLatencyPrivacy(metric.p50_ms, metric.p90_ms, metric.avg_ms, metric.p95_ms)
}
/** KPI secondary: AVG · P90 under the P50 primary value. */
function latencyKpiSecondary(metric: {
  p90_ms?: number | null
  p95_ms: number | null
  avg_ms?: number | null
}) {
  return formatLatencyKpiSecondary(metric.avg_ms, metric.p90_ms, metric.p95_ms)
}
function formatTime(value: string) {
  return new Intl.DateTimeFormat(locale.value || undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}
function statusDot(health?: MonitorHealth | HealthState) {
  if (!health || typeof health === 'string') {
    return `status-dot health-${health || 'unknown'}`
  }
  // Prefer multi-band score when available; otherwise fall back to the coarse
  // overall state for mixed-version/older payloads.
  const klass =
    health.score != null
      ? healthScoreClass(health, 'overall', 0)
      : `health-${health.overall || 'unknown'}`
  return `status-dot ${klass}`
}
function errorLabel(value: string) {
  const key = `channelMonitorV2.errorCategories.${value}`
  return te(key) ? t(key) : monitorErrorCategoryLabel(value)
}
function toggleError(category: string) {
  const next = new Set(expandedErrors.value)
  if (next.has(category)) next.delete(category)
  else next.add(category)
  expandedErrors.value = next
}

let lastRange: MonitorRange = filter.value.range
watch(
  filter,
  () => {
    syncQuery()
    const rangeChanged = filter.value.range !== lastRange
    lastRange = filter.value.range
    if (rangeChanged) void reload(true)
    else void reloadMetricsOnly(true)
  },
  { deep: true }
)
watch(matrixGroupBy, () => {
  syncQuery()
  void reloadMetricsOnly(true)
})
watch(healthMode, syncQuery)
watch(trendView, syncQuery)
watch(activeTab, () => {
  syncQuery()
  void loadTab()
})
watch(showUserRanking, (allowed) => {
  if (!allowed && activeTab.value === 'users') {
    activeTab.value = 'models'
  }
})
watch(analytics, () => { void reload(false) })
onMounted(() => {
  clockTimer = setInterval(() => { clockNow.value = Date.now() }, 1000)
  void reload(false)
})
onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer)
  controller?.abort()
  if (autoRefreshTimer) window.clearInterval(autoRefreshTimer)
})
</script>

<style scoped src="@/features/channel-monitor-v2/monitorTable.css"></style>
<style scoped src="@/features/channel-monitor-v2/health.css"></style>
<style scoped>
.monitor-tools, .monitor-tools-end { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 8px; }
.monitor-tools-end { margin-left: auto; gap: 10px; }
tr[aria-current='true'] td { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
@media (max-width: 767px) { .monitor-tools-end { width: 100%; margin-left: 0; } .monitor-tools-end .btn-icon { margin-left: auto; } }
</style>
