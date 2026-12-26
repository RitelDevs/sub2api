import { computed, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import { storeToRefs } from 'pinia'
import {
  qualityRuleFields,
  qualityRuleFieldValue,
  buildQualityRulePatch,
  type QualityRuleField
} from '@/utils/qualityRulePatch'
import type { ScheduledTestPlan } from '@/types'
import { isAdmission, isReusable } from './qualityRules'
import { useQualityPresentation } from './useQualityPresentation'
import type { RuleForm } from './useQualityDraft'
import type { QualitySession } from './useQualitySession'

export function useQualityReuse(
  session: QualitySession,
  form: Ref<RuleForm>,
  bulkEditing: Readonly<Ref<boolean>>,
  bulkRuleIds: Ref<number[]>,
  bulkFields: Ref<QualityRuleField[]>
) {
  const { t, te } = useI18n()
  const { plans } = storeToRefs(useAccountQualityStore())
  const { name, busy } = session
  const { message, reuseFieldSummary } = useQualityPresentation()
  const selectedPresetId = ref('')
  const sourceAccountId = ref(''),
    sourceRuleId = ref('')
  const reuseSourceLabel = ref(''),
    reuseBefore = ref<RuleForm | null>(null),
    reuseConfirmation = ref('')
  const reuseSourceRuleId = ref<number | null>(null)
  const protectedAccountId = ref<number | null>(null)
  const reusablePlans = computed(() => plans.value.filter(isReusable))
  const sourceAccounts = computed(() => [
    ...new Map(
      reusablePlans.value.map((plan) => [plan.account_id, { id: plan.account_id, name: name(plan) }] as const)
    ).values()
  ])
  const sourceRules = computed(() =>
    reusablePlans.value.filter((plan) => String(plan.account_id) === sourceAccountId.value)
  )
  function resetReuse() {
    sourceAccountId.value = sourceRuleId.value = selectedPresetId.value = ''
    reuseSourceLabel.value = ''
    reuseBefore.value = null
    reuseConfirmation.value = ''
    reuseSourceRuleId.value = protectedAccountId.value = null
  }
  function reuseSnapshot() {
    const targets = bulkEditing.value
      ? bulkRuleIds.value.map((id) => {
          const plan = plans.value.find((item) => item.id === id)
          return plan
            ? [
                id,
                plan.account_id,
                plan.max_results,
                ...qualityRuleFields.map((field) => qualityRuleFieldValue(plan, field))
              ]
            : [id]
        })
      : null
    return JSON.stringify([
      reuseSourceLabel.value,
      reuseSourceRuleId.value,
      bulkRuleIds.value,
      bulkFields.value,
      form.value,
      targets
    ])
  }
  const reuseConfirmed = computed(() => !!reuseSourceLabel.value && reuseConfirmation.value === reuseSnapshot())
  function confirmReuse(event: Event) {
    reuseConfirmation.value = (event.target as HTMLInputElement).checked ? reuseSnapshot() : ''
  }

  function sourceIsTarget(plan: ScheduledTestPlan) {
    if (!reuseSourceRuleId.value) return false
    return plan.id === reuseSourceRuleId.value || plan.account_id === protectedAccountId.value
  }
  function previewImport(label: string, id: number | null, accountId: number | null) {
    // A different rule explicitly checked on the source account is a valid target.
    // Adding that account through the picker later must not pull in the source.
    const alreadyTargeted = plans.value.some(
      (plan) => plan.account_id === accountId && bulkRuleIds.value.includes(plan.id)
    )
    protectedAccountId.value = alreadyTargeted ? null : accountId
    if (!reuseBefore.value) reuseBefore.value = JSON.parse(JSON.stringify(form.value))
    reuseSourceLabel.value = label
    reuseSourceRuleId.value = id
    reuseConfirmation.value = ''
  }
  function reusedBulkPatch(plan: ScheduledTestPlan) {
    const body = buildQualityRulePatch(plan, form.value, bulkFields.value)
    if (reuseSourceLabel.value) {
      if (!bulkFields.value.includes('retention') && body.max_results && body.max_results !== plan.max_results)
        throw new Error(t('qualityOps.reuseRetention', { before: plan.max_results, after: body.max_results }))
      const after = { ...plan, ...body }
      for (const field of qualityRuleFields) {
        if (
          !bulkFields.value.includes(field) &&
          JSON.stringify(qualityRuleFieldValue(plan, field)) !==
            JSON.stringify(qualityRuleFieldValue(after, field))
        ) {
          throw new Error(t('qualityOps.reuseDependentField', { field: t(`qualityOps.bulkFields.${field}`) }))
        }
      }
    }
    return body
  }
  const reuseTargets = computed(() => {
    if (!bulkEditing.value || !reuseSourceLabel.value) return []
    return bulkRuleIds.value.map((id) => {
      const plan = plans.value.find((item) => item.id === id)
      const target = {
        id,
        accountId: plan?.account_id,
        name: plan ? name(plan) : `#${id}`,
        changes: [] as { field: QualityRuleField; before: string; after: string }[],
        error: ''
      }
      if (!plan || isAdmission(plan)) {
        target.error = t('qualityOps.ruleUnavailable', { id })
        return target
      }
      if (sourceIsTarget(plan)) {
        target.error = t('qualityOps.reuseSourceIsTarget')
        return target
      }
      if (!bulkFields.value.length) return target
      try {
        const body = reusedBulkPatch(plan),
          after = { ...plan, ...body }
        target.changes = bulkFields.value.map((field) => ({
          field,
          before: reuseFieldSummary(plan, field),
          after: reuseFieldSummary(after, field)
        }))
      } catch (cause) {
        const detail = message(cause)
        target.error = te(detail) ? t(detail) : detail
      }
      return target
    })
  })
  const bulkSaveHint = computed(() => {
    if (!bulkEditing.value || busy.value) return ''
    if (!bulkFields.value.length)
      return t(reuseSourceLabel.value ? 'qualityOps.reuseSelectFieldsHint' : 'qualityOps.selectBulkFields')
    if (!bulkRuleIds.value.length) return t('qualityOps.bulkSelectTargets')
    if (reuseSourceLabel.value) {
      if (reuseTargets.value.some((target) => target.error)) return t('qualityOps.reuseResolveErrors')
      if (!reuseConfirmed.value) return t('qualityOps.reuseConfirmRequired')
    }
    return ''
  })

  return {
    selectedPresetId,
    sourceAccountId,
    sourceRuleId,
    sourceAccounts,
    sourceRules,
    reuseSourceLabel,
    reuseBefore,
    reuseConfirmed,
    reuseTargets,
    confirmReuse,
    resetReuse,
    previewImport,
    sourceIsTarget,
    reusedBulkPatch,
    bulkSaveHint
  }
}
export type QualityReuse = ReturnType<typeof useQualityReuse>
