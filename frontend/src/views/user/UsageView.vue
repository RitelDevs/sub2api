<template>
  <AppLayout :show-page-title="false" appearance="prism" wide>
    <div class="open-page usage-prism" :class="{ 'usage-records': usageView === 'records' }">
      <component :is="prismAnalysis ? PrismAnalytics : 'div'" v-bind="prismAnalysis ? analyticsProps : {}" :class="{ 'usage-classic-top': !prismAnalysis }"
        @range="choosePreset" @records="openPrismRecords" @retry="retryAnalytics" @update:metric="prismMetric = $event">
      <header v-if="!prismAnalysis" class="usage-top-heading"><AppHeading variant="page" as="h1">{{ consoleCopy[usageView] }}</AppHeading>
        <button type="button" class="usage-prism-link" @click="openPrismAnalysis"><Icon name="arrowLeft" size="xs" /> {{ prismText.title }}</button>
      </header>
      <span v-if="showUsageControls && appStore.cachedPublicSettings?.teams_enabled === true && !authStore.isSimpleMode" class="inline-flex items-center gap-2">
        <RouterLink to="/teams?tab=usage" class="text-sm font-medium text-primary-700 hover:underline dark:text-primary-300" data-testid="team-usage-shortcut">
          {{ t('teams.workspace.teamUsage') }} →
        </RouterLink>
        <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.teamReports" :user-id="authStore.user?.id" />
      </span>
      <details v-if="showUsageControls" class="usage-filters" @toggle="onFilterToggle">
        <summary><Icon name="filter" size="xs" /> {{ prismText.filters }} <small v-if="prismScope">{{ prismScope }}</small><Icon name="chevronDown" size="xs" /></summary>
        <div v-if="filterFailures.length" class="flex flex-wrap items-center gap-2 text-sm" role="alert">
          <span v-for="failure in filterFailures" :key="failure.message">{{ failure.message }}</span>
          <button type="button" class="btn btn-secondary" @click.stop="retryFilterOptions">{{ t('common.retry') }}</button>
        </div>
        <div class="filter-controls usage-filter-controls">
          <div class="usage-date-filter">
            <span class="input-label">{{ t('admin.dashboard.timeRange') }}</span>
            <DateRangePicker data-field-role="filter" :aria-label="t('admin.dashboard.timeRange')"
              enable-time
              rolling24-hours
              :preset="selectedPreset"
              :start-date="startDate"
              :end-date="endDate"
              @change="onDateRangeChange"
            />
          </div>
          <div class="usage-filter-field">
            <label :id="'field-' + fieldLabelScope + '-5'" class="input-label">{{ keyFilterLabel }}</label>
            <Select ref="keySelect" :aria-labelledby="'field-' + fieldLabelScope + '-5'" :aria-label="keyFilterLabel" :model-value="filters.api_key_id"
              :placeholder="keyLabel || apiKeyOptions[0].label" :options="apiKeyOptions" :loading="keysLoading" searchable
              @open="keyDirectory.loadMore" @close="keyDirectory.cancel()"
              @update:model-value="setFilter(filters, 'api_key_id', $event)" />
          </div>
          <template v-if="activeTab === 'errors'">
            <div class="usage-filter-field">
              <label :id="'field-' + fieldLabelScope + '-2'" class="input-label">{{ t('usage.errors.model') }}</label>
              <Select :aria-labelledby="'field-' + fieldLabelScope + '-2'" :aria-label="t('usage.errors.model')"
                :model-value="filters.model"
                :options="errorModelOptions"
                searchable
                creatable
                clearable
                :placeholder="t('usage.errors.modelPlaceholder')"
                @update:model-value="setFilter(filters, 'model', $event)"
              />
            </div>
            <div class="usage-filter-field">
              <label :id="'field-' + fieldLabelScope + '-3'" class="input-label">{{ t('usage.errors.category') }}</label>
              <Select :aria-labelledby="'field-' + fieldLabelScope + '-3'" :aria-label="t('usage.errors.category')" :model-value="errorFilter.category"
                :options="errorCategoryOptions" @update:model-value="setFilter(errorFilter, 'category', $event)" />
            </div>
            <div class="usage-filter-field">
              <label :id="'field-' + fieldLabelScope + '-4'" class="input-label">{{ t('usage.errors.status') }}</label>
              <Select :aria-labelledby="'field-' + fieldLabelScope + '-4'" :aria-label="t('usage.errors.status')" :model-value="errorFilter.status_code"
                :options="errorStatusOptions" @update:model-value="setFilter(errorFilter, 'status_code', $event)" />
            </div>
          </template>
          <template v-else>
            <div class="usage-filter-field">
              <label :id="'field-' + fieldLabelScope + '-6'" class="input-label">{{ t('usage.model') }}</label>
              <Select ref="modelSelect" :aria-labelledby="'field-' + fieldLabelScope + '-6'" :aria-label="t('usage.model')" :model-value="filters.model"
                :placeholder="filters.model || t('admin.usage.allModels')" :options="modelOptions" searchable
                :loading="modelStatsLoading" :disabled="modelFilterFailed && modelOptions.length === 1"
                @open="loadRecordModels" @close="usageView === 'records' && cancelSection('models')"
                @update:model-value="setFilter(filters, 'model', $event)" />
            </div>

            <div class="usage-filter-field">
              <label :id="'field-' + fieldLabelScope + '-7'" class="input-label">{{ t('admin.usage.group') }}</label>
              <Select ref="groupSelect" :aria-labelledby="'field-' + fieldLabelScope + '-7'" :aria-label="t('admin.usage.group')" :model-value="filters.group_id"
                :placeholder="filters.group_id ? `#${filters.group_id}` : t('admin.usage.allGroups')" :options="groupOptions" :loading="!!groupRequest" searchable
                @open="loadGroupOptions" @update:model-value="setFilter(filters, 'group_id', $event)" />
            </div>
            <div class="usage-filter-field">
              <label :id="'field-' + fieldLabelScope + '-8'" class="input-label">{{ t('usage.type') }}</label>
              <Select :aria-labelledby="'field-' + fieldLabelScope + '-8'" :aria-label="t('usage.type')" :model-value="filters.request_type"
                :placeholder="t('admin.usage.allTypes')" :options="requestTypeOptions" @update:model-value="setFilter(filters, 'request_type', $event)" />
            </div>
            <div class="usage-filter-field">
              <label :id="'field-' + fieldLabelScope + '-9'" class="input-label">{{ t('usage.compactionFilter') }}</label>
              <Select :aria-labelledby="'field-' + fieldLabelScope + '-9'" :aria-label="t('usage.compactionFilter')" :model-value="filters.native_compaction_v2"
                :options="compactionOptions" @update:model-value="setFilter(filters, 'native_compaction_v2', $event)" />
            </div>
            <div v-if="subscriptionFeatureEnabled" class="usage-filter-field">
              <label :id="'field-' + fieldLabelScope + '-10'" class="input-label">{{ t('admin.usage.billingType') }}</label>
              <Select :aria-labelledby="'field-' + fieldLabelScope + '-10'" :aria-label="t('admin.usage.billingType')" :model-value="filters.billing_type"
                :options="billingTypeOptions" @update:model-value="setFilter(filters, 'billing_type', $event)" />
            </div>
            <div class="usage-filter-field">
              <label :id="'field-' + fieldLabelScope + '-11'" class="input-label">{{ t('admin.usage.billingMode') }}</label>
              <Select :aria-labelledby="'field-' + fieldLabelScope + '-11'" :aria-label="t('admin.usage.billingMode')" :model-value="filters.billing_mode"
                :options="billingModeOptions" @update:model-value="setFilter(filters, 'billing_mode', $event)" />
            </div>
          </template>

          <div v-if="usageView === 'analysis'" class="usage-granularity-filter">
            <span :id="'field-' + fieldLabelScope + '-12'" class="input-label">{{ t('admin.dashboard.granularity') }}</span>
            <Select :aria-labelledby="'field-' + fieldLabelScope + '-12'" :aria-label="t('admin.dashboard.granularity')" :model-value="granularity" :options="granularityOptions" @update:model-value="onGranularityChange" />
          </div>
          <div ref="sortToolbarTarget" class="inline-table-tools" />
          <div class="usage-filter-actions flex flex-wrap items-center gap-3">
            <button type="button" @click="refreshData('manual')" :disabled="refreshPending" class="btn btn-secondary">
              {{ t('common.refresh') }}
            </button>
            <button type="button" @click="resetFilters" class="btn btn-secondary">
              {{ t('common.reset') }}
            </button>
            <ColumnSettings
              v-if="usageView === 'records'"
              :columns="activeTab === 'errors' ? errOrderedColumns : orderedColumns"
              :hidden-columns="activeTab === 'errors' ? errHiddenColumns : hiddenColumns"
              :required-columns="activeTab === 'errors' ? ERR_ALWAYS_VISIBLE : ALWAYS_VISIBLE"
              @toggle="toggleCurrentColumn"
              @reorder="setCurrentColumnOrder"
              @reset="resetCurrentColumns"
            />
            <button v-if="usageView === 'records' && activeTab !== 'errors'" type="button" @click="exportToCSV" :disabled="exporting" class="btn btn-primary">
              {{ exporting ? t('usage.exporting') : t('usage.exportCsv') }}
            </button>
          </div>
        </div>
      </details>
      </component>

      <details v-if="prismAnalysis && usageStats" class="usage-prism-groups" :open="prismDetailsOpen" @toggle="prismDetailsOpen=($event.target as HTMLDetailsElement).open"><summary>{{ prismText.breakdown }}<Icon name="chevronDown" size="xs" aria-hidden="true" /></summary>
        <template v-if="prismDetailsOpen"><UsageStatsCards :stats="usageStats" :show-account-cost="false" :strike-standard-cost="true" />
          <p v-if="analyticsErrors.has('groups')" class="usage-chart-status" role="alert">
            {{ groupStats?.length ? consoleUiMessages(locale || 'en').refreshFailed : t('admin.groups.failedToLoad') }} <button type="button" @click="retryAnalytics('groups')">{{ t('common.retry') }}</button>
          </p>
          <p v-else-if="analyticsRequests.has('groups') && !groupStats?.length" class="usage-chart-status" role="status">{{ t('common.loading') }}</p>
          <component :is="charts.GroupDistributionChart" v-if="charts && groupStats?.length" v-model:metric="groupDistributionMetric" :group-stats="groupStats" :show-metric-toggle="true" :enable-breakdown="false" :show-account-cost="false" :start-date="startDate" :end-date="endDate" />
        </template>
      </details>
      <div v-if="needsCharts && !charts" class="usage-chart-status flex items-center gap-3 py-5">
        <template v-if="chartsFailed">
          <span role="alert">{{ t('dashboard.chartsLoadError') }}</span>
          <button type="button" class="btn btn-secondary" @click="loadCharts">{{ t('common.retry') }}</button>
        </template>
        <span v-else role="status">{{ t('common.loading') }}</span>
      </div>

      <div v-if="usageView === 'records'" ref="tabBar" class="flex scroll-mt-20 flex-wrap gap-2 border-b border-gray-200 dark:border-dark-700">
        <button class="tab" :class="{ 'tab-active': activeTab === 'usage' }" @click="switchToUsage">
          {{ t('usage.tabs.usage') }}
        </button>
        <button v-if="errorViewEnabled" class="tab" :class="{ 'tab-active': activeTab === 'errors' }" @click="switchToErrors">
          {{ t('usage.tabs.errors') }}
        </button>
        <div class="flex items-center gap-1">
          <button type="button" class="tab" :class="{ 'tab-active': activeTab === 'api' }" @click="switchToApi">{{ t('usageApi.title') }}</button>
          <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.usageRecordsApi" :user-id="authStore.user?.id" />
        </div>
      </div>

      <template v-if="usageView === 'records' && activeTab === 'usage'">
        <div class="usage-records-surface" data-companion-ledge>
        <UsageTable
          :toolbar-target="sortToolbarTarget"
          flat
          :data="displayUsageLogs"
          :expand-row-key="selectedRequest?.id"
          :support-enabled="supportEnabled"
          :loading="loading"
          :error="logsError"
          :columns="visibleColumns"
          @column-reorder="setColumnOrder"
          :server-side-sort="true"
          :show-account-billing="false"
          :show-upstream-endpoint="false"
          cache-rate-audience="user"
          :default-sort-key="sortState.sort_by"
          :default-sort-order="sortState.sort_order"
          @sort="handleSort"
          @ipGeoBatchFailed="handleIpGeoBatchFailed"
        >
          <template #time-action="{ row }">
            <button class="usage-receipt-action" type="button" aria-haspopup="dialog" :data-usage-receipt="row.id"
              :aria-current="selectedRequest?.id === row.id ? 'true' : undefined"
              :aria-label="`${receiptLabel} · ${row.model} · #${row.id}`" @click.stop="receipt?.show(row)">
              <Icon name="document" size="xs" aria-hidden="true" />{{ receiptLabel }}
            </button>
          </template>
          <template #billed-amount="{ row }">
            <span class="usage-billed-amount">{{ usageCharge(row.actual_cost) }}</span>
          </template>
        </UsageTable>
        </div>
        <UsageReceiptDialog :key="route?.fullPath" ref="receipt" :details-link="receiptDetails" />

        <InfiniteListSentinel
          :loading="loading || logsLoadingMore || logsRefreshing"
          :error="logsError"
          :has-more="logsHasMore"
          @load-more="loadMoreLogs"
          @retry="retryLogs"
        />
      </template>

      <div v-else-if="usageView === 'records' && activeTab === 'errors' && errorViewEnabled" class="usage-records-surface" data-companion-ledge>
      <UserErrorRequestsTable
        :toolbar-target="sortToolbarTarget"
        :rows="errorRows"
        :loading="errorLoading"
        :loading-more="errorsLoadingMore || errorsRefreshing"
        :has-more="errorsHasMore"
        :error="errorsError"
        :visible-column-keys="errVisibleColumnKeys"
        :primary-column-keys="errPrimaryColumnKeys"
        @column-reorder="setErrColumnOrder"
        :support-enabled="supportEnabled"
        :sort-by="errorSortBy"
        :sort-order="errorSortOrder"
        @sort="onErrorSort"
        @load-more="loadMoreErrors"
        @retry="retryErrors"
        @ipGeoBatchFailed="handleIpGeoBatchFailed"
      />
      </div>
      <UsageApiGuide v-if="activeTab === 'api'" />
    </div>
    <ExportProgressDialog
      :show="exportProgress.show"
      :progress="exportProgress.progress"
      :current="exportProgress.current"
      :total="exportProgress.total"
      estimated-time=""
      :notice="exportProgress.notice"
      @cancel="cancelExport"
    />
  </AppLayout>

