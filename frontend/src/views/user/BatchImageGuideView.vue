<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BatchImageSubmitRequest } from '@/api/batchImage'
import type { ApiKey } from '@/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import Icon from '@/components/icons/Icon.vue'
import BatchImageCreateDialog from '@/features/batch-image/components/BatchImageCreateDialog.vue'
import BatchImageDetailDialog from '@/features/batch-image/components/BatchImageDetailDialog.vue'
import BatchImageGuideDialog from '@/features/batch-image/components/BatchImageGuideDialog.vue'
import BatchJobTable from '@/features/batch-image/components/BatchJobTable.vue'
import { statusFilters, useBatchPresentation } from '@/features/batch-image/presentation'
import { useBatchImageJobs } from '@/features/batch-image/useBatchImageJobs'
import { useBatchImageDetail } from '@/features/batch-image/useBatchImageDetail'
import { useBatchImageActions } from '@/features/batch-image/useBatchImageActions'

const { t } = useI18n()
const { jobStatus } = useBatchPresentation()
const jobs = useBatchImageJobs()
const {
  list, keys, createKeyId, loadingKeys, keyLoadFailed, loading, busy, refreshPage,
  filters, filtered, applyFilters, resetFilters, visible, expanded, selected, detailId, detail,
} = jobs
const { error, hasMore, loadMore, retry: retryList } = list
const details = useBatchImageDetail(jobs)
const { selectJob, busy: detailBusy, items, itemError, refreshDetail } = details
const { confirmation, submitting, submit, retrying, retry, downloading, download, downloadable, deletable, deleteRecords, cancel }
  = useBatchImageActions(jobs, details)
const dialog = ref<'create' | 'guide'>()
const keyNames = computed(() => new Map(keys.value.map(key => [key.id, key.name || `API Key #${key.id}`])))
const detailKey = computed(() => keys.value.find(key => key.id === detail.value?.job.keyId))
const filterCount = computed(() => [filters.apiKeyId, filters.status, filters.downloaded].filter(Boolean).length)

function openCreate() {
  dialog.value = 'create'
  if (!keys.value.length) void refreshPage()
}
async function create(key: ApiKey, request: BatchImageSubmitRequest) {
  if (await submit(key, request)) dialog.value = undefined
}
function toggleChildren(id: string) {
  if (expanded.has(id)) expanded.delete(id)
  else expanded.add(id)
}
</script>

