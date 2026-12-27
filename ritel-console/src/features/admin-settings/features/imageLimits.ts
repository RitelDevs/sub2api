import { excelBPSImageLimits as limits } from '@/utils/excelBPSImageLimits'
import type { SettingsForm } from '../settingsForm'

export const requestLimits = [
  { id: 'excel-bps-image-body-limit', field: 'excel_bps_image_body_limit_mib', label: 'bodyLimit', min: 1, max: limits.bodyMiB },
  { id: 'excel-bps-image-budget', field: 'excel_bps_image_budget_mib', label: 'budget', min: limits.minBudgetMiB, max: limits.budgetMiB },
  { id: 'excel-bps-image-max-requests', field: 'excel_bps_image_max_requests', label: 'maxRequests', min: 1, max: limits.requests },
  { id: 'excel-bps-image-max-images', field: 'excel_bps_image_max_images', label: 'maxImages', min: 1, max: limits.images },
] as const
export const relayLimits = [
  { id: 'excel-bps-image-max-image-mib', field: 'excel_bps_image_max_image_mib', label: 'maxImageMiB', min: 1, max: limits.imageMiB },
  { id: 'excel-bps-image-max-total-mib', field: 'excel_bps_image_max_total_mib', label: 'maxTotalMiB', min: 1, max: limits.totalMiB },
  { id: 'excel-bps-image-storage-mib', field: 'excel_bps_image_storage_mib', label: 'storageMiB', min: 1, max: limits.storageMiB },
  { id: 'excel-bps-image-storage-entries', field: 'excel_bps_image_storage_entries', label: 'storageEntries', min: 1, max: limits.storageEntries },
  { id: 'excel-bps-image-ttl-minutes', field: 'excel_bps_image_ttl_minutes', label: 'ttlMinutes', min: 1, max: limits.ttlMinutes },
] as const

export const marginLimits = [
  { id: 'bps-image-warning-remaining', field: 'excel_bps_image_warning_remaining', label: 'policyWarning', min: 1, max: limits.images },
  { id: 'bps-image-compact-reserve', field: 'excel_bps_image_compact_reserve', label: 'policyReserve', min: 1, max: limits.images },
] as const

type Limit = typeof requestLimits[number] | typeof relayLimits[number] | typeof marginLimits[number]

export function checkImageLimits(form: SettingsForm) {
  function invalid({ field, min, max }: Limit) {
    const value = form[field]
    return !Number.isInteger(value) || value < min || value > max
  }
  const maxImages = form.excel_bps_image_max_images
  const warning = form.excel_bps_image_warning_remaining
  const reserve = form.excel_bps_image_compact_reserve
  if (requestLimits.some(item => item.label !== 'maxImages' && invalid(item)) ||
      form.excel_bps_image_budget_mib < form.excel_bps_image_body_limit_mib * 8) return 'invalidCapacity'
  if (requestLimits.some(invalid) || relayLimits.some(invalid) || marginLimits.some(invalid) ||
      (form.excel_bps_image_limit_policy === 'warn' && (reserve >= warning || warning >= maxImages)) ||
      form.excel_bps_image_max_total_mib < form.excel_bps_image_max_image_mib ||
      form.excel_bps_image_storage_mib < form.excel_bps_image_max_total_mib ||
      form.excel_bps_image_storage_entries < maxImages) return 'invalidLimits'
}