</template>

<script setup lang="ts">
import { consoleUiMessages } from '@/i18n/consoleCopy'

import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import AppHeading from '@/components/common/AppHeading.vue'
import { getRolling24HourRange as getLast24HoursRangeDates, getDatePresetRange as calendarRange, getGranularityForRange, parseDateBoundary } from '@/utils/dateRange'
import { browserTimezone } from '@/utils/consoleDisplay'
import { useConsoleResume, type ConsoleResume } from '@/composables/useConsoleResume'
import { useUsageSections } from '@/composables/useUsageSections'
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch, inject } from 'vue'
import { centralAccountEnabled } from '@/utils/accountConfig'
import Icon from '@/components/icons/Icon.vue'
import { prismUsageText, usageMetrics, type PrismAnalyticsSections, type PrismRecordFilter, type PrismUsageMetric, type PrismUsagePreset } from '@/design/console/prism/workspace/analytics'
import { usageTrendRecordRange } from '@/utils/usageRate'
import { useI18n } from 'vue-i18n'
import { RouterLink, routeLocationKey, routerKey } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { isErrorLocation, isUsageDetailChange, usageViewForQuery } from '@/router/usageNavigation'
import { errorCategories, parseUsageLocation, usageIdFromQuery, usageLocationQuery } from './usageLocation'
import { useAppStore } from '@/stores/app'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import { keysAPI, usageAPI, userGroupsAPI } from '@/api'
import AppLayout from '@/components/layout/AppLayout.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import UsageStatsCards from '@/components/admin/usage/UsageStatsCards.vue'
import UsageTable from '@/components/admin/usage/UsageTable.vue'
import UsageReceiptDialog from '@/components/user/UsageReceiptDialog.vue'
import { usageCharge } from '@/components/user/dashboard/overviewRequests'
import UsageApiGuide from '@/components/usage/UsageApiGuide.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import UserErrorRequestsTable from '@/components/user/UserErrorRequestsTable.vue'
import { useTableColumns } from '@/composables/useTableColumns'
import ColumnSettings from '@/components/common/ColumnSettings.vue'
import { EXPORT_PAGE_SIZE, fetchAllExportPages, isExportAbortError } from '@/utils/pagedExport'
import { formatReasoningEffort } from '@/utils/format'
import { formatUsageCacheRate, showUsageCacheRate } from '@/utils/usageCacheRate'
import { showUpstreamResponseModelToUsers } from '@/utils/upstreamResponseModel'
import { getBillingModeLabel, getDisplayBillingMode as resolveDisplayBillingMode } from '@/utils/billingMode'
import { resolveUsageRequestType, requestTypeToLegacyStream } from '@/utils/usageRequestType'
import type {
  ApiKey,
  Group,
  GroupStat,
  ModelStat,
  TrendDataPoint,
  UsageLog,
  UsageQueryParams,
  UsageStatsResponse,
  UserErrorRequest,
} from '@/types'
import { COMMON_ERROR_STATUS_CODES, formatErrorStatusLabel } from '@/utils/errorBadges'

