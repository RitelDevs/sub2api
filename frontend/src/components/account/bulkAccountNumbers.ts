import { DEFAULT_ACCOUNT_COST_MULTIPLIER, isValidAccountCostMultiplier } from '@/utils/accountCost'
import { loadFactorOrNull } from './accountScheduling'

function field<T>(value: T) {
  return { enabled: false, value }
}

export function bulkAccountNumbers() {
  return {
    concurrency: field(1),
    loadFactor: field<number | null>(null),
    priority: field(1),
    billingRateMultiplier: field(1),
    groupBillingRateMultiplier: field(1),
    costMultiplier: field(DEFAULT_ACCOUNT_COST_MULTIPLIER)
  }
}

type Numbers = ReturnType<typeof bulkAccountNumbers>

export function hasNumberChanges(fields: Numbers) {
  return Object.values(fields).some(item => item.enabled)
}

export function validBulkCost({ costMultiplier }: Numbers) {
  return !costMultiplier.enabled || isValidAccountCostMultiplier(costMultiplier.value)
}

// 未勾选时整个键缺席。勾选后清空负载系数写 0，倍率的 0 本身是有效值。
export function bulkNumberPatch(fields: Numbers) {
  const { concurrency, loadFactor, priority, billingRateMultiplier, groupBillingRateMultiplier, costMultiplier } = fields
  const patch: Record<string, unknown> = {}
  if (concurrency.enabled) patch.concurrency = concurrency.value
  if (loadFactor.enabled) patch.load_factor = loadFactorOrNull(loadFactor.value) ?? 0
  if (priority.enabled) patch.priority = priority.value
  if (billingRateMultiplier.enabled) patch.rate_multiplier = billingRateMultiplier.value
  if (groupBillingRateMultiplier.enabled) patch.group_rate_multiplier = groupBillingRateMultiplier.value
  if (costMultiplier.enabled) patch.extra = { cost_multiplier: costMultiplier.value }
  return patch
}
