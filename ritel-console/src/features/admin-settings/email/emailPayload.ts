import type { UpdateSettingsRequest } from '@/api/admin/settings'
import type { SettingsForm } from '../settingsForm'

export function emailPayload(form: SettingsForm, origin: string): UpdateSettingsRequest {
  return {
    smtp_password: form.smtp_password || undefined,
    resend_api_key: form.resend_api_key || undefined,
    balance_low_notify_threshold: Number(form.balance_low_notify_threshold) || 0,
    balance_low_notify_recharge_url: form.balance_low_notify_recharge_url || origin,
    account_quota_notify_emails: (form.account_quota_notify_emails || [] ).filter((e) => e.email.trim() !== ""),
  }
}
