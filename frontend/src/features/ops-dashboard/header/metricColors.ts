export const colors = {
  unknown: 'text-ink',
  ok: 'text-[var(--ritel-leaf-deep)]',
  warning: 'text-[var(--ritel-orange-deep)]',
  critical: 'text-[var(--ritel-danger)]'
} as const

export function level(value: number | null, warning: number, critical: number) {
  if (value == null) return 'unknown'
  if (value >= critical) return 'critical'
  return value >= warning ? 'warning' : 'ok'
}

export function upperLimitColor(value: number | null, limit?: number | null) {
  if (value == null || limit == null) return colors.ok
  return colors[level(value, limit * 0.8, limit)]
}
