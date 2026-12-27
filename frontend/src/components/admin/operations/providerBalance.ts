import type { MatureProvider } from '@/api/admin/matureProviders'

export function providerBalance(provider?: MatureProvider) {
  if (!provider || provider.status !== 'connected' || provider.suppress_low_balance_alert ||
    provider.low_balance_threshold == null || provider.metrics.balance == null) return 'unknown'
  return provider.metrics.balance < provider.low_balance_threshold ? 'low' : 'normal'
}
