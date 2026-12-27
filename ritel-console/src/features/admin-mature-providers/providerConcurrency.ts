import type { MatureProvider } from '@/api/admin/matureProviders'

export const maxConcurrency = 1_000_000

export function validConcurrency(value: number | '') {
  return value === '' || (Number.isInteger(value) && value >= 0 && value <= maxConcurrency)
}

export function hasConcurrencyField(provider: MatureProvider) {
  const value = provider.max_concurrency
  return value === null || (typeof value === 'number' && value > 0 && validConcurrency(value))
}
