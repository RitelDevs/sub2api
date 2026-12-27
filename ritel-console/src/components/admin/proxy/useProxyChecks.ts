import { onScopeDispose, reactive, shallowRef, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import type { Proxy, ProxyQualityCheckResult } from '@/types'
import { extractApiErrorMessage } from '@/utils/apiError'
import { summarizeProxyQuality } from '@/utils/proxyQuality'
import { collectProxies, type ProxyQuery } from './proxyQuery'

type Check = 'connection' | 'quality'
type Latency = Awaited<ReturnType<typeof adminAPI.proxies.testProxy>>

function applyLatency(row: Proxy, result: Latency) {
  const data = result.success ? result : undefined
  row.latency_status = result.success ? 'success' : 'failed'
  row.latency_ms = data?.latency_ms
  row.ip_address = data?.ip_address
  row.country = data?.country
  row.country_code = data?.country_code
  row.region = data?.region
  row.city = data?.city
  row.latency_message = result.message
  row.latency_checked_at = new Date().toISOString()
}

function applyQuality(row: Proxy, result: ProxyQualityCheckResult, status: Proxy['quality_status']) {
  // Quality checks replace the latency and location snapshot even when base connectivity failed.
  applyLatency(row, {
    success: result.items.find(item => item.target === 'base_connectivity')?.status === 'pass',
    latency_ms: result.base_latency_ms || undefined,
    message: result.summary,
    ip_address: result.exit_ip,
    country: result.country,
    country_code: result.country_code,
    region: result.region,
    city: result.city,
  })
  row.quality_status = status
  row.quality_score = result.score
  row.quality_grade = result.grade
  row.quality_summary = result.summary
  row.quality_checked = result.checked_at
}

export function useProxyChecks(rows: Ref<Proxy[]>) {
  const { t } = useI18n()
  const app = useAppStore()
  const report = shallowRef<{ name: string; result: ProxyQualityCheckResult }>()
  const running = reactive({ connection: new Set<number>(), quality: new Set<number>() })
  const batching = reactive({ connection: false, quality: false })
  const lifetime = new AbortController()
  const { signal } = lifetime
  onScopeDispose(() => lifetime.abort())

  async function check(kind: Check, id: number, notify = true) {
    const busy = running[kind]
    if (busy.has(id) || signal.aborted) return
    busy.add(id)
    try {
      if (kind === 'quality') {
        const result = await adminAPI.proxies.checkProxyQuality(id)
        if (signal.aborted) return
        const row = rows.value.find(row => row.id === id)
        const status = summarizeProxyQuality(result)
        if (row) {
          applyQuality(row, result, status)
          if (notify) report.value = { name: row.name, result }
        }
        return status
      }
      const result = await adminAPI.proxies.testProxy(id)
      if (signal.aborted) return
      const row = rows.value.find(row => row.id === id)
      if (row) applyLatency(row, result)
      if (!notify) return
      if (!result.success) app.showError(result.message || t('admin.proxies.proxyTestFailed'))
      else app.showSuccess(result.latency_ms
        ? t('admin.proxies.proxyWorkingWithLatency', { latency: result.latency_ms })
        : t('admin.proxies.proxyWorking'))
    } catch (error) {
      if (signal.aborted) return
      const message = extractApiErrorMessage(error, t(kind === 'quality' ? 'admin.proxies.qualityCheckFailed' : 'admin.proxies.failedToTest'))
      const row = rows.value.find(row => row.id === id)
      if (row && kind === 'connection') applyLatency(row, { success: false, message })
      if (notify) app.showError(message)
      return 'failed' as const
    } finally {
      busy.delete(id)
    }
  }

  async function batch(kind: Check, selected: number[], query: ProxyQuery) {
    if (batching[kind] || running[kind].size || signal.aborted) return false
    batching[kind] = true
    const quality = kind === 'quality'
    try {
      const ids = selected.length ? selected : (await collectProxies(query, signal, 200)).map(row => row.id)
      if (!ids.length) {
        app.showInfo(t(quality ? 'admin.proxies.batchQualityEmpty' : 'admin.proxies.batchTestEmpty'))
        return false
      }
      const summary = { count: ids.length, healthy: 0, warn: 0, challenge: 0, failed: 0 }
      let index = 0
      const worker = async () => {
        while (index < ids.length && !signal.aborted) {
          const status = await check(kind, ids[index++], false)
          if (status) summary[status]++
        }
      }
      await Promise.all(Array.from({ length: Math.min(quality ? 3 : 5, ids.length) }, worker))
      if (signal.aborted) return false
      app.showSuccess(quality ? t('admin.proxies.batchQualityDone', summary) : t('admin.proxies.batchTestDone', { count: ids.length }))
      return true
    } catch (error) {
      if (!signal.aborted) app.showError(extractApiErrorMessage(error, t(quality ? 'admin.proxies.batchQualityFailed' : 'admin.proxies.batchTestFailed')))
      return false
    } finally {
      batching[kind] = false
    }
  }

  return { running, batching, report, check, batch }
}
