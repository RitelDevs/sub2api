import { computed, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  cancelBatchImageJob, deleteBatchImageJobRecord, downloadBatchImageZip, saveBlob,
  submitBatchImageJob, type BatchImageSubmitRequest,
} from '@/api/batchImage'
import type { ApiKey } from '@/types'
import { useConfirmation } from '@/composables/useConfirmation'
import { useAppStore } from '@/stores/app'
import { canDownload, canRetry, jobName, retryItems, terminal, type Job, type JobRow } from './batchImageDomain'
import { useBatchMessages } from './messages'
import type { useBatchImageJobs } from './useBatchImageJobs'
import type { useBatchImageDetail } from './useBatchImageDetail'

type JobActions = Pick<ReturnType<typeof useBatchImageJobs>, 'detailId' | 'expanded' | 'selected' | 'selection' | 'keyFor' | 'update' | 'remove'>
type DetailActions = Pick<ReturnType<typeof useBatchImageDetail>, 'selectJob' | 'itemsForRetry' | 'onCancelled'>

export function useBatchImageActions(
  { detailId, expanded, selected, selection, keyFor, update, remove }: JobActions,
  { selectJob, itemsForRetry, onCancelled }: DetailActions,
) {
  const { t } = useI18n()
  const app = useAppStore()
  const { message, errorMessage } = useBatchMessages()
  const confirmation = useConfirmation(() => ({ active: true, identity: [detailId.value, selected.value] }))
  const downloading = ref('')
  const submitting = ref(false)
  const retrying = ref('')
  const downloadable = computed(() => selection.value.filter(canDownload))
  const deletable = computed(() => selection.value.filter(terminal))
  let disposed = false
  onScopeDispose(() => { disposed = true })

  async function submit(key: ApiKey, payload: BatchImageSubmitRequest, retryId = '') {
    if (submitting.value || disposed) return false
    const previous = detailId.value
    submitting.value = true
    try {
      const prefix = retryId ? `retry-${retryId}-` : ''
      const job = await submitBatchImageJob(key.key, payload, `sub2api-ui-${prefix}${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)
      if (disposed) return false
      update(job, key.id)
      if (job.parent_batch_id) expanded.add(job.parent_batch_id)
      if (detailId.value === previous) selectJob(job.id, true)
      app.showSuccess(message(retryId ? 'retrySubmitted' : 'submitted'))
      return true
    } catch (error) {
      if (!disposed) app.showError(errorMessage(error, retryId ? 'retryFailed' : 'submitFailed'))
      return false
    } finally {
      submitting.value = false
    }
  }

  async function retry(row: JobRow) {
    if (retrying.value || submitting.value || !canRetry(row)) return
    const { job } = row
    const key = keyFor(job)
    if (!key) return
    const previous = detailId.value
    retrying.value = job.id
    try {
      const items = retryItems(job, await itemsForRetry(row, key.key))
      if (disposed || detailId.value !== previous) return
      if (!items.length) return app.showError(message('retryMissingPrompts'))
      await submit(key, {
        model: job.model, provider: job.provider, parent_batch_id: job.parent_batch_id || job.id,
        task_name: `${jobName(job)} ${message('retryTaskNameSuffix')}`,
        image_size: '1K', response_mime_type: 'image/png', items,
      }, job.id)
    } catch (error) {
      if (!disposed && detailId.value === previous) app.showError(errorMessage(error, 'retryFailed'))
    } finally {
      retrying.value = ''
    }
  }

  async function download(single?: Job) {
    const targets = single ? [single].filter(canDownload) : downloadable.value
    if (downloading.value || !targets.length) return
    try {
      for (const job of targets) {
        const key = keyFor(job)
        if (!key) return
        downloading.value = job.id
        const blob = await downloadBatchImageZip(key.key, job.id)
        if (disposed) return
        saveBlob(blob, `${job.id}.zip`)
        job.downloaded_at ??= Math.floor(Date.now() / 1000)
      }
      if (!single) app.showSuccess(message('batchDownloadStarted'))
    } catch (error) {
      if (!disposed) app.showError(errorMessage(error, 'downloadFailed'))
    } finally {
      downloading.value = ''
    }
  }

  function deleteRecords(single?: Job) {
    const targets = single ? [single].filter(terminal) : deletable.value
    if (!targets.length) return
    const title = t('common.delete')
    void confirmation.run({ message: message(single ? 'deleteConfirm' : 'deleteSelectedConfirm'), title, confirmText: title, danger: true }, async isCurrent => {
      const removed = new Set<string>()
      try {
        for (const job of targets) {
          const key = keyFor(job)
          if (!key) return
          await deleteBatchImageJobRecord(key.key, job.id)
          if (!isCurrent()) return
          removed.add(job.id)
        }
        app.showSuccess(message('deleted'))
      } catch (error) {
        if (isCurrent()) app.showError(errorMessage(error, 'deleteFailed'))
      } finally {
        if (isCurrent() && removed.size) remove(removed)
      }
    })
  }

  function cancel(job: Job) {
    if (terminal(job)) return
    const key = keyFor(job)
    if (!key) return
    const title = t('common.confirm')
    void confirmation.run({ message: message('cancelConfirm'), title, confirmText: title, danger: true }, async isCurrent => {
      try {
        const result = await cancelBatchImageJob(key.key, job.id)
        if (!isCurrent()) return
        update(result, key.id)
        onCancelled()
        app.showSuccess(message('cancelled'))
      } catch (error) {
        if (isCurrent()) app.showError(errorMessage(error, 'cancelFailed'))
      }
    })
  }
  return { confirmation, submitting, submit, retrying, retry, downloading, download, downloadable, deletable, deleteRecords, cancel }
}
