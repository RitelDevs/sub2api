import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import type { Channel } from '@/api/admin/channels'
import { extractApiErrorMessage } from '@/utils/apiError'
import {
  channelPricingToPlatforms, parsePricingBundle, serializePricingBundle, serializePricingCollection,
  type PricingBundle, type PricingImport,
} from '@/views/admin/channelPricingBundle'
import { MAX_PRICING_FILE_BYTES } from '@/views/admin/channelPricingTransfer'

export async function readPricingFile(file: File) {
  if (file.size > MAX_PRICING_FILE_BYTES) throw new Error('admin.channels.pricingTransfer.invalidFile')
  return file.text()
}

export function downloadPricing(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export interface BulkEdit {
  channels: Channel[]
  initialPricing?: PricingBundle
  initialPricingById?: Record<number, PricingBundle>
}

export function bulkEditTargets(channels: Channel[], pricing?: PricingImport): BulkEdit {
  if (!pricing?.isCollection) return { channels, initialPricing: pricing?.bundles[0] }
  // Even a single-row collection is matched by name. Only templates can fan out.
  const byName = new Map(pricing.bundles.map(bundle => [bundle.name, bundle]))
  const targets = new Set(channels.map(channel => channel.name))
  if (byName.size !== pricing.bundles.length || targets.size !== channels.length ||
      byName.size !== targets.size || channels.some(channel => !byName.has(channel.name))) {
    throw new Error('admin.channels.pricingTransfer.selectionMismatch')
  }
  return { channels, initialPricingById: Object.fromEntries(channels.map(row => [row.id, byName.get(row.name)!])) }
}

function pricingDraft(channel: Channel): PricingBundle {
  return { name: channel.name, platforms: channelPricingToPlatforms(channel.model_pricing ?? []) }
}

export function usePricingFiles() {
  const { t } = useI18n()
  const app = useAppStore()

  function report(error: unknown) {
    const key = error instanceof Error ? error.message : ''
    app.showError(key.startsWith('admin.channels.') ? t(key) : extractApiErrorMessage(error, t('admin.channels.pricingTransfer.invalidFile')))
  }
  function singleFile(channel: Channel) {
    const draft = pricingDraft(channel)
    return serializePricingBundle(draft.name, draft.platforms, t)
  }
  function copy(channel: Channel) {
    const draft = parsePricingBundle(singleFile(channel), t)
    draft.name = t('admin.channels.pricingTransfer.copyName', { name: channel.name })
    return draft
  }
  function exportRow(channel: Channel) {
    try { downloadPricing(singleFile(channel), `channel-pricing-${channel.id}.json`) }
    catch (error) { report(error) }
  }
  function exportCollection(rows: Channel[]) {
    downloadPricing(serializePricingCollection(rows.map(pricingDraft), t), 'channel-pricing-collection.json')
  }
  return { report, copy, exportRow, exportCollection }
}
