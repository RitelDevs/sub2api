import { SCHEDULING_THRESHOLD_PLATFORMS } from '@/api/admin/settings'

export const ACCOUNT_SCHEDULING_THRESHOLD_CREDENTIAL_KEY = 'account_scheduling_threshold'
export const MIN_THRESHOLD = 1
export const MAX_THRESHOLD = 100

export function supportsAccountSchedulingThresholdOverridePlatform(platform?: string) {
  return !!platform && (SCHEDULING_THRESHOLD_PLATFORMS as readonly string[]).includes(platform)
}

// No saved override means inheritance. A saved value of 100 explicitly disables auto-stop.
export function normalizeAccountSchedulingThresholdOverride(value: unknown): number | null {
  const integer = Math.trunc(Number(value))
  return integer >= MIN_THRESHOLD && integer <= MAX_THRESHOLD ? integer : null
}

export function clampAccountSchedulingThresholdOverride(value: unknown): number {
  return Math.min(MAX_THRESHOLD, Math.max(MIN_THRESHOLD, Math.trunc(Number(value) || MAX_THRESHOLD)))
}
