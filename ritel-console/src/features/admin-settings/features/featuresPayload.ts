import { defaultPlazaCurrencySettings } from '@/utils/plazaCurrency'
import type { UpdateSettingsRequest } from '@/api/admin/settings'
import type { SettingsForm } from '../settingsForm'
import { InvalidSettings, type Translate } from '../validation'
import { ticketConfigForSubmit } from './supportTicketConfig'
import { checkImageLimits } from './imageLimits'
import { excelBPSImageLimits } from '@/utils/excelBPSImageLimits'

export function featuresPayload(form: SettingsForm, t: Translate, saved: SettingsForm): UpdateSettingsRequest {
  let imageBaseUrl = form.excel_bps_image_base_url.trim()
  if ((form.excel_bps_image_relay_enabled && form.excel_bps_image_mode === 'relay') || imageBaseUrl) {
    try {
      const parsed = new URL(imageBaseUrl);
      if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password ||
          (parsed.pathname !== '/' && parsed.pathname !== '') || imageBaseUrl.includes('?') || imageBaseUrl.includes('#')) {
        throw new Error('invalid image origin');
      }
      imageBaseUrl = parsed.origin
    } catch {
      throw new InvalidSettings(t('admin.settings.features.excelBpsImages.invalidBaseUrl'))
    }
  }
  const error = checkImageLimits(form)
  if (error) throw new InvalidSettings(t(`admin.settings.features.excelBpsImages.${error}`, excelBPSImageLimits))
  const firstRechargeBonus = Number(form.affiliate_first_recharge_bonus);
  const firstRechargeMinAmount = Number(form.affiliate_first_recharge_min_amount);
  if (
    !Number.isFinite(firstRechargeBonus) || firstRechargeBonus < 0 ||
    !Number.isFinite(firstRechargeMinAmount) || firstRechargeMinAmount < 0
  ) {
    throw new InvalidSettings(t("admin.settings.features.affiliate.firstRechargeAmountInvalid"))
  }
  const currency = form.model_plaza_currency
  const inV2 = form.model_plaza_enabled && form.model_plaza_mode === 'v2'
  return {
    affiliate_rebate_rate: Math.min(100, Math.max(0, Number(form.affiliate_rebate_rate) || 0)),
    affiliate_rebate_freeze_hours: Math.max(0, Math.min(720, Number(form.affiliate_rebate_freeze_hours) || 0)),
    affiliate_rebate_duration_days: Math.max(0, Math.min(3650, Math.floor(Number(form.affiliate_rebate_duration_days) || 0))),
    affiliate_rebate_per_invitee_cap: Math.max(0, Number(form.affiliate_rebate_per_invitee_cap) || 0),
    affiliate_signup_bonus: Math.max(0, Math.min(1000, Number(form.affiliate_signup_bonus) || 0)),
    affiliate_first_recharge_bonus: Math.min(1000, firstRechargeBonus),
    affiliate_first_recharge_min_amount: Math.min(100000000, firstRechargeMinAmount),
    cyber_session_block_ttl_seconds: Number(form.cyber_session_block_ttl_seconds) || 3600,
    paofu_ops_enabled: typeof saved.paofu_ops_enabled === 'boolean' && saved.paofu_ops_enabled !== form.paofu_ops_enabled
      ? form.paofu_ops_enabled : undefined,
    channel_monitor_mode: form.channel_monitor_mode === saved.channel_monitor_mode ? undefined : form.channel_monitor_mode,
    channel_monitor_default_interval_seconds: Number(form.channel_monitor_default_interval_seconds) || 60,
    channel_monitor_hide_throughput: Boolean(form.channel_monitor_hide_throughput),
    channel_monitor_show_quota: Boolean(form.channel_monitor_show_quota),
    channel_monitor_hide_user_ranking: Boolean(form.channel_monitor_hide_user_ranking),
    public_transit_page_enabled: form.public_transit_enabled && form.public_transit_page_enabled,
    model_plaza_mode: form.model_plaza_mode === saved.model_plaza_mode ? undefined : form.model_plaza_mode,
    model_plaza_currency: currency && form.model_plaza_mode === 'v2' ? {
      ...(saved.model_plaza_currency ?? defaultPlazaCurrencySettings()),
      customer_currency: currency.customer_currency,
      wallet_currency: currency.wallet_currency,
      wallet_unit_value: currency.wallet_unit_value,
    } : currency,
    support_ticket_config: ticketConfigForSubmit(form.support_ticket_config, t),
    excel_bps_image_base_url: imageBaseUrl,
    model_plaza_performance_enabled: inV2 && form.model_plaza_performance_enabled !== saved.model_plaza_performance_enabled
      ? form.model_plaza_performance_enabled : undefined,
  }
}
