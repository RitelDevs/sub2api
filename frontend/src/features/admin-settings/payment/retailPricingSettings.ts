import type { BalanceRetailSettingsValue } from '@/components/payment/balanceRetailSettings'
import type { SettingsForm } from '../settingsForm'

/** Shared by the retail editor, validation and the section-scoped settings payload. */
export function retailPricingSettings(form: SettingsForm): BalanceRetailSettingsValue {
  return {
    balance_retail_pricing_enabled: form.balance_retail_pricing_enabled,
    balance_retail_cost_rate: Number(form.balance_retail_cost_rate),
    balance_retail_fixed_cost_gbp: Number(form.balance_retail_fixed_cost_gbp),
    balance_retail_quote_ttl_seconds: Number(form.balance_retail_quote_ttl_seconds),
    balance_retail_fx_source: form.balance_retail_fx_source,
    balance_retail_fx_usd_per_gbp: Number(form.balance_retail_fx_usd_per_gbp),
    balance_retail_fx_cny_per_gbp: Number(form.balance_retail_fx_cny_per_gbp),
    balance_retail_fx_asof: form.balance_retail_fx_asof.trim(),
    balance_retail_fx_max_age_hours: Number(form.balance_retail_fx_max_age_hours),
  }
}