import ExportProgressDialog from '@/components/common/ExportProgressDialog.vue'

const { t, locale } = useI18n()
const sortToolbarTarget = ref<HTMLElement | null>(null)
const route = inject(routeLocationKey, undefined)
const router = inject(routerKey, undefined)
import PrismAnalytics from '@/design/console/prism/workspace/PrismAnalytics.vue'
const authStore = useAuthStore()
const selectedRequest = ref<UsageLog | null>(null)
const receipt = ref<InstanceType<typeof UsageReceiptDialog>>()
const receiptLabel = computed(() => consoleUiMessages(locale?.value ?? 'en').requestDetails.receipt)
const receiptDetails = (row: UsageLog) => ({
  path: '/usage',
  query: { ...route?.query, view: 'records', usage_id: row.id },
  hash: route?.hash,
})
const usageView = ref<'analysis' | 'records'>('records')
const consoleCopy = computed(() => consoleUiMessages(locale?.value ?? 'en').userUsage)
const prismText = computed(() => prismUsageText(locale?.value ?? 'en'))
const prismAnalysis = computed(() => usageView.value === 'analysis')
const prismMetric = ref<PrismUsageMetric>('total_tokens')
const prismDetailsOpen = ref(false)
const appStore = useAppStore()
const supportEnabled = computed(() => !authStore.isAdmin && !authStore.isObserver && resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.supportTickets))

type DistributionMetric = 'tokens' | 'actual_cost'

const usageStats = ref<UsageStatsResponse | null>(null)
const trendData = ref<TrendDataPoint[]>([])
const requestedModelStats = ref<ModelStat[]>([])
const groupStats = ref<GroupStat[]>()

type AnalyticsSection = keyof PrismAnalyticsSections | 'groups'
const { analyticsErrors, analyticsRequests, loadSection, cancelSection, cancelSections } = useUsageSections<AnalyticsSection>()
const modelStatsLoading = computed(() => analyticsRequests.has('models'))
// Spectrum draws the main chart itself. Chart.js is only needed for classic analysis or an expanded group chart.
const charts = shallowRef<typeof import('./usageCharts')>()
const chartsFailed = ref(false)
let chartsLoadingModule = false
const showGroupDetails = computed(() => prismAnalysis.value && prismDetailsOpen.value && !!usageStats.value)
const needsCharts = computed(() => showGroupDetails.value && !!groupStats.value?.length)
watch(showGroupDetails, visible => {
  if (!visible) cancelSection('groups')
  else if ((!groupStats.value || analyticsErrors.has('groups')) && !analyticsRequests.has('groups')) void loadChartData('groups')
})
watch(needsCharts, visible => {
  if (visible && !chartsFailed.value) void loadCharts()
})

async function loadCharts() {
  // Keep the current filters and disclosure open while only the failed assets retry.
  if (charts.value || chartsLoadingModule) return
  chartsLoadingModule = true
  chartsFailed.value = false
  try {
    charts.value = await import('./usageCharts')
  } catch {
    chartsFailed.value = true
  } finally {
    chartsLoadingModule = false
  }
}
const exporting = ref(false)
const exportProgress = reactive({ show: false, progress: 0, current: 0, total: 0, notice: '' })
let exportAbortController: AbortController | null = null
const errorSortBy = ref('created_at')
const errorSortOrder = ref<'asc' | 'desc'>('desc')
const errorFilter = ref<{ category: string; status_code: number | null }>({
  category: '',
  status_code: null,
})

// 模型候选取自当前已加载错误中出现过的模型；creatable 允许输入任意片段做后端模糊。
const errorModelOptions = computed<SelectOption[]>(() => {
  const seen = new Set<string>()
  const opts: SelectOption[] = []
  for (const r of errorRows.value) {
    if (r.model && !seen.has(r.model)) {
      seen.add(r.model)
      opts.push({ value: r.model, label: r.model })
    }
  }
  return opts
})

const errorCategoryOptions = computed<SelectOption[]>(() => [
  { value: '', label: t('usage.errors.allCategories') },
  ...errorCategories.map((c) => ({ value: c, label: t('usage.errors.categories.' + c) })),
])

// Status is the actual client HTTP boundary, including a failed stream whose
// headers were already committed as 200. Options must not depend on this page.
// 后端 status_code 过滤对全量生效,若只列当前页出现过的码,用户就选不到仅在后续页的码。
const errorStatusOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allStatuses') },
  { value: 200, label: t('usage.errors.http200StreamFailure') },
  ...COMMON_ERROR_STATUS_CODES.map((c) => ({ value: c, label: formatErrorStatusLabel(c, t) })),
])

const selectedPreset = ref<string | null>('last24Hours')
const viewerTimezone = ref(browserTimezone())
const getDatePresetRange = (preset: string) => preset === 'last24Hours' ? getLast24HoursRangeDates() : calendarRange(preset)
const defaultRange = getLast24HoursRangeDates()
const startDate = ref(defaultRange.start)
const endDate = ref(defaultRange.end)
const granularity = ref<'day' | 'hour'>(getGranularityForRange(startDate.value, endDate.value))

const groupDistributionMetric = ref<DistributionMetric>('tokens')
const tabBar = ref<HTMLElement | null>(null)
const activeTab = ref<'usage' | 'errors' | 'api'>('usage')
const showUsageControls = computed(() => activeTab.value === 'usage' || activeTab.value === 'errors')
let filtersOpen = false
watch([usageView, showUsageControls], () => { filtersOpen = false }, { flush: 'sync' })
const errorViewEnabled = computed(() => appStore.cachedPublicSettings?.allow_user_view_error_requests ?? false)
const includeCacheRate = computed(() => showUsageCacheRate(appStore.cachedPublicSettings, 'user'))
const includeUpstreamResponseModel = computed(() => showUpstreamResponseModelToUsers(appStore.cachedPublicSettings))

const filters = ref<UsageQueryParams>({
  request_type: undefined,
  native_compaction_v2: null,
  billing_type: null,
  billing_mode: null,
})

const sortState = reactive({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc',
})

