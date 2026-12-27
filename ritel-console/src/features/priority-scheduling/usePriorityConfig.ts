import { ref, shallowRef, watch } from 'vue'
import { getPriorityConfig, performanceScope, savePriorityConfig, type PrioritySchedulingConfig } from '@/api/admin/priorityScheduling'

export const presets = {
  cost: [20, 15, 20, 45],
  balanced: [30, 25, 25, 20],
  quality: [40, 35, 20, 5],
} as const
export const weightKeys = ['quality_weight', 'latency_weight', 'load_weight', 'cost_weight'] as const
export const thresholds = [
  { key: 'target_ttft_ms', min: 100, max: 120000 },
  { key: 'target_tps', min: 0, max: 1000000 },
  { key: 'min_quality_percent', min: 0, max: 100 },
  { key: 'window_minutes', min: 5, max: 1440 },
  { key: 'min_samples', min: 1, max: 1000 },
  { key: 'max_load_percent', min: 10, max: 100 },
] as const
export const advancedFields = [
  { key: 'quality_max_age_hours', min: 1, max: 168 },
  { key: 'latency_penalty_minutes', min: 0, max: 1440 },
  { key: 'recovery_exploration_percent', min: 0, max: 10 },
  { key: 'error_rate_window_minutes', min: 1, max: 60 },
  { key: 'error_rate_prior_samples', min: 1, max: 1000 },
] as const

export type SchedulingDraft = Required<Omit<PrioritySchedulingConfig, 'mode' | 'group_ids' | 'models' | 'performance_scope'>> & {
  performance_scope?: PrioritySchedulingConfig['performance_scope']
  mode: keyof typeof presets | 'custom'
  groups: string
  modelsText: string
}

// Keep invalid input editable. Only an intentionally empty list means all groups.
export function parseGroups(text: string) {
  if (!text.trim()) return []
  const ids = text.split(/[,，]/).map(part => Number(part.trim()))
  return ids.some(id => !Number.isSafeInteger(id) || id <= 0) ? null : [...new Set(ids)]
}

function hydrate(config: PrioritySchedulingConfig & { teams?: unknown }): SchedulingDraft {
  const { teams: _legacyTeams, mode, group_ids, models, performance_scope, ...fields } = config
  const scope = performanceScope(performance_scope)
  return {
    ...fields,
    ...(scope && { performance_scope: scope }),
    mode: mode === 'profit' ? 'cost' : mode === 'experience' ? 'quality' : mode,
    groups: (group_ids ?? []).join(', '),
    modelsText: (models ?? []).join('\n'),
    cache_weight: config.cache_weight ?? 0,
    target_tps: config.target_tps ?? 30,
    error_rate_weight: config.error_rate_weight ?? 0,
    error_rate_window_minutes: config.error_rate_window_minutes ?? 10,
    error_rate_prior_samples: config.error_rate_prior_samples ?? 5,
    latency_percentile: config.latency_percentile ?? 90,
    latency_measurement: config.latency_measurement ?? 'legacy_forward',
    recovery_exploration_percent: config.recovery_exploration_percent ?? 0,
    latency_penalty_mode: config.latency_penalty_mode || 'deprioritize',
    latency_penalty_minutes: config.latency_penalty_minutes ?? 10,
    balance_protocols: config.balance_protocols ?? true,
    oauth_quota_priority: config.oauth_quota_priority ?? false,
    oauth_quota_threshold: config.oauth_quota_threshold ?? 90,
  }
}

export function usePriorityConfig() {
  const draft = ref<SchedulingDraft | null>(null)
  const loading = ref(false)
  const saving = ref(false)
  const error = ref('')
  const saved = ref(false)
  const pendingReadback = shallowRef<SchedulingDraft>()
  let session = new AbortController()
  watch(draft, () => { saved.value = false }, { deep: true, flush: 'sync' })

  function reset() {
    session.abort()
    session = new AbortController()
    pendingReadback.value = undefined
    draft.value = null
    error.value = ''
    loading.value = saving.value = saved.value = false
  }

  function accept(config: PrioritySchedulingConfig, submitted: SchedulingDraft) {
    const next = hydrate(config)
    const mismatch = submitted.performance_scope && next.performance_scope !== submitted.performance_scope
    // Keep later edits, but never restore a field the server stopped supporting.
    const edits = Object.entries(draft.value ?? {}).filter(([key, value]) =>
      key in next && value !== submitted[key as keyof SchedulingDraft]
    )
    draft.value = { ...next, ...Object.fromEntries(edits) }
    pendingReadback.value = undefined
    if (mismatch) error.value = 'priorityScheduling.performanceScope.mismatch'
    saved.value = !mismatch && !edits.length
    return config
  }

  async function load() {
    if (loading.value) return
    const { signal } = session
    loading.value = true
    error.value = ''
    try {
      const config = await getPriorityConfig(signal)
      if (signal.aborted) return
      if (pendingReadback.value) return accept(config, pendingReadback.value)
      draft.value = hydrate(config)
      return config
    } catch {
      if (signal.aborted) return
      if (pendingReadback.value) {
        error.value = 'priorityScheduling.performanceScope.readbackFailed'
        return
      }
      error.value = 'priorityScheduling.error'
      return null
    } finally {
      if (!signal.aborted) loading.value = false
    }
  }

  async function save() {
    if (!draft.value || saving.value || loading.value || pendingReadback.value) return
    saved.value = false
    const submitted = { ...draft.value }
    const { groups, modelsText, ...fields } = submitted
    const ids = parseGroups(groups)
    const models = [...new Set(modelsText.split('\n').map(v => v.trim()).filter(Boolean))]
    const noWeight = fields.mode === 'custom' && !fields.cache_weight && !weightKeys.some(key => fields[key] > 0)
    if (!ids || ids.length > 100 || models.length > 100 || noWeight) {
      error.value = 'priorityScheduling.invalid'
      return
    }
    const { signal } = session
    saving.value = true
    error.value = ''
    try {
      const response = await savePriorityConfig({ ...fields, group_ids: ids, models })
      if (signal.aborted) return
      if (!submitted.performance_scope && !performanceScope(response?.performance_scope)) return accept(response, submitted)
      pendingReadback.value = submitted
      return await load()
    } catch {
      if (!signal.aborted) error.value = 'priorityScheduling.error'
    } finally {
      if (!signal.aborted) saving.value = false
    }
  }

  return { draft, loading, saving, error, saved, pendingReadback, load, save, reset }
}
