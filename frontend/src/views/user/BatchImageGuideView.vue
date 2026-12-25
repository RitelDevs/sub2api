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
import FilterBar from '@/components/common/FilterBar.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import Icon from '@/components/icons/Icon.vue'
import BatchImageStart from '@/features/batch-image/components/BatchImageStart.vue'
import BatchImageCreateDialog from '@/features/batch-image/components/BatchImageCreateDialog.vue'
import BatchImageDetailDialog from '@/features/batch-image/components/BatchImageDetailDialog.vue'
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
const { lazy, retry: reloadGuide } = useTaskDialogs()
const BatchImageGuideDialog = lazy(() => import('@/features/batch-image/components/BatchImageGuideDialog.vue'))
const dialog = ref<'create' | 'guide'>()
const firstPrompt = ref('')
const noKeys = computed(() => !keys.value.length && (dialog.value === 'create' || (!loadingKeys.value && !keyLoadFailed.value)))
const keyNames = computed(() => new Map(keys.value.map(key => [key.id, key.name || `API Key #${key.id}`])))
const detailKey = computed(() => keys.value.find(key => key.id === detail.value?.job.keyId))
const filterCount = computed(() => [filters.apiKeyId, filters.downloaded].filter(Boolean).length)

const reviewId = ref('')
function reviewFailures(id: string) {
  reviewId.value = id
  selectJob(id)
}
function closeDetail() {
  detailId.value = ''
  reviewId.value = ''
}
function openCreate() {
  dialog.value = 'create'
  if (!keys.value.length) void refreshPage()
}
async function create(key: ApiKey, request: BatchImageSubmitRequest) {
  if (await submit(key, request)) {
    firstPrompt.value = ''
    dialog.value = undefined
  }
}
function toggleChildren(id: string) {
  if (expanded.has(id)) expanded.delete(id)
  else expanded.add(id)
}
</script>