<template>
  <AppLayout>
    <template #actions>
      <button type="button" class="btn btn-primary" :disabled="loadingKeys || !!retrying"
        :aria-label="t('batchImage.actions.createJob')" :title="t('batchImage.actions.createJob')" @click="openCreate">
        <Icon name="plus" size="md" />{{ t('batchImage.actions.createJob') }}
      </button>
      <button type="button" class="btn btn-tonal max-[359px]:!w-12 max-[359px]:!px-0" :aria-label="t('batchImage.actions.usageGuide')"
        :title="t('batchImage.actions.usageGuide')" :disabled="!!retrying" @click="dialog = 'guide'">
        <Icon name="book" size="md" /><span class="max-[359px]:sr-only">{{ t('batchImage.actions.usageGuide') }}</span>
      </button>
    </template>
    <TablePageLayout open>
      <template #filters>
        <div class="space-y-3">
          <div v-if="keys.length || loadingKeys" class="filter-controls">
            <SearchInput v-model="filters.taskName" class="flex-[1_1_9rem]" :label="t('batchImage.filters.searchTaskName')"
              :placeholder="t('batchImage.filters.searchTaskName')" @search="applyFilters" />
            <RefreshButton :spinning="busy" :disabled="busy" @click="refreshPage" />
            <TableToolbarTarget kind="actions" />
          </div>
          <details v-if="keys.length" class="rounded-[26px] bg-surface px-4">
            <summary class="gap-2 text-sm font-medium">
              {{ t('common.filter') }}<span v-if="filterCount" class="text-[var(--ritel-primary)]">({{ filterCount }})</span>
            </summary>
            <div class="grid gap-2 pb-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
              <label class="min-w-0" data-field-role="filter">
                <span class="input-label">{{ t('batchImage.columns.apiKey') }}</span>
                <select v-model="filters.apiKeyId" class="input" @change="applyFilters">
                  <option value="">{{ t('batchImage.filters.allApiKeys') }}</option>
                  <option v-for="key in keys" :key="key.id" :value="String(key.id)">{{ keyNames.get(key.id) }}</option>
                </select>
              </label>
              <label class="min-w-0" data-field-role="filter">
                <span class="input-label">{{ t('common.status') }}</span>
                <select v-model="filters.status" class="input" @change="applyFilters">
                  <option value="">{{ t('batchImage.filters.allStatuses') }}</option>
                  <option v-for="status in statusFilters" :key="status" :value="status">{{ jobStatus(status).label }}</option>
                </select>
              </label>
              <label class="min-w-0" data-field-role="filter">
                <span class="input-label">{{ t('batchImage.columns.downloadStatus') }}</span>
                <select v-model="filters.downloaded" class="input" @change="applyFilters">
                  <option value="">{{ t('batchImage.filters.allDownloadStates') }}</option>
                  <option value="true">{{ t('batchImage.filters.downloaded') }}</option>
                  <option value="false">{{ t('batchImage.filters.notDownloaded') }}</option>
                </select>
              </label>
              <button type="button" class="btn btn-secondary self-end" :disabled="!filtered" @click="resetFilters">{{ t('common.reset') }}</button>
            </div>
          </details>
          <div v-if="keyLoadFailed" role="alert" class="flex flex-wrap items-center gap-2 text-sm">
            {{ t('batchImage.messages.loadKeysFailed') }}
            <button type="button" class="btn btn-secondary" @click="refreshPage">{{ t('common.retry') }}</button>
          </div>
          <div v-if="selected.length" class="filter-controls card-tone-primary rounded-[26px] p-3">
            <span class="mr-auto px-2 text-sm font-medium" aria-live="polite">{{ t('batchImage.list.selectedJobs', { count: selected.length }, selected.length) }}</span>
            <button type="button" class="btn btn-secondary btn-md" :disabled="!!downloading || !downloadable.length" @click="download()">
              <Icon name="download" size="sm" />{{ t('batchImage.actions.downloadSelected') }}
            </button>
            <button type="button" class="btn btn-secondary btn-md text-[var(--ritel-danger)]" :disabled="!deletable.length" @click="deleteRecords()">
              <Icon name="trash" size="sm" />{{ t('batchImage.actions.deleteRecords') }}
            </button>
          </div>
        </div>
      </template>
      <template #table>
        <EmptyState v-if="!keys.length && !loadingKeys && !keyLoadFailed" icon="key" shape="clover8" tone="violet"
          :title="t('batchImage.list.empty')" :description="t('batchImage.create.noKeysHint')">
          <template #action>
            <div class="flex flex-wrap justify-center gap-2">
              <RouterLink to="/keys" class="btn btn-tonal">{{ t('nav.apiKeys') }}</RouterLink>
              <button type="button" class="btn btn-secondary" @click="refreshPage">{{ t('common.refresh') }}</button>
            </div>
          </template>
        </EmptyState>
        <BatchJobTable v-else-if="!keyLoadFailed || keys.length" v-model:selected="selected" :rows="visible" :keys-by-id="keyNames" :expanded="expanded" :loading="loading"
          :downloading="downloading" :retrying="retrying" @toggle="toggleChildren" @select="selectJob" @download="download" @retry="retry" @delete="deleteRecords">
          <EmptyState v-if="!keyLoadFailed && !error" icon="sparkles" shape="clover8" tone="violet" :title="t('batchImage.list.empty')"
            :description="filtered ? '' : t('batchImage.list.emptyHint')">
            <template v-if="filtered" #action>
              <button type="button" class="btn btn-secondary" @click="resetFilters">{{ t('common.reset') }}</button>
            </template>
          </EmptyState>
        </BatchJobTable>
      </template>
      <template #pagination>
        <InfiniteListSentinel v-if="!keyLoadFailed" :loading="busy" :error="error" :has-more="hasMore" :progress="visible.length" @load-more="loadMore" @retry="retryList" />
      </template>
    </TablePageLayout>
    <BatchImageGuideDialog v-if="dialog === 'guide'" @close="dialog = undefined" />
    <BatchImageCreateDialog v-if="dialog === 'create'" v-model:key-id="createKeyId" :keys="keys" :loading="loadingKeys" :failed="keyLoadFailed"
      :submitting="submitting" @close="dialog = undefined" @refresh="refreshPage" @submit="create" />
    <BatchImageDetailDialog v-if="detail && detailKey" :key="detailId" :row="detail" :api-key="detailKey.key" :items="items"
      :busy="detailBusy" :error="itemError" :downloading="downloading" :retrying="retrying" @close="detailId = ''" @refresh="refreshDetail"
      @cancel="cancel(detail.job)" @download="download(detail.job)" @retry="retry(detail)" />
  </AppLayout>
  <ConfirmationPrompt :confirmation="confirmation" />
</template>
