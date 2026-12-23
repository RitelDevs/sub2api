<script setup lang="ts">
import { computed, ref } from 'vue'
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import DataTable from '@/components/common/DataTable.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { canDownload, canRetry, jobName, terminal, type Job, type JobRow } from '../batchImageDomain'
import { useBatchPresentation } from '../presentation'
import BatchResultCounts from './BatchResultCounts.vue'
import BatchJobMenu from './BatchJobMenu.vue'

const props = defineProps<{
  rows: JobRow[]
  keysById: Map<number, string>
  expanded: Set<string>
  loading: boolean
  downloading: string
  retrying: string
}>()
const selected = defineModel<Array<string | number>>('selected', { required: true })
defineEmits<{
  select: [id: string]
  toggle: [id: string]
  download: [job: Job]
  retry: [row: JobRow]
  delete: [job: Job]
}>()
const { t } = useI18n()
const { jobStatus, cost, downloaded } = useBatchPresentation()
const host = ref<HTMLElement>()
const desktop = useMediaQuery('(min-width: 768px)')
const { width } = useElementSize(host)
const compact = computed(() => desktop.value && width.value > 0 && width.value < 910)
const primary = computed(() => compact.value ? ['id', 'status', 'counts', 'actions'] : ['id', 'status', 'counts', 'cost', 'actions'])
const padding = computed(() => compact.value ? '!px-2' : '')
const columns = computed(() => [
  { key: 'id', label: t('batchImage.columns.taskName'), width: compact.value ? 148 : 212, class: padding.value },
  { key: 'model', label: t('batchImage.columns.model') },
  { key: 'api_key_name', label: t('batchImage.columns.apiKey') },
  { key: 'status', label: t('common.status'), width: compact.value ? 126 : 150, class: padding.value },
  { key: 'counts', label: t('batchImage.columns.result'), minWidth: compact.value ? 95 : 142, class: padding.value },
  { key: 'cost', label: t('batchImage.columns.cost'), minWidth: 108 },
  { key: 'downloaded', label: t('batchImage.columns.downloadStatus') },
  { key: 'actions', label: t('common.actions'), width: compact.value ? 160 : 176, class: 'text-center !px-2' },
])
const toggleLabel = (row: JobRow) => props.expanded.has(row.job.id) ? t('batchImage.list.collapseChildren')
  : t('batchImage.list.expandChildren', { n: row.children.length }, row.children.length)
</script>

<template>
  <div ref="host" class="min-w-0">
    <DataTable v-model:selected-keys="selected" :columns="columns" :data="rows" :loading="loading" selectable
      :selection-label="t('consoleFields.selectRow')" :row-attrs="row => ({ 'aria-label': jobName(row.job) })" :row-key="row => row.job.id"
      :primary-columns="primary" :expandable-actions="false"
      column-order-key="table-columns:batch-image-tasks:v1">
      <template #cell-id="{ row }">
        <div class="min-w-0" :class="{ 'md:pl-4': row.job.parent_batch_id }">
          <button type="button" class="block min-h-11 max-w-full text-right hover:text-[var(--ritel-primary)] md:text-left" @click="$emit('select', row.job.id)">
            <span class="block font-medium [overflow-wrap:anywhere]">{{ jobName(row.job) }}</span>
            <span v-if="row.job.task_name" class="text-xs text-ink-muted">{{ formatTimestamp(row.job.created_at * 1000) }}</span>
          </button>
          <button v-if="row.children.length" type="button" class="btn btn-ghost btn-sm max-w-full !whitespace-normal" :aria-expanded="expanded.has(row.job.id)"
            :aria-label="toggleLabel(row)" :title="toggleLabel(row)" @click="$emit('toggle', row.job.id)">
            {{ expanded.has(row.job.id) ? t('batchImage.list.collapseChildren') : t('batchImage.list.childCount', { n: row.children.length }, row.children.length) }}
          </button>
          <StatusBadge v-else-if="row.job.parent_batch_id" status="child" tone="orange" :label="t('batchImage.list.childBadge')" />
        </div>
      </template>
      <template #cell-model="{ row }">{{ row.job.model }}</template>
      <template #cell-api_key_name="{ row }">{{ keysById.get(row.job.keyId) || t('batchImage.list.keyNotRecorded') }}</template>
      <template #cell-status="{ row }"><StatusBadge v-bind="jobStatus(row.summary)" class="max-w-full !whitespace-normal" /></template>
      <template #cell-counts="{ row }"><BatchResultCounts :job="row.summary" /></template>
      <template #cell-cost="{ row }">{{ cost(row.summary) }}</template>
      <template #cell-downloaded="{ row }">{{ downloaded(row.job) }}</template>
      <template #cell-actions="{ row }">
        <div class="flex flex-wrap justify-end md:justify-center">
          <button type="button" class="btn btn-ghost btn-icon" :title="t('batchImage.actions.viewDetail')" :aria-label="t('batchImage.actions.viewDetail')" @click="$emit('select', row.job.id)">
            <Icon name="eye" size="md" />
          </button>
          <button type="button" class="btn btn-ghost btn-icon" :disabled="!canDownload(row.job) || !!downloading"
            :title="t('batchImage.actions.downloadZip')" :aria-label="t('batchImage.actions.downloadZip')" @click="$emit('download', row.job)">
            <Icon :name="downloading === row.job.id ? 'refresh' : 'download'" size="md" :class="{ 'motion-safe:animate-spin': downloading === row.job.id }" />
          </button>
          <BatchJobMenu v-if="terminal(row.job)" :retryable="canRetry(row)" :retrying="!!retrying" @retry="$emit('retry', row)" @delete="$emit('delete', row.job)" />
        </div>
      </template>
      <template #empty><slot /></template>
    </DataTable>
  </div>
</template>
