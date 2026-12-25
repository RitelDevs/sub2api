<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, routeLocationKey, routerKey } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import ColumnSettings from '@/components/common/ColumnSettings.vue'
import ExportProgressDialog from '@/components/common/ExportProgressDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import UsageApiGuide from '@/components/usage/UsageApiGuide.vue'
import UsageAnalysis from '@/components/user/UsageAnalysis.vue'
import { usageWords } from '@/components/user/usageAnalytics'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import UsageFilters from '@/features/user-usage/UsageFilters.vue'
import UsageRecordsPanel from '@/features/user-usage/UsageRecordsPanel.vue'
import { useUsageColumns } from '@/features/user-usage/useUsageColumns'
import { useUserUsage } from '@/features/user-usage/useUserUsage'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const route = inject(routeLocationKey, undefined)
const router = inject(routerKey, undefined)
const auth = useAuthStore()
const app = useAppStore()
const { t, locale } = useI18n()
const words = computed(() => usageWords(locale?.value ?? 'en'))
const {
  query, allowErrors, busy, options, analysis, logs, errors, total, csv,
  changeTab, openAnalysis, openRecords, sort, setFilter, reset, refresh, setPeriod, setGranularity, choosePreset,
} = useUserUsage(route, router)
const columns = useUsageColumns(query)
const analyzing = computed(() => query.value.task === 'analysis')
const showTeam = computed(() => query.value.task !== 'api' && app.cachedPublicSettings?.teams_enabled === true && !auth.isSimpleMode)
const tabBar = ref<HTMLElement | null>(null)
const toolbarTarget = ref<HTMLElement | null>(null)
const tabs = computed(() => [
  { key: 'usage', label: t('usage.tabs.usage') },
  ...(allowErrors.value ? [{ key: 'errors' as const, label: t('usage.tabs.errors') }] : []),
  { key: 'api', label: t('usageApi.title') },
] as const)
watch(() => query.value.task, task => {
  if (task === 'api') tabBar.value?.scrollIntoView?.({ block: 'nearest' })
}, { flush: 'post' })
</script>

<template>
  <AppLayout :title="analyzing ? words.analysis : words.records">
    <template #actions>
      <RouterLink v-if="showTeam" to="/teams?tab=usage" class="btn btn-ghost" data-testid="team-usage-shortcut">{{ words.teamUsage }}</RouterLink>
      <button v-if="analyzing" type="button" class="btn btn-secondary" data-testid="open-records" @click="openRecords({})">{{ words.records }}</button>
      <button v-else type="button" class="btn btn-secondary" data-testid="open-analysis" @click="openAnalysis">{{ words.analysis }}</button>
      <button v-if="query.task === 'usage'" type="button" class="btn btn-primary"
        :disabled="auth.isSessionPending || csv.progress.show || logs.loading || total === 0" @click="csv.start">
        {{ t(csv.progress.show ? 'usage.exporting' : 'usage.exportCsv') }}
      </button>
    </template>
    <LoadingSpinner v-if="auth.isSessionPending && query.task !== 'api'" />
    <div v-else class="open-page">
      <div v-if="!analyzing" class="usage-tabs">
        <div ref="tabBar" class="tabs">
          <button v-for="tab in tabs" :key="tab.key" type="button" class="tab"
            :class="{ 'tab-active': query.task === tab.key }" :aria-pressed="query.task === tab.key" @click="changeTab(tab.key)">
            {{ tab.label }}
          </button>
        </div>
        <NewFeatureBadge v-if="auth.isAdmin" :notice-id="NEW_FEATURE_NOTICES.usageRecordsApi" :user-id="auth.user?.id" />
        <template v-if="query.task !== 'api'">
          <span v-if="total != null" class="text-sm text-ink-muted" role="status">{{ words.count(total.toLocaleString(locale)) }}</span>
          <div ref="toolbarTarget" class="usage-sort" />
        </template>
      </div>

      <UsageFilters v-if="query.task !== 'api'" :query="query" :options="options" :busy="busy" :error-rows="errors.items"
        :ranking="analyzing ? analysis.props.models : undefined" :ranking-loading="analyzing && analysis.props.sections.models === 'loading'"
        @filter="setFilter" @period="setPeriod" @granularity="setGranularity" @refresh="refresh" @reset="reset">
        <ColumnSettings v-if="!analyzing" :columns="columns.orderedColumns" :hidden-columns="columns.hiddenColumns"
          :required-columns="columns.required" @toggle="columns.toggleColumn" @reorder="columns.setColumnOrder" @reset="columns.resetColumns" />
      </UsageFilters>

      <UsageAnalysis v-if="analyzing" v-bind="analysis.props" v-model:metric="analysis.metric" v-model:distribution="analysis.distribution"
        @range="choosePreset" @records="openRecords" @retry="analysis.retry" />
      <UsageApiGuide v-else-if="query.task === 'api'" />
      <UsageRecordsPanel v-else :query="query" :logs="logs" :errors="errors" :columns="columns" :toolbar-target="toolbarTarget" @sort="sort" />
    </div>
    <ExportProgressDialog v-bind="csv.progress" estimated-time="" @cancel="csv.cancel" />
  </AppLayout>
</template>

<style scoped>
.usage-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.usage-tabs .tabs { overflow-x: auto; scrollbar-width: none; }
.usage-sort { margin-left: auto; }
.usage-sort:empty { display: none; }
@media (max-width: 767px) {
  .usage-tabs { justify-content: space-between; }
  .usage-sort :deep(.workspace-sort-direction) { flex-basis: 44px; }
  .usage-sort { flex: 1 1 195px; min-width: 0; max-width: 16rem; }
}
</style>
