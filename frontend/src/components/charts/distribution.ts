import { formatAmount } from '@/utils/consoleDisplay'

export type DistributionMetric = 'tokens' | 'actual_cost'
export interface DistributionRow { requests: number; total_tokens: number; actual_cost: number; account_cost?: number | null; cost?: number | null }

export const finite = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0
export const metricValue = (row: DistributionRow, metric: DistributionMetric) => finite(metric === 'actual_cost' ? row.actual_cost : row.total_tokens)
export const byMetric = <T extends DistributionRow>(rows: readonly T[] | undefined, metric: DistributionMetric) =>
  [...(rows ?? [])].sort((a, b) => metricValue(b, metric) - metricValue(a, metric))

export const formatCost = (value: number | null | undefined) => `$${formatAmount(value)}`
export function formatTokens(value: number) {
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`
  if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`
  if (value >= 1e3) return `${(value / 1e3).toFixed(2)}K`
  return value.toLocaleString()
}
