import { computed, onMounted, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { adminAPI } from '@/api/admin'
import { performanceWindowMinutes, type AccountPerformance } from '@/types/accountPerformance'
import type { AccountListItem } from '@/types'

export function useAccountPerformance(accounts: Ref<AccountListItem[]>) {
  let accountViewDisposed = false
  const performanceMetrics = ref<Record<number, AccountPerformance>>({})
  const performanceMinutes = computed(() => performanceWindowMinutes(Object.values(performanceMetrics.value)[0]))
  const performanceUnavailable = ref(false)
  // Load once for the page, then share the Ops threshold with every row and dialog.
  // undefined means unavailable; null is an explicitly disabled Ops threshold.
  const performanceErrorThreshold = ref<number | null | undefined>(undefined)
  const loadPerformanceErrorThreshold = async () => {
    try {
      const thresholds = await adminAPI.ops.getMetricThresholds()
      if (!accountViewDisposed) performanceErrorThreshold.value = thresholds.upstream_error_rate_percent_max ?? null
    } catch {
      if (!accountViewDisposed) performanceErrorThreshold.value = undefined
    }
  }
  let performanceAbort: AbortController | null = null
  let performanceRequest = 0
  const refreshPerformance = async () => {
    const ids = accounts.value.map(account => account.id)
    performanceAbort?.abort()
    if (!ids.length || accountViewDisposed) return
    const request = ++performanceRequest
    const controller = new AbortController()
    performanceAbort = controller
    try {
      const next: Record<number, AccountPerformance> = {}
      for (let start = 0; start < ids.length; start += 100) {
        if (controller.signal.aborted) return
        Object.assign(next, await adminAPI.accounts.getPerformance(ids.slice(start, start + 100), controller.signal))
      }
      if (request !== performanceRequest || controller.signal.aborted) return
      performanceMetrics.value = next
      performanceUnavailable.value = false
    } catch {
      if (request === performanceRequest && !controller.signal.aborted) {
        performanceMetrics.value = {}
        performanceUnavailable.value = true
      }
    }
  }
  watch(() => accounts.value.map(account => account.id).join(','), () => { void refreshPerformance() })
  useIntervalFn(() => { void refreshPerformance() }, 30_000)
  onMounted(loadPerformanceErrorThreshold)
  onScopeDispose(() => {
    accountViewDisposed = true
    performanceAbort?.abort()
  })
  return { performanceMetrics, performanceMinutes, performanceUnavailable, performanceErrorThreshold, refreshPerformance }
}
