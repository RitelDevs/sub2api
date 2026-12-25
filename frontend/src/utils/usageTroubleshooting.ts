import type { UserErrorRequestDetail } from '@/types'

/** A bounded allowlist: never copy upstream error bodies, messages, credentials, IPs or headers. */
export function usageSupportSummary(detail: UserErrorRequestDetail, locale = 'en'): string {
  const singleLine = (value: string | undefined) => (value || '-').replace(/[\r\n\t]/g, ' ').slice(0, 256)
  const labels = locale.startsWith('zh')
    ? locale === 'zh' ? ['错误记录', '网关请求 ID', '时间', '模型', '分组', 'HTTP', '分类', '上游 HTTP']
      : ['錯誤記錄', '網關請求 ID', '時間', '模型', '分組', 'HTTP', '分類', '上游 HTTP']
    : ['Error record', 'Gateway request ID', 'Time', 'Model', 'Group', 'HTTP', 'Category', 'Upstream HTTP']
  return [
    detail.id, singleLine(detail.request_id), singleLine(detail.created_at), singleLine(detail.model),
    singleLine(detail.group_name), detail.status_code, singleLine(detail.category), detail.upstream_status_code ?? '-',
  ].map((value, index) => `${labels[index]}: ${value}`).join('\n')
}

/** Explain the observation without replacing the backend category or asserting an unproven cause. */
export function usageErrorGuidance(detail: UserErrorRequestDetail): string {
  if (detail.status_code === 499) return 'usage.troubleshooting.disconnected'
  if (detail.category === 'transport_error') return 'usage.troubleshooting.transport'
  if (detail.category === 'quota') return 'usage.troubleshooting.quota'
  if (detail.category === 'auth') return 'usage.troubleshooting.auth'
  if (detail.category === 'invalid_request') return 'usage.troubleshooting.invalid'
  if (detail.status_code === 429 || detail.category === 'rate_limit') return 'usage.troubleshooting.rateLimit'
  return 'usage.troubleshooting.unknown'
}
