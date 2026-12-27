import { computed, onMounted, onScopeDispose, provide, reactive, ref, watch } from 'vue'
import type { BatchImageJob } from '@/api/batchImage'
import { useBatchImageAccess } from '@/composables/useBatchImageAccess'
import { useBatchImageJobList } from '@/composables/useBatchImageJobList'
import { batchImagePageAccessKey } from '@/navigation/consoleNavigation'
import { useAppStore } from '@/stores/app'
import type { ApiKey } from '@/types'
import { groupJobs, type Job } from './batchImageDomain'
import { useBatchMessages } from './messages'

function blankFilters() {
  return { taskName: '', apiKeyId: '', status: '', downloaded: '' }
}

export function useBatchImageJobs() {
  const app = useAppStore()
  const { errorMessage, message } = useBatchMessages()
  const { loadBatchImageDirectory } = useBatchImageAccess()
  const lifetime = new AbortController()
  const keys = ref<ApiKey[]>([])
  const loadingKeys = ref(false)
  const keyLoadFailed = ref(false)
  const createKeyId = ref(0)
  provide(batchImagePageAccessKey, computed(() => keys.value.length > 0))
  const filters = reactive(blankFilters())
  const filtered = computed(() => Object.values(filters).some(value => value.trim()))
  const selected = ref<Array<string | number>>([])
  const expanded = reactive(new Set<string>())
  const detailId = ref('')
  const list = useBatchImageJobList<Job>({
    getKeys: () => keys.value.filter(key => !filters.apiKeyId || key.id === Number(filters.apiKeyId)),
    getFilters: () => ({
      taskName: filters.taskName.trim() || undefined,
      status: filters.status || undefined,
      downloaded: filters.downloaded || undefined,
    }),
    mapJob: (job, key) => ({ ...job, keyId: key.id }),
  })
  const loading = computed(() => loadingKeys.value || list.loading.value)
  const busy = computed(() => loading.value || list.refreshing.value || list.loadingMore.value)
  const tree = computed(() => groupJobs(list.items.value))
  const detail = computed(() => tree.value.rows.get(detailId.value))
  const visible = computed(() => tree.value.roots.flatMap(row => expanded.has(row.job.id)
    ? [row, ...row.children.map(child => tree.value.rows.get(child.id)!)] : [row]))
  const selection = computed(() => {
    const ids = new Set(selected.value)
    return [...tree.value.rows.values()].filter(row => ids.has(row.job.id)).map(row => row.job)
  })
  watch(list.error, error => { if (error) app.showError(errorMessage(error, 'loadJobsFailed')) })
  watch(tree, ({ rows }) => {
    if (!rows.has(detailId.value)) detailId.value = ''
    if (selected.value.some(id => !rows.has(String(id)))) selected.value = selected.value.filter(id => rows.has(String(id)))
    for (const id of expanded) if (!rows.has(id)) expanded.delete(id)
  })

  function keyFor(job: Job) {
    const key = keys.value.find(key => key.id === job.keyId)
    if (!key) app.showError(message('selectApiKey'))
    return key
  }

  function applyFilters() {
    selected.value = []
    expanded.clear()
    void list.reset()
  }
  function resetFilters() {
    Object.assign(filters, blankFilters())
    applyFilters()
  }
  async function refreshPage() {
    if (loadingKeys.value || lifetime.signal.aborted) return
    loadingKeys.value = true
    keyLoadFailed.value = false
    try {
      const result = await loadBatchImageDirectory(lifetime.signal)
      if (lifetime.signal.aborted) return
      keys.value = result
      if (!result.some(key => key.id === createKeyId.value)) createKeyId.value = result[0]?.id ?? 0
      if (!result.some(key => String(key.id) === filters.apiKeyId)) filters.apiKeyId = ''
    } catch {
      if (!lifetime.signal.aborted) keyLoadFailed.value = true
      return
    } finally {
      loadingKeys.value = false
    }
    await list.refresh()
  }

  function update(job: BatchImageJob, keyId: number) {
    const index = list.items.value.findIndex(row => row.id === job.id)
    const next = { ...job, keyId }
    if (index === -1) list.items.value.unshift(next)
    else list.items.value[index] = next
  }
  function remove(ids: Set<string>) {
    list.items.value = list.items.value.filter(job => !ids.has(job.id))
  }
  onMounted(() => {
    void app.fetchPublicSettings()
    void refreshPage()
  })
  onScopeDispose(() => lifetime.abort())

  return {
    list, keys, keyFor, createKeyId, loadingKeys, keyLoadFailed, loading, busy, refreshPage,
    filters, filtered, applyFilters, resetFilters, visible, expanded, selected, selection,
    detailId, detail, update, remove,
  }
}
