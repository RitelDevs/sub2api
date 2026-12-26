<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { canDownload, canRetry, hasImage, itemPreviewKey, jobName, recoveredIds, terminal, type DetailItem, type JobRow } from '../batchImageDomain'
import { useBatchPresentation } from '../presentation'
import { useBatchImagePreviews } from '../useBatchImagePreviews'
import BatchItemPrompt from './BatchItemPrompt.vue'
import BatchResultCounts from './BatchResultCounts.vue'

const props = defineProps<{
  row: JobRow
  reviewFailures: boolean
  apiKey: string
  items: DetailItem[]
  busy: boolean
  error: string
  downloading: string
  retrying: string
}>()
defineEmits<{ close: []; refresh: []; cancel: []; download: []; retry: [] }>()
const { t } = useI18n()
const { preview, load, failed, zoom, zoomUrl } = useBatchImagePreviews(() => props.items, () => props.apiKey)
const { jobStatus, cost, downloaded, itemStatus, itemResult } = useBatchPresentation()
const recovered = computed(() => recoveredIds(props.items, props.row.job.id))
function isRecovered(item: DetailItem) {
  return item.batch_id === props.row.job.id && item.status === 'failed' && recovered.value.has(item.custom_id)
}
const failuresOnly = ref(props.reviewFailures)
// A failed retry is another attempt at the same output. Show its original item once.
const failures = computed(() => props.items.filter(item => item.batch_id === props.row.job.id && item.status === 'failed' && !isRecovered(item)))
const toolbar = ref<HTMLElement>()
const visibleItems = computed(() => failuresOnly.value && failures.value.length ? failures.value : props.items)
const columns = computed(() => [
  { key: 'custom_id', label: 'Custom ID', primary: true, minWidth: 150, weight: 18 },
  { key: 'prompt', label: t('batchImage.create.prompt'), primary: true, minWidth: 200, weight: 27 },
  { key: 'status', label: t('common.status'), primary: true, minWidth: 130, weight: 16 },
  { key: 'preview', label: t('batchImage.detail.preview'), primary: true, minWidth: 95, weight: 12 },
  { key: 'result', label: t('batchImage.detail.result'), primary: true, minWidth: 180, weight: 27 },
])
</script>

