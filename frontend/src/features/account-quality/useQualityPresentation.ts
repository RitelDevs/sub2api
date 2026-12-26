import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountQualityStore } from '@/stores/accountQuality'
import type { QualityOperation, QualityRuleTemplate } from '@/api/admin/accountQuality'
import { STATE_PROBE_QUESTION, stateProbeVerdict, type StateProbeVerdict } from '@/utils/intelligenceTest'
import { qualityUsesGroups, type QualityRuleField } from '@/utils/qualityRulePatch'
import { qualityAccountStatusOptions, qualityAccountTypeOptions } from '@/utils/qualityAccountFilter'
import type { QualityBPSPolicy, QualityPolicy, ScheduledTestPlan, ScheduledTestResult } from '@/types'
import { attentionActions } from './qualityRules'

// 「降智开 BPS」未开启时后端记为 failure_counted:N/M，已开启但满血次数未到关闭次数时记为 restore_counted:N/M，
// 展示时拆出进度；「同时满足」下次数已够、只差用量时 failure_counted 的 N 会 ≥ M。
function countedOutcome(action?: string) {
  const match = /^(failure_counted|restore_counted):(\d+)\/(\d+)$/.exec(action || '')
  return match ? { kind: match[1], n: Number(match[2]), m: Number(match[3]) } : null
}
function actionKey(action?: string) {
  return countedOutcome(action)?.kind || action || ''
}
export function tone(action?: string) {
  const key = actionKey(action)
  if (attentionActions.has(key)) return 'tone-warning'
  if (['restored', 'passed', 'bps_enabled', 'bps_enabled_usage'].includes(key)) return 'tone-success'
  if (
    [
      'groups_removed',
      'scheduling_disabled',
      'already_quarantined',
      'bps_kept_usage',
      'bps_already_enabled',
      'failure_counted',
      'restore_counted'
    ].includes(key)
  )
    return 'tone-muted'
  return 'tone-neutral'
}
const probeLabels: Record<StateProbeVerdict, string> = {
  healthy: 'qualityOps.probeHealthy',
  degraded: 'qualityOps.probeDegraded',
  inconclusive: 'qualityOps.probeInconclusive'
}
function isProbePlan(plan: ScheduledTestPlan) {
  return plan.pelican_config?.question_kind === STATE_PROBE_QUESTION
}
function isProbeResult(result: ScheduledTestResult) {
  return result.pelican_config?.question_kind === STATE_PROBE_QUESTION
}
// 探针「无法判断」不是账号问题，用中性色，避免和降智混在一起。
function resultTextClass(result: ScheduledTestResult) {
  if (!result.status) return 'text-ink-muted'
  if (result.status === 'skipped') return 'text-ink-muted'
  if (stateProbeVerdict(result) === 'inconclusive') return 'text-ink-muted'
  return result.status === 'success' ? 'text-[var(--ritel-leaf-deep)]' : 'text-[var(--ritel-primary)]'
}
function resultTone(result: ScheduledTestResult) {
  if (result.status === 'skipped') return 'tone-neutral'
  if (stateProbeVerdict(result) === 'inconclusive') return 'tone-neutral'
  return result.status === 'success' ? 'tone-success' : 'tone-danger'
}