const granularityOptions = computed<SelectOption[]>(() => [
  { value: 'day', label: t('admin.dashboard.day') },
  { value: 'hour', label: t('admin.dashboard.hour') },
])
const requestTypeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allTypes') },
  { value: 'ws_v2', label: t('usage.ws') },
  { value: 'live', label: t('usage.live') },
  { value: 'stream', label: t('usage.stream') },
  { value: 'sync', label: t('usage.sync') },
])
const compactionOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.allCompactionTypes') },
  { value: true, label: t('usage.compactionOnly') },
])
// 订阅功能关闭后只剩余额计费，「计费类型」筛选（余额/订阅）失去意义，整块隐藏。
const subscriptionFeatureEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription))
const billingTypeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allBillingTypes') },
  { value: 0, label: t('admin.usage.billingTypeBalance') },
  { value: 1, label: t('admin.usage.billingTypeSubscription') },
])
const billingModeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allBillingModes') },
  { value: 'token', label: t('admin.usage.billingModeToken') },
  { value: 'per_request', label: t('admin.usage.billingModePerRequest') },
  { value: 'image', label: t('admin.usage.billingModeImage') },
  { value: 'video', label: t('admin.usage.billingModeVideo') },
])

const keyDirectory = useInfiniteList<{ value: number; label: string }>({
  pageSize: 100,
  keyOf: option => option.value,
  async fetchPage(page, signal) {
    const data = await keysAPI.list(page, 100, undefined, { signal })
    return { ...data, items: data.items.map(key => ({ value: key.id, label: key.name })) }
  },
})
const keysLoading = computed(() => keyDirectory.loading.value || keyDirectory.loadingMore.value)
// Publish each page as it arrives. A failed or cancelled append resumes at that page.
watch(keyDirectory.page, () => {
  if (showUsageControls.value && filtersOpen) void keyDirectory.loadMore()
})
const summaryKey = shallowRef<Pick<ApiKey, 'id' | 'name'>>()
const groups = shallowRef<Group[]>()
const modelOptionValues = shallowRef<string[]>()

const keyFilterLabel = computed(() => t(activeTab.value === 'errors' ? 'usage.errors.keyName' : 'usage.apiKeyFilter'))
const apiKeyOptions = computed<SelectOption[]>(() => [
  { value: null, label: t(activeTab.value === 'errors' ? 'usage.errors.allKeys' : 'usage.allApiKeys') },
  ...keyDirectory.items.value,
])
const keyLabel = computed(() => {
  const id = filters.value.api_key_id
  if (!id) return ''
  return keyDirectory.items.value.find(key => key.value === id)?.label ||
    (summaryKey.value?.id === id ? summaryKey.value.name : `#${id}`)
})
const groupOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allGroups') },
  ...(groups.value ?? []).map((group) => ({ value: group.id, label: group.name })),
])
const modelOptions = computed<SelectOption[]>(() => {
  const names = new Set(modelOptionValues.value ?? (usageView.value === 'analysis' ? requestedModelStats.value.map(row => row.model) : []))
  if (filters.value.model) names.add(filters.value.model)
  return [
    { value: null, label: t('admin.usage.allModels') },
    ...Array.from(names).filter(Boolean).sort().map(model => ({ value: model, label: model })),
  ]
})

const prismScope = computed(() => [
  keyLabel.value,
  filters.value.model,
  activeTab.value === 'usage' && filters.value.group_id && (groups.value?.find(group => group.id === filters.value.group_id)?.name || `#${filters.value.group_id}`),
].filter(Boolean).join(' · '))
const recordRangeForBucket = computed(() => {
  const context = {
    window: { start: startDate.value, end: endDate.value, now: Date.now() }, granularity: granularity.value,
    serverTimezone: viewerTimezone.value,
  }
  const ranges = new Map<string, ReturnType<typeof usageTrendRecordRange>>()
  return (date: string) => {
    if (!ranges.has(date)) ranges.set(date, usageTrendRecordRange(date, context))
    return ranges.get(date)
  }
})
const analyticsProps = computed(() => {
  const state = (section: AnalyticsSection) => analyticsRequests.has(section) ? 'loading' : analyticsErrors.has(section) ? 'error' : 'ready'
  const sections: PrismAnalyticsSections = { stats: state('stats'), trend: state('trend'), models: state('models') }
  return {trend:trendData.value, models:requestedModelStats.value, stats:usageStats.value,
    start:startDate.value, end:endDate.value, preset:selectedPreset.value, granularity:granularity.value, sections,
    timezone: viewerTimezone.value, metric: prismMetric.value,
    canReadDate:(date:string) => !!recordRangeForBucket.value(date)}
})

const normalizedFilters = computed<UsageQueryParams>(() => {
  const requestType = filters.value.request_type
  const legacyStream = requestType ? requestTypeToLegacyStream(requestType) : filters.value.stream
  return {
    ...filters.value,
    start_date: startDate.value,
    end_date: endDate.value,
    timezone: viewerTimezone.value,
    stream: legacyStream === null ? undefined : legacyStream,
  }
})

const buildUsageListParams = (page: number, pageSize: number): UsageQueryParams => ({
  page,
  page_size: pageSize,
  ...normalizedFilters.value,
  sort_by: sortState.sort_by,
  sort_order: sortState.sort_order,
})

const {
  items: usageLogs, loading, loadingMore: logsLoadingMore, refreshing: logsRefreshing,
  total: logsTotal, error: logsError, hasMore: logsHasMore, clear: clearLogs,
  reset: loadLogs, loadMore: loadMoreLogs, retry: retryLogs, refresh: refreshLogs,
} = useInfiniteList<UsageLog>({
  pageSize: 50,
  keyOf: log => log.id,
  fetchPage: (page, signal) => usageAPI.query(buildUsageListParams(page, 50), { signal }),
})
const displayUsageLogs = computed(() => selectedRequest.value && !usageLogs.value.some(row => row.id === selectedRequest.value?.id)
  ? [selectedRequest.value, ...usageLogs.value]
  : usageLogs.value)
// An empty table already announces the failure next to its retry button.
watch(logsError, error => { if (error && displayUsageLogs.value.length) appStore.showError(t('usage.failedToLoad')) })

const loadStats = (force = false) => {
  // Historical reads share the initiating HTTP request across tabs. Pin live
  // reads to bypass even when the minute boundary passes during transit.
  const live = force || selectedPreset.value === 'last24Hours' || parseDateBoundary(endDate.value, true).getTime() > Date.now()
  const params = normalizedFilters.value
  return loadSection('stats', signal => live
    ? usageAPI.getStats({ ...params, nocache: 1 }, undefined, { signal })
    : usageAPI.getStats(params), stats => {
    if (![stats?.total_requests, stats?.total_tokens, stats?.total_actual_cost].every(Number.isFinite)) {
      throw new Error('Incomplete usage totals')
    }
    usageStats.value = stats
  })
}

function requireUsageRows<T extends TrendDataPoint | GroupStat | ModelStat>(rows: T[] | undefined, hasKey: (row: T) => boolean): T[] {
  const needsMetrics = usageView.value === 'analysis'
  const valid = (row: T) => hasKey(row) && (!needsMetrics || usageMetrics.every(metric => Number.isFinite(row[metric])))
  if (!Array.isArray(rows) || !rows.every(valid)) throw new Error('Incomplete usage series')
  return rows
}

// Narrowing to one model should preserve its siblings, but only in the same query scope.
watch([
  startDate, endDate, viewerTimezone, () => filters.value.api_key_id ?? null, () => filters.value.group_id ?? null,
  () => filters.value.request_type ?? null, () => filters.value.native_compaction_v2,
  () => filters.value.billing_type, () => filters.value.billing_mode,
], () => {
  modelOptionValues.value = undefined
}, { flush: 'sync' })

const loadModelStats = (force = false) => {
  // A filtered ranking is not the list of models the user can switch to.
  const model = usageView.value === 'analysis' ? filters.value.model : undefined
  return loadSection('models', signal => usageAPI.getDashboardModels({
    ...normalizedFilters.value,
    model,
    model_source: 'requested',
    ...(force ? { nocache: 1 } : {}),
  }, { signal }), response => {
    const rows = requireUsageRows(response.models, row => typeof row?.model === 'string')
    if (usageView.value === 'analysis') requestedModelStats.value = rows
    if (!model) modelOptionValues.value = rows.map(row => row.model)
  })
}

function loadRecordModels() {
  if (usageView.value === 'records' && !modelOptionValues.value && !modelStatsLoading.value) void loadModelStats()
}

