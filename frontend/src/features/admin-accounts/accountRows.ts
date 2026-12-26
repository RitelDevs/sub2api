import type { Account, AccountListItem } from '@/types'
import { buildGrokUsageRefreshKey, buildAccountUsageRefreshKey } from '@/utils/accountUsageRefresh'
import { isValidAccountCostMultiplier } from '@/utils/accountCost'
import type { UpstreamBillingRatesResponse as UpstreamRatePage } from '@/types'

function shouldReplaceAutoRefreshRow(current: Account, next: Account) {
  return (
    current.updated_at !== next.updated_at ||
    current.rate_multiplier !== next.rate_multiplier ||
    current.extra?.cost_multiplier !== next.extra?.cost_multiplier ||
    // Bindings have their own revision; do not rely on the account timestamp
    // to invalidate the displayed upstream identity or declaration snapshot.
    JSON.stringify(current.upstream_channel_binding ?? null) !== JSON.stringify(next.upstream_channel_binding ?? null) ||
    current.credentials?.base_url !== next.credentials?.base_url ||
    JSON.stringify(current.extra?.upstream_billing_probe ?? null) !== JSON.stringify(next.extra?.upstream_billing_probe ?? null) ||
    current.extra?.upstream_billing_probe_enabled !== next.extra?.upstream_billing_probe_enabled ||
    current.extra?.upstream_billing_rate_sync_enabled !== next.extra?.upstream_billing_rate_sync_enabled ||
    current.extra?.upstream_billing_provider !== next.extra?.upstream_billing_provider ||
    current.current_concurrency !== next.current_concurrency ||
    JSON.stringify(current.extra?.auto_config_concurrency) !== JSON.stringify(next.extra?.auto_config_concurrency) ||
    current.current_window_cost !== next.current_window_cost ||
    current.active_sessions !== next.active_sessions ||
    current.current_rpm !== next.current_rpm ||
    current.rpm_paused !== next.rpm_paused ||
    current.rpm_reset_at !== next.rpm_reset_at ||
    current.schedulable !== next.schedulable ||
    current.status !== next.status ||
    current.rate_limit_reset_at !== next.rate_limit_reset_at ||
    current.extra?.openai_excel_bps !== next.extra?.openai_excel_bps ||
    current.extra?.openai_excel_bps_rate_limit_reset_at !== next.extra?.openai_excel_bps_rate_limit_reset_at ||
    current.extra?.openai_excel_bps_rate_limit_reason !== next.extra?.openai_excel_bps_rate_limit_reason ||
    JSON.stringify(current.extra?.openai_gateway_borrow_models) !== JSON.stringify(next.extra?.openai_gateway_borrow_models) ||
    JSON.stringify(current.extra?.quality_candy_models) !== JSON.stringify(next.extra?.quality_candy_models) ||
    current.overload_until !== next.overload_until ||
    current.temp_unschedulable_until !== next.temp_unschedulable_until ||
    buildAccountUsageRefreshKey(current) !== buildAccountUsageRefreshKey(next) ||
    buildGrokUsageRefreshKey(current) !== buildGrokUsageRefreshKey(next)
  )
}


export function reconcileRows(current: AccountListItem[], incoming: AccountListItem[]) {
  const byId = new Map(current.map(row => [row.id, row]))
  return incoming.map(next => {
    const previous = byId.get(next.id)
    return previous && !shouldReplaceAutoRefreshRow(previous, next) ? previous : next
  })
}

// Undefined concurrency means the edit response omitted it. Null is an explicit unknown reading.
export const mergeRuntimeFields = (oldAccount: Account, updatedAccount: Account): Account => ({
  ...updatedAccount,
  current_concurrency: updatedAccount.current_concurrency !== undefined ? updatedAccount.current_concurrency : oldAccount.current_concurrency,
  current_window_cost: updatedAccount.current_window_cost ?? oldAccount.current_window_cost,
  active_sessions: updatedAccount.active_sessions ?? oldAccount.active_sessions
})


export function withBillingRate(account: AccountListItem, item: UpstreamRatePage['items'][number]) {
  const nextSnapshot = item.snapshot ?? null
  const previousSnapshot = account.extra?.upstream_billing_probe ?? null
  const costChanged = isValidAccountCostMultiplier(item.cost_multiplier)
    && account.extra?.cost_multiplier !== item.cost_multiplier
  if (!costChanged && JSON.stringify(previousSnapshot) === JSON.stringify(nextSnapshot)) return account

  const nextExtra = { ...(account.extra ?? {}) }
  if (costChanged) nextExtra.cost_multiplier = item.cost_multiplier
  if (nextSnapshot) nextExtra.upstream_billing_probe = nextSnapshot
  else delete nextExtra.upstream_billing_probe
  return {
    ...account,
    ...(typeof nextSnapshot?.synced_rate_multiplier === 'number'
      ? { rate_multiplier: nextSnapshot.synced_rate_multiplier }
      : {}),
    extra: nextExtra
  }
}