export function useQualityPresentation() {
  const { t, te } = useI18n()
  const store = useAccountQualityStore()
  const groupNames = computed(() => Object.fromEntries(store.groups.map((g) => [g.id, g.name])))
  function message(e: unknown) {
    const err = e as { response?: { data?: { message?: string; error?: string } }; message?: string }
    return err?.response?.data?.message || err?.response?.data?.error || err?.message || t('qualityOps.error')
  }
  function bpsTrigger(policy?: QualityBPSPolicy) {
    const parts = [
      policy?.failure_threshold ? t('qualityOps.bpsTriggerCount', { n: policy.failure_threshold }) : '',
      policy?.usage_percent ? t('qualityOps.bpsTriggerUsage', { n: policy.usage_percent }) : ''
    ].filter(Boolean)
    return parts.join(policy?.require_all ? ' + ' : ' / ')
  }
  function policyTarget(quality?: QualityPolicy) {
    if (quality?.action === 'openai_two_fa_admission') return t('autoConfig.admission.title')
    if (quality?.action === 'observe_only') return t('qualityOps.observeOnly')
    if (quality && qualityUsesGroups(quality.action))
      return quality.remove_group_ids.map((id) => groupNames.value[id] || `#${id}`).join(' / ')
    if (quality?.action === 'remove_models')
      return `${t('qualityOps.cooldownTargets')}: ${(quality.remove_models || []).join(' / ')}`
    if (quality?.action !== 'enable_bps') return t('qualityOps.disableSchedulingShort')
    const trigger = bpsTrigger(quality.bps)
    return trigger ? `${t('qualityOps.enableBPSShort')}（${trigger}）` : t('qualityOps.enableBPSShort')
  }
  function planGroups(plan: ScheduledTestPlan) {
    return policyTarget(plan.pelican_config?.quality)
  }
  function operationGroups(op: QualityOperation) {
    return policyTarget(op.pelican_config?.quality)
  }
  function actionLabel(action?: string) {
    if (action?.startsWith('admission_')) return t('autoConfig.admission.outcomes.' + action)
    const counted = countedOutcome(action)
    if (counted?.kind === 'restore_counted') return t('qualityOps.outcomes.restore_counted_n', counted)
    if (counted)
      return t(
        counted.n >= counted.m
          ? 'qualityOps.outcomes.failure_counted_usage'
          : 'qualityOps.outcomes.failure_counted_n',
        counted
      )
    const key = `qualityOps.outcomes.${action}`
    return action && te(key) ? t(key) : '—'
  }
  function operationLabel(op: QualityOperation) {
    if (op.quality_action === 'inconclusive' && op.pelican_config?.quality_batch?.decision === 'no_passing_peer')
      return t('qualityOps.batchNoControl')
    const policy = op.pelican_config?.quality?.action,
      bpsKey = `qualityOps.bpsOutcomes.${actionKey(op.quality_action)}`
    const diagnostic = op.pelican_config?.quality_restore_diagnostic
    if (
      op.quality_action === 'restore_conflict' &&
      diagnostic?.scope === 'remove_groups' &&
      diagnostic.disposition === 'external_membership_present'
    )
      return t('qualityOps.externalMembershipPresent')
    if (op.quality_action === 'restored' && policy === 'remove_groups') return t('qualityOps.groupsRestored')
    if (policy === 'enable_bps' && op.quality_action && te(bpsKey)) return t(bpsKey)
    return actionLabel(op.quality_action)
  }
  function batchDecisionLabel(decision: string) {
    const key = `qualityOps.batchDecisions.${decision}`
    return te(key) ? t(key) : t('qualityOps.batchLegacy')
  }
  function actionExplanation(action: string, isBPS = false) {
    const key = actionKey(action),
      bpsKey = `qualityOps.bpsActionHelp.${key}`
    if (isBPS && te(bpsKey)) return t(bpsKey)
    return te(`qualityOps.actionHelp.${key}`)
      ? t(`qualityOps.actionHelp.${key}`)
      : t('qualityOps.actionHelp.no_change')
  }
  function resultLabel(result: ScheduledTestResult) {
    if (result.pelican_config?.quality_429_streak) return rateLimitLabel(result.pelican_config.quality_429_streak)
    if (result.status === 'skipped')
      return t(
        result.error_message === 'model_catalog_unavailable'
          ? 'qualityOps.catalogUnavailable'
          : result.error_message === 'model_unavailable'
            ? 'qualityOps.modelUnavailableSkipped'
            : 'qualityOps.modelUnsupportedSkipped'
      )
    if (!result.status) return t('qualityOps.notLoaded')
    if (result.pelican_config?.question_kind === 'ciallo') {
      if (result.quality_judgment?.kind === 'ciallo') return judgmentReason(result)
      return t('qualityOps.ciallo.unassessable')
    }
    const verdict = stateProbeVerdict(result)
    if (verdict) return t(probeLabels[verdict])
    return t(
      result.status === 'success'
        ? 'qualityOps.passed'
        : result.error_message === 'answer_mismatch'
          ? 'qualityOps.wrongAnswer'
          : result.quality_judgment?.verdict === 'unknown' || result.error_message?.startsWith('judge_')
            ? 'qualityOps.judgeUnknown'
            : 'qualityOps.requestError'
    )
  }
  function rateLimitLabel(n: number) {
    return n >= 3 ? t('qualityOps.rateLimitDegraded') : t('qualityOps.rateLimitPending', { n })
  }
  function resultContent(result: ScheduledTestResult) {
    if (result.status === 'skipped')
      return t(
        result.error_message === 'model_catalog_unavailable'
          ? 'qualityOps.catalogSkipHelp'
          : result.error_message === 'model_unavailable'
            ? 'qualityOps.modelUnavailableSkipHelp'
            : 'qualityOps.unsupportedSkipHelp'
      )
    return result.response_text || result.error_message || t('qualityOps.noAnswer')
  }
  // 分组规则卡片上的筛选说明，例如「全部分组 · 全部类型 · 正常」。
  function templateFilterSummary(tpl: QualityRuleTemplate) {
    const filter = tpl.account_filter || {}
    const group = !filter.group
      ? t('qualityOps.allAccountGroups')
      : filter.group === 'ungrouped'
        ? t('qualityOps.ungroupedAccounts')
        : groupNames.value[Number(filter.group)] || `#${filter.group}`
    const typeOption = qualityAccountTypeOptions.find((option) => option.value === filter.type)
    const type = !filter.type ? t('qualityOps.allAccountTypes') : typeOption ? t(typeOption.label) : filter.type
    const statuses = filter.statuses?.length
      ? filter.statuses
          .map((status) => {
            const option = qualityAccountStatusOptions.find((item) => item.value === status)
            return option ? t(option.label) : status
          })
          .join(' / ')
      : t('qualityOps.allAccountStatuses')
    return [group, type, statuses, filter.search ? t('qualityOps.templateSearch', { search: filter.search }) : '']
      .filter(Boolean)
      .join(' · ')
  }
  function judgmentReason(result: ScheduledTestResult) {
    const judgment = result.quality_judgment
    if (judgment?.kind === 'ciallo') return t('qualityOps.ciallo.' + judgment.reason)
    if (judgment?.kind !== 'jev') return judgment?.reason || '—'
    const reason = judgment.reason.replace(/^judge_jev_/, '')
    const known = [
      'not_configured',
      'config_unavailable',
      'disabled',
      'invalid_config',
      'invalid_input',
      'capacity',
      'canceled',
      'keys_unavailable',
      'invalid_endpoint',
      'transport_unavailable',
      'timeout',
      'credentials_rejected',
      'rate_limited',
      'invalid_response',
      'request_failed',
      'uncertain',
      'correct',
      'incorrect'
    ]
    return t(`qualityOps.jevReasons.${known.includes(reason) ? reason : 'uncertain'}`)
  }
  function reuseFieldSummary(
    rule: Pick<ScheduledTestPlan, 'model_id' | 'cron_expression' | 'enabled' | 'pelican_config'> & {
      max_results?: number
    },
    field: QualityRuleField
  ): string {
    const cfg = rule.pelican_config,
      q = cfg?.quality
    if (field === 'model') return [...new Set([rule.model_id, ...(cfg?.model_ids || [])])].join(' / ')
    if (field === 'schedule') return rule.cron_expression
    if (field === 'retention') return String(('max_results' in rule ? rule.max_results : '') ?? '')
    if (field === 'trigger') return t(q?.trigger_on_upstream_5xx ? 'qualityOps.on' : 'qualityOps.off')
    if (field === 'oauth401')
      return q?.oauth_401_max_rounds
        ? t('qualityOps.oauth401Rounds', { count: q.oauth_401_max_rounds })
        : t('qualityOps.off')
    if (field === 'enabled') return t(rule.enabled ? 'qualityOps.on' : 'qualityOps.off')
    if (field === 'action') return policyTarget(q)
    if (field === 'restore')
      return [
        t(q?.auto_restore ? 'qualityOps.on' : 'qualityOps.off'),
        q?.bps
          ? `${t('qualityOps.bpsPassThreshold')}: ${q.bps.pass_threshold} · ${t('qualityOps.bpsHoldOnUsage')}: ${t(q.bps.hold_on_usage ? 'qualityOps.on' : 'qualityOps.off')}`
          : ''
      ]
        .filter(Boolean)
        .join(' · ')
    const question =
      cfg?.question_kind === 'state_probe'
        ? 'qualityOps.questionStateProbe'
        : cfg?.question_kind === 'ciallo'
          ? 'qualityOps.ciallo.title'
          : cfg?.question_kind === 'random_reasoning'
            ? 'qualityOps.questionRandom'
            : 'qualityOps.questionCandy'
    return [
      t(question),
      t(cfg?.test_channel === 'bps' ? 'qualityOps.bpsChannel' : 'qualityOps.accountChannel'),
      `${t('qualityOps.effort')}: ${cfg?.reasoning_effort || '—'}`,
      `${t('qualityOps.parallel')}: ${cfg?.parallel_count || 1}`,
      cfg?.prompt,
      q?.expected_answer ? `${t('qualityOps.answer')}: ${q.expected_answer}` : '',
      q?.judge && cfg?.question_kind !== 'state_probe'
        ? `${t('qualityOps.judgeTitle')}: ${q.judge.kind === 'jev' ? t('qualityOps.judgeJev') : `#${q.judge.group_id} / ${q.judge.model_id}`}\n${q.judge.prompt}`
        : ''
    ]
      .filter(Boolean)
      .join('\n')
  }

  return {
    groupNames,
    message,
    policyTarget,
    planGroups,
    operationGroups,
    actionLabel,
    operationLabel,
    batchDecisionLabel,
    actionExplanation,
    isProbePlan,
    isProbeResult,
    resultLabel,
    rateLimitLabel,
    resultContent,
    resultTextClass,
    resultTone,
    templateFilterSummary,
    judgmentReason,
    reuseFieldSummary
  }
}
