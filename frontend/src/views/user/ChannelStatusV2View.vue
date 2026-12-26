<template>
  <AppLayout>
    <template #actions>
      <button type="button" class="btn btn-secondary" data-testid="monitor-layout-toggle" @click="analytics = !analytics">
        {{ t(analytics ? 'channelMonitorV2.cards.showCards' : 'channelMonitorV2.cards.showAnalytics') }}
      </button>
    </template>
    <div class="open-page">
      <p v-if="loadFailed" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4">
        {{ t('channelMonitorV2.loadFailed') }}<button type="button" class="btn btn-secondary" :disabled="loading" @click="reload(false)">{{ t('common.retry') }}</button>
      </p>
      <UserStatusList v-if="!analytics && (!loadFailed || services.length)" v-model:query="search"
        :items="services" :loading="loading || refreshing" @refresh="reload(false)">
        <template #default="{ row }">
          <div class="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
            <span class="inline-flex items-center gap-2"><i class="h-2.5 w-2.5 rounded-full bg-[var(--ritel-leaf)]" />{{ t('channelMonitorV2.metrics.successRate') }} <strong>{{ successRate(row.metrics) }}</strong></span>
            <span class="inline-flex items-center gap-2"><i class="h-2.5 w-2.5 rounded-full bg-[var(--ritel-blue)]" />{{ t('channelMonitorV2.metrics.ttftP50') }} <strong>{{ formatMs(row.metrics.ttft.p50_ms) }}</strong></span>
          </div>
          <MonitorTrendChart v-if="row.buckets.some(bucket => hasMonitorSamples(bucket.metrics))" compact :trend="row.buckets" :coverage="matrix?.coverage || null" />
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-sm text-ink-muted">{{ t('channelMonitorV2.recent') }}</span>
            <button type="button" class="btn btn-ghost btn-sm" @click="openHistory(row)">{{ t('channelMonitorV2.history') }}</button>
          </div>
        </template>
        <template v-if="matrix?.coverage.data_through" #footer>
          <p class="text-sm tabular-nums text-ink-muted">{{ t('channelMonitorV2.updatedTo', { time: formatTimestamp(matrix.coverage.data_through) }) }}</p>
        </template>
      </UserStatusList>
      <TablePageLayout v-else-if="analytics">
        <template #filters>
          <FilterBar :active="activeFilters" :submittable="false" :resettable="false">
            <select v-model="filter.range" class="input native-select-pill !basis-24" :aria-label="t('channelMonitorV2.timeRange')">
              <option v-for="option in ranges" :key="option.value" :value="option.value">{{ option.label }}</option>
            </select>
            <template #more>
              <div class="monitor-tools col-span-full">
                <FilterMultiSelect v-model="filter.platforms" :label="t('channelMonitorV2.filters.platform')" :all-label="t('channelMonitorV2.filters.allPlatforms')" :options="platformOptions" />
                <FilterMultiSelect v-model="selectedGroupIds" :label="t('channelMonitorV2.filters.group')" :all-label="t('channelMonitorV2.filters.allGroups')" :options="groupOptions" />
                <FilterMultiSelect v-model="filter.models" :label="t('channelMonitorV2.filters.model')" :all-label="t('channelMonitorV2.filters.allModels')" :options="modelOptions" />
                <button v-if="activeFilters" type="button" class="btn btn-ghost btn-sm ml-auto" @click="clearDimensions">{{ t('common.reset') }}</button>
              </div>
            </template>
            <template #tools>
              <RefreshButton :spinning="loading || refreshing" :disabled="loading" @click="reload(false)" />
            </template>
          </FilterBar>
        </template>
        <template #table>
          <div class="open-page">
            <section v-if="bootstrapActive" class="card card-tone-blue grid gap-3 p-6" role="status" aria-live="polite">
              <p class="flex flex-wrap justify-between gap-2"><strong>{{ t('channelMonitorV2.bootstrap.title') }}</strong><span class="tabular-nums">{{ t('channelMonitorV2.bootstrap.progress', { percent: bootstrapPercent }) }}</span></p>
              <WavyProgress :value="bootstrapPercent" :label="t('channelMonitorV2.bootstrap.working')" />
            </section>
            <section class="grid min-w-0 gap-3">
              <div class="monitor-tools">
                <SegmentedControl v-model="trendView" :options="trendOptions" :label="t('channelMonitorV2.trendView.label')" />
                <template v-if="trendView === 'pulse'">
                  <select v-model="healthMode" class="input native-select-pill !w-auto" :aria-label="t('channelMonitorV2.healthMode.label')">
                    <option v-for="option in healthModeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                  </select>
                  <select v-model="matrixGroupBy" class="input native-select-pill !w-auto" :aria-label="t('channelMonitorV2.groupBy.label')">
                    <option v-for="option in matrixGroupOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                  </select>
                </template>
              </div>
              <MonitorStatusCards
                v-if="trendView === 'channels'"
                :show-group-details="isAdmin"
                :items="matrix?.items || []"
                :coverage="matrix?.coverage"
                :loading="loading"
                :now="clockNow"
                :platform-order="cardPlatformOrder"
                :timeline-mode="cardTimelineMode"
              />
              <MonitorTrendChart v-else-if="trendView === 'line'" :trend="snapshot?.trend || []" :coverage="snapshot?.coverage || null" :loading="loading && !snapshot" />
              <RelayPulseMatrix v-else-if="matrix" :show-group-details="isAdmin" :rows="matrixRows" :coverage="matrix.coverage" :health-mode="healthMode" :show-throughput="showThroughput" />
              <div v-else-if="loading" class="skeleton h-80 !rounded-[36px]" role="status" aria-busy="true" :aria-label="t('common.loading')" />
            </section>

            <div v-if="snapshot" class="flex flex-wrap items-center gap-3 text-sm text-ink-muted">
              <span v-if="snapshot.coverage.data_through" class="tabular-nums">{{ t('channelMonitorV2.updatedTo', { time: formatTimestamp(snapshot.coverage.data_through) }) }}</span>
              <span v-if="!snapshot.coverage.coverage_complete && !bootstrapActive" class="badge badge-warning">{{ t('channelMonitorV2.partialCoverage') }}</span>
            </div>
            <section v-if="snapshot" class="open-metric-strip" :aria-label="t('channelMonitorV2.summaryAria')">
              <MetricCell
                :label="t('channelMonitorV2.metrics.successRate')"
                :value="successRate(snapshot.metrics)"
                :detail="hasMonitorSamples(snapshot.metrics) ? t('channelMonitorV2.metrics.errorRateValue', { value: formatPercent(snapshot.metrics.error_rate) }) : ''"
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
                :value="hasMonitorSamples(snapshot.metrics) ? formatPercent(snapshot.metrics.cache_rate) : '—'"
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

            <section class="grid min-w-0 gap-4">
              <SegmentedControl v-model="activeTab" :options="tabs" :label="t('channelMonitorV2.tabs.aria')" />
              <p v-if="tabFailed" role="alert" class="flex flex-wrap items-center gap-2">
                {{ t('channelMonitorV2.detailLoadFailed') }}
                <button type="button" class="btn btn-secondary btn-sm" @click="loadTab()">{{ t('common.retry') }}</button>
              </p>
              <LoadingRegion v-else-if="tabLoading && activeRowsEmpty" class="grid gap-1"><div v-for="i in 4" :key="i" class="skeleton h-14" /></LoadingRegion>
              <EmptyState v-else-if="activeRowsEmpty" :title="bootstrapActive ? t('channelMonitorV2.bootstrap.title') : t('channelMonitorV2.empty.title')" />

              <div v-else-if="activeTab === 'errors'" class="segmented" :aria-busy="tabLoading">
                <template v-for="row in errorRows" :key="row.category">
                  <component :is="isAdmin && row.details?.length ? 'details' : 'div'" :class="row.ignored ? 'text-ink-muted' : ''">
                    <component :is="isAdmin && row.details?.length ? 'summary' : 'div'" class="segmented-row">
                      <span class="min-w-0 flex-1 font-medium sm:flex-none sm:basis-52">{{ errorLabel(row.category) }}<span v-if="row.ignored" class="badge badge-gray ml-2">{{ t('channelMonitorV2.ignored') }}</span></span>
                      <QuotaBar class="hidden min-w-0 flex-1 sm:flex" :value="row.rate * 100" :label="errorLabel(row.category)" />
                      <span class="w-16 shrink-0 text-right tabular-nums">{{ formatPercent(row.rate) }}</span>
                    </component>
                    <div v-if="isAdmin && row.details?.length" class="grid gap-3 px-5 pb-5">
                      <div v-for="(detail, index) in row.details" :key="index">
                        <p class="flex flex-wrap gap-x-3 text-ink-muted">
                          <strong class="text-ink">{{ detail.platform ? providerLabel(detail.platform) : '-' }} · {{ detail.model || '-' }}</strong>
                          <span v-if="detail.status_code">{{ t('channelMonitorV2.errorDetail.http', { code: detail.status_code }) }}</span>
                          <span v-if="detail.upstream_status_code">{{ t('channelMonitorV2.errorDetail.upstream', { code: detail.upstream_status_code }) }}</span>
                          <span class="ml-auto tabular-nums">×{{ detail.count }}</span>
                        </p>
                        <p class="break-words">{{ detail.message || detail.error_type || t('channelMonitorV2.errorDetail.noMessage') }}</p>
                      </div>
                    </div>
                  </component>
                </template>
              </div>
              <DataTable v-else :key="activeTab" :columns="columns" :loading="tabLoading" :data="activeTab === 'models' ? modelRows : userRows"
                :row-key="rowKey" :clickable-rows="activeTab === 'models'" :row-attrs="row => ({ 'aria-current': row.is_self || undefined })" @row-click="drillModel">
                <template #cell-model="{ row }">
                  <button type="button" class="min-h-11 text-left font-semibold hover:underline [overflow-wrap:anywhere]" :aria-label="`${providerLabel(row.platform)} / ${row.platform} / ${row.model}`" @click.stop="drillModel(row)">
                    <span :class="statusDot(row.health)" aria-hidden="true" /> {{ modelName(row.model) }}
                    <span class="cell-note">{{ providerLabel(row.platform) }}</span>
                  </button>
                </template>
                <template #cell-rank="{ row }"><MonitorRankBadge :rank="row.rank" /></template>
                <template #cell-user="{ row }">
                  <strong>{{ row.display_label }}</strong><span v-if="row.is_self" class="badge badge-primary ml-2">{{ t('channelMonitorV2.currentUser') }}</span>
                </template>
                <template #cell-successRate="{ row }">{{ successRate(row.metrics) }}</template>
                <template #cell-ttftP50="{ row }"><span :title="latencyDetail(row.metrics.ttft)">{{ formatMs(row.metrics.ttft.p50_ms) }}</span></template>
                <template #cell-tps="{ row }"><span :title="exactTps(row.metrics.tpm)">{{ formatTps(row.metrics.tpm) }}</span></template>
                <template #cell-cacheRate="{ row }">{{ hasMonitorSamples(row.metrics) ? formatPercent(row.metrics.cache_rate) : '—' }}</template>
                <template #cell-rpm="{ row }">{{ formatRate(row.metrics.rpm) }}</template>
              </DataTable>
            </section>
          </div>
        </template>
      </TablePageLayout>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { useI18n } from 'vue-i18n'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import WavyProgress from '@/components/brand/WavyProgress.vue'
