import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAll as getGroups } from '@/api/admin/groups'
import {
  getPriorityAnalysis, getPriorityModels, getPrioritySnapshot, performanceScope,
  type PriorityAnalysisScope, type PriorityPerformanceScope, type PrioritySchedulingConfig, type PrioritySnapshot,
} from '@/api/admin/priorityScheduling'

const CONFIGURED = -1
const UNGROUPED = 0
interface Matrix { snapshot: PrioritySnapshot; stale: boolean }

// Limit fan-out across large configured scopes and keep successful groups on partial failure.
async function readGroups<T>(ids: number[], signal: AbortSignal, read: (id: number) => Promise<T>) {
  const results = new Map<number, T>()
  for (let i = 0; i < ids.length && !signal.aborted; i += 2) {
    const batch = ids.slice(i, i + 2)
    const values = await Promise.allSettled(batch.map(read))
    values.forEach((value, index) => {
      if (value.status === 'fulfilled') results.set(batch[index], value.value)
    })
  }
  return results
}

function matches(snapshot: PrioritySnapshot, query: PriorityAnalysisScope) {
  return snapshot.model === query.model && snapshot.group_id === (query.group_id ?? null) &&
    snapshot.window_minutes === query.minutes && Array.isArray(snapshot.candidates)
}

export function matrixKey(snapshot: PrioritySnapshot) {
  return JSON.stringify([
    snapshot.group_id, snapshot.model, snapshot.window_minutes, snapshot.config_revision,
    snapshot.mode, snapshot.selection_policy, snapshot.min_samples, snapshot.latency_percentile,
    snapshot.latency_measurement, snapshot.latency_penalty_mode, snapshot.performance_scope,
  ])
}

