import { shallowReactive } from 'vue'
import { adminAPI } from '@/api'
import type { AdminPaymentConfig } from '@/api/admin/payment'
import type { BalanceRetailSettings } from '@/api/admin/console.generated'
import type { SystemSettings, UpdateSettingsRequest } from '@/api/admin/settings'
import { cloneDraft, sameDraft, type useSettingsDrafts } from '@/composables/useSettingsDrafts'
import { isStepUpBlocked, isStepUpCancelled, isStepUpRequired } from '@/composables/useStepUp'
import type { SettingsTab } from '@/utils/settingsSearch'
import { billingModeKeys, SETTINGS_SECTION_FIELDS, type PaymentField } from '../settingsSections'
import { InvalidSettings, type Translate } from '../validation'
import { paymentSources } from './paymentPayload'
import { isRetailPricingKey, retailPricingKeys } from './retailPricingSettings'

type Snapshot = Record<string, unknown>
type PaymentTab = 'payment' | 'features'
type Issue = 'unverified' | 'partial' | 'notSaved'
type Attempt = { tab: PaymentTab; submitted: Snapshot; payload: UpdateSettingsRequest; partial?: boolean }

// null denotes a settings-only field. The payment API uses the same names
// for retail pricing and a different JSON schema for the other fields.
type ConfigKey = keyof AdminPaymentConfig | null
const configKeys: Readonly<Partial<Record<string, ConfigKey>>> = {
  catfk_enabled: null,
  catfk_shop_url: null,
  payment_visible_method_alipay_source: null,
  payment_visible_method_wxpay_source: null,
  payment_enabled: 'enabled',
  payment_enabled_types: 'enabled_payment_types',
  payment_balance_disabled: 'balance_disabled',
  payment_min_amount: 'min_amount',
  payment_max_amount: 'max_amount',
  payment_daily_limit: 'daily_limit',
  payment_order_timeout_minutes: 'order_timeout_minutes',
  payment_max_pending_orders: 'max_pending_orders',
  payment_balance_recharge_multiplier: 'balance_recharge_multiplier',
  payment_subscription_usd_to_cny_rate: 'subscription_usd_to_cny_rate',
  payment_recharge_fee_rate: 'recharge_fee_rate',
  payment_recharge_fee_waiver_min: 'recharge_fee_waiver_min',
  payment_usdt_recharge_fee_waiver_min: 'usdt_recharge_fee_waiver_min',
  payment_recharge_bonus_tiers: 'recharge_bonus_tiers',
  payment_recharge_bonus_mode: 'recharge_bonus_mode',
  payment_recharge_bonus_notice: 'recharge_bonus_notice',
  payment_load_balance_strategy: 'load_balance_strategy',
  payment_product_name_prefix: 'product_name_prefix',
  payment_product_name_suffix: 'product_name_suffix',
  payment_help_image_url: 'help_image_url',
  payment_help_text: 'help_text',
  payment_cancel_rate_limit_enabled: 'cancel_rate_limit_enabled',
  payment_cancel_rate_limit_max: 'cancel_rate_limit_max',
  payment_cancel_rate_limit_window: 'cancel_rate_limit_window',
  payment_cancel_rate_limit_unit: 'cancel_rate_limit_unit',
  payment_cancel_rate_limit_window_mode: 'cancel_rate_limit_window_mode',
  payment_alipay_force_qrcode: 'alipay_force_qrcode',
  payment_alipay_mobile_precreate_deep_link: 'alipay_mobile_precreate_deep_link',
} satisfies Record<Exclude<PaymentField, keyof BalanceRetailSettings> | 'payment_balance_disabled', ConfigKey>

function configKey(key: string) {
  return isRetailPricingKey(key) ? key : configKeys[key]
}

// Compare input snapshots before serialization. Unloaded defaults and values
// changed by another admin never become implicit edits on a later save.
export function paymentEdits(tab: SettingsTab, submitted: Snapshot, baseline: Snapshot, payload: UpdateSettingsRequest) {
  if (tab !== 'payment' && tab !== 'features') return payload
  const modeChanged = tab === 'features' && billingModeKeys.some(key => submitted[key] !== baseline[key])
  return Object.fromEntries(Object.entries(payload).filter(([key]) => {
    if (billingModeKeys.some(field => field === key)) return modeChanged
    // Keep the existing Features serializer when saving unrelated preferences.
    return (tab === 'features' && !modeChanged) || !sameDraft(submitted[key], baseline[key])
  }))
}

// Authorization and retail pre-validation run before either write. Other
// errors (including payment validation after system settings) can be partial.
function mayHaveSavedPayment(error: unknown) {
  if (isStepUpBlocked(error) || isStepUpCancelled(error) || isStepUpRequired(error)) return false
  const { status, reason, code } = (error ?? {}) as { status?: number; reason?: string; code?: string }
  return status !== 401 && status !== 403 && status !== 429 && code !== 'AUTH_SESSION_CHANGED' &&
    code !== 'ERR_CANCELED' && reason !== 'INVALID_RETAIL_PRICING_CONFIG'
}

