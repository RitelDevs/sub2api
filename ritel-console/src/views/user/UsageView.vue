<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, routeLocationKey, routerKey } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import ColumnSettings from '@/components/common/ColumnSettings.vue'
import ExportProgressDialog from '@/components/common/ExportProgressDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import MoreActions from '@/components/common/MoreActions.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Icon from '@/components/icons/Icon.vue'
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
  changeTab, openRecords, openRelated, inspectError, sort, setFilter, reset, refresh, setPeriod, setMetric, setBreakdown, setGranularity,
} = useUserUsage(route, router)
const columns = useUsageColumns(query)
const analyzing = computed(() => query.value.task === 'analysis')
const guide = computed(() => query.value.task === 'api')
const showTeam = computed(() => app.cachedPublicSettings?.teams_enabled === true && !auth.isSimpleMode)
const tabBar = ref<HTMLElement | null>(null)
const toolbarTarget = ref<HTMLElement | null>(null)
const tasks = computed(() => [
  { value: 'analysis', label: words.value.analysis },
  { value: 'usage', label: words.value.records },
  ...(allowErrors.value ? [{ value: 'errors' as const, label: t('usage.personal.failures') }] : []),
] as const)
watch(guide, open => {
  if (open) tabBar.value?.scrollIntoView?.({ block: 'nearest' })
}, { flush: 'post' })
</script>

<template>
  <AppLayout :title="t(guide ? 'usageApi.title' : 'usage.personal.title')">
    <LoadingSpinner v-if="auth.isSessionPending && !guide" />
    <TablePageLayout v-else>
      <template #filters>
        <UsageFilters :query="query" :options="options" :busy="busy" :error-rows="errors.items"
          :ranking="analyzing ? analysis.props.models : undefined" :ranking-loading="analyzing && analysis.props.sections.models === 'loading'"
          @filter="setFilter" @period="setPeriod" @refresh="refresh" @reset="reset">
          <template #tasks>
            <div ref="tabBar" class="usage-tabs">
              <SegmentedControl :model-value="query.task" :label="t('usage.personal.title')" :options="tasks"
                test-id-prefix="open" @update:model-value="changeTab" />
              <span v-if="!analyzing && !guide && total != null" class="text-sm text-ink-muted" role="status">{{ words.count(total.toLocaleString(locale)) }}</span>
              <NewFeatureBadge v-if="auth.isAdmin && !analyzing" :notice-id="NEW_FEATURE_NOTICES.usageRecordsApi" :user-id="auth.user?.id" />
            </div>
          </template>
          <template v-if="!analyzing && !guide" #sort>
            <div class="usage-table-tools">
              <div ref="toolbarTarget" class="usage-sort" />
              <ColumnSettings :columns="columns.orderedColumns" :hidden-columns="columns.hiddenColumns"
                :required-columns="columns.required" @toggle="columns.toggleColumn" @reorder="columns.setColumnOrder" @reset="columns.resetColumns" />
            </div>
          </template>
          <template #default="links">
            <MoreActions data-testid="usage-tools">
              <RouterLink v-if="links?.hasWrapped" to="/usage/wrapped" class="btn btn-ghost usage-tool">
                <Icon name="calendar" size="sm" aria-hidden="true" />{{ t('usageWrapped.nav') }}
              </RouterLink>
              <button v-if="query.task === 'usage'" type="button" class="btn btn-ghost usage-tool" data-testid="export-csv"
                :disabled="auth.isSessionPending || csv.progress.show || logs.loading || !total" @click="csv.start">
                <Icon name="download" size="sm" aria-hidden="true" />{{ t(csv.progress.show ? 'usage.exporting' : 'usage.exportCsv') }}
              </button>
              <RouterLink v-if="showTeam" to="/teams?tab=usage" class="btn btn-ghost usage-tool" data-testid="team-usage-shortcut">
                <Icon name="users" size="sm" aria-hidden="true" />{{ words.teamUsage }}
              </RouterLink>
              <button type="button" class="btn btn-ghost usage-tool" data-testid="open-api" @click="changeTab('api')">
                <Icon name="document" size="sm" aria-hidden="true" />{{ t('usageApi.title') }}
              </button>
            </MoreActions>
          </template>
        </UsageFilters>
      </template>
      <template #table>
        <UsageAnalysis v-if="analyzing" v-bind="analysis.props" v-model:chosen-date="analysis.chosenDate"
          :metric="query.metric" @update:metric="setMetric" :distribution="query.breakdown" @update:distribution="setBreakdown"
          @granularity="setGranularity" @records="openRecords" @retry="analysis.retry" />
        <UsageApiGuide v-else-if="guide" />
        <UsageRecordsPanel v-else :key="auth.sessionIdentity ?? undefined" :query="query" :logs="logs" :errors="errors" :columns="columns"
          :allow-errors="allowErrors" :toolbar-target="toolbarTarget" @sort="sort" @related="openRelated" @inspect="inspectError" />
      </template>
    </TablePageLayout>
    <ExportProgressDialog v-bind="csv.progress" estimated-time="" @cancel="csv.cancel" />
  </AppLayout>
</template>

<style scoped>
.usage-tabs { display: flex; min-width: 0; max-width: 100%; flex-wrap: wrap; align-items: center; gap: 10px; margin-right: auto; }
.usage-tool { justify-content: flex-start; min-height: 44px; padding-inline: 12px; text-align: start; white-space: normal; }
.usage-table-tools { display: flex; grid-column: 1 / -1; align-items: center; gap: 8px; }
.usage-sort { min-width: 0; flex: 1; max-width: 16rem; }
.usage-sort:not(:has(.workspace-sort-control)) { display: none; }
@media (max-width: 767px) {
  .usage-tabs { flex-basis: 100%; justify-content: space-between; gap: 4px; }
  .usage-tabs :deep(.button-group) { flex: 1 1 auto; }
  .usage-tabs :deep(.button-group > button) { min-width: 0; flex: 1; padding-inline: 6px; font-size: .9375rem; white-space: normal; }
}
</style>
