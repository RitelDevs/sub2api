import { onScopeDispose, ref, type ComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { usageAPI } from '@/api'
import type { BatchApiKeysUsageResponse, BatchApiKeyUsageStats } from '@/api/usage'
import { useAppStore } from '@/stores/app'
import type { ApiKey } from '@/types'
import { formatAmount } from '@/utils/consoleDisplay'
import { usageCharge } from '@/components/user/dashboard/overviewRequests'

type Range = { start_date: string; end_date: string; timezone: string }
type Quotas = NonNullable<BatchApiKeysUsageResponse['quotas']>
const batchSize = 100

function applyQuota(key: ApiKey, quota: Quotas[string]) {
  // Only the counters, limits and status belong to this endpoint.
  key.quota = quota.quota
  key.quota_used = quota.quota_used
  key.rate_limit_1d = quota.rate_limit_1d
  key.usage_1d = quota.usage_1d
  key.status = quota.status
}

/** Page loads publish per row. Background polls keep the last reading until every batch succeeds. */
export function useKeyUsage(keys: ComputedRef<Map<number, ApiKey>>, range: () => Range) {
  const { t } = useI18n()
  const app = useAppStore()
  const usageStats = ref<Record<string, BatchApiKeyUsageStats>>({})
  const pendingUsage = ref(new Map<number, symbol>())
  const failedUsage = ref(new Set<number>())
  let foreground = new AbortController()
  let background: AbortController | undefined

  function formatUsageCost(id: number, field: 'today_actual_cost' | 'total_actual_cost', digits = 4) {
    const value = usageStats.value[id]?.[field]
    if (!Number.isFinite(value)) return '—'
    // Match usage analysis for sub-dollar charges, including amounts that round up to a cent.
    if (value > 0 && value < 1) return usageCharge(value)
    return '$' + formatAmount(value, digits)
  }

  function stopPoll() {
    background?.abort()
    background = undefined
  }
  function pause() {
    stopPoll()
    foreground.abort()
    foreground = new AbortController()
  }
  function reset() {
    pause()
    pendingUsage.value.clear()
    failedUsage.value.clear()
  }
  onScopeDispose(pause)

  function publish(id: number, requested: Map<number, ApiKey>, response: BatchApiKeysUsageResponse, poll: boolean) {
    const key = keys.value.get(id)
    if (!key) return
    const quota = response.quotas?.[id]
    // A successful reset can replace this record while its initial spending read is pending.
    if (quota && requested.get(id) === key) applyQuota(key, quota)
    const entry = response.stats?.[id]
    // Older replies may only carry the map key. Never use a conflicting embedded ID.
    const row = entry?.api_key_id == null || entry.api_key_id === id ? entry : undefined
    const complete = Number.isFinite(row?.today_actual_cost) && Number.isFinite(row?.total_actual_cost)
    if (complete) failedUsage.value.delete(id)
    else if (poll) return
    else failedUsage.value.add(id)
    if (row) usageStats.value[id] = row
  }

  async function loadBatch(ids: number[], dates: Range) {
    const { signal } = foreground
    const requested = keys.value
    const batch = Symbol()
    const isCurrent = (id: number) => !signal.aborted && pendingUsage.value.get(id) === batch
    for (const id of ids) {
      pendingUsage.value.set(id, batch)
      failedUsage.value.delete(id)
      delete usageStats.value[id]
    }
    // Keep the pending IDs so that resume can finish an interrupted page load.
    if (document.hidden || navigator.onLine === false) return
    try {
      const response = await usageAPI.getDashboardApiKeysUsage(ids, { signal, ...dates })
      for (const id of ids) if (isCurrent(id)) publish(id, requested, response, false)
    } catch (error) {
      if (signal.aborted || (error as Error)?.name === 'AbortError' || (error as { code?: string })?.code === 'ERR_CANCELED') return
      const failed = ids.filter(isCurrent)
      if (!failed.length) return
      for (const id of failed) failedUsage.value.add(id)
      console.error('Failed to load usage stats:', error)
      app.showError(t('keys.failedToLoadUsage'))
    } finally {
      for (const id of ids) if (isCurrent(id)) pendingUsage.value.delete(id)
    }
  }

  function load(ids: number[]) {
    stopPoll()
    const dates = range()
    for (let i = 0; i < ids.length; i += batchSize) void loadBatch(ids.slice(i, i + batchSize), dates)
  }

  async function poll() {
    if (document.hidden || navigator.onLine === false || background || pendingUsage.value.size || !keys.value.size) return
    const controller = new AbortController()
    background = controller
    const requested = keys.value
    const ids = [...requested.keys()]
    const options = { signal: controller.signal, ...range() }
    const stats: BatchApiKeysUsageResponse['stats'] = {}
    const quotas: Quotas = {}
    try {
      for (let i = 0; i < ids.length; i += batchSize) {
        const response = await usageAPI.getDashboardApiKeysUsage(ids.slice(i, i + batchSize), options)
        if (controller.signal.aborted) return
        Object.assign(stats, response.stats)
        Object.assign(quotas, response.quotas)
      }
      for (const id of ids) publish(id, requested, { stats, quotas }, true)
      return quotas
    } catch {
      // A transient poll failure leaves the published readings in place until the next tick.
    } finally {
      if (background === controller) background = undefined
    }
  }

  function forget(id: number) {
    delete usageStats.value[id]
    pendingUsage.value.delete(id)
    failedUsage.value.delete(id)
  }
  const retryUsage = () => load([...failedUsage.value])
  return { usageStats, pendingUsage, failedUsage, formatUsageCost, retryUsage, load, poll, pause, reset, stopPoll, forget }
}
