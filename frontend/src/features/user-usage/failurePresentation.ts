import type { UserErrorRequest } from '@/types'
import type { BadgeTone } from '@/components/common/StatusBadge.vue'
import { errorCategories } from '@/views/user/usageLocation'

export function failurePresentation(row: UserErrorRequest, t: (key: string, values?: Record<string, string>) => string) {
  const code = row.status_code
  const category = errorCategories.includes(row.category) ? row.category : 'other'
  const classification = t(`usage.errors.categories.${category}`)
  const interrupted = category === 'transport_error' && code >= 200 && code < 300
  let title = classification
  if (code === 499) title = t('usage.personal.disconnected')
  else if (interrupted) title = t('usage.personal.interrupted')
  else if (category === 'rate_limit') title = t('usage.personal.limited')
  else if (category === 'quota') title = t('usage.personal.quota')
  const warning = category === 'transport_error' ? t('usage.personal.incomplete') : ''
  const tone: BadgeTone = code >= 500 ? 'danger' : code === 429 ? 'violet' : 'warning'
  return { classification, interrupted, title, warning, tone }
}
