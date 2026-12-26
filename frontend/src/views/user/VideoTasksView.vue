<script setup lang="ts">
import { computed, ref } from 'vue'
import { useWindowSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import Pagination from '@/components/common/Pagination.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import Select from '@/components/common/Select.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import VideoTaskDetailDialog from '@/components/videoTasks/VideoTaskDetailDialog.vue'
import { statuses, useVideoPresentation } from '@/components/videoTasks/presentation'
import { useClipboard } from '@/composables/useClipboard'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import { useVideoTasks } from '@/composables/useVideoTasks'
import { browserTimezone, formatAdaptiveMoney, formatTimestamp } from '@/utils/consoleDisplay'

const { t } = useI18n()
const { filters, items, selected, keyOptions, page, pageSize, total, loading, detailLoading, error, detailError,
  invalidDates, pollingPaused, visible, search, reset, refresh, changePage, changePageSize, open, close, retryDetail } = useVideoTasks()
const { copyToClipboard } = useClipboard()
const { badge, action, keyName, duration } = useVideoPresentation()
const { lazy, retry } = useTaskDialogs()
const VideoTaskGuideDialog = lazy(() => import('@/components/videoTasks/VideoTaskGuideDialog.vue'))
const showGuide = ref(false)
const timezone = browserTimezone()
const keyFilterOptions = computed(() => [
  { value: '', label: t('videoTasks.allKeys') },
  ...keyOptions.value.map(key => ({ value: String(key.id), label: keyName(key.id, key.name) })),
])
const moreCount = computed(() => [filters.model, filters.api_key_id, filters.created_after, filters.created_before].filter(Boolean).length)
const filtered = computed(() => !!(filters.task_id || filters.status || moreCount.value))
const { width } = useWindowSize()
const primary = computed(() => [
  'prompt_summary', 'status', ...(width.value >= 768 ? ['actual_cost'] : []),
  ...(width.value >= 1100 ? ['model'] : []), ...(width.value >= 1240 ? ['api_key_name'] : []), 'actions',
])
const columns = computed(() => [
  { key: 'prompt_summary', label: t('videoTasks.columns.task_id'), weight: 2.3, minWidth: 180 },
  { key: 'status', label: t('videoTasks.status'), width: 166 },
  { key: 'model', label: t('videoTasks.model'), weight: 1.45 },
  { key: 'api_key_name', label: t('videoTasks.apiKey'), weight: 1.2 },
  { key: 'actual_cost', label: t('videoTasks.columns.actual_cost'), minWidth: 105 },
  { key: 'task_id', label: t('videoTasks.taskID') },
  { key: 'generation_duration_ms', label: t('videoTasks.columns.generation_duration_ms') },
  { key: 'actions', label: t('common.actions'), class: 'text-center !px-1', width: 164 },
])
</script>

<template>
  <AppLayout :title="t('videoTasks.title')">
    <template #actions>
      <button type="button" class="btn btn-primary" data-testid="video-create-guide" @click="showGuide = true">
        <Icon name="plus" size="md" />{{ t('videoTasks.create') }}
      </button>
    </template>
    <TablePageLayout open class="video-list" data-testid="video-tasks-page">
      <template #filters>
        <FilterBar :active="moreCount" @submit="search" @reset="reset">
          <div class="filter-bar-search relative" data-field-role="filter">
            <input v-model="filters.task_id" type="search" class="input pr-12" data-testid="filter-task"
              :placeholder="t('videoTasks.findTask')" :aria-label="t('videoTasks.taskID')" @search="!filters.task_id && search()" />
            <button type="submit" class="btn btn-icon btn-ghost absolute inset-y-0 right-0 !min-h-11" :aria-label="t('videoTasks.search')">
              <Icon name="search" size="md" />
            </button>
          </div>
          <select v-model="filters.status" class="input" :aria-label="t('videoTasks.status')" @change="search">
            <option value="">{{ t('videoTasks.allStatuses') }}</option>
            <option v-for="status in statuses" :key="status" :value="status">{{ badge(status).label }}</option>
          </select>
          <template #more>
            <label class="col-span-full sm:col-span-1">{{ t('videoTasks.model') }}
              <input v-model="filters.model" class="input" data-testid="filter-model" :placeholder="t('videoTasks.model')" />
            </label>
            <div class="col-span-full min-w-0 sm:col-span-1">
              <span class="mb-1.5 block text-sm text-ink-muted">{{ t('videoTasks.apiKey') }}</span>
              <Select v-model="filters.api_key_id" :options="keyFilterOptions" searchable creatable :creatable-prefix="t('videoTasks.keyID')"
                :aria-label="t('videoTasks.apiKey')" @change="search" />
            </div>
            <label class="col-span-full sm:col-span-1">{{ t('videoTasks.createdAfter') }} · {{ timezone }}
              <input v-model="filters.created_after" type="datetime-local" class="input min-w-0" :aria-invalid="invalidDates" />
            </label>
            <label class="col-span-full sm:col-span-1">{{ t('videoTasks.createdBefore') }} · {{ timezone }}
              <input v-model="filters.created_before" type="datetime-local" class="input min-w-0" :aria-invalid="invalidDates" />
            </label>
          </template>
          <template #tools>
            <RefreshButton :label="t('videoTasks.refresh')" :spinning="loading" :disabled="loading" @click="refresh" />
          </template>
        </FilterBar>
        <p v-if="invalidDates" role="alert" class="input-error-text">{{ t('videoTasks.invalidDates') }}</p>
        <div v-if="error || pollingPaused" :role="error ? 'alert' : 'status'" class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[22px] py-3 pl-5 pr-3"
          :class="error ? 'card-tone-orange' : 'card-tone-blue'">
          {{ t(error ? 'videoTasks.readError' : 'videoTasks.pollingPaused') }}
          <button type="button" class="btn btn-secondary" :disabled="loading" @click="refresh">{{ t(error ? 'videoTasks.retry' : 'videoTasks.resume') }}</button>
        </div>
      </template>
      <template #table>
        <DataTable v-if="!error || items.length" :columns="columns" :primary-columns="primary" :data="items" :loading="loading && !items.length"
          row-key="id" column-order-key="table-columns:video-tasks:v1" :expandable-actions="false">
          <template #cell-prompt_summary="{ row }">
            <button type="button" class="block min-h-11 w-full text-left hover:underline" data-testid="task-detail" @click="open(row)">
              <span class="block truncate text-base font-semibold" :title="row.prompt_summary || row.task_id">{{ row.prompt_summary || row.task_id }}</span>
              <span class="cell-note font-normal tabular-nums"><span class="sr-only">{{ t('videoTasks.createdAt') }}</span>{{ formatTimestamp(row.created_at) }}</span>
            </button>
          </template>
          <template #cell-status="{ row }">
            <StatusBadge v-bind="badge(row.status)" />
            <span v-if="row.refresh_error" class="cell-note">{{ t('videoTasks.stale') }}</span>
            <span v-else-if="row.status === 'completed' && (row.video_duration_seconds != null || row.resolution)" class="cell-note tabular-nums">
              {{ [row.video_duration_seconds == null ? '' : `${row.video_duration_seconds} s`, row.resolution].filter(Boolean).join(' · ') }}
            </span>
          </template>
          <template #cell-task_id="{ row }">
            <button type="button" class="inline-flex min-h-11 max-w-full items-center gap-2 text-left" :title="t('videoTasks.copy')" @click="copyToClipboard(row.task_id)">
              <span class="min-w-0 break-all">{{ row.task_id }}</span><Icon name="copy" size="sm" class="shrink-0" />
            </button>
          </template>
          <template #cell-api_key_name="{ row }">{{ keyName(row.api_key_id, row.api_key_name) }}</template>
          <template #cell-generation_duration_ms="{ row }">{{ duration(row.generation_duration_ms) }}</template>
          <template #cell-actual_cost="{ row }">
            <span v-if="row.actual_cost != null" class="tabular-nums">{{ formatAdaptiveMoney(Number(row.actual_cost)) }}</span>
            <span v-else-if="['pending', 'refunded'].includes(row.refund_status)">{{ t(`videoTasks.${row.refund_status}`) }}</span>
            <span v-else>{{ t('videoTasks.unknown') }}</span>
          </template>
          <template #cell-actions="{ row }">
            <button type="button" class="btn btn-ghost btn-sm min-h-11 max-w-full !whitespace-normal" data-testid="video-action" @click="open(row)">
              <Icon v-if="row.outputs?.length" name="play" size="sm" />{{ action(row) }}
            </button>
          </template>
          <template #empty>
            <EmptyState icon="play" shape="clover8" tone="violet" :title="t(filtered ? 'videoTasks.noMatches' : 'videoTasks.empty')"
              :description="filtered ? '' : t('videoTasks.emptyHint')">
              <template v-if="filtered" #action><button type="button" class="btn btn-secondary" @click="reset">{{ t('videoTasks.reset') }}</button></template>
            </EmptyState>
          </template>
        </DataTable>
      </template>
      <template #pagination>
        <Pagination v-if="total > 0" :page="page" :page-size="pageSize" :total="total" :page-size-options="[10, 20, 50, 100]"
          @update:page="changePage" @update:page-size="changePageSize" />
      </template>
    </TablePageLayout>
    <VideoTaskDetailDialog v-if="selected" :key="selected.id" :task="selected" :visible="visible" :loading="detailLoading" :error="detailError"
      @refresh="retryDetail" @close="close" />
    <VideoTaskGuideDialog v-if="showGuide" @close="showGuide = false" />
    <DialogLoadError v-if="showGuide && retry" @retry="retry" @close="showGuide = false" />
  </AppLayout>
</template>

<style scoped>
@media (max-width: 767px) {
  .video-list :deep(.table-record > div) { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 12px; }
  .video-list :deep(.table-record > div > *) { grid-column: 1 / -1; margin: 0; }
  .video-list :deep([data-field='prompt_summary']:has(+ [data-field='status'])),
  .video-list :deep(.table-record-field.is-actions) { grid-column: 1; }
  .video-list :deep([data-field='prompt_summary'] + [data-field='status']) { grid-column: 2; grid-template-columns: minmax(0, 1fr); }
  .video-list :deep([data-field='prompt_summary'] + [data-field='status'] .table-record-label) { display: none; }
  .video-list :deep(.table-record-field.is-actions .table-record-value) { text-align: left; }
  .video-list :deep(.table-record .table-details-toggle) { grid-column: 2; min-height: 44px; justify-self: end; }
}
</style>
