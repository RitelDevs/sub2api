import type { EmailCodeProtection, UpdateSettingsRequest } from '@/api/admin/settings'
import { emailCodeLimits, invalidEmailCodeLimit } from '@/utils/emailCodeProtection'
import { securitySwitchKeys } from '../settingsSections'
import type { SettingsForm } from '../settingsForm'
import { httpUrl, InvalidSettings, type Translate } from '../validation'
import { syncWeChatConnectMode } from './wechatConnect'
import { normalizeForwardedClientIpHeaders } from './useSecurityFilters'

function protectionChanges(form: SettingsForm, saved: SettingsForm, t: Translate): UpdateSettingsRequest {
  const patch: UpdateSettingsRequest = {}
  for (const key of securitySwitchKeys) {
    if (form[key] !== saved[key]) patch[key] = form[key]
  }

  const policy = form.email_code_protection
  const previous = saved.email_code_protection
  const invalid = invalidEmailCodeLimit(policy)
  if (invalid && policy.enabled) {
    throw new InvalidSettings(t('admin.settings.emailCodeProtection.invalid', {
      field: t(`admin.settings.emailCodeProtection.${invalid.key}`), min: invalid.min, max: invalid.max,
    }))
  }
  const changes: Partial<EmailCodeProtection> = {}
  if (policy.enabled !== previous.enabled) changes.enabled = policy.enabled
  // Invalid hidden fields must not prevent disabling the policy or replace saved limits.
  if (!invalid) {
    for (const { key } of emailCodeLimits) if (policy[key] !== previous[key]) changes[key] = policy[key]
  }
  if (Object.keys(changes).length) {
    patch.email_code_protection = changes
    patch.email_code_protection_revision = saved.email_code_protection_revision
  }
  return patch
}

export function securityPayload(form: SettingsForm, t: Translate, saved: SettingsForm): UpdateSettingsRequest {
  if (form.wechat_connect_mp_enabled && form.wechat_connect_mobile_enabled) {
    throw new InvalidSettings(t('consoleInline.officialAccountAndMobileAppCannotBe_8a8b76'))
  }
  return {
    ...protectionChanges(form, saved, t),
    turnstile_login_exempt_threshold: Number(form.turnstile_login_exempt_threshold) || 0,
    registration_email_suffix_whitelist: form.registration_email_suffix_whitelist.map((suffix) => suffix.startsWith("*.") ? suffix : `@${suffix}`),
    audit_log_retention_days: Number.isFinite(form.audit_log_retention_days) ? form.audit_log_retention_days : 180,
    turnstile_secret_key: form.turnstile_secret_key || undefined,
    tencent_captcha_app_secret_key: form.tencent_captcha_app_secret_key || undefined,
    tencent_captcha_cloud_secret_id: form.tencent_captcha_cloud_secret_id || undefined,
    tencent_captcha_cloud_secret_key: form.tencent_captcha_cloud_secret_key || undefined,
    aliyun_captcha_access_key_secret: form.aliyun_captcha_access_key_secret || undefined,
    linuxdo_connect_client_secret: form.linuxdo_connect_client_secret || undefined,
    qq_connect_app_key: form.qq_connect_app_key || undefined,
    dingtalk_connect_client_secret: form.dingtalk_connect_client_secret || undefined,
    wechat_connect_app_id: form.wechat_connect_open_app_id || form.wechat_connect_mp_app_id || form.wechat_connect_mobile_app_id || form.wechat_connect_app_id,
    wechat_connect_app_secret: form.wechat_connect_app_secret || undefined,
    wechat_connect_open_app_secret: form.wechat_connect_open_app_secret || undefined,
    wechat_connect_mp_app_secret: form.wechat_connect_mp_app_secret || undefined,
    wechat_connect_mobile_app_secret: form.wechat_connect_mobile_app_secret || undefined,
    oidc_connect_client_secret: form.oidc_connect_client_secret || undefined,
    github_oauth_client_secret: form.github_oauth_client_secret || undefined,
    google_oauth_client_secret: form.google_oauth_client_secret || undefined,
    frontend_url: httpUrl(form.frontend_url),
    forwarded_client_ip_headers: normalizeForwardedClientIpHeaders(form.forwarded_client_ip_headers),
    ...syncWeChatConnectMode(form),
  }
}