// The server computes each requested series independently. Group stats only load when disclosed.
const loadChartData = (section: 'trend' | 'groups' = 'trend', force = false) => {
  const includeTrend = section === 'trend'
  const includeGroups = section === 'groups'
  return loadSection(section, signal => usageAPI.getDashboardSnapshotV2({
    ...normalizedFilters.value,
    granularity: granularity.value,
    include_trend: includeTrend,
    include_model_stats: false,
    include_group_stats: includeGroups,
    ...(force ? { nocache: 1 } : {}),
  }, { signal }), snapshot => {
    if (includeTrend && snapshot.partial_errors?.trend) throw new Error(snapshot.partial_errors.trend)
    if (includeGroups && snapshot.partial_errors?.groups) throw new Error(snapshot.partial_errors.groups)
    // Classic requests both series together. Validate both before replacing either chart.
    const trend = includeTrend ? requireUsageRows(snapshot.trend, row => typeof row?.date === 'string' && row.date.length > 0) : undefined
    const groups = includeGroups ? requireUsageRows(snapshot.groups, row => Number.isFinite(row?.group_id)) : undefined
    if (trend) trendData.value = trend
    if (groups) groupStats.value = groups
  })
}

function retryAnalytics(section?: AnalyticsSection) {
  const loaders = {
    stats: () => loadStats(),
    models: () => loadModelStats(),
    trend: () => loadChartData('trend'),
    groups: () => loadChartData('groups'),
  }
  for (const failed of analyticsErrors) {
    if (failed === 'groups' && !showGroupDetails.value) continue
    if (!section || section === failed) void loaders[failed]()
  }
}

let analysisScope: string | undefined
function loadUsageAnalytics(force = false) {
  cancelSections()
  if (usageView.value === 'records') return
  // A drill-down reuses this view. Keep just the last analysis while the same query refreshes.
  const scope = readScope()
  if (scope !== analysisScope) {
    analysisScope = scope
    usageStats.value = null
    requestedModelStats.value = []
    trendData.value = []
    groupStats.value = undefined
  }
  void loadModelStats(force)
  void loadStats(force)
  void loadChartData('trend', force)
  // An already open breakdown stays mounted during a refresh, so its visibility watcher won't fire.
  if (showGroupDetails.value) void loadChartData('groups', force)
  else groupStats.value = undefined
}

const applyFilters = () => {
  clearRequestDetail()
  syncLocation()
  reloadCurrentData()
}

function setFilter<T extends object, K extends keyof T>(target: T, key: K, value: T[K]) {
  // The URL omits unset filters, while the “all” option emits null.
  if ((target[key] ?? null) === (value ?? null)) return
  target[key] = value
  if (activeTab.value === 'errors') {
    syncLocation()
    void loadErrors()
  } else applyFilters()
}

const onGranularityChange = (value: 'day' | 'hour') => {
  if (value === granularity.value) return
  granularity.value = value
  analysisScope = readScope()
  trendData.value = []
  syncLocation()
  void loadChartData()
}

const refreshPending = computed(() => {
  if (usageView.value === 'analysis') return analyticsRequests.size > 0
  if (activeTab.value === 'errors') return errorLoading.value || errorsRefreshing.value
  return loading.value || logsRefreshing.value
})

let lastReadAt = Date.now()
function refreshData(source: 'manual' | ConsoleResume) {
  const range = selectedPreset.value ? getDatePresetRange(selectedPreset.value) : null
  const timezone = browserTimezone()
  const zoneChanged = timezone !== viewerTimezone.value
  if (source === 'resume' && !zoneChanged && selectedPreset.value === 'last24Hours' && range &&
      Math.floor(Date.parse(range.end) / 60000) === Math.floor(Date.parse(endDate.value) / 60000)) return
  const rangeChanged = range && (range.start !== startDate.value || range.end !== endDate.value)
  if (!rangeChanged && !zoneChanged) {
    if (source === 'resume') return
    // A fixed drill-down can still receive new records until its exclusive end.
    if (source === 'online' || (source === 'stale' && !range && parseDateBoundary(endDate.value, true).getTime() <= lastReadAt)) {
      if (activeTab.value === 'api') return
      if (logsError.value) void retryLogs()
      if (errorsError.value) void retryErrors()
      if (usageView.value === 'analysis') retryAnalytics()
      if (filtersOpen) retryFilterOptions()
      return
    }
  }

  // Keep the loaded pages during a rolling refresh, never under a different day or zone.
  const disjoint = rangeChanged && (
    parseDateBoundary(range.start) >= parseDateBoundary(endDate.value, true) ||
    parseDateBoundary(range.end, true) <= parseDateBoundary(startDate.value)
  )
  viewerTimezone.value = timezone
  if (rangeChanged) {
    startDate.value = range.start
    endDate.value = range.end
  }
  if (source === 'manual') syncLocation()
  const forceFresh = source === 'manual'
  if (zoneChanged || disjoint) return reloadCurrentData(forceFresh)
  if (activeTab.value === 'api') return
  lastReadAt = Date.now()
  if (activeTab.value === 'errors') {
    void refreshErrors()
    return
  }
  if (usageView.value === 'records') {
    modelOptionValues.value = undefined
    void refreshLogs()
  }
  loadUsageAnalytics(forceFresh)
}

let midnightTimer: ReturnType<typeof setTimeout> | undefined
function syncCalendar(reason?: ConsoleResume) {
  clearTimeout(midnightTimer)
  if (document.hidden) return
  const now = Date.now()
  midnightTimer = setTimeout(() => syncCalendar('resume'), new Date(now).setHours(24, 0, 0, 0) - now)
  if (reason) refreshData(reason)
}
useConsoleResume(syncCalendar, () => clearTimeout(midnightTimer))

const resetFilters = () => {
  const hasErrorFilters = activeTab.value === 'errors' && (errorFilter.value.category || errorFilter.value.status_code != null)
  if (!hasErrorFilters && !route?.query.usage_id && granularity.value === 'hour' && Object.values(filters.value).every(value => value == null)) {
    return choosePreset('last24Hours')
  }
  selectedPreset.value = 'last24Hours'
  const range = getLast24HoursRangeDates()
  startDate.value = range.start
  endDate.value = range.end
  filters.value = {
    request_type: undefined,
    native_compaction_v2: null,
    billing_type: null,
    billing_mode: null,
  }
  granularity.value = getGranularityForRange(range.start, range.end)
  if (activeTab.value === 'errors') {
    errorFilter.value = { category: '', status_code: null }
  }
  applyFilters()
}

const onDateRangeChange = (range: { startDate: string; endDate: string; preset: string | null }) => {
  if (range.startDate === startDate.value && range.endDate === endDate.value) {
    // A fixed range and a rolling preset can match today but diverge tomorrow.
    if (range.preset !== selectedPreset.value) {
      selectedPreset.value = range.preset
      syncLocation()
    }
    return
  }
  selectedPreset.value = range.preset
  startDate.value = range.startDate
  endDate.value = range.endDate
  granularity.value = getGranularityForRange(range.startDate, range.endDate)
  applyFilters()
}

function choosePreset(preset: PrismUsagePreset) {
  const range = getDatePresetRange(preset)
  if (range) onDateRangeChange({ startDate: range.start, endDate: range.end, preset })
}

function openPrismRecords(filter: PrismRecordFilter) {
  if (filter.date) {
    const range = recordRangeForBucket.value(filter.date)
    if (!range) return
    startDate.value = range.start
    endDate.value = range.end
    selectedPreset.value = null
  }
  if (filter.model) filters.value.model = filter.model
  usageView.value = 'records'
  activeTab.value = 'usage'
  applyFilters()
  document.getElementById('console-main')?.focus({preventScroll:true})
}

function openPrismAnalysis() {
  usageView.value = 'analysis'
  activeTab.value = 'usage'
  applyFilters()
  document.getElementById('console-main')?.focus({preventScroll:true})
}

const handleSort = (key: string, order: 'asc' | 'desc') => {
  sortState.sort_by = key
  sortState.sort_order = order
  syncLocation()
  void loadLogs()
}

const handleIpGeoBatchFailed = () => {
  appStore.showError(t('usage.ipGeo.batchFailed'))
}

