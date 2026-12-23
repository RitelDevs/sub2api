import type { UpdateSettingsRequest } from '@/api/admin/settings'
import type { SettingsForm } from '../settingsForm'
import { InvalidSettings, type Translate } from '../validation'
import { syncWeChatConnectMode } from './wechatConnect'
import { normalizeForwardedClientIpHeaders } from './useSecurityFilters'
import { httpUrl } from '../validation'

export function securityPayload(form: SettingsForm, t: Translate): UpdateSettingsRequest {
  if (form.wechat_connect_mp_enabled && form.wechat_connect_mobile_enabled) {
    throw new InvalidSettings(t('consoleInline.officialAccountAndMobileAppCannotBe_8a8b76'))
  }
  return {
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
