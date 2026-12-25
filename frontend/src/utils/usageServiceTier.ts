import type { CustomerCostDetails } from '@/types'

export function normalizeUsageServiceTier(serviceTier?: string | null): string | null {
  const value = serviceTier?.trim().toLowerCase()
  if (!value) return null
  if (value === 'fast') return 'priority'
  if (value === 'default' || value === 'standard') return 'standard'
  if (value === 'priority' || value === 'flex' || value === 'ultrafast') return value
  return value
}

export function formatUsageServiceTier(serviceTier?: string | null): string {
  const normalized = normalizeUsageServiceTier(serviceTier)
  if (!normalized) return 'standard'
  return normalized
}

export function getUsageServiceTierLabel(
  serviceTier: string | null | undefined,
  translate: (key: string) => string,
  freeTier?: boolean | null,
  details?: Pick<CustomerCostDetails, 'free_fast' | 'free_ultrafast'> | null,
): string {
  const tier = formatUsageServiceTier(serviceTier)
  if (freeTier) {
    // The last turn need not be the turn that received a waiver. Old records
    // may have only the historical Free Fast marker and no detailed receipt.
    const fast = details?.free_fast === true
    const ultra = details?.free_ultrafast === true
    if (!fast && !ultra) return translate('usage.serviceTierFreeFast')
    const labels: string[] = []
    if (serviceTier && !(tier === 'priority' && fast) && !(tier === 'ultrafast' && ultra)) {
      labels.push(getUsageServiceTierLabel(serviceTier, translate))
    }
    if (fast) labels.push(translate('usage.serviceTierFreeFast'))
    if (ultra) labels.push(translate('usage.serviceTierFreeUltrafast'))
    return labels.join(' · ')
  }
  if (tier === 'priority') return translate('usage.serviceTierPriority')
  if (tier === 'ultrafast') return translate('usage.serviceTierUltrafast')
  if (tier === 'flex') return translate('usage.serviceTierFlex')
  if (tier === 'standard') return translate('usage.serviceTierStandard')
  return tier
}