<template>
  <AppLayout>
    <template #actions>
      <RouterLink v-if="noKeys" to="/keys?create=1" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
        {{ t('batchImage.actions.createKey') }}<Icon name="externalLink" size="sm" />
      </RouterLink>
      <button v-else-if="keys.length" type="button" class="btn btn-primary" :disabled="loadingKeys || !!retrying" @click="openCreate">
        <Icon name="plus" size="md" />{{ t('batchImage.actions.createJob') }}
      </button>
      <button type="button" class="btn btn-ghost" :aria-label="t('batchImage.actions.usageGuide')"
        :title="t('batchImage.actions.usageGuide')" :disabled="!!retrying" @click="dialog = 'guide'">
        <Icon name="book" size="md" /><span class="max-[359px]:sr-only">{{ t('batchImage.actions.usageGuide') }}</span>
      </button>
    </template>

    <div v-if="keyLoadFailed" role="alert" class="card-tone-orange mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[26px] p-5">
      {{ t('batchImage.messages.loadKeysFailed') }}
      <button type="button" class="btn btn-secondary" @click="refreshPage">{{ t('common.retry') }}</button>
    </div>
    <div v-if="!keys.length && loadingKeys && !noKeys" role="status" class="skeleton h-44" :aria-label="t('batchImage.create.loadingKeys')" />
    <BatchImageStart v-else-if="noKeys" v-model="firstPrompt" needs-key :busy="!!retrying" @refresh="refreshPage" @create="openCreate" />
    <TablePageLayout v-else-if="keys.length" open>
      <template #filters>
        <FilterBar :active="filterCount" :submittable="false" :resettable="filtered" @reset="resetFilters" @submit="applyFilters">
          <SearchInput v-model="filters.taskName" class="filter-bar-search" :label="t('batchImage.filters.searchTaskName')"
            :placeholder="t('batchImage.filters.searchTaskName')" @search="applyFilters" />
          <select v-model="filters.status" class="input" :aria-label="t('common.status')" @change="applyFilters">
            <option value="">{{ t('batchImage.filters.allStatuses') }}</option>
            <option v-for="status in statusFilters" :key="status" :value="status">{{ jobStatus(status).label }}</option>
          </select>
          <template #more>
            <label class="col-span-full sm:col-span-1">{{ t('batchImage.columns.apiKey') }}
              <select v-model="filters.apiKeyId" class="input" @change="applyFilters">
                <option value="">{{ t('batchImage.filters.allApiKeys') }}</option>
                <option v-for="key in keys" :key="key.id" :value="String(key.id)">{{ keyNames.get(key.id) }}</option>
              </select>
            </label>
            <label class="col-span-full sm:col-span-1">{{ t('batchImage.columns.downloadStatus') }}
              <select v-model="filters.downloaded" class="input" @change="applyFilters">
                <option value="">{{ t('batchImage.filters.allDownloadStates') }}</option>
                <option value="true">{{ t('batchImage.filters.downloaded') }}</option>
                <option value="false">{{ t('batchImage.filters.notDownloaded') }}</option>
              </select>
            </label>
          </template>
          <template #tools><RefreshButton :spinning="busy" :disabled="busy" @click="refreshPage" /></template>
        </FilterBar>
        <div v-if="selected.length" class="filter-controls card-tone-primary mt-3 rounded-[26px] p-3">
          <span class="mr-auto px-2 font-medium" aria-live="polite">{{ t('batchImage.list.selectedJobs', { count: selected.length }, selected.length) }}</span>
          <button type="button" class="btn btn-secondary btn-md" :disabled="!!downloading || !downloadable.length" @click="download()">
            <Icon name="download" size="sm" />{{ t('batchImage.actions.downloadSelected') }}
          </button>
          <button type="button" class="btn btn-danger btn-md" :disabled="!deletable.length" @click="deleteRecords()">
            <Icon name="trash" size="sm" />{{ t('batchImage.actions.deleteRecords') }}
          </button>
        </div>
      </template>
      <template #table>
        <BatchJobTable v-if="visible.length || loading || (filtered && !error)" v-model:selected="selected" :rows="visible" :keys-by-id="keyNames"
          :expanded="expanded" :loading="loading" :downloading="downloading" :retrying="retrying" @toggle="toggleChildren" @select="selectJob" @failures="reviewFailures"
          @download="download" @retry="retry" @delete="deleteRecords">
          <EmptyState icon="search" :title="t('batchImage.list.noMatches')">
            <template #action><button type="button" class="btn btn-secondary" @click="resetFilters">{{ t('common.reset') }}</button></template>
          </EmptyState>
        </BatchJobTable>
        <BatchImageStart v-else-if="!error && !keyLoadFailed" v-model="firstPrompt" :needs-key="false" :busy="!!retrying" @create="openCreate" />
      </template>
      <template #pagination>
        <p v-if="error" role="alert" class="text-center">{{ t('batchImage.messages.loadJobsFailed') }}</p>
        <InfiniteListSentinel v-if="!keyLoadFailed" :loading="busy" :error="error" :has-more="hasMore" :progress="visible.length" @load-more="loadMore" @retry="retryList" />
      </template>
    </TablePageLayout>
    <BatchImageGuideDialog v-if="dialog === 'guide'" @close="dialog = undefined" />
    <DialogLoadError v-if="dialog === 'guide' && reloadGuide" @retry="reloadGuide" @close="dialog = undefined" />
    <BatchImageCreateDialog v-if="dialog === 'create'" v-model:key-id="createKeyId" :initial-prompt="firstPrompt" :keys="keys" :loading="loadingKeys" :failed="keyLoadFailed"
      :submitting="submitting" @close="dialog = undefined" @refresh="refreshPage" @submit="create" />
    <BatchImageDetailDialog v-if="detail && detailKey" :key="detailId" :row="detail" :api-key="detailKey.key" :items="items"
      :busy="detailBusy" :error="itemError" :downloading="downloading" :retrying="retrying" :review-failures="reviewId === detailId" @close="closeDetail" @refresh="refreshDetail"
      @cancel="cancel(detail.job)" @download="download(detail.job)" @retry="retry(detail)" />
  </AppLayout>
  <ConfirmationPrompt :confirmation="confirmation" />
</template>
