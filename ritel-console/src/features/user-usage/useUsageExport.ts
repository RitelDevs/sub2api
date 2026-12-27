import { computed, onScopeDispose, reactive, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { usageAPI } from '@/api'
import { useAppStore } from '@/stores/app'
import type { UsageLog } from '@/types'
import { getBillingModeLabel, getDisplayBillingMode } from '@/utils/billingMode'
import { formatReasoningEffort } from '@/utils/format'
import { EXPORT_PAGE_SIZE, fetchAllExportPages, isExportAbortError } from '@/utils/pagedExport'
import { showUpstreamResponseModelToUsers } from '@/utils/upstreamResponseModel'
import { formatUsageCacheRate, showUsageCacheRate } from '@/utils/usageCacheRate'
import { resolveUsageRequestType } from '@/utils/usageRequestType'
import { publicUsage } from './usageLabels'
import { recordParams, type UsageQuery } from './usageQuery'

const getRequestTypeExportText = (log: UsageLog): string => {
  const requestType = resolveUsageRequestType(log)
  if (requestType === 'cyber') return 'Cyber'
  if (requestType === 'live') return 'Live'
  if (requestType === 'ws_v2') return 'WS'
  if (requestType === 'stream') return 'Stream'
  if (requestType === 'sync') return 'Sync'
  return 'Unknown'
}

// Keep the existing Original Cost column for consumers. A missing reading is an empty cell.
const csvAmount = (amount: number) => Number.isFinite(amount) ? amount.toFixed(8) : ''

const escapeCSVValue = (value: unknown): string => {
  if (value == null) return ''
  const str = String(value)
  const escaped = str.replace(/"/g, '""')
  if (str === '-') return str
  if (/^[=+\-@\t\r]/.test(str)) return `"\'${escaped}"`
  if (/[,"\n\r]/.test(str)) return `"${escaped}"`
  return str
}

export function useUsageExport(query: Readonly<Ref<UsageQuery>>, total: Readonly<Ref<number | undefined>>) {
  const { t } = useI18n()
  const appStore = useAppStore()
  const includeCacheRate = computed(() => showUsageCacheRate(appStore.cachedPublicSettings, 'user'))
  const includeUpstreamResponseModel = computed(() => showUpstreamResponseModelToUsers(appStore.cachedPublicSettings))
  const exportProgress = reactive({ show: false, progress: 0, current: 0, total: 0, notice: '' })
  let exportAbortController: AbortController | null = null
  const cancelExport = () => exportAbortController?.abort()

  const exportToCSV = async () => {
    if (exportProgress.show) return
    if ((total.value ?? 0) === 0) {
      appStore.showWarning(t('usage.noDataToExport'))
      return
    }
    const controller = new AbortController()
    exportAbortController = controller
    Object.assign(exportProgress, { show: true, progress: 0, current: 0, total: total.value ?? 0, notice: '' })
    try {
      const exportParams = recordParams(query.value, 1, EXPORT_PAGE_SIZE)
      const allLogs = await fetchAllExportPages<UsageLog>({
        signal: controller.signal,
        fetchPage: (page, pageSize) => usageAPI.query({ ...exportParams, page, page_size: pageSize }, { signal: controller.signal }),
        onProgress: ({ fetched, total }) => {
          exportProgress.notice = ''
          exportProgress.current = fetched
          exportProgress.total = total
          exportProgress.progress = total > 0 ? Math.min(100, Math.round((fetched / total) * 100)) : 0
        },
        onRateLimited: ({ waitSeconds }) => {
          exportProgress.notice = t('usage.exportRateLimitedWait', { seconds: waitSeconds })
        },
      })
      if (allLogs.length === 0) {
        appStore.showWarning(t('usage.noDataToExport'))
        return
      }
      const headers = [
        'Time',
        'API Key Name',
        'Model',
        ...(includeUpstreamResponseModel.value ? ['Upstream Response Model'] : []),
        'Reasoning Effort',
        'Inbound Endpoint',
        'IP Address',
        'Type',
        'Billing Mode',
        'Input Tokens',
        'Output Tokens',
        'Cache Read Tokens',
        'Cache Creation Tokens',
        ...(includeCacheRate.value ? ['Cache Rate'] : []),
        'Rate Multiplier',
        'Billed Cost',
        'Original Cost',
        'First Token (ms)',
        'Duration (ms)',
      ]
      const rows = allLogs.map(row => {
        const log = publicUsage(row)
        return [
          log.created_at,
          log.api_key?.name || '',
          log.model,
          ...(includeUpstreamResponseModel.value ? [log.upstream_response_model?.trim() || ''] : []),
          formatReasoningEffort(log.reasoning_effort),
          log.inbound_endpoint || '',
          log.ip_address || '',
          getRequestTypeExportText(log),
          getBillingModeLabel(getDisplayBillingMode(log), t),
          log.input_tokens,
          log.output_tokens,
          log.cache_read_tokens,
          log.cache_creation_tokens,
          ...(includeCacheRate.value ? [formatUsageCacheRate(log) ?? ''] : []),
          log.rate_multiplier,
          csvAmount(log.actual_cost),
          csvAmount(log.total_cost),
          log.first_token_ms ?? '',
          log.duration_ms ?? '',
        ].map(escapeCSVValue).join(',')
      })
      const csvContent = [
        headers.map(escapeCSVValue).join(','),
        ...rows,
      ].join('\n')
      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `usage_${exportParams.start_date?.replace(/:/g, '-')}_to_${exportParams.end_date?.replace(/:/g, '-')}.csv`
      try { link.click() } finally { window.URL.revokeObjectURL(url) }
      appStore.showSuccess(t('usage.exportSuccess'))
    } catch (error) {
      if (exportAbortController !== controller) return
      if (isExportAbortError(error)) {
        appStore.showInfo(t('usage.exportCancelled'))
      } else {
        console.error('CSV Export failed:', error)
        appStore.showError(t('usage.exportFailed'))
      }
    } finally {
      if (exportAbortController === controller) {
        exportAbortController = null
        exportProgress.show = false
      }
    }
  }

  function clear() {
    cancelExport()
    exportAbortController = null
    exportProgress.show = false
  }
  onScopeDispose(clear)
  return { progress: exportProgress, start: exportToCSV, cancel: cancelExport, clear }
}