import UserStatusList from '@/features/channel-monitor-v2/UserStatusList.vue'
import { recentModelState } from '@/features/channel-monitor-v2/modelStatus'
import { formatTimestamp } from '@/utils/consoleDisplay'
import FilterMultiSelect from '@/features/channel-monitor-v2/FilterMultiSelect.vue'
import MonitorStatusCards from '@/features/channel-monitor-v2/MonitorStatusCards.vue'
import { hasMonitorSamples, monitorRefreshSeconds } from '@/features/channel-monitor-v2/monitorCards'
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
  MonitorMetric,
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
type TrendView = 'pulse' | 'line' | 'channels'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const appStore = useAppStore()
const { t, te, locale } = useI18n()
const { providerLabel } = useChannelMonitorFormat()
const analytics = ref(['range', 'platform', 'group', 'model', 'group_by', 'health_mode', 'trend_view', 'tab'].some(key => route.query[key] != null))
const search = ref('')
const clockNow = ref(Date.now())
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
  { value: 'channels' as TrendView, label: t('channelMonitorV2.channels') },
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
const trendView = ref<TrendView>(analytics.value ? parseTrendView(route.query.trend_view) : 'channels')
const dimensions = ref<MonitorDimensions>({ platforms: [], groups: [], models: [] })
const snapshot = ref<MonitorSnapshot | null>(null)
// Use the configured platform order without requesting the filter catalog on entry.
const cardPlatformOrder = computed(() => monitorCardPlatformOrder(snapshot.value?.config?.platforms))
const cardTimelineMode = computed(() => snapshot.value?.config?.card_timeline_mode === 'samples' ? 'samples' : 'windows')
const matrix = ref<MonitorMatrixResponse | null>(null)
const modelRows = ref<MonitorModelRow[]>([])
const errorRows = ref<MonitorErrorRow[]>([])
const userRows = ref<MonitorUserRow[]>([])
const loadFailed = ref(false)
const loading = ref(false)
const tabLoading = ref(false)
const tabFailed = ref(false)
const refreshing = ref(false)
let controller: AbortController | null = null
let sequence = 0
let autoRefreshTimer: number | null = null

