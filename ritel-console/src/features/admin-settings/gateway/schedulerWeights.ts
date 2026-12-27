import type { UpdateSettingsRequest } from '@/api/admin/settings'

// One row drives the input, the server-derived placeholder, the draft and the write allowlist.
const definitions = [
  ['lb_top_k', 'topKLabel', '7'],
  ['weight_priority', 'priorityWeight', '1'],
  ['weight_load', 'loadWeight', '1'],
  ['weight_queue', 'queueWeight', '0.7'],
  ['weight_error_rate', 'errorRateWeight', '0.8'],
  ['weight_ttft', 'ttftWeight', '0.5'],
  ['weight_reset', 'resetWeight', '0'],
  ['weight_quota_headroom', 'quotaHeadroomWeight', '0'],
  ['weight_upstream_cost', 'upstreamCostWeight', '0'],
  ['weight_previous_response', 'previousResponseWeight', '5'],
  ['weight_session_sticky', 'sessionStickyWeight', '3'],
] as const

export const schedulerWeights = definitions.map(([name, label, fallback]) => ({
  key: `openai_advanced_scheduler_${name}` as const,
  effective: `openai_advanced_scheduler_effective_${name}` as const,
  label: `admin.settings.openaiExperimentalScheduler.${label}`,
  fallback,
}))

type WeightKey = typeof schedulerWeights[number]['key']
export type SchedulerOverrides = Required<Pick<UpdateSettingsRequest, WeightKey>>

export function schedulerOverrides(input?: Partial<SchedulerOverrides>): SchedulerOverrides {
  return Object.fromEntries(schedulerWeights.map(({ key }) => [key, input?.[key]?.trim() ?? ''])) as SchedulerOverrides
}
