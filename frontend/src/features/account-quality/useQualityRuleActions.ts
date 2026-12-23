import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import scheduledTests from '@/api/admin/scheduledTests'
import { updateQualityTemplate, runQualityPlan, type QualityRuleTemplate } from '@/api/admin/accountQuality'
import type { ScheduledTestPlan } from '@/types'
import type { QualitySession } from './useQualitySession'
import { useQualityPresentation } from './useQualityPresentation'
import { isAdmission } from './qualityRules'

export function useQualityRuleActions(session: QualitySession) {
  const { t } = useI18n()
  const store = useAccountQualityStore()
  const { message } = useQualityPresentation()
  const { pending, busy, error, notice } = session
  const templatePending = ref<Record<number, string>>({})
  watch(
    session.revision,
    () => {
      templatePending.value = {}
    },
    { flush: 'sync' }
  )
  async function planAction(plan: ScheduledTestPlan, kind: 'run' | 'toggle', fn: () => Promise<unknown>) {
    if (busy.value || pending.value[plan.id]) return
    pending.value[plan.id] = kind
    error.value = ''
    notice.value = ''
    const current = session.capture()
    try {
      await fn()
      if (!current()) return
      if (kind === 'run') notice.value = t('qualityOps.queued')
      await store.refreshRules(true)
    } catch (e) {
      if (current()) error.value = message(e)
    } finally {
      if (current()) delete pending.value[plan.id]
    }
  }
  async function toggle(plan: ScheduledTestPlan) {
    if (!isAdmission(plan))
      await planAction(plan, 'toggle', () => scheduledTests.update(plan.id, { enabled: !plan.enabled }))
  }
  async function toggleTemplate(tpl: QualityRuleTemplate) {
    if (busy.value || templatePending.value[tpl.id]) return
    templatePending.value[tpl.id] = 'toggle'
    error.value = ''
    notice.value = ''
    const current = session.capture()
    try {
      const result = await updateQualityTemplate(tpl.id, { enabled: !tpl.enabled })
      if (!current()) return
      if (result.failed)
        error.value = t('qualityOps.templateUpdatePartial', { failed: result.failed, updated: result.updated })
      await store.refreshRules(true)
    } catch (e) {
      if (current()) error.value = message(e)
    } finally {
      if (current()) delete templatePending.value[tpl.id]
    }
  }
  async function run(plan: ScheduledTestPlan) {
    await planAction(plan, 'run', () => runQualityPlan(plan.id))
  }

  return { toggle, toggleTemplate, run, templatePending }
}
