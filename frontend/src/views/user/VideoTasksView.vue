<template>
  <AppLayout :title="t('videoTasks.title')">
    <template #actions>
      <RefreshButton :label="t('videoTasks.refresh')" :spinning="loading" :disabled="loading" @click="refresh" />
    </template>

    <TablePageLayout open data-testid="video-tasks-page">
      <template #filters>
      <form class="filter-controls" @submit.prevent="search">
        <input v-model="filters.task_id" type="search" class="input min-w-0 flex-1 basis-56 sm:max-w-72" data-testid="filter-task" :placeholder="t('videoTasks.taskID')" :aria-label="t('videoTasks.taskID')" />
        <input v-model="filters.model" class="input min-w-0 flex-1 basis-36 sm:max-w-52" data-testid="filter-model" :placeholder="t('videoTasks.model')" :aria-label="t('videoTasks.model')" />
        <Select v-model="filters.status" class="min-w-0 flex-1 basis-32 sm:max-w-40" :options="statusOptions" :searchable="false" :aria-label="t('videoTasks.status')" @change="search" />
        <Select v-model="filters.api_key_id" class="min-w-0 flex-1 basis-32 sm:max-w-52" :options="keyFilterOptions" searchable creatable :creatable-prefix="t('videoTasks.keyID')" :aria-label="t('videoTasks.apiKey')" @change="search" />
        <button type="button" class="btn btn-secondary btn-icon" :aria-expanded="showDates" :title="t('videoTasks.createdAt')" :aria-label="t('videoTasks.createdAt')" @click="showDates = !showDates"><Icon name="calendar" size="md" /></button>
        <button type="submit" class="btn btn-tonal">{{ t('videoTasks.search') }}</button>
        <button v-if="hasFilters" type="button" class="btn btn-ghost" @click="reset">{{ t('videoTasks.reset') }}</button>
        <div v-if="showDates" class="flex w-full flex-wrap items-center gap-3">
          <input v-model="filters.created_after" type="datetime-local" class="input w-full min-w-0 sm:w-60" :aria-label="t('videoTasks.createdAfter')" :title="t('videoTasks.createdAfter')" />
          <span class="text-ink-muted max-sm:hidden" aria-hidden="true">–</span>
          <input v-model="filters.created_before" type="datetime-local" class="input w-full min-w-0 sm:w-60" :aria-label="t('videoTasks.createdBefore')" :title="t('videoTasks.createdBefore')" />
          <span class="text-sm text-ink-muted">{{ timezone }}</span>
        </div>
      </form>
      <p v-if="invalidDates" role="alert" class="input-error-text">{{ t('videoTasks.invalidDates') }}</p>
      <p v-if="error" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] py-3 pl-5 pr-3">{{ t('videoTasks.readError') }}<button type="button" class="btn btn-secondary btn-sm" @click="refresh">{{ t('videoTasks.retry') }}</button></p>
      <p v-if="pollingPaused" role="status" class="card-tone-blue flex flex-wrap items-center justify-between gap-3 rounded-[22px] py-3 pl-5 pr-3">{{ t('videoTasks.pollingPaused') }}<button type="button" class="btn btn-secondary btn-sm" @click="refresh">{{ t('videoTasks.refresh') }}</button></p>
      </template>
      <template #table>
      <DataTable :columns="columns" :data="items" :loading="loading && !items.length" row-key="id">
        <template #cell-task_id="{ row }">
          <button type="button" class="block min-h-11 w-full min-w-0 text-left hover:underline" data-testid="task-detail" @click="open(row)">
            <span class="line-clamp-2 font-semibold [overflow-wrap:anywhere]">{{ row.prompt_summary || row.task_id }}</span>
            <span v-if="row.prompt_summary" class="block max-w-full truncate text-sm text-ink-muted" :title="row.task_id">{{ row.task_id }}</span>
          </button>
        </template>
        <template #cell-status="{ row }"><span class="badge" :class="statusClass(row.status)">{{ statusLabel(row.status) }}</span><p v-if="row.refresh_error" class="mt-1 text-sm text-ink-muted">{{ t('videoTasks.statusUnavailable') }}</p></template>
        <template #cell-api_key_name="{ row }">{{ row.api_key_name || `${t('videoTasks.unnamedKey')} #${row.api_key_id}` }}</template>
        <template #cell-created_at="{ row }"><span class="tabular-nums">{{ formatDate(row.created_at) }}</span></template>
        <template #cell-generation_duration_ms="{ row }"><span class="tabular-nums">{{ duration(row.generation_duration_ms) }}</span></template>
        <template #cell-actual_cost="{ row }"><span class="tabular-nums">{{ row.actual_cost == null ? unknown : `$${Number(row.actual_cost)}` }}</span></template>
        <template #empty><EmptyState icon="play" shape="clover8" tone="violet" :title="t('videoTasks.empty')" /></template>
      </DataTable>
      </template>
      <template #pagination>
      <Pagination v-if="total > 0" :page="page" :page-size="pageSize" :total="total" :page-size-options="[10, 20, 50, 100]" @update:page="changePage" @update:page-size="changePageSize" />
      </template>
    </TablePageLayout>

    <BaseDialog :show="Boolean(selected)" :title="t('videoTasks.details')" width="extra-wide" @close="close">
      <div v-if="selected" class="grid gap-6" data-testid="video-task-detail">
        <div class="flex flex-wrap items-center gap-3">
          <span class="badge" :class="statusClass(selected.status)">{{ statusLabel(selected.status) }}</span>
          <code class="min-w-0 break-all">{{ selected.task_id }}</code>
          <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('videoTasks.copy')" :title="t('videoTasks.copy')" @click="copyToClipboard(selected.task_id)"><Icon name="copy" size="sm" /></button>
          <button type="button" class="btn btn-secondary btn-sm ml-auto" :disabled="detailLoading" @click="retryDetail">{{ detailLoading ? t('videoTasks.loading') : t('videoTasks.refreshStatus') }}</button>
        </div>
        <p v-if="detailError || selected.refresh_error" role="alert" class="card-tone-orange rounded-[22px] px-5 py-3.5">{{ t('videoTasks.statusUnavailable') }}</p>
        <p v-if="selected.prompt_summary" class="text-lg [overflow-wrap:anywhere]">{{ selected.prompt_summary }}</p>
        <div v-if="selected.outputs?.length" class="grid gap-3.5" :class="{ 'lg:grid-cols-2': selected.outputs.length > 1 }">
          <VideoTaskOutput v-for="(output, index) in selected.outputs" :key="selected.id + output.id" :task-id="selected.id" :output="output" :index="index" :visible="visible" />
        </div>
        <p v-else class="rounded-[26px] bg-surface-2 px-5 py-4 text-ink-muted">{{ t('videoTasks.noMedia') }}</p>
        <dl class="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          <div v-for="field in detailFields" :key="field.label" class="min-w-0"><dt class="text-sm text-ink-muted">{{ field.label }}</dt><dd class="mt-0.5 break-words font-semibold tabular-nums">{{ field.value }}</dd></div>
        </dl>
      </div>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import Pagination from '@/components/common/Pagination.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import VideoTaskOutput from '@/components/videoTasks/VideoTaskOutput.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useVideoTasks } from '@/composables/useVideoTasks'

