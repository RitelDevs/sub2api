import type {
  ContentModerationAPIKeyStatusValue, ContentModerationLog, ContentModerationModelFilter,
} from '@/api/admin/riskControl'
import type { BadgeTone } from '@/components/common/StatusBadge.vue'

export type Translate = (key: string, params?: Record<string, string | number>) => string
export const modeKeys = { pre_block: 'modePreBlock', observe: 'modeObserve', off: 'modeOff' }
export const modelKeys = { all: 'modelFilterAll', include: 'modelFilterInclude', exclude: 'modelFilterExclude' }
export const keyStates = {
  ok: { label: 'apiKeyStatusOk', tone: 'success' },
  frozen: { label: 'apiKeyStatusFrozen', tone: 'danger' },
  error: { label: 'apiKeyStatusError', tone: 'warning' },
  unknown: { label: 'apiKeyStatusUnknown', tone: 'neutral' },
} as const satisfies Record<ContentModerationAPIKeyStatusValue, { label: string; tone: BadgeTone }>

export function modelSummary(filter: ContentModerationModelFilter, t: Translate) {
  return t(`admin.riskControl.${modelKeys[filter.type]}Summary`, { count: filter.models.length })
}

const numberFormat = new Intl.NumberFormat()
export const formatNumber = (value: number) => numberFormat.format(value)
export const percent = (value: number) => Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : '-'

// These decisions can carry upstream text in `error` without an audit engine failure.
export const policyResults = new Map<string, { key: string; tone: BadgeTone }>([
  ['cyber_policy', { key: 'action.cyberPolicy', tone: 'danger' }],
  ['claude_safeguard', { key: 'action.claudeSafeguard', tone: 'danger' }],
  ['image_safety', { key: 'action.imageSafety', tone: 'primary' }],
  ['openai_safety', { key: 'action.openaiSafety', tone: 'primary' }],
  ['keyword_block', { key: 'action.keywordBlock', tone: 'danger' }],
])

export function inputSummary(row: ContentModerationLog, t: Translate) {
  // Upstream rejections are never a substitute for the user's input.
  return row.input_excerpt || (row.action === 'cyber_policy' ? t('admin.riskControl.evidence.noInputSummary') : '-')
}

const evidenceStates = new Set([
  'saved', 'pending', 'expired', 'deleted', 'storage_failed', 'queue_full', 'interrupted', 'disabled',
  'encryption_unavailable', 'encryption_failed', 'capture_busy', 'capture_failed', 'request_exceeds_parse_limit',
  'input_unavailable_or_invalid', 'no_visible_input', 'structured_input_exceeds_limit', 'unavailable',
])
export function evidenceStatusLabel(state: string | undefined, t: Translate) {
  const key = !state ? 'historical_unavailable' : evidenceStates.has(state) ? state : 'unavailable'
  return t(`admin.riskControl.evidence.status.${key}`)
}

export function violationCountText(row: ContentModerationLog, t: Translate) {
  if (!row.flagged) return '-'
  if (row.violation_count === 0) return t('admin.riskControl.violationNotCounted')
  return t('admin.riskControl.violationCount', { count: row.violation_count || 1 })
}