<template>
  <BaseDialog show :title="t('batchImage.detail.title')" width="extra-wide" @close="$emit('close')">
    <section class="space-y-4">
      <div class="card-tone-blue space-y-3 rounded-[26px] p-4 sm:p-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <AppHeading variant="subsection" class="min-w-0 [overflow-wrap:anywhere]">{{ jobName(row.job) }}</AppHeading>
          <StatusBadge v-bind="jobStatus(row.summary)" class="max-w-full !whitespace-normal" />
        </div>
        <dl class="grid grid-cols-2 gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          <div class="max-sm:col-span-2">
            <dt>{{ t(row.children.length ? 'batchImage.detail.aggregatedResult' : 'batchImage.detail.result') }}</dt>
            <dd class="mt-1 font-medium"><BatchResultCounts :job="row.summary" /></dd>
          </div>
          <div>
            <dt>{{ t('batchImage.detail.cost') }}</dt>
            <dd class="mt-1 font-medium">{{ cost(row.summary) }}</dd>
          </div>
          <div class="min-w-0">
            <dt>{{ t('batchImage.detail.downloadStatus') }}</dt>
            <dd class="mt-1 font-medium">{{ downloaded(row.job) }}</dd>
          </div>
        </dl>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <AppHeading variant="subsection" class="mr-auto">{{ t('batchImage.detail.items') }}</AppHeading>
        <button v-if="failures.length" type="button" class="chip min-h-11" :aria-pressed="failuresOnly" :data-on="failuresOnly" @click="failuresOnly = !failuresOnly">
          {{ t('batchImage.detail.onlyFailed') }} · {{ failures.length }}
        </button>
        <div ref="toolbar" class="inline-table-tools !flex-none" />
        <RefreshButton class="btn-sm min-h-11 min-w-11" :spinning="busy" :disabled="busy" @click="$emit('refresh')" />
      </div>
      <div v-if="error" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4 [overflow-wrap:anywhere]">
        {{ error }}
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="$emit('refresh')">{{ t('common.retry') }}</button>
      </div>
      <div v-if="items.length" data-testid="batch-image-items" :aria-busy="busy" class="min-w-0">
        <DataTable :columns="columns" :toolbar-target="toolbar" :data="visibleItems" :row-key="itemPreviewKey" column-order-key="user-batch-image-items"
          :row-attrs="item => ({ class: isRecovered(item) ? 'text-ink-muted' : undefined })">
          <template #cell-custom_id="{ row: item }">
            <span class="block truncate font-mono text-sm" :title="item.custom_id" :class="{ 'text-ink-muted': isRecovered(item) }">{{ item.custom_id }}</span>
            <span v-if="row.children.length" class="cell-note truncate" :title="item.source_task_name">{{ item.source_task_name }}</span>
          </template>
          <template #cell-prompt="{ row: item }">
            <BatchItemPrompt :text="item.prompt_preview" />
          </template>
          <template #cell-status="{ row: item }">
            <StatusBadge v-bind="itemStatus(item, isRecovered(item))" class="max-w-full !whitespace-normal" />
          </template>
          <template #cell-preview="{ row: item }">
            <button v-if="preview(item)?.url" type="button" class="block h-12 w-12" :aria-label="t('batchImage.detail.previewZoom', { id: item.custom_id })" @click="zoom = item">
              <img :src="preview(item)?.url" class="h-full w-full rounded-[14px] object-cover" alt="" @error="failed(item)" />
            </button>
            <button v-else-if="hasImage(item)" type="button" class="btn btn-secondary btn-icon" :disabled="preview(item)?.state === 'loading'"
              :aria-label="t(preview(item)?.state === 'failed' ? 'batchImage.detail.previewReload' : 'batchImage.detail.previewLoad')" @click="load(item)">
              <LoadingSpinner v-if="preview(item)?.state === 'loading'" size="sm" />
              <Icon v-else :name="preview(item)?.state === 'failed' ? 'refresh' : 'eye'" size="sm" />
            </button>
            <span v-else class="text-sm text-ink-muted">{{ t(item.image_count ? 'batchImage.detail.previewUnavailable' : 'batchImage.detail.noImage') }}</span>
          </template>
          <template #cell-result="{ row: item }">
            <span :class="isRecovered(item) ? 'text-ink-muted' : item.error ? 'text-[var(--ritel-danger)]' : ''">{{ itemResult(item, isRecovered(item), !!preview(item)?.url) }}</span>
          </template>
        </DataTable>
      </div>
      <div v-else-if="busy" class="flex items-center justify-center gap-3 py-6"><LoadingSpinner />{{ t('batchImage.detail.loadingItems') }}</div>
      <EmptyState v-else-if="!error" :title="t('batchImage.detail.noItems')" :description="t('batchImage.detail.noItemsHint')" icon="image" />
    </section>
    <template #footer>
      <p v-if="canRetry(row)" class="mr-auto min-w-0 flex-[1_1_18rem] text-ink-muted [overflow-wrap:anywhere]">{{ t('batchImage.detail.retryHint') }}</p>
      <button v-if="!terminal(row.job)" type="button" class="btn btn-danger" @click="$emit('cancel')">{{ t('batchImage.actions.cancelJob') }}</button>
      <button v-if="canRetry(row)" type="button" class="btn" :class="canDownload(row.job) ? 'btn-secondary' : 'btn-primary'" :disabled="!!retrying || busy" @click="$emit('retry')">
        <Icon name="refresh" size="sm" :class="{ 'motion-safe:animate-spin': retrying === row.job.id }" />{{ t('batchImage.actions.retryFailedItems') }}
      </button>
      <button v-if="canDownload(row.job)" type="button" class="btn btn-primary" :disabled="!!downloading" @click="$emit('download')">
        <LoadingSpinner v-if="downloading === row.job.id" size="sm" color="white" />
        <Icon v-else name="download" size="sm" />{{ t('batchImage.actions.downloadZip') }}
      </button>
      <button v-else-if="terminal(row.job) && !canRetry(row)" type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.close') }}</button>
    </template>
  </BaseDialog>
  <BaseDialog v-if="zoom" show :title="zoom.custom_id || t('batchImage.imagePreview.title')" width="wide" :z-index="60" @close="zoom = undefined">
    <p class="mb-3 text-ink-muted">{{ t('batchImage.imagePreview.notice') }}</p>
    <img :src="zoomUrl" :data-batch-id="zoom.batch_id" :alt="zoom.custom_id" class="mx-auto max-h-[60dvh] max-w-full rounded-[18px] object-contain" @error="failed(zoom)" />
  </BaseDialog>
</template>
