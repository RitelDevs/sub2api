import type { QualityOperation } from '@/api/admin/accountQuality'
import type { QualityPolicy, ScheduledTestPlan } from '@/types'
import { formatTimestamp } from '@/utils/consoleDisplay'

// 开 BPS 被 403 记录挡住或账号不支持 BPS 时，规则无法自动处理，也列为待处理。
export const attentionActions = new Set([
  'restore_conflict',
  'action_conflict',
  'action_error',
  'bps_blocked_403',
  'bps_unsupported',
  'admission_conflict',
  'admission_isolation_pending'
])

export function isAdmission(plan: ScheduledTestPlan) {
  return plan.pelican_config?.quality?.action === 'openai_two_fa_admission'
}

export function isReusable(plan: ScheduledTestPlan) {
  return !!plan.pelican_config?.quality && !isAdmission(plan)
}

export function date(value?: string | number | null) {
  return value ? formatTimestamp(value) : '—'
}

export function ruleScope(action?: QualityPolicy['action']) {
  return action === 'enable_bps' ? 'bps' : action === 'observe_only' ? 'observation' : 'quarantine'
}
export function allPassed(op: QualityOperation) {
  return op.total_count > 0 && op.passed_count === op.total_count
}
export function ruleModels(rule: { model_id: string; pelican_config?: { model_ids?: string[] } }) {
  return rule.pelican_config?.model_ids?.length ? rule.pelican_config.model_ids : [rule.model_id]
}