export function usePriorityAnalysis(shouldPause: () => boolean) {
  const { t } = useI18n()
  const initialized = ref(false)
  const selectedModel = ref('')
  const selectedGroup = ref(UNGROUPED)
  const financeMinutes = ref(60)
  const autoRefresh = ref(true)
  const catalogLoading = ref(false)
  const catalogError = ref(false)
  const refreshing = ref(false)
  const groupNames = shallowRef(new Map<number, string>())
  const availableModels = shallowRef<string[]>([])
  const savedGroups = shallowRef<number[]>([])
  const savedMinutes = ref(60)
  const matrices = shallowRef<Matrix[]>([])
  const failedGroups = shallowRef<number[]>([])
  let savedModels: string[] = []
  let savedPerformanceScope: PriorityPerformanceScope | undefined
  let needsDefaultGroup = true
  let settingDefaults = false
  let catalog: AbortController | undefined
  let analysis: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const windowOptions = computed(() => [...new Set([15, 60, 180, savedMinutes.value, financeMinutes.value])].sort((a, b) => a - b))
  const modelOptions = computed(() => [...new Set([...availableModels.value, selectedModel.value])]
    .filter(Boolean).sort().map(value => ({ value, label: value })))
  const groupOptions = computed(() => [
    { value: CONFIGURED, label: t('priorityScheduling.dashboard.scope') },
    { value: UNGROUPED, label: groupName(UNGROUPED) },
    ...[...groupNames.value].map(([value, label]) => ({ value, label })),
  ])
  const configuredIds = computed(() => savedGroups.value.length
    ? savedGroups.value.filter(id => groupNames.value.has(id)) : [...groupNames.value.keys()])
  const scopeIds = computed(() => selectedGroup.value === CONFIGURED ? configuredIds.value : [selectedGroup.value])
  function groupName(id: number | null) {
    return id ? groupNames.value.get(id) ?? `#${id}` : t('priorityScheduling.filters.ungrouped')
  }

  async function loadCatalog() {
    catalog?.abort()
    catalog = new AbortController()
    const { signal } = catalog
    catalogLoading.value = true
    catalogError.value = false
    try {
      const [openai, composite, latest] = await Promise.all([
        getGroups('openai', signal), getGroups('composite', signal),
        !selectedModel.value ? getPrioritySnapshot(signal).catch(() => null) : undefined,
      ])
      if (signal.aborted) return
      groupNames.value = new Map([...openai, ...composite].map(g => [g.id, `${g.name} (#${g.id})`]))
      if (needsDefaultGroup) {
        needsDefaultGroup = false
        // An unrestricted setup opens on its usual GPT group. All groups remain available in the scope filter.
        settingDefaults = true
        selectedGroup.value = savedGroups.value.length && configuredIds.value.length > 1 ? CONFIGURED
          : savedGroups.value.find(id => groupNames.value.has(id)) ?? openai.find(g => /gpt/i.test(g.name))?.id
            ?? openai[0]?.id ?? composite[0]?.id ?? UNGROUPED
        settingDefaults = false
      }
      const ids = scopeIds.value
      const models = await readGroups(ids, signal, id => getPriorityModels(id || undefined, signal))
      if (signal.aborted) return
      catalogError.value = models.size !== ids.length
      availableModels.value = [...models.values()].flat()
      if (!selectedModel.value) {
        const useLatest = latest && ids.includes(latest.group_id ?? UNGROUPED) && latest.window_minutes === savedMinutes.value &&
          (!savedModels.length || savedModels.includes(latest.model))
        selectedModel.value = useLatest ? latest.model : savedModels.find(name => availableModels.value.includes(name)) ?? availableModels.value[0] ?? ''
      }
      return { latest }
    } catch {
      if (signal.aborted) return
      catalogError.value = true
      catalog?.abort()
      return { latest: undefined }
    } finally {
      if (signal === catalog?.signal) catalogLoading.value = false
    }
  }

  function schedule(delay = 30000) {
    clearTimeout(timer)
    if (!initialized.value || !autoRefresh.value) return
    timer = setTimeout(() => {
      if (document.visibilityState === 'hidden' || shouldPause()) schedule()
      else void loadSnapshot()
    }, delay)
  }

  function invalidate(clearRows: boolean) {
    clearTimeout(timer)
    analysis?.abort()
    refreshing.value = false
    if (clearRows) {
      matrices.value = []
      failedGroups.value = []
    }
  }

  async function loadSnapshot(initialSnapshot?: PrioritySnapshot | null) {
    if (!initialized.value || refreshing.value || !selectedModel.value) return
    clearTimeout(timer)
    analysis = new AbortController()
    const { signal } = analysis
    const ids = scopeIds.value
    const model = selectedModel.value
    const minutes = financeMinutes.value
    const query = (id: number) => ({ model, minutes, ...(id ? { group_id: id } : {}) })
    refreshing.value = true
    const read = async (id: number) => {
      const scope = query(id)
      const { snapshot } = await getPriorityAnalysis(scope, signal)
      if (!matches(snapshot, scope) || !snapshot.history_ready || snapshot.history_error || snapshot.history_status !== 'ready') {
        throw new Error('Unavailable priority analysis')
      }
      return snapshot
    }
    const [results, latest] = await Promise.all([
      readGroups(ids, signal, read),
      initialSnapshot === undefined ? getPrioritySnapshot(signal).catch(() => null) : initialSnapshot,
    ])
    if (signal.aborted) return
    const previous = new Map(matrices.value.map(entry => [entry.snapshot.group_id ?? UNGROUPED, entry.snapshot]))
    const liveId = latest?.group_id ?? UNGROUPED
    if (latest && ids.includes(liveId) && matches(latest, query(liveId))) {
      const current = results.get(liveId)
      // The last real selection keeps its original config even after a successful PUT.
      const sameScope = current ? latest.performance_scope === current.performance_scope
        : !savedPerformanceScope || latest.performance_scope === savedPerformanceScope
      if (sameScope && (!current || (latest.history_ready && latest.config_revision === current.config_revision))) {
        results.set(liveId, latest)
      }
    }
    failedGroups.value = ids.filter(id => !results.has(id) && !previous.has(id))
    matrices.value = ids.flatMap(id => {
      const snapshot = results.get(id) ?? previous.get(id)
      return snapshot ? [{ snapshot, stale: !results.has(id) }] : []
    })
    refreshing.value = false
    schedule(results.size < ids.length ? 15000 : 30000)
  }

  async function refresh() {
    if (!initialized.value || refreshing.value || catalogLoading.value) return
    if (!catalogError.value && selectedModel.value) return loadSnapshot()
    const model = selectedModel.value
    const data = await loadCatalog()
    if (data && selectedModel.value === model) await loadSnapshot(data.latest)
  }

  async function initialize(config: PrioritySchedulingConfig | null) {
    savedPerformanceScope = performanceScope(config?.performance_scope)
    savedGroups.value = [...new Set(config?.group_ids ?? [])]
    savedModels = config?.models ?? []
    financeMinutes.value = savedMinutes.value = config?.window_minutes ?? 60
    const data = await loadCatalog()
    if (!data) return
    initialized.value = true
    void loadSnapshot(data.latest)
  }

  function pauseForReadback(scope?: PriorityPerformanceScope) {
    initialized.value = false
    catalog?.abort()
    invalidate(scope !== savedPerformanceScope)
  }

  function applySaved(config: PrioritySchedulingConfig) {
    const groups = config.group_ids ?? []
    const performance = performanceScope(config.performance_scope)
    const scopeChanged = JSON.stringify(savedGroups.value) !== JSON.stringify(groups)
    const followWindow = financeMinutes.value === savedMinutes.value
    initialized.value = false
    invalidate(scopeChanged || performance !== savedPerformanceScope || (followWindow && config.window_minutes !== savedMinutes.value))
    savedPerformanceScope = performance
    savedGroups.value = groups
    savedModels = config.models ?? []
    savedMinutes.value = config.window_minutes
    if (followWindow) financeMinutes.value = savedMinutes.value
    if (scopeChanged) selectedGroup.value = CONFIGURED
    initialized.value = true
    void loadCatalog()
    void loadSnapshot()
  }

  function reset() {
    initialized.value = false
    invalidate(true)
    catalog?.abort()
    catalog = undefined
    catalogLoading.value = catalogError.value = false
    groupNames.value = new Map()
    availableModels.value = []
    savedGroups.value = []
    savedModels = []
    savedPerformanceScope = undefined
    needsDefaultGroup = true
    selectedModel.value = ''
    selectedGroup.value = UNGROUPED
    financeMinutes.value = savedMinutes.value = 60
    autoRefresh.value = true
  }

  watch(autoRefresh, () => schedule())
  watch([selectedModel, selectedGroup, financeMinutes], ([, group], [, previous]) => {
    if (!initialized.value || settingDefaults) return
    invalidate(true)
    if (group !== previous) {
      needsDefaultGroup = false
      void loadCatalog()
    }
    void loadSnapshot()
  }, { flush: 'sync' })

  return {
    initialized, selectedGroup, selectedModel, financeMinutes, autoRefresh, windowOptions, groupNames,
    groupName, modelOptions, groupOptions, catalogLoading, catalogError, refreshing, matrices, failedGroups,
    initialize, pauseForReadback, applySaved, refresh, reset,
  }
}
