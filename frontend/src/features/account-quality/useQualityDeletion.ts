import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import { useConfirmedAction, useConfirmationContext } from '@/composables/useConfirmation'
import { deleteQualityTemplate, type QualityRuleTemplate } from '@/api/admin/accountQuality'
import scheduledTests from '@/api/admin/scheduledTests'
import type { ScheduledTestPlan } from '@/types'
import { isAdmission } from './qualityRules'
import type { QualitySession } from './useQualitySession'
import { useQualityPresentation } from './useQualityPresentation'

export function useQualityDeletion(
  session: QualitySession,
  onRemoved: (ids: number[]) => void,
  onDone: () => void
) {
  const { t } = useI18n()
  const store = useAccountQualityStore()
  const { message } = useQualityPresentation()
  const { selectedRuleIds, busy, error, notice, pending } = session
  const deleteContext = useConfirmationContext(() => ({
    active: !!session.userKey.value,
    identity: session.revision.value
  }))
  const deleteAction = useConfirmedAction(deleteContext)
  const templateDeleteAction = useConfirmedAction(deleteContext)
  const templateDeleteTarget = ref<QualityRuleTemplate | null>(null),
    deletePlansWithTemplate = ref(true),
    templateDeleting = ref(false)
  const deleteTargets = ref<ScheduledTestPlan[]>([])
  const deleting = deleteAction.busy
  const deleteError = ref(''),
    deleteProgress = ref('')
  const deleteFences = ref<Record<number, string>>({})
  const deleteReady = ref<Record<number, boolean>>({}),
    deleteConflicts = ref<number[]>([])
  const deleteReviewTargets = computed(() =>
    deleteTargets.value.filter(
      (plan) =>
        plan.pelican_config?.quality?.action === 'isolate_models' || deleteConflicts.value.includes(plan.id)
    )
  )
  const confirming = computed(() => !!deleteTargets.value.length || !!templateDeleteTarget.value)
  function resetReview() {
    deleteReady.value = {}
    deleteFences.value = {}
    deleteConflicts.value = []
    deleteError.value = deleteProgress.value = ''
  }
  watch(
    deleteContext,
    () => {
      deleteTargets.value = []
      templateDeleteTarget.value = null
      resetReview()
    },
    { deep: true, flush: 'sync' }
  )
  function openTemplateDelete(id: number) {
    if (
      templateDeleting.value ||
      templateDeleteAction.busy.value ||
      !deleteContext().active ||
      confirming.value ||
      busy.value
    )
      return
    const target = store.templates.find((tpl) => tpl.id === id)
    templateDeleteTarget.value = target ? { ...target, plan_ids: [...target.plan_ids] } : null
    deletePlansWithTemplate.value = true
  }
  async function confirmTemplateDelete() {
    const target = templateDeleteTarget.value
    if (!target || templateDeleting.value) return
    const removePlans = deletePlansWithTemplate.value && target.plan_ids.length > 0
    await templateDeleteAction.run(async (isCurrent) => {
      templateDeleting.value = true
      error.value = ''
      notice.value = ''
      try {
        const { deleted } = await deleteQualityTemplate(target.id, removePlans)
        if (!isCurrent()) return
        templateDeleteTarget.value = null
        onDone()
        if (removePlans) onRemoved(target.plan_ids)
        notice.value = removePlans
          ? t('qualityOps.templateDeleted', { count: deleted })
          : t('qualityOps.templateDeletedKept')
        await Promise.all([store.refreshRules(true), store.refreshOperations()])
      } catch (e) {
        if (isCurrent()) error.value = message(e)
      } finally {
        templateDeleting.value = false
      }
    })
  }
  function requestDelete(ids: number[]) {
    if (
      !deleteContext().active ||
      deleteAction.busy.value ||
      confirming.value ||
      busy.value ||
      ids.some((id) => pending.value[id])
    )
      return
    // Keep the confirmation scope fixed even if selection or search changes.
    const selected = new Set(ids)
    deleteTargets.value = store.plans
      .filter((plan) => selected.has(plan.id) && !isAdmission(plan))
      .map((plan) => ({ ...plan }))
    resetReview()
  }
  const reviewPending = computed(() =>
    deleteReviewTargets.value.some((plan) => !deleteReady.value[plan.id] || !deleteFences.value[plan.id])
  )
  async function confirmDelete() {
    if (reviewPending.value) return
    if (
      !deleteTargets.value.length ||
      deleting.value ||
      busy.value ||
      deleteTargets.value.some((plan) => pending.value[plan.id])
    )
      return
    // A successful deletion can refresh the remaining previews. Every request in this
    // batch must carry exactly the fence reviewed when the operator accepted it.
    const fences = new Map(
      deleteReviewTargets.value.map((plan) => [plan.id, deleteFences.value[plan.id]] as const)
    )
    await deleteAction.run(async (isCurrent) => {
      busy.value = true
      deleteError.value = deleteProgress.value = error.value = notice.value = ''
      const targets = [...deleteTargets.value]
      const failed: ScheduledTestPlan[] = [],
        failures: string[] = []
      let completed = 0
      try {
        for (const plan of targets) {
          if (!isCurrent()) return
          try {
            const fence = fences.get(plan.id)
            if (fence) await scheduledTests.delete(plan.id, { fence, confirm: true })
            else await scheduledTests.delete(plan.id)
            if (!isCurrent()) return
            selectedRuleIds.value = selectedRuleIds.value.filter((id) => id !== plan.id)
            onRemoved([plan.id])
            store.plans = store.plans.filter((item) => item.id !== plan.id)
            store.operations = store.operations.filter((item) => item.plan_id !== plan.id)
            if (store.selectedPlanId === plan.id) store.selectedPlanId = null
          } catch (e) {
            if (!isCurrent()) return
            const failure = e as { reason?: string; response?: { data?: { reason?: string } } }
            const reason = failure.reason ?? failure.response?.data?.reason
            if (reason === 'QUALITY_ISOLATION_SCOPE_CONFLICT' || reason === 'QUALITY_OWNERSHIP_PREVIEW_CHANGED') {
              deleteConflicts.value.push(plan.id)
              deleteReady.value[plan.id] = false
              delete deleteFences.value[plan.id]
            }
            failed.push(plan)
            failures.push(`#${plan.id}: ${message(e)}`)
          }
          completed++
          deleteProgress.value = t('qualityOps.bulkProgress', { completed, total: targets.length })
        }
        deleteTargets.value = failed
        if (failed.length) {
          deleteError.value = `${t('qualityOps.bulkDeletePartial', { deleted: targets.length - failed.length, failed: failed.length })} ${failures.join(' / ')}`
        } else {
          onDone()
          notice.value = t('qualityOps.rulesDeleted', { count: targets.length })
        }
        await Promise.all([store.refreshRules(true), store.refreshOperations()])
      } finally {
        busy.value = false
      }
    })
  }

  return {
    confirming,
    reviewPending,
    deleting,
    deleteTargets,
    deleteReviewTargets,
    deleteReady,
    deleteFences,
    deleteError,
    deleteProgress,
    templateDeleteTarget,
    templateDeleting,
    deletePlansWithTemplate,
    requestDelete,
    openTemplateDelete,
    confirmDelete,
    confirmTemplateDelete
  }
}
export type QualityDeletion = ReturnType<typeof useQualityDeletion>
