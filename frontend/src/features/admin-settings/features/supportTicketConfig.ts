import {
  SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_BYTES, SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_PER_MESSAGE,
  SUPPORT_TICKET_ATTACHMENT_MAX_PER_MESSAGE_LIMIT, SUPPORT_TICKET_ATTACHMENT_MAX_SIZE_MB_LIMIT,
  SUPPORT_TICKET_DEFAULT_MAX_MESSAGE_CHARS, SUPPORT_TICKET_MAX_OPEN_LIMIT,
  type SupportTicketConfig,
} from '@/api/supportTickets'
import { InvalidSettings, type Translate } from '../validation'

const limits = [
  { key: 'max_open_per_user', id: 'max-open', label: 'maxOpen', min: 1, max: SUPPORT_TICKET_MAX_OPEN_LIMIT, initial: 5 },
  {
    key: 'attachment_max_size_mb', id: 'attachment-max-size', label: 'attachmentMaxSize',
    min: 1, max: SUPPORT_TICKET_ATTACHMENT_MAX_SIZE_MB_LIMIT, initial: SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_BYTES / 1024 / 1024,
  },
  {
    key: 'attachment_max_per_message', id: 'attachment-max-per-message', label: 'attachmentMaxPerMessage',
    min: 1, max: SUPPORT_TICKET_ATTACHMENT_MAX_PER_MESSAGE_LIMIT, initial: SUPPORT_TICKET_ATTACHMENT_DEFAULT_MAX_PER_MESSAGE,
  },
  { key: 'min_account_age_days', id: 'min-age', label: 'minAccountAgeDays', min: 0, max: 3650, initial: 7 },
  { key: 'min_total_recharge', id: 'min-recharge', label: 'minTotalRecharge', min: 0, max: 100_000_000, initial: 500 },
  { key: 'max_message_chars', id: 'max-chars', label: 'maxMessageChars', min: 0, max: 100_000, initial: SUPPORT_TICKET_DEFAULT_MAX_MESSAGE_CHARS },
  { key: 'max_pending_user_messages', id: 'max-pending', label: 'maxPendingUserMessages', min: 0, max: 1000, initial: 5 },
  { key: 'violation_limit', id: 'violation-limit', label: 'violationLimit', min: 0, max: 100, initial: 3 },
  { key: 'violation_window_hours', id: 'violation-window', label: 'violationWindowHours', min: 0, max: 720, initial: 24 },
  { key: 'temp_ban_hours', id: 'temp-ban-hours', label: 'tempBanHours', min: 0, max: 8760, initial: 24 },
] as const

export const ticketFields = limits.map(field => ({
  ...field,
  step: field.key === 'min_total_recharge' ? 'any' : 1,
  hint: field.key.startsWith('violation_') || field.key === 'temp_ban_hours' ? null : `${field.label}Hint`,
}))

type TicketLimits = Record<typeof ticketFields[number]['key'], number>
export const tickets = 'admin.settings.features.supportTickets'

// Older settings omit individual limits and the review object. A stored zero can disable a limit.
export function ticketConfigForEdit(config?: Partial<SupportTicketConfig>): SupportTicketConfig {
  const values = Object.fromEntries(ticketFields.map(({ key, initial }) => [key, config?.[key] ?? initial])) as TicketLimits
  const review = config?.ai_review
  return {
    ...values,
    categories: [...(config?.categories ?? [])],
    notice: config?.notice ?? '',
    ai_review: { enabled: review?.enabled ?? false, group_id: review?.group_id ?? 0, model: review?.model ?? '' },
  }
}

export function ticketConfigForSubmit(config: SupportTicketConfig, t: Translate): SupportTicketConfig {
  const result = ticketConfigForEdit(config)
  for (const { key, min, max, initial, label, step } of ticketFields) {
    const raw = Number(result[key]) || (min ? initial : 0)
    const value = step === 'any' ? raw : Math.trunc(raw)
    if (value > max || (min && value < min)) throw new InvalidSettings(`${t(`${tickets}.${label}`)} (${min}–${max})`)
    result[key] = Math.max(min, value)
  }
  result.categories = result.categories.map(category => category.trim()).filter(Boolean)
  const review = result.ai_review
  review.group_id = Number(review.group_id) || 0
  review.model = review.model.trim()
  if (review.enabled && (!review.group_id || !review.model)) {
    throw new InvalidSettings(t(`${tickets}.${review.group_id ? 'aiReviewModelPlaceholder' : 'aiReviewGroupPlaceholder'}`))
  }
  return result
}