function expectedValue(key: string, value: unknown) {
  if (key === 'catfk_shop_url' && typeof value === 'string') return value.trim().replace(/\/$/, '')
  if (key === 'payment_recharge_bonus_notice' && typeof value === 'string') return value.trim()
  // formatPositiveFloat stores an empty value for a reset. parsePaymentConfig
  // defaults only the minimum to 1. Maximum and daily limit both default to 0.
  if (key === 'payment_min_amount' && value === 0) return 1
  if (key === 'payment_order_timeout_minutes' && value === 0) return 30
  if (key === 'payment_max_pending_orders' && value === 0) return 3
  return value
}

function readValue(key: string, value: unknown) {
  // Empty Go slices serialize as null. A missing field is still unknown.
  if (value === null && (key === 'payment_enabled_types' || key === 'payment_recharge_bonus_tiers')) return []
  return value
}

async function readPayment(attempt: Attempt, response?: SystemSettings) {
  const needsConfig = Object.keys(attempt.payload).some(configKey)
  const [settings, config] = await Promise.all([
    response ?? adminAPI.settings.getSettings().catch(() => undefined),
    needsConfig ? adminAPI.payment.getConfig().then(({ data }) => data).catch(() => undefined) : undefined,
  ])
  const observed: Snapshot = {}
  if (!settings) return observed
  const values: Snapshot = { ...settings }
  for (const [key, value] of Object.entries(paymentSources(settings))) if (values[key] != null) values[key] = value
  const fields = attempt.tab === 'payment' ? SETTINGS_SECTION_FIELDS.payment : Object.keys(attempt.payload)
  for (const key of fields) {
    const value = readValue(key, values[key])
    const other = configKey(key)
    if (value == null || (other && !sameDraft(value, readValue(key, config?.[other])))) continue
    observed[key] = value
  }
  return observed
}

export function usePaymentSave(
  drafts: ReturnType<typeof useSettingsDrafts>,
  write: (payload: UpdateSettingsRequest) => Promise<SystemSettings>,
  accept: (observed: Snapshot, patch: Snapshot) => void,
  t: Translate,
) {
  const pending = shallowReactive<Partial<Record<SettingsTab, { attempt: Attempt; issue: Issue }>>>({})

  async function review(attempt: Attempt, response?: SystemSettings) {
    const { tab, payload, submitted } = attempt
    const observed = await readPayment(attempt, response)
    const baseline = drafts.baseline<Snapshot>(tab)
    const current = drafts.capture<Snapshot>(tab)
    const patch: Snapshot = {}
    const outstanding = Object.entries(payload).filter(([key, value]) => !sameDraft(observed[key], expectedValue(key, value)))
    const unresolved = new Set(outstanding.map(([key]) => key))
    for (const [key, value] of Object.entries(observed)) {
      // Adopt a remote edit only if the input is still untouched. Unconfirmed
      // edits stay on screen while discard uses the new server baseline.
      const original = key in payload ? submitted[key] : baseline[key]
      if (!unresolved.has(key) && sameDraft(current[key], original)) patch[key] = value
    }
    if (!outstanding.length && tab === 'payment') {
      // Clear only hidden inputs left behind when switching to ECB or off.
      for (const key of retailPricingKeys) {
        if (!(key in payload) && sameDraft(current[key], submitted[key])) patch[key] = observed[key] ?? baseline[key]
      }
    }
    accept(observed, cloneDraft(patch))
    drafts.rebase(tab, observed)
    if (!outstanding.length) {
      delete pending[tab]
      return
    }
    const partial = attempt.partial || outstanding.length < Object.keys(payload).length
    const issue = outstanding.some(([key]) => !(key in observed)) ? 'unverified' : partial ? 'partial' : 'notSaved'
    // A confirmed field may change again on the server. Never turn it back
    // into a local edit. A billing mode is always checked as a pair.
    const remaining = Object.fromEntries(outstanding)
    if (billingModeKeys.some(key => unresolved.has(key))) {
      for (const key of billingModeKeys) remaining[key] = payload[key]
    }
    pending[tab] = { attempt: { tab, submitted, payload: remaining, partial }, issue }
    return issue
  }

  async function save(tab: PaymentTab, submitted: Snapshot, payload: UpdateSettingsRequest) {
    const attempt = { tab, submitted, payload }
    let response: SystemSettings
    try {
      response = await write(payload)
    } catch (error) {
      if (!mayHaveSavedPayment(error) || await review(attempt)) throw error
      return
    }
    const issue = await review(attempt, response)
    if (!issue) return
    const retailOnly = Object.keys(payload).every(isRetailPricingKey)
    throw new InvalidSettings(t(retailOnly && issue === 'notSaved'
      ? 'squarespaceProvider.retail.notConfirmed' : `admin.settings.payment.${issue}`))
  }

  function issueFor(tab: SettingsTab) {
    const entry = pending[tab]
    if (!entry) return
    if (entry.issue === 'unverified') return entry.issue
    const baseline = drafts.baseline<Snapshot>(tab)
    const current = drafts.capture<Snapshot>(tab)
    if (Object.keys(entry.attempt.payload).some(key => !sameDraft(current[key], baseline[key]))) return entry.issue
  }

  return {
    save, issueFor,
    discard(tab: SettingsTab) { delete pending[tab] },
    async recheck(tab: SettingsTab) {
      const entry = pending[tab]
      return !!entry && !await review(entry.attempt)
    },
  }
}
