import { computed, ref } from 'vue'
import { keyAccessRevision, listBatchImageKeys } from '@/api/batchImageKeys'
import { keysAPI } from '@/api/keys'
import { useAuthStore } from '@/stores/auth'
import type { ApiKey } from '@/types'

const ownerId = ref<number | null>(null)
const revision = ref(-1)
const allowed = ref<boolean | null>(null)
const loading = ref(false)
let pendingLoad: Promise<boolean> | null = null
let controller: AbortController | undefined

export function useBatchImageAccess() {
  const auth = useAuthStore()
  const userId = computed(() => auth.isAuthenticated && !auth.isSimpleMode ? auth.user?.id ?? null : null)
  const current = computed(() => userId.value !== null && ownerId.value === userId.value && revision.value === keyAccessRevision.value)

  function resetLookup() {
    controller?.abort()
    controller = undefined
    ownerId.value = userId.value
    revision.value = keyAccessRevision.value
    allowed.value = null
    loading.value = false
    pendingLoad = null
  }

  // A full directory refresh is authoritative for subsequent menus and workspace switches.
  // Only publish the decision. The page owns the actual keys and their lifetime.
  async function loadBatchImageDirectory(signal: AbortSignal): Promise<ApiKey[]> {
    const owner = userId.value
    const startedAt = keyAccessRevision.value
    const keys = await listBatchImageKeys(keysAPI.list, signal)
    if (signal.aborted) return []
    if (owner !== userId.value || startedAt !== keyAccessRevision.value) throw new Error('Key directory changed')
    resetLookup()
    allowed.value = keys.length > 0
    return keys
  }

  async function refreshBatchImageAccess(force = false): Promise<boolean> {
    if (current.value && !force) {
      if (pendingLoad) return pendingLoad
      if (allowed.value !== null) return allowed.value
    }

    resetLookup()
    if (userId.value === null) return false
    loading.value = true
    controller = new AbortController()
    const { signal } = controller
    pendingLoad = listBatchImageKeys(keysAPI.list, signal, true)
      .then(keys => {
        if (signal.aborted || !current.value) return false
        allowed.value = keys.length > 0
        return allowed.value
      })
      .catch(() => false)
      .finally(() => {
        if (signal.aborted) return
        loading.value = false
        pendingLoad = null
        controller = undefined
      })
    return pendingLoad
  }

  return {
    canUseBatchImage: computed(() => current.value && allowed.value === true),
    batchImageAccessLoaded: computed(() => current.value && allowed.value !== null),
    batchImageAccessLoading: computed(() => current.value && loading.value),
    loadBatchImageDirectory,
    refreshBatchImageAccess,
  }
}