const activeFilters = computed(() => [filter.value.platforms, filter.value.groupIds, filter.value.models].filter(values => values.length).length)
const columns = computed(() => {
  const identity = activeTab.value === 'models' ? [{ key: 'model', label: t('channelMonitorV2.table.platformModel') }]
    : [{ key: 'rank', label: t('channelMonitorV2.table.rank'), width: 86 }, { key: 'user', label: t('channelMonitorV2.table.user') }]
  const metrics = ['successRate', 'ttftP50', 'cacheRate']
  if (showThroughput.value) metrics.push('tps', 'rpm')
  return [...identity, ...metrics.map(key => ({ key, label: t(`channelMonitorV2.metrics.${key}`), primary: key !== 'tps' && key !== 'rpm' }))]
})
function rowKey(row: MonitorModelRow | MonitorUserRow) {
  return 'model' in row ? `${row.platform}:${row.model}` : row.user_id || row.display_label
}
function modelName(value: string) {
  return value === '__other__' ? t('channelMonitorV2.otherModels') : value
}
function successRate(metrics: MonitorMetric) {
  return hasMonitorSamples(metrics) ? formatPercent(1 - metrics.error_rate) : '—'
}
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
  () => filter.value.platforms,
  () => {
    if (!analytics.value) return
    if (groupOptions.value.length > 0) {
      const allowed = new Set(groupOptions.value.map((item) => item.value))
      const next = filter.value.groupIds.filter((id) => allowed.has(String(id)))
      if (next.length !== filter.value.groupIds.length) {
        filter.value.groupIds = next
      }
    }
    if (modelOptions.value.length > 0 && dimensions.value.models.some(item => filter.value.models.includes(item.value))) {
      const allowed = new Set(modelOptions.value.map((item) => item.value))
      const next = filter.value.models.filter((model) => allowed.has(model))
      if (next.length !== filter.value.models.length) {
        filter.value.models = next
      }
    }
  },
  { deep: true },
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
const services = computed(() => {
  const data = matrix.value
  if (!data || data.group_by !== 'platform_model') return []
  const order = cardPlatformOrder.value
  const rank = (name: string) => order.includes(name) ? order.indexOf(name) : order.length
  return data.items.flatMap(row => row.model ? [{
    key: `${row.platform}:${row.model}`, provider: row.platform, channel: providerLabel(row.platform),
    platform: row.platform, model: row.model, title: modelName(row.model), metrics: row.metrics, buckets: row.buckets,
    state: recentModelState(row, data.coverage, clockNow.value),
  }] : []).sort((a, b) => rank(a.platform) - rank(b.platform))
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
  return value === 'line' || value === 'channels' ? value : 'pulse'
}
function syncQuery() {
  void router.replace({
    query: !analytics.value ? {} : {
      range: scope.value.range,
      platform: scope.value.platforms || undefined,
      group: scope.value.groups || undefined,
      model: scope.value.models || undefined,
      group_by: scope.value.grouping,
      health_mode: healthMode.value,
      trend_view: scope.value.trend === 'pulse' ? undefined : scope.value.trend,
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
  // Historical filters belong only to analytics. The overview always reads recent model traffic.
  const target: MonitorFilter = analytics.value ? { ...filter.value } : { range: '90m', platforms: [], groupIds: [], models: [] }
  const channels = analytics.value && trendView.value === 'channels'
  const groupBy = !analytics.value ? 'platform_model' : channels ? 'platform_group' : matrixGroupBy.value
  const [nextSnapshot, nextMatrix] = await Promise.all([
    api.getSnapshot(target, isAdmin.value, signal),
    analytics.value && trendView.value === 'line' ? null : api.getMatrix(target, groupBy, isAdmin.value, signal, { recentSamples: channels }),
  ])
  if (id !== sequence) return
  snapshot.value = nextSnapshot
  matrix.value = nextMatrix
  scheduleAutoRefresh()
}

async function reload(silent = true, catalog = true) {
  controller?.abort()
  const request = new AbortController()
  controller = request
  const id = ++sequence
  loadFailed.value = false
  refreshing.value = true
  loading.value = !silent
  try {
    // Catalog + metrics in parallel; catalog ignores dimension filters so options never shrink.
    await Promise.all([
      catalog && loadDimensions(request.signal, id),
      loadMetrics(request.signal, id),
      loadTab(request.signal, id),
    ])
  } catch (error) {
    if (id === sequence && !request.signal.aborted && (error as { name?: string }).name !== 'CanceledError') {
      loadFailed.value = true
      appStore.showError(extractApiErrorMessage(error, t('channelMonitorV2.loadFailed')))
    }
  } finally {
    if (id === sequence) {
      loading.value = false
      refreshing.value = false
    }
  }
}

let tabSequence = 0
async function loadTab(signal?: AbortSignal, id = sequence) {
  if (!analytics.value) {
    tabLoading.value = false
    return
  }
  const tabRequest = ++tabSequence
  tabLoading.value = true
  tabFailed.value = false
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
    tabFailed.value = true
  } finally {
    if (id === sequence && tabRequest === tabSequence) tabLoading.value = false
  }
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
    matrix.value?.items || [],
    bootstrapActive.value,
  )
  clockNow.value = Date.now()
  autoRefreshTimer = window.setInterval(() => {
    if (!document.hidden && !loading.value && !refreshing.value) {
      void reload(true)
    }
  }, seconds * 1000)
}
function drillModel(row: MonitorModelRow) {
  filter.value = { ...filter.value, platforms: [row.platform], models: [row.model] }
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
function openHistory(row: { platform: string; model: string }) {
  filter.value = { range: '90m', platforms: [row.platform], groupIds: [], models: [row.model] }
  trendView.value = 'line'
  analytics.value = true
  activeTab.value = 'models'
}
// Batch drilldown and view changes into a single reload. Tab-only changes
// keep the chart and the catalog, even if the previous tab is still loading.
const scope = computed(() => ({
  analytics: analytics.value,
  range: filter.value.range,
  platforms: filter.value.platforms.join(','),
  models: filter.value.models.join(','),
  groups: filter.value.groupIds.join(','),
  grouping: matrixGroupBy.value,
  trend: trendView.value,
}))
watch([scope, activeTab], ([current], [previous]) => {
  syncQuery()
  if (current === previous) {
    void loadTab(controller?.signal)
    return
  }
  matrix.value = null
  snapshot.value = null
  modelRows.value = []
  errorRows.value = []
  userRows.value = []
  void reload(false, current.analytics !== previous.analytics || current.range !== previous.range)
})
watch(healthMode, syncQuery)
watch(showUserRanking, (allowed) => {
  if (!allowed && activeTab.value === 'users') {
    activeTab.value = 'models'
  }
})
onMounted(() => {
  clockTimer = setInterval(() => { clockNow.value = Date.now() }, 15_000)
  void reload(false)
})
onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer)
  sequence++
  controller?.abort()
  if (autoRefreshTimer) window.clearInterval(autoRefreshTimer)
})
</script>

<style scoped src="@/features/channel-monitor-v2/health.css"></style>
<style scoped>
.monitor-tools { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 8px; }
:deep([aria-current='true'].table-row td) { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
</style>
