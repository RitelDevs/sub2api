import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getBatchImageJob, listBatchImageItems } from '@/api/batchImage'
import { useAppStore } from '@/stores/app'
import { jobName, terminal, type DetailItem, type JobRow } from './batchImageDomain'
import { useBatchMessages } from './messages'
import type { useBatchImageJobs } from './useBatchImageJobs'

type JobSource = Pick<ReturnType<typeof useBatchImageJobs>, 'detail' | 'detailId' | 'keyFor' | 'update'>

export function useBatchImageDetail({ detail, detailId, keyFor, update }: JobSource) {
  const { t } = useI18n()
  const { errorMessage } = useBatchMessages()
  const app = useAppStore()
  const items = ref<DetailItem[]>([])
  const loadingItems = ref(false)
  const refreshing = ref(false)
  const itemError = ref('')
  const busy = computed(() => loadingItems.value || refreshing.value)
  let revision = 0

  async function fetchItems(row: JobRow, key: string) {
    const results = await Promise.all([row.job, ...row.children].map(async job => {
      const result = await listBatchImageItems(key, job.id)
      const source = t(job.id === row.job.id ? 'batchImage.detail.mainTask' : 'batchImage.detail.childTask', { name: jobName(job) })
      return result.data.map(item => ({ ...item, batch_id: job.id, source_task_name: source }))
    }))
    return results.flat()
  }

  async function loadItems() {
    const row = detail.value
    if (!row || loadingItems.value) return
    const key = keyFor(row.job)
    if (!key) return
    const session = revision
    loadingItems.value = true
    itemError.value = ''
    try {
      const result = await fetchItems(row, key.key)
      if (session === revision) items.value = result
    } catch (error) {
      if (session !== revision) return
      itemError.value = errorMessage(error, 'loadItemsFailed')
      app.showError(itemError.value)
    } finally {
      if (session === revision) loadingItems.value = false
    }
  }

  async function refreshJob(polling = false) {
    const row = detail.value
    if (!row || refreshing.value) return
    const key = keyFor(row.job)
    if (!key) return
    const session = revision
    refreshing.value = true
    try {
      const job = await getBatchImageJob(key.key, row.job.id)
      if (session !== revision || job.id !== row.job.id) return
      update(job, key.id)
      if (polling && terminal(job)) await loadItems()
    } catch (error) {
      if (session === revision) app.showError(errorMessage(error, 'refreshFailed'))
    } finally {
      if (session === revision) refreshing.value = false
    }
  }
  function refreshDetail() {
    return Promise.all([refreshJob(), loadItems()])
  }
  // Cancelling a job supersedes any in-flight status poll, even if it finishes last.
  function invalidate() {
    revision++
    refreshing.value = false
    loadingItems.value = false
    itemError.value = ''
  }
  watch(detailId, () => {
    invalidate()
    items.value = []
  }, { flush: 'sync' })
  onScopeDispose(invalidate)
  watch(() => detail.value && !terminal(detail.value.job) ? detailId.value : '', (id, _, cleanup) => {
    if (!id) return
    const timer = setInterval(() => { if (!busy.value) void refreshJob(true) }, 8000)
    cleanup(() => clearInterval(timer))
  })
  function selectJob(id: string, submitted = false) {
    detailId.value = id
    if (submitted) void loadItems()
    else void refreshDetail()
  }
  function itemsForRetry(row: JobRow, key: string) {
    if (row.job.id === detailId.value && items.value.length && !itemError.value && !busy.value) return items.value
    return fetchItems(row, key)
  }
  function onCancelled() {
    invalidate()
    void loadItems()
  }
  return { selectJob, items, busy, itemError, refreshDetail, itemsForRetry, onCancelled }
}