const getRequestTypeExportText = (log: UsageLog): string => {
  const requestType = resolveUsageRequestType(log)
  if (requestType === 'cyber') return 'Cyber'
  if (requestType === 'live') return 'Live'
  if (requestType === 'ws_v2') return 'WS'
  if (requestType === 'stream') return 'Stream'
  if (requestType === 'sync') return 'Sync'
  return 'Unknown'
}

const getDisplayBillingMode = (
  row: Pick<UsageLog, 'billing_mode' | 'image_count'> | null | undefined
): string | null | undefined => resolveDisplayBillingMode(row)

const escapeCSVValue = (value: unknown): string => {
  if (value == null) return ''
  const str = String(value)
  const escaped = str.replace(/"/g, '""')
  if (str === '-') return str
  if (/^[=+\-@\t\r]/.test(str)) return `"\'${escaped}"`
  if (/[,"\n\r]/.test(str)) return `"${escaped}"`
  return str
}

const cancelExport = () => exportAbortController?.abort()

const exportToCSV = async () => {
  if (exporting.value) return
  if ((logsTotal.value ?? 0) === 0) {
    appStore.showWarning(t('usage.noDataToExport'))
    return
  }
  const controller = new AbortController()
  exportAbortController = controller
  exporting.value = true
  Object.assign(exportProgress, { show: true, progress: 0, current: 0, total: logsTotal.value ?? 0, notice: '' })
  try {
    const exportParams = buildUsageListParams(1, EXPORT_PAGE_SIZE)
    const allLogs = await fetchAllExportPages<UsageLog>({
      signal: controller.signal,
      fetchPage: (page, pageSize) => usageAPI.query({ ...exportParams, page, page_size: pageSize }, { signal: controller.signal }),
      onProgress: ({ fetched, total }) => {
        exportProgress.notice = ''
        exportProgress.current = fetched
        exportProgress.total = total
        exportProgress.progress = total > 0 ? Math.min(100, Math.round((fetched / total) * 100)) : 0
      },
      onRateLimited: ({ waitSeconds }) => {
        exportProgress.notice = t('usage.exportRateLimitedWait', { seconds: waitSeconds })
      },
    })
    if (allLogs.length === 0) {
      appStore.showWarning(t('usage.noDataToExport'))
      return
    }
    const headers = [
      'Time',
      'API Key Name',
      'Model',
      ...(includeUpstreamResponseModel.value ? ['Upstream Response Model'] : []),
      'Reasoning Effort',
      'Inbound Endpoint',
      'IP Address',
      'Type',
      'Billing Mode',
      'Input Tokens',
      'Output Tokens',
      'Cache Read Tokens',
      'Cache Creation Tokens',
      ...(includeCacheRate.value ? ['Cache Rate'] : []),
      'Rate Multiplier',
      'Billed Cost',
      'Original Cost',
      'First Token (ms)',
      'Duration (ms)',
    ]
    const rows = allLogs.map((log) => [
      log.created_at,
      log.api_key?.name || '',
      log.model,
      ...(includeUpstreamResponseModel.value ? [log.upstream_response_model?.trim() || ''] : []),
      formatReasoningEffort(log.reasoning_effort),
      log.inbound_endpoint || '',
      log.ip_address || '',
      getRequestTypeExportText(log),
      getBillingModeLabel(getDisplayBillingMode(log), t),
      log.input_tokens,
      log.output_tokens,
      log.cache_read_tokens,
      log.cache_creation_tokens,
      ...(includeCacheRate.value ? [formatUsageCacheRate(log) ?? ''] : []),
      log.rate_multiplier,
      log.actual_cost.toFixed(8),
      log.total_cost.toFixed(8),
      log.first_token_ms ?? '',
      log.duration_ms ?? '',
    ].map(escapeCSVValue))
    const csvContent = [
      headers.map(escapeCSVValue).join(','),
      ...rows.map((row) => row.join(',')),
    ].join('\n')
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `usage_${exportParams.start_date?.replace(/:/g, '-')}_to_${exportParams.end_date?.replace(/:/g, '-')}.csv`
    link.click()
    window.URL.revokeObjectURL(url)
    appStore.showSuccess(t('usage.exportSuccess'))
  } catch (error) {
    if (exportAbortController !== controller) return
    if (isExportAbortError(error)) {
      appStore.showInfo(t('usage.exportCancelled'))
    } else {
      console.error('CSV Export failed:', error)
      appStore.showError(t('usage.exportFailed'))
    }
  } finally {
    if (exportAbortController === controller) exportAbortController = null
    exporting.value = false
    exportProgress.show = false
  }
}

const ALWAYS_VISIBLE = ['created_at']
const ERR_ALWAYS_VISIBLE = ['status', 'created_at']

const allColumns = computed(() => [
  { key: 'created_at', label: t('usage.time'), sortable: true },
  { key: 'api_key', label: t('usage.apiKeyFilter'), sortable: false },
  { key: 'model', label: t('usage.model'), sortable: true },
  { key: 'tokens', label: t('usage.tokens'), sortable: false },
  { key: 'cost', label: t('usage.cost'), width: 120, sortable: false },
  { key: 'latency', label: t('usage.latency'), width: 236, sortable: false },
  { key: 'group', label: t('admin.usage.group'), sortable: false },
  { key: 'reasoning_effort', label: t('usage.reasoningEffort'), sortable: false },
  { key: 'endpoint', label: t('usage.endpoint'), sortable: false },
  { key: 'stream', label: t('usage.type'), sortable: false },
  { key: 'billing_mode', label: t('admin.usage.billingMode'), sortable: false },
  { key: 'request_id', label: t('admin.usage.requestId'), sortable: false },
  { key: 'ip_address', label: 'IP', sortable: false },
  { key: 'user_agent', label: t('usage.userAgent'), sortable: false },
])

const {
  columns: visibleColumns,
  orderedColumns,
  hiddenColumns,
  toggleColumn,
  setColumnOrder,
  resetColumns,
} = useTableColumns('table-columns:user-usage:v2', allColumns, {
  required: ALWAYS_VISIBLE,
  primary: ['created_at', 'api_key', 'model', 'tokens', 'cost', 'latency']
})

const errAllColumns = computed(() => [
  { key: 'created_at', label: t('usage.errors.time') },
  { key: 'key_name', label: t('usage.errors.keyName') },
  { key: 'model', label: t('usage.errors.model') },
  { key: 'status', label: t('usage.errors.status') },
  { key: 'message', label: t('usage.errors.message') },
  { key: 'category', label: t('usage.errors.category') },
  { key: 'group', label: t('admin.usage.group') },
  { key: 'type', label: t('usage.type') },
  { key: 'platform', label: t('usage.errors.platform') },
  { key: 'endpoint', label: t('usage.errors.endpoint') },
  { key: 'client_ip', label: 'IP' },
  { key: 'user_agent', label: t('usage.userAgent') },
])

const {
  columns: errColumns,
  orderedColumns: errOrderedColumns,
  hiddenColumns: errHiddenColumns,
  toggleColumn: toggleErrColumn,
  setColumnOrder: setErrColumnOrder,
  resetColumns: resetErrColumns,
} = useTableColumns('table-columns:user-errors:v1', errAllColumns, {
  required: ERR_ALWAYS_VISIBLE,
  primary: ['created_at', 'key_name', 'model', 'status', 'message']
})

const errVisibleColumnKeys = computed(() => errColumns.value.map(column => column.key))
const errPrimaryColumnKeys = computed(() => errColumns.value.filter(column => column.primary !== false).map(column => column.key))
const toggleCurrentColumn = (key: string) =>
  activeTab.value === 'errors' ? toggleErrColumn(key) : toggleColumn(key)
const setCurrentColumnOrder = (keys: string[]) =>
  activeTab.value === 'errors' ? setErrColumnOrder(keys) : setColumnOrder(keys)
const resetCurrentColumns = () =>
  activeTab.value === 'errors' ? resetErrColumns() : resetColumns()

// A deep link needs one name, not every key. An open directory owns its own labels.
watch(() => {
  const id = filters.value.api_key_id
  if (!id || !showUsageControls.value || keysLoading.value || !keyDirectory.hasMore.value) return
  if (summaryKey.value?.id !== id && !keyDirectory.items.value.some(option => option.value === id)) return id
}, async (id, _, onCleanup) => {
  if (!id) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    const key = await keysAPI.getById(id, { signal: controller.signal })
    if (!controller.signal.aborted) summaryKey.value = { id: key.id, name: key.name }
  } catch { /* The selected ID remains visible even for a deleted key. */ }
})

const groupRequest = shallowRef<AbortController>()
const groupFilterFailed = ref(false)
const modelFilterFailed = computed(() => usageView.value === 'records' && activeTab.value === 'usage' && analyticsErrors.has('models'))
const keySelect = ref<InstanceType<typeof Select>>()
const modelSelect = ref<InstanceType<typeof Select>>()
const groupSelect = ref<InstanceType<typeof Select>>()
const filterFailures = computed(() => {
  const failures = []
  if (keyDirectory.error.value) {
    failures.push({ message: t('keys.failedToLoad'), retry: keyDirectory.retry, field: keySelect })
  }
  if (activeTab.value === 'usage' && groupFilterFailed.value) {
    failures.push({ message: t('admin.groups.failedToLoad'), retry: loadGroupOptions, field: groupSelect })
  }
  if (modelFilterFailed.value) {
    failures.push({ message: t('usage.modelOptionsUnavailable'), retry: loadModelStats, field: modelSelect })
  }
  return failures
})

function syncFilterOptions() {
  const expanded = showUsageControls.value && filtersOpen
  if (!expanded) keyDirectory.cancel()

  if (activeTab.value === 'usage' && filters.value.group_id) void loadGroupOptions()
  else if (!expanded || activeTab.value !== 'usage') {
    groupRequest.value?.abort()
    groupRequest.value = undefined
  }
}

async function loadGroupOptions() {
  if (groups.value || groupRequest.value) return
  const controller = new AbortController()
  groupRequest.value = controller
  groupFilterFailed.value = false
  try {
    const data = await userGroupsAPI.getAvailable(controller.signal)
    if (!controller.signal.aborted) groups.value = data
  } catch {
    if (!controller.signal.aborted) groupFilterFailed.value = true
  } finally {
    if (groupRequest.value === controller) groupRequest.value = undefined
  }
}

function retryFilterOptions(event?: MouseEvent) {
  const failures = filterFailures.value
  for (const failure of failures) void failure.retry()
  // A keyboard click removes its own button. Return to the field once it is enabled.
  if (event?.detail === 0) void nextTick(() => failures[0]?.field.value?.focus?.())
}

function onFilterToggle(event: Event) {
  filtersOpen = (event.currentTarget as HTMLDetailsElement).open
  syncFilterOptions()
  if (!filtersOpen && usageView.value === 'records') cancelSection('models')
}

const {
  items: errorRows, loading: errorLoading, loadingMore: errorsLoadingMore, refreshing: errorsRefreshing,
  error: errorsError, hasMore: errorsHasMore, clear: clearErrors,
  reset: loadErrors, loadMore: loadMoreErrors, retry: retryErrors, refresh: refreshErrors,
} = useInfiniteList<UserErrorRequest>({
  pageSize: 50,
  keyOf: row => row.id,
  fetchPage: (page, signal) => usageAPI.listMyErrorRequests({
    page, page_size: 50,
    start_date: startDate.value,
    end_date: endDate.value,
    timezone: viewerTimezone.value,
    model: filters.value.model?.trim() || undefined,
    category: errorFilter.value.category || undefined,
    api_key_id: filters.value.api_key_id ?? undefined,
    status_code: errorFilter.value.status_code ?? undefined,
    sort_by: errorSortBy.value,
    sort_order: errorSortOrder.value,
  }, { signal }),
})
watch(errorsError, error => { if (error && errorRows.value.length) appStore.showError(t('usage.errors.failedToLoad')) })
const onErrorSort = (sortBy: string, sortOrder: 'asc' | 'desc') => {
  errorSortBy.value = sortBy
  errorSortOrder.value = sortOrder
  syncLocation()
  void loadErrors()
}

const switchToApi = () => {
  if (activeTab.value === 'api') return
  activeTab.value = 'api'
  syncLocation()
}

// The router reuses this component when switching between analysis and records.
watch([usageView, activeTab], () => {
  if (activeTab.value !== 'usage') cancelSections()
  if (usageView.value !== 'records' || activeTab.value !== 'usage') {
    clearRequestDetail()
    clearLogs()
  }
}, { flush: 'sync' })

watch(activeTab, (tab, previous) => {
  if (tab !== 'usage') syncFilterOptions()
  if (tab === 'api') {
    clearErrors()
    tabBar.value?.scrollIntoView?.({ block: 'nearest' })
  } else if (previous === 'errors') clearErrors()
}, { flush: 'post' })

const switchToErrors = () => {
  if (activeTab.value === 'errors') return
  activeTab.value = 'errors'
  syncLocation()
  if (errorRows.value.length === 0) void loadErrors()
}

const currentQuery = () => {
  const errors = activeTab.value === 'errors'
  return usageLocationQuery({
    usageId: selectedRequest.value?.id, view: usageView.value, tab: activeTab.value, start: startDate.value, end: endDate.value, customRange: true,
    page: 1, pageSize: 50,
    granularity: granularity.value, sortBy: errors ? errorSortBy.value : sortState.sort_by,
    sortOrder: errors ? errorSortOrder.value : sortState.sort_order,
    filters: filters.value,
    category: errorFilter.value.category, statusCode: errorFilter.value.status_code,
  })
}
let pendingQuery = ''
const syncLocation = () => {
  if (!router) return
  const query = currentQuery()
  if (selectedPreset.value) query.range = selectedPreset.value
  if (route?.query.appearance === 'prism') query.appearance = 'prism'
  const location = { path: '/usage', query, hash: route?.hash }
  const target = router.resolve(location)
  if (target.fullPath === route?.fullPath) return
  pendingQuery = JSON.stringify(target.query)
  void router.push(location)
}
let detailRequest: AbortController | undefined
function clearRequestDetail() {
  detailRequest?.abort()
  detailRequest = undefined
  selectedRequest.value = null
}
const restoreRequestDetail = async (id?: number, loaded?: UsageLog[]) => {
  clearRequestDetail()
  if (!id || usageView.value !== 'records' || activeTab.value !== 'usage') return
  const row = loaded?.find(item => item.id === id)
  if (row) {
    selectedRequest.value = row
    return
  }
  const controller = new AbortController()
  detailRequest = controller
  try {
    const result = await usageAPI.getById(id, { signal: controller.signal })
    if (!controller.signal.aborted) selectedRequest.value = result
  } catch {
    if (!controller.signal.aborted) appStore.showError(t('usage.failedToLoad'))
  } finally {
    if (detailRequest === controller) detailRequest = undefined
  }
}
const restoreLocation = () => {
  const query = route?.query ?? {}
  const view = usageViewForQuery(query, Boolean(route))
  const fallback = view === 'analysis' ? '7days' : 'last24Hours'
  const state = parseUsageLocation(query, { ...getDatePresetRange(fallback)!, pageSize: 50 })
  // Only explicit presets roll forward. Fixed drill-downs and custom ranges have no range marker.
  const preset = typeof query.range === 'string' ? query.range : ''
  const range = getDatePresetRange(preset)
  usageView.value = view
  activeTab.value = usageView.value === 'analysis' ? 'usage' : state.tab === 'api' ? 'api' : state.tab === 'errors' && errorViewEnabled.value ? 'errors' : 'usage'
  void restoreRequestDetail(state.usageId)
  startDate.value = range?.start ?? state.start
  endDate.value = range?.end ?? state.end
  selectedPreset.value = range ? preset : state.customRange ? null : fallback
  viewerTimezone.value = browserTimezone()
  granularity.value = state.granularity ?? getGranularityForRange(startDate.value, endDate.value)
  filters.value = state.filters
  errorFilter.value = { category: state.category, status_code: state.statusCode }
  sortState.sort_by = state.sortBy
  sortState.sort_order = state.sortOrder
  errorSortBy.value = state.sortBy
  errorSortOrder.value = state.sortOrder
}
const reloadCurrentData = (force = false) => {
  if (centralAccountEnabled && authStore.isSessionPending) return
  if (activeTab.value === 'api') return
  lastReadAt = Date.now()
  syncFilterOptions()
  if (activeTab.value === 'errors') {
    void loadErrors()
    return
  }
  clearErrors()
  if (usageView.value === 'records') void loadLogs()
  loadUsageAnalytics(force)
}
const switchToUsage = () => {
  if (activeTab.value === 'usage') return
  activeTab.value = 'usage'
  syncLocation()
  reloadCurrentData()
}
// History can change a rolling preset without changing the dates it resolves to.
const readScope = () => JSON.stringify([authStore.user?.id, authStore.sessionIdentity, viewerTimezone.value, currentQuery()])
// Resolve the initial view before rendering, then follow navigation changes.
watch([() => route?.query, () => Boolean(authStore.isSessionPending)], ([query, pending], previous) => {
  const hasPrevious = Array.isArray(previous) && previous.length > 0
  const previousQuery = hasPrevious ? previous[0] : undefined
  const wasPending = hasPrevious ? previous[1] : false
  const ownChange = !wasPending && JSON.stringify(query ?? {}) === pendingQuery
  pendingQuery = ''
  if (ownChange) return
  if (!wasPending && query && previousQuery && isUsageDetailChange(query, previousQuery)) {
    void restoreRequestDetail(usageIdFromQuery(query), usageLogs.value)
    return
  }
  const before = hasPrevious && !wasPending ? readScope() : undefined
  restoreLocation()
  if (!pending && (!before || before !== readScope())) reloadCurrentData()
}, { immediate: true })
watch(errorViewEnabled, (enabled) => {
  if (enabled && isErrorLocation(route?.query ?? {})) {
    restoreLocation()
    if (activeTab.value === 'errors') void loadErrors()
  }
  if (!enabled && activeTab.value === 'errors') {
    activeTab.value = 'usage'
    clearErrors()
    syncLocation()
    reloadCurrentData()
  }
})
onMounted(() => syncCalendar())

onUnmounted(() => {
  clearTimeout(midnightTimer)
  groupRequest.value?.abort()
  exportAbortController?.abort()
  clearRequestDetail()
})

</script>

<style scoped>
.usage-receipt-action {
  display: flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  color: var(--console-accent-ink);
  font: 500 12px/1.4 var(--console-font);
  cursor: pointer;
}
.usage-receipt-action:hover { text-decoration: underline; text-underline-offset: 3px; }
.usage-receipt-action[aria-current='true'] { font-weight: 650; }
.usage-prism :deep(:is(.table-row, .table-record):has(.usage-receipt-action[aria-current='true'])) {
  box-shadow: inset 3px 0 var(--console-accent-ink);
  background: color-mix(in srgb, var(--console-accent-ink) 9%, transparent);
}
.usage-prism :deep(.table-record:has(.usage-receipt-action[aria-current='true'])) {
  padding-inline-start: 10px;
}
.usage-billed-amount { font-variant-numeric: tabular-nums; }
.usage-prism :deep([data-column-key='tokens'] > button) {
  max-width: 100%;
}
.usage-prism :deep([data-column-key='tokens'] > button > div) {
  min-width: 0;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.usage-prism :deep([data-column-key='tokens'] > button > div > .flex) {
  flex-wrap: wrap;
  gap: 4px 8px;
}
.usage-prism :deep([data-column-key='tokens'] .inline-flex) {
  white-space: nowrap;
  flex: none;
}
.usage-prism :deep([data-column-key='created_at'] > span),
.usage-prism :deep([data-column-key='latency'] .text-gray-400) {
  color: var(--console-muted) !important;
}
.usage-prism :deep([data-column-key='latency'] > .grid) {
  grid-template-columns: 4px max-content max-content;
  white-space: nowrap;
}
.usage-prism :deep([data-column-key='latency'] .col-start-2),
.usage-prism :deep([data-column-key='latency'] .col-start-3) { white-space: nowrap; }
@media (pointer: coarse) { .usage-receipt-action { min-height: 44px; } }
.usage-classic-top { display:contents; }
.usage-prism { min-width:0; }
.usage-prism .usage-filters { margin:0 0 22px; padding:0; }
.usage-prism.usage-records .usage-filters { margin-bottom:0; }
.usage-prism .usage-filters summary,.usage-prism-groups summary,.usage-prism-link { display:inline-flex;align-items:center;gap:7px;min-height:38px;background:transparent;color:var(--console-muted);border:0;cursor:pointer;font:550 13px/1.35 var(--console-font);transition:color 150ms ease,border-color 150ms ease,background-color 150ms ease; }
.usage-prism .usage-filters summary:hover,.usage-prism-groups summary:hover { color:var(--console-text); }
.usage-prism .usage-filters summary::-webkit-details-marker,.usage-prism-groups summary::-webkit-details-marker { display:none; }
.usage-prism .usage-filters summary small { max-width:44vw;color:var(--console-accent-ink);overflow:hidden;white-space:nowrap;text-overflow:ellipsis; }
.usage-prism .usage-filters summary svg,.usage-prism-groups summary svg { transition:transform 180ms ease; }
.usage-prism .usage-filters[open] > summary svg:last-child,.usage-prism-groups[open] > summary svg:last-child { transform:rotate(180deg); }
.usage-prism .usage-prism-link { padding:6px 12px;border:1px solid var(--console-line);border-radius:9px;background:var(--console-panel-solid);color:var(--console-text);box-shadow:var(--prism-bevel); }
.usage-prism .usage-prism-link:hover { border-color:var(--console-accent-ink);background:var(--console-selected); }
.usage-prism .usage-filter-controls { padding:12px 14px;margin:7px 0 14px;border:1px solid var(--console-line);border-radius:9px;background:var(--console-panel-solid);box-shadow:var(--prism-bevel); }
.usage-prism .usage-records-surface { min-width:0;border:1px solid var(--console-line);border-radius:var(--console-radius, 12px);background:var(--console-panel-solid);box-shadow:var(--prism-bevel);overflow:hidden; }
@media (max-width: 760px) {
  .usage-prism .usage-records-surface { border:0;border-radius:0;background:transparent;box-shadow:none;overflow:visible; }
  .usage-prism :deep(.table-record) { border:1px solid var(--console-line);border-radius:var(--console-radius, 12px);background:var(--console-panel-solid);box-shadow:var(--prism-bevel); }
  .usage-prism :is(.usage-filters summary,.usage-prism-groups summary,.usage-prism-link),
  .usage-prism :deep(.usage-receipt-action),
  .usage-prism :deep(.usage-records-surface button) { min-height:36px; }
}
.usage-prism .usage-top-heading { display:flex;flex-wrap:wrap;align-items:baseline;gap:12px;justify-content:space-between; }
.usage-prism .usage-top-heading h1 { color:var(--console-text); }
.usage-prism .usage-prism-groups { margin-top: 12px; }
.usage-prism .usage-prism-groups[open] {
  padding: 12px 16px 18px;
  border: 1px solid var(--console-line);
  border-radius: 9px;
  background: var(--console-panel-solid);
  box-shadow: var(--prism-bevel);
}
@media(pointer:coarse) { .usage-prism .usage-filters summary,.usage-prism-groups summary,.usage-prism-link { min-height:44px; } }
.usage-records { gap: 24px; }
.usage-filters { padding: 8px 0; }
.usage-filter-controls { align-items: end; }
.usage-filter-field { flex: 1 1 10rem; min-width: 9rem; max-width: 16rem; }
.usage-date-filter { flex: 0 0 auto; width: max-content; max-width: 100%; }
.usage-date-filter :deep(.relative) { width: auto; }
.usage-filter-actions { margin-left: auto; padding-bottom: 1px; }
.usage-granularity-filter { flex: 0 1 8rem; min-width: 8rem; }
.usage-granularity-filter .input-label { display: block; }
.usage-date-filter .input-label { display: block; }
.usage-records :deep(.tab) { padding-top: 8px; padding-bottom: 8px; }
.usage-breakdowns{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:clamp(2rem,5vw,5rem);margin-block:2.5rem}
.usage-trend{padding-block:1.5rem}
@media(max-width:800px){.usage-breakdowns{grid-template-columns:1fr}}
</style>
