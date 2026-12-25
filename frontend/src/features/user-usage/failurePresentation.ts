import type { UserErrorRequest } from '@/types'
import type { BadgeTone } from '@/components/common/StatusBadge.vue'
import { formatErrorMessageForStatus } from '@/utils/errorBadges'
import { userErrorMessage } from '@/utils/userErrorMessage'
import { errorCategories } from '@/views/user/usageLocation'

export function failurePresentation(row: UserErrorRequest, t: (key: string, values?: Record<string, string>) => string) {
  const code = row.status_code
  const category = errorCategories.includes(row.category) ? row.category : 'other'
  const classification = t(`usage.errors.categories.${category}`)
  const interrupted = category === 'transport_error' && code >= 200 && code < 300
  const title = code === 499 ? t('usage.personal.disconnected')
    : interrupted ? t('usage.personal.interrupted') : classification
  const message = formatErrorMessageForStatus(code, userErrorMessage(row, t), t)
  const tone: BadgeTone = code >= 500 ? 'danger' : code === 429 ? 'violet' : 'warning'
  return { classification, interrupted, title, message, tone }
}
