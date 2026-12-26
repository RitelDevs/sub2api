import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import type { TempUnschedulableRule, TempUnschedulableScope, TempUnschedulableStreamTiming } from '@/types'

export interface TempUnschedRuleForm {
  error_code: number | null | ''
  keywords: string
  duration_minutes: number | null | ''
  description: string
  scope: TempUnschedulableScope
  stream_timing?: TempUnschedulableStreamTiming
  trigger_count: number | ''
  trigger_window_minutes: number | ''
}

// 旧规则仅按错误码回显时机。隐式 529 与显式 after_stream 在部分上游行为不同，
// 未操作时机控件时必须保留缺省值，即使修改了其他字段或顺序。
export function displayTiming(rule: TempUnschedRuleForm): TempUnschedulableStreamTiming {
  return rule.stream_timing ?? ([401, 403, 429, 503, 529].includes(Number(rule.error_code)) ? 'after_stream' : 'before_stream')
}

function positiveInteger(value: unknown) {
  const n = Number(value)
  return Number.isFinite(n) && n >= 1 ? Math.trunc(n) : null
}

function triggerSettings(rule: { trigger_count?: unknown; trigger_window_minutes?: unknown }) {
  return {
    trigger_count: Math.min(1000, positiveInteger(rule.trigger_count) ?? 1),
    trigger_window_minutes: positiveInteger(rule.trigger_window_minutes) ?? 1
  }
}

function readRule(entry: Record<string, unknown>): TempUnschedRuleForm {
  const errorCode = positiveInteger(entry.error_code)
  const scope = typeof entry.scope === 'string' ? entry.scope.trim().toLowerCase() : ''
  const timing = typeof entry.stream_timing === 'string' ? entry.stream_timing.trim().toLowerCase() : ''
  const keywords = entry.keywords
  return {
    error_code: errorCode,
    duration_minutes: positiveInteger(entry.duration_minutes),
    keywords: Array.isArray(keywords)
      ? keywords.filter((item): item is string => typeof item === 'string').map(item => item.trim()).filter(Boolean).join(', ')
      : typeof keywords === 'string' ? keywords : '',
    description: typeof entry.description === 'string' ? entry.description : '',
    scope: scope === 'account' || scope === 'model' ? scope : errorCode === 401 ? 'account' : 'model',
    stream_timing: timing === 'before_stream' || timing === 'after_stream' ? timing : undefined,
    ...triggerSettings(entry)
  }
}

function buildRules(rows: TempUnschedRuleForm[]) {
  const rules: TempUnschedulableRule[] = []
  for (const row of rows) {
    const code = Number(row.error_code)
    const duration = positiveInteger(row.duration_minutes)
    const keywords = row.keywords.split(/[,;]/).map(item => item.trim()).filter(Boolean)
    if (!Number.isFinite(code) || code < 100 || code > 599 || !duration || !keywords.length) continue
    const rule: TempUnschedulableRule = {
      error_code: Math.trunc(code),
      duration_minutes: duration,
      keywords,
      description: row.description.trim(),
      scope: row.scope,
      ...triggerSettings(row)
    }
    if (row.stream_timing) rule.stream_timing = row.stream_timing
    rules.push(rule)
  }
  return rules
}

export function useTempUnschedRules() {
  const { t } = useI18n()
  const appStore = useAppStore()
  const tempUnschedEnabled = ref(false)
  const tempUnschedRules = ref<TempUnschedRuleForm[]>([])

  function loadTempUnschedRules(credentials?: Record<string, unknown>) {
    tempUnschedEnabled.value = credentials?.temp_unschedulable_enabled === true
    const rules = credentials?.temp_unschedulable_rules
    tempUnschedRules.value = Array.isArray(rules)
      ? rules.filter(rule => rule && typeof rule === 'object' && !Array.isArray(rule)).map(readRule)
      : []
  }

  function applyTempUnschedConfig(credentials: Record<string, unknown>) {
    if (!tempUnschedEnabled.value) {
      delete credentials.temp_unschedulable_enabled
      delete credentials.temp_unschedulable_rules
      return true
    }
    const rules = buildRules(tempUnschedRules.value)
    if (!rules.length) {
      appStore.showError(t('admin.accounts.tempUnschedulable.rulesInvalid'))
      return false
    }
    credentials.temp_unschedulable_enabled = true
    credentials.temp_unschedulable_rules = rules
    return true
  }

  return { tempUnschedEnabled, tempUnschedRules, loadTempUnschedRules, applyTempUnschedConfig }
}
