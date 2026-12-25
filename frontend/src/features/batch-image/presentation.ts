import { useI18n } from 'vue-i18n'
import type { BatchImageJob } from '@/api/batchImage'
import type { BadgeTone } from '@/components/common/StatusBadge.vue'
import { formatMoney, formatTimestamp } from '@/utils/consoleDisplay'
import type { DetailItem } from './batchImageDomain'

const statuses = new Map<string, [string, BadgeTone]>([
  ['queued', ['queued', 'primary']], ['running', ['running', 'info']],
  ['processing_results', ['processingResults', 'info']], ['settling', ['settling', 'primary']],
  ['completed', ['completed', 'success']], ['failed', ['failed', 'danger']],
  ['cancelled', ['cancelled', 'danger']], ['output_deleted', ['outputDeleted', 'neutral']],
])
export const statusFilters = Array.from(statuses.keys())

export function useBatchPresentation() {
  const { t } = useI18n()
  function badge(status: string, label: string, tone: BadgeTone) {
    return { status, label, tone }
  }
  function jobStatus(job: BatchImageJob | string) {
    const status = typeof job === 'string' ? job : job.status
    if (typeof job !== 'string' && status === 'completed' && job.fail_count > 0) {
      return job.success_count ? badge(status, t('batchImage.status.partialSuccess'), 'warning')
        : badge(status, t('batchImage.status.allFailed'), 'danger')
    }
    const meta = statuses.get(status === 'indexing' ? 'processing_results' : status)
    return meta ? badge(status, t(`batchImage.status.${meta[0]}`), meta[1]) : badge(status, status, 'primary')
  }
  function itemStatus(item: DetailItem, recovered: boolean) {
    const status = recovered ? 'recovered' : item.status === 'success' ? 'succeeded' : item.status
    const label = ['pending', 'succeeded', 'failed', 'cancelled', 'recovered'].includes(status)
      ? t(`batchImage.itemStatus.${status}`) : status
    if (recovered) return badge(status, label, 'neutral')
    if (status === 'succeeded') return badge(status, label, 'success')
    return badge(status, label, ['failed', 'cancelled'].includes(status) ? 'danger' : 'primary')
  }
  function itemResult(item: DetailItem, recovered: boolean, preview: boolean) {
    if (recovered) return t('batchImage.itemResult.recoveredByRetry')
    if (item.error?.code === 'EMPTY_IMAGE_OUTPUT') return t('batchImage.itemResult.emptyImageOutput')
    if (item.error?.code === 'PROVIDER_ITEM_FAILED') return t('batchImage.itemResult.providerItemFailed')
    if (item.error) return item.error.message || item.error.code || '-'
    if (item.status === 'failed') return t('batchImage.itemResult.noUsableImage')
    if (item.status === 'cancelled') return t('batchImage.itemResult.cancelled')
    if (['succeeded', 'success'].includes(item.status)) return t(preview ? 'batchImage.itemResult.readyPreview' : 'batchImage.itemResult.readyDownload')
    return t('batchImage.itemResult.waiting')
  }
  function cost(job: BatchImageJob) {
    if (job.actual_cost !== null) return formatMoney(job.actual_cost)
    if (job.status === 'failed' || job.status === 'cancelled') return formatMoney(0)
    return t('batchImage.detail.holdCost', { amount: formatMoney(job.hold_amount) })
  }
  function downloaded(job: BatchImageJob) {
    return job.downloaded_at ? formatTimestamp(job.downloaded_at * 1000) : t('batchImage.list.notDownloaded')
  }
  return { jobStatus, itemStatus, itemResult, cost, downloaded }
}
