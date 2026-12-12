import { computed, ref } from 'vue'
import { keysAPI } from '@/api/keys'
import { useAuthStore } from '@/stores/auth'
import type { ApiKey } from '@/types'

const ownerId = ref<number | null>(null)
const allowed = ref<boolean | null>(null)
const loading = ref(false)
let pendingLoad: Promise<boolean> | null = null
let controller: AbortController | undefined
const pageSize = 100

function keyAllowsBatchImage(key: ApiKey): boolean {
  return (
    key.status === 'active' &&
    key.group?.platform === 'gemini' &&
    key.group?.allow_batch_image_generation === true
  )
}

async function findEligibleKey(signal: AbortSignal): Promise<boolean> {
  for (let page = 1; !signal.aborted; page++) {
    const response = await keysAPI.list(page, pageSize, {
      status: 'active',
      sort_by: 'created_at',
      sort_order: 'desc'
    }, { signal })
    if (signal.aborted || !response.items?.length) return false
    if (response.items.some(keyAllowsBatchImage)) return true
    if (page >= response.pages) return false
  }
  return false
}

export function useBatchImageAccess() {
  const auth = useAuthStore()
  const userId = computed(() => auth.isAuthenticated && !auth.isSimpleMode ? auth.user?.id ?? null : null)
  const current = computed(() => userId.value !== null && ownerId.value === userId.value)

  async function refreshBatchImageAccess(force = false): Promise<boolean> {
    if (current.value && !force) {
      if (pendingLoad) return pendingLoad
      if (allowed.value !== null) return allowed.value
    }

    controller?.abort()
    ownerId.value = userId.value
    allowed.value = null
    loading.value = userId.value !== null
    pendingLoad = null
    if (!loading.value) return false

    controller = new AbortController()
    const { signal } = controller
    pendingLoad = findEligibleKey(signal)
      .then(result => {
        if (signal.aborted || !current.value) return false
        allowed.value = result
        return result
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
    refreshBatchImageAccess,
  }
}
