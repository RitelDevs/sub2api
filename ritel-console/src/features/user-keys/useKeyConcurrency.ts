import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import { keysAPI } from '@/api'
import { useConsoleResume } from '@/composables/useConsoleResume'
import type { ApiKey, ApiKeyConcurrencySnapshot } from '@/types'

export type PolicyStatus = 'loading' | 'ready' | 'stale' | 'error'

export function useKeyConcurrency(apiKeys: Ref<ApiKey[]>, showTable: () => boolean, changingPage: () => boolean) {
  const needsPolicy = ref(false)
  // Policy and counts always belong to one completed refresh, never to editable key data.
  const concurrencyState = shallowRef<{
    snapshot: ApiKeyConcurrencySnapshot | null
    status: PolicyStatus
  }>({ snapshot: null, status: 'loading' })
  const queuePolicy = computed(() => concurrencyState.value.snapshot?.queue_policy)
  const concurrencyRows = computed(() => new Map(concurrencyState.value.snapshot?.items.map(item => [item.id, item])))
  let concurrencyTimer: ReturnType<typeof setTimeout> | null = null
  let concurrencyController: AbortController | null = null
  let disposed = false

  const stopConcurrencyRefresh = () => {
    if (concurrencyTimer) clearTimeout(concurrencyTimer)
    concurrencyTimer = null
    concurrencyController?.abort()
    concurrencyState.value = {
      ...concurrencyState.value,
      status: concurrencyState.value.snapshot ? 'stale' : 'loading',
    }
  }

  const refreshConcurrency = async () => {
    if (disposed || document.hidden || navigator.onLine === false || !concurrencyScope.value || concurrencyController) return
    const controller = new AbortController()
    concurrencyController = controller
    const ids = concurrencyScope.value === 'counts' ? apiKeys.value.map(key => key.id) : []
    try {
      let snapshot: ApiKeyConcurrencySnapshot | null = null
      // Configured page sizes can exceed the endpoint's 100-ID limit; read serially.
      for (let offset = 0; offset < Math.max(ids.length, 1); offset += 100) {
        const result = await keysAPI.getConcurrency(ids.slice(offset, offset + 100), { signal: controller.signal })
        if (controller.signal.aborted) return
        if (snapshot) {
          if (snapshot.queue_policy.max_waiting !== result.queue_policy.max_waiting ||
            snapshot.queue_policy.timeout_seconds !== result.queue_policy.timeout_seconds) {
            throw new Error('API key queue policy changed during the statistics refresh')
          }
          snapshot.items.push(...result.items)
        } else {
          snapshot = { queue_policy: result.queue_policy, items: [...result.items] }
        }
      }
      concurrencyState.value = { snapshot, status: 'ready' }
    } catch {
      if (!controller.signal.aborted) {
        concurrencyState.value = {
          ...concurrencyState.value,
          status: concurrencyState.value.snapshot ? 'stale' : 'error',
        }
      }
    } finally {
      concurrencyController = null
      if (controller.signal.aborted) void refreshConcurrency()
      else concurrencyTimer = setTimeout(refreshConcurrency, 5000)
    }
  }

  useEventListener(window, 'offline', stopConcurrencyRefresh)

  const concurrencyScope = computed(() => {
    if (showTable() && apiKeys.value.length) return changingPage() ? undefined : 'counts'
    return needsPolicy.value ? 'policy' : undefined
  })
  watch(concurrencyScope, () => {
    stopConcurrencyRefresh()
    void refreshConcurrency()
  })
  useConsoleResume(() => {
    if (!concurrencyTimer) void refreshConcurrency()
  }, stopConcurrencyRefresh)
  onScopeDispose(() => {
    disposed = true
    stopConcurrencyRefresh()
  })

  return { needsPolicy, concurrencyRows, queuePolicy, policyStatus: computed(() => concurrencyState.value.status) }
}
