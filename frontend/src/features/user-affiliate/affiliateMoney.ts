import { formatAdaptiveMoney } from '@/utils/consoleDisplay'

/** Keep the sign before the dollar symbol, including for sub-cent reversals. */
export function formatAffiliateMoney(value: number | null | undefined): string {
  const amount = value ?? 0
  return amount < 0 ? `-${formatAdaptiveMoney(-amount)}` : formatAdaptiveMoney(amount)
}
