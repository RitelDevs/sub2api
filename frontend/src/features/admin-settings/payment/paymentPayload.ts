import { normalizePaymentVisibleMethodSource, type SystemSettings, type UpdateSettingsRequest } from '@/api/admin/settings'
import type { SettingsForm } from '../settingsForm'
import { InvalidSettings, type Translate } from '../validation'
import { retailPricingPatch, retailPricingSettings } from './retailPricingSettings'
import { validateBalanceRetailSettings } from '@/components/payment/balanceRetailSettings'
import { sanitizeRechargeBonusTiersForSubmit } from '@/utils/rechargeBonus'

export function paymentSources(settings: Pick<SystemSettings, 'payment_visible_method_alipay_source' | 'payment_visible_method_wxpay_source'>) {
  return {
    payment_visible_method_alipay_source: normalizePaymentVisibleMethodSource('alipay', settings.payment_visible_method_alipay_source),
    payment_visible_method_wxpay_source: normalizePaymentVisibleMethodSource('wxpay', settings.payment_visible_method_wxpay_source),
  }
}

export function paymentPayload(form: SettingsForm, t: Translate): UpdateSettingsRequest {
  const pricing = retailPricingSettings(form)
  const invalid = validateBalanceRetailSettings(pricing)
  if (invalid) throw new InvalidSettings(t(invalid))
  return {
    payment_min_amount: Number(form.payment_min_amount) || 0,
    payment_max_amount: Number(form.payment_max_amount) || 0,
    payment_daily_limit: Number(form.payment_daily_limit) || 0,
    payment_max_pending_orders: Number(form.payment_max_pending_orders) || 0,
    payment_order_timeout_minutes: Number(form.payment_order_timeout_minutes) || 0,
    payment_balance_recharge_multiplier: Number(form.payment_balance_recharge_multiplier) || 1,
    payment_subscription_usd_to_cny_rate: Number(form.payment_subscription_usd_to_cny_rate) || 0,
    payment_recharge_fee_rate: Number(form.payment_recharge_fee_rate) || 0,
    payment_recharge_fee_waiver_min: Number(form.payment_recharge_fee_waiver_min) || 0,
    payment_usdt_recharge_fee_waiver_min: Number(form.payment_usdt_recharge_fee_waiver_min) || 0,
    ...paymentSources(form),
    payment_recharge_bonus_tiers: sanitizeRechargeBonusTiersForSubmit(form.payment_recharge_bonus_tiers),
    payment_cancel_rate_limit_max: Number(form.payment_cancel_rate_limit_max) || 10,
    payment_cancel_rate_limit_window: Number(form.payment_cancel_rate_limit_window) || 1,
    ...retailPricingPatch(pricing),
  }
}