const { t, locale } = useI18n()
const { filters, items, selected, keyOptions, page, pageSize, total, loading, detailLoading, error, detailError,
  invalidDates, pollingPaused, visible, search, reset, refresh, changePage, changePageSize, open, close, retryDetail } = useVideoTasks()
const { copyToClipboard } = useClipboard()
const statuses = ['submitted', 'queued', 'in_progress', 'completed', 'failed', 'cancelled', 'unknown']
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
const unknown = computed(() => t('videoTasks.unknown'))
const statusLabel = (value: string) => t(`videoTasks.statuses.${statuses.includes(value) ? value : 'unknown'}`)
const statusClass = (value: string) => ({ completed: 'badge-success', failed: 'badge-danger', in_progress: 'badge-info', submitted: 'badge-info', queued: 'badge-warning' })[value] ?? 'badge-gray'
const statusOptions = computed(() => [{ value: '', label: t('videoTasks.allStatuses') }, ...statuses.map(value => ({ value, label: statusLabel(value) }))])
const keyFilterOptions = computed(() => [{ value: '', label: t('videoTasks.allKeys') }, ...keyOptions.value.map(key => ({ value: String(key.id), label: key.name || `${t('videoTasks.unnamedKey')} #${key.id}` }))])
const showDates = ref(false)
const hasFilters = computed(() => Object.values(filters).some(Boolean))
const columns = computed(() => ['task_id', 'model', 'status', 'api_key_name', 'created_at', 'generation_duration_ms', 'actual_cost'].map(key => ({ key, label: t(`videoTasks.columns.${key}`), weight: key === 'task_id' ? 2.4 : 1, primary: true })))
const formatDate = (value: string) => new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'medium', timeZone: timezone }).format(new Date(value))
const duration = (value: number | null) => value == null ? unknown.value : `${(value / 1000).toFixed(1)} s`
const moneyState = (value: string) => ['precharged', 'review', 'settling', 'settled', 'released', 'pending', 'refunded'].includes(value) ? t(`videoTasks.${value}`) : unknown.value
const cost = (value: string | null | undefined) => value == null ? unknown.value : `$${value} USD`
const detailFields = computed(() => {
  const task = selected.value
  if (!task) return []
  return [
    ['model', task.model || unknown.value], ['apiKey', `${task.api_key_name || t('videoTasks.unnamedKey')} (#${task.api_key_id})`],
    ['endpoint', task.endpoint || unknown.value], ['resolution', task.resolution || unknown.value], ['requestedResolution', task.requested_resolution || unknown.value],
    ['videoDuration', task.video_duration_seconds == null ? unknown.value : `${task.video_duration_seconds} s`],
    ['requestedDuration', task.requested_duration_seconds == null ? unknown.value : `${task.requested_duration_seconds} s`],
    ['generationDuration', duration(task.generation_duration_ms)], ['createdAt', formatDate(task.created_at)],
    ['actualCost', cost(task.actual_cost)], ['settlement', moneyState(task.settlement_status)],
    ['holdAmount', cost(task.precharged_amount)], ['refund', moneyState(task.refund_status)], ['refundAmount', cost(task.refund_amount)]
  ].map(([label, value]) => ({ label: t(`videoTasks.${label}`), value }))
})
</script>
