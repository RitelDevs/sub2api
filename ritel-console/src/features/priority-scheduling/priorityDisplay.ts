import type { Composer } from 'vue-i18n'
import type { PriorityCandidate, PrioritySnapshot } from '@/api/admin/priorityScheduling'

// A missing observation window must stay unknown, even if the settings form has defaults.
export function measuredMinutes(metrics: PriorityCandidate['performance']) {
  if (!metrics) return
  const minutes = (Date.parse(metrics.window_end) - Date.parse(metrics.window_start)) / 60_000
  return Number.isInteger(minutes) && minutes > 0 ? minutes : undefined
}

export function performanceSource(snapshot: PrioritySnapshot, t: Composer['t']) {
  if (snapshot.performance_scope === 'model') return t('priorityScheduling.performanceSourceModel', { model: snapshot.model })
  if (snapshot.performance_scope === 'account') return t('priorityScheduling.performanceSourceAccount')
  return t('priorityScheduling.performanceSource')
}

export function formatMs(value?: number | null) {
  return value != null && value >= 0 ? `${Math.round(value)} ms` : '—'
}

export function tierStatus(row: Partial<PriorityCandidate>) {
  if (row.latency_recovery || row.reasons?.includes('latency_recovery')) return 'recovery'
  if (row.tier === 'insufficient') return 'cold'
  return row.tier === 'eligible' || row.tier === 'degraded' ? row.tier : 'unknown'
}

export const tierTones = {
  eligible: 'success', degraded: 'orange', recovery: 'violet', cold: 'info', unknown: 'neutral',
} as const

export const dimensions = [
  { key: 'quality_score', label: 'quality_weight', color: 'bg-[var(--ritel-leaf)]' },
  { key: 'latency_score', label: 'latency_weight', color: 'bg-[var(--ritel-sky)]' },
  { key: 'throughput_score', label: 'load_weight', color: 'bg-[var(--ritel-violet)]' },
  { key: 'cost_score', label: 'cost_weight', color: 'bg-[var(--ritel-gold)]' },
] as const
