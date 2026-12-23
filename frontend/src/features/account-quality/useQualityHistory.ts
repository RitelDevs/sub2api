import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useAccountQualityStore } from '@/stores/accountQuality'
import type { QualityOperation } from '@/api/admin/accountQuality'
import scheduledTests from '@/api/admin/scheduledTests'
import type { ScheduledTestPlan, ScheduledTestResult } from '@/types'
import { useQualityPresentation } from './useQualityPresentation'

export function useQualityHistory(
  filteredOperations: Readonly<Ref<QualityOperation[]>>,
  revision: Readonly<Ref<number>>
) {
  const store = useAccountQualityStore()
  const { message } = useQualityPresentation()
  let detailRequest = 0,
    answerRequest = 0
  const historyPlan = ref<ScheduledTestPlan | null>(null),
    detailOperation = ref<QualityOperation | null>(null)
  const results = ref<ScheduledTestResult[]>([]),
    selectedResultId = ref<number | null>(null)
  const selectedResult = ref<ScheduledTestResult | null>(null)
  const detailsLoading = ref(false),
    answerLoading = ref(false),
    detailsError = ref('')
  const loadedAnswers = new Map<number, ScheduledTestResult>()
  const operationIndex = computed(() =>
    filteredOperations.value.findIndex((op) => op.id === detailOperation.value?.id)
  )
  function closeDetails() {
    detailRequest++
    answerRequest++
    historyPlan.value = null
    detailOperation.value = null
    selectedResult.value = null
    selectedResultId.value = null
    results.value = []
    detailsError.value = ''
    detailsLoading.value = answerLoading.value = false
    loadedAnswers.clear()
  }
  async function openHistory(plan: ScheduledTestPlan) {
    closeDetails()
    historyPlan.value = plan
    detailsLoading.value = true
    const request = ++detailRequest
    try {
      const data = await scheduledTests.listResults(plan.id, 100, false)
      if (request !== detailRequest) return
      results.value = data
      if (data[0]) await selectResult(data[0])
    } catch (e) {
      if (request === detailRequest) detailsError.value = message(e)
    } finally {
      if (request === detailRequest) detailsLoading.value = false
    }
  }
  async function operationDetails(operation: QualityOperation) {
    closeDetails()
    detailOperation.value = operation
    historyPlan.value =
      store.plans.find((p) => p.id === operation.plan_id) ||
      ({
        id: operation.plan_id,
        account_id: operation.account_id,
        account_name: operation.account_name
      } as ScheduledTestPlan)
    results.value = operation.result_ids.map((id) => ({
      ...operation,
      id,
      status: '',
      error_message: '',
      response_text: ''
    }))
    if (results.value[0]) await selectResult(results.value[0])
  }
  async function selectResult(result: ScheduledTestResult) {
    if (!historyPlan.value) return
    const request = ++answerRequest,
      planId = historyPlan.value.id
    selectedResultId.value = result.id
    selectedResult.value = null
    detailsError.value = ''
    const cached = loadedAnswers.get(result.id)
    if (cached) {
      selectedResult.value = cached
      answerLoading.value = false
      return
    }
    answerLoading.value = true
    try {
      const answer = await scheduledTests.getResult(planId, result.id)
      if (request !== answerRequest) return
      loadedAnswers.set(result.id, answer)
      selectedResult.value = answer
      results.value = results.value.map((item) => (item.id === result.id ? answer : item))
    } catch (e) {
      if (request === answerRequest) detailsError.value = message(e)
    } finally {
      if (request === answerRequest) answerLoading.value = false
    }
  }
  function retryDetails() {
    if (selectedResultId.value !== null) {
      const result = results.value.find((r) => r.id === selectedResultId.value)
      if (result) void selectResult(result)
    } else if (historyPlan.value) void openHistory(historyPlan.value)
  }
  function navigateOperation(offset: number) {
    if (operationIndex.value < 0) return
    const next = filteredOperations.value[operationIndex.value + offset]
    if (next) void operationDetails(next)
  }

  watch(revision, closeDetails, { flush: 'sync' })
  onScopeDispose(closeDetails)
  function closeIfDeleted(ids: number[]) {
    if (historyPlan.value && ids.includes(historyPlan.value.id)) closeDetails()
  }
  return {
    historyPlan,
    detailOperation,
    results,
    selectedResultId,
    selectedResult,
    detailsLoading,
    answerLoading,
    detailsError,
    operationIndex,
    openHistory,
    operationDetails,
    closeDetails,
    closeIfDeleted,
    retryDetails,
    navigateOperation,
    selectResult,
    hasAnswer: (id: number) => loadedAnswers.has(id)
  }
}
export type QualityHistory = ReturnType<typeof useQualityHistory>
