import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useAccountQualityStore } from '@/stores/accountQuality'
import type { QualityOperation } from '@/api/admin/accountQuality'
import { allPassed, attentionActions, isAdmission } from './qualityRules'
import type { QualitySession } from './useQualitySession'

export function useQualityQuery(contextAccountId: Readonly<Ref<number | undefined>>, session: QualitySession) {
  const store = useAccountQualityStore()
  const { selectedRuleIds } = session
  const refreshing = computed(() => store.rulesLoading || store.operationsLoading)
  const enabledCount = computed(() => contextPlans.value.filter((p) => p.enabled).length)
  const attentionCount = computed(() => {
    const latest = new Map<number, QualityOperation>()
    for (const operation of contextOperations.value)
      if (!latest.has(operation.plan_id)) latest.set(operation.plan_id, operation)
    return [...latest.values()].filter((op) => attentionActions.has(op.quality_action || '')).length
  })
  const contextPlans = computed(() =>
    store.plans.filter((plan) => !contextAccountId.value || plan.account_id === contextAccountId.value)
  )
  const contextOperations = computed(() =>
    store.operations.filter(
      (operation) => !contextAccountId.value || operation.account_id === contextAccountId.value
    )
  )
  const mobilePanel = ref<'rules' | 'operations' | 'patrol'>('rules')
  const patrolVisited = ref(false)
  watch(mobilePanel, panel => {
    if (panel === 'patrol' && session.isAdmin.value) patrolVisited.value = true
  })
  watch(session.revision, () => {
    patrolVisited.value = false
    if (mobilePanel.value === 'patrol') mobilePanel.value = 'rules'
  }, { flush: 'sync' })
  function showRecords(id: number | null) {
    store.selectedPlanId = id
    mobilePanel.value = 'operations'
  }
  const selectedPlan = computed(() => contextPlans.value.find((p) => p.id === store.selectedPlanId))
  const filteredOperations = computed(() =>
    contextOperations.value.filter((op) => {
      if (store.selectedPlanId !== null && op.plan_id !== store.selectedPlanId) return false
      if (store.operationFilter === 'attention') return attentionActions.has(op.quality_action || '')
      if (store.operationFilter === 'passed') return allPassed(op)
      if (store.operationFilter === 'failed') return !allPassed(op)
      return true
    })
  )

  watch(
    () => store.plans,
    (current) => {
      const ids = new Set(current.filter((plan) => !isAdmission(plan)).map((plan) => plan.id))
      selectedRuleIds.value = selectedRuleIds.value.filter((id) => ids.has(id))
    }
  )
  function showAttention() {
    showRecords(null)
    store.operationFilter = 'attention'
  }
  let poll: ReturnType<typeof setInterval> | undefined
  function startPolling(deleting: () => boolean) {
    if (poll) return
    poll = setInterval(() => {
      if (document.visibilityState !== 'visible' || refreshing.value || deleting()) return
      void store.refreshRules()
      void store.refreshOperations()
    }, 30_000)
  }
  onScopeDispose(() => clearInterval(poll))
  return {
    contextPlans,
    contextOperations,
    enabledCount,
    attentionCount,
    selectedPlan,
    filteredOperations,
    mobilePanel,
    patrolVisited,
    showRecords,
    showAttention,
    refreshing,
    startPolling
  }
}
