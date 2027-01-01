import type { DfyProviderConfig } from '@/api/admin/console.generated'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { isValidAlipayFeeRateBps } from '@/components/payment/gelvAlipay'
import {
  LEGACY_QUFU_NOTIFY_PATH, PAYMENT_MODE_POPUP, PAYMENT_MODE_QRCODE, PAYMENT_MODE_REDIRECT,
  PROVIDER_CALLBACK_PATHS, PROVIDER_CONFIG_FIELDS, PROVIDER_SUPPORTED_TYPES,
  extractBaseUrl, getAvailableTypes, getDefaultSupportedTypes, getVisibleProviderConfigFields,
  isValidSquarespacePayLink, isValidSquarespaceProductId,
  parseEasyPayCustomMethods, providerSupportsRefunds, serializeEasyPayCustomMethods,
  type ConfigFieldDef, type EasyPayCustomMethod, type TypeOption,
} from '@/components/payment/providerConfig'
import type { ProviderInstance } from '@/types/payment'
import { createTerms, feeMethods, serializeTerms } from './providerTerms'

export type ProviderPayload = Required<Omit<ProviderInstance, 'id' | 'sort_order'>>
export interface ProviderField extends ConfigFieldDef { required: boolean }
export interface ProviderCredentials {
  config: Record<string, string>
  cleared: Record<string, boolean>
  callbacks: { key: string; base: string; path: string }[]
}

// The first option is also the fallback for missing or stale stored modes.
const modes: Record<string, TypeOption[]> = {
  easypay: [
    { value: PAYMENT_MODE_QRCODE, label: 'admin.settings.payment.modeQRCode' },
    { value: PAYMENT_MODE_POPUP, label: 'admin.settings.payment.modePopup' },
  ],
  alipay: [
    { value: '', label: 'admin.settings.payment.modeQRCode' },
    { value: PAYMENT_MODE_REDIRECT, label: 'admin.settings.payment.modeRedirect' },
  ],
}

function applyDefaults(key: string, config: Record<string, string>) {
  for (const field of getVisibleProviderConfigFields(key, config)) {
    if (field.defaultValue) config[field.key] ||= field.defaultValue
  }
}

function createDraft(source: string | ProviderInstance) {
  const provider = typeof source === 'string' ? undefined : source
  const key = typeof source === 'string' ? source : source.provider_key
  const config: Record<string, string> = key === 'dfy_checkout' ? {} : { ...provider?.config }
  const credentials: ProviderCredentials = {
    config,
    cleared: {},
    callbacks: Object.entries(PROVIDER_CALLBACK_PATHS[key] ?? {}).map(([field, defaultPath]) => {
      // Pending orders can still point at the merchant's original webhook.
      const legacy = key === 'qufu' && field === 'notifyUrl' && config[field]?.endsWith(LEGACY_QUFU_NOTIFY_PATH)
      const path = legacy ? LEGACY_QUFU_NOTIFY_PATH : defaultPath
      return { key: field, path, base: extractBaseUrl(config[field], path) }
    }),
  }
  delete config.notifyUrl
  delete config.returnUrl
  const customMethods = key === 'easypay' ? parseEasyPayCustomMethods(config.customMethods) : []
  if (key === 'easypay') delete config.customMethods

  // Old instances predate these selectors. Never migrate them by opening the dialog.
  if (provider && key === 'bepusdt') config.mode ||= 'external'
  if (provider && key === 'squarespace') config.orderScopeMode ||= 'fixed_product'
  if (key === 'squarespace') config.currency = 'GBP'
  applyDefaults(key, config)

  const options = modes[key] ?? []
  const refund = providerSupportsRefunds(key) && !!provider?.refund_enabled
  return {
    key, name: provider?.name ?? '', enabled: provider?.enabled ?? (key !== 'dfy_checkout'),
    refund, userRefund: refund && !!provider?.allow_user_refund,
    paymentMode: key === 'dfy_checkout' ? PAYMENT_MODE_REDIRECT : options.find(option => option.value === provider?.payment_mode)?.value ?? options[0]?.value ?? '',
    selected: provider && key !== 'dfy_checkout' ? (Array.isArray(provider.supported_types) ? [...provider.supported_types] : []) : getDefaultSupportedTypes(key),
    credentials,
    customMethods, savedCustomTypes: customMethods.map(method => method.type),
    terms: createTerms(provider),
  }
}

type Draft = ReturnType<typeof createDraft>

function normalizeCode(value: string) { return value.trim().toLowerCase() }

function normalizeMethods(methods: EasyPayCustomMethod[]) {
  return methods.map(method => ({
    type: normalizeCode(method.type),
    upstreamType: normalizeCode(method.upstreamType),
    displayName: method.displayName.trim(),
  })).filter(method => method.type || method.upstreamType || method.displayName)
}

function methodError(methods: EasyPayCustomMethod[]) {
  const seen = new Set<string>()
  for (const { type, upstreamType } of methods) {
    if (!type || !upstreamType) return 'admin.settings.payment.validationEasyPayCustomMethodRequired'
    if (!/^[a-z0-9_-]+$/.test(type)) return 'admin.settings.payment.validationEasyPayCustomMethodTypeInvalid'
    if (!/^[a-z0-9_.-]+$/.test(upstreamType)) return 'admin.settings.payment.validationEasyPayCustomMethodUpstreamTypeInvalid'
    if (type === 'dfy_checkout' || PROVIDER_SUPPORTED_TYPES.easypay.includes(type)) return 'admin.settings.payment.validationEasyPayCustomMethodReserved'
    if (/^(alipay|wxpay)/.test(type)) return 'admin.settings.payment.validationEasyPayCustomMethodPrefixReserved'
    if (seen.has(type)) return 'admin.settings.payment.validationEasyPayCustomMethodDuplicate'
    seen.add(type)
  }
}

function squarespaceError(config: Record<string, string>) {
  if (config.orderScopeMode === 'dedicated_site_service') {
    if (config.paymentPurpose.trim() !== 'balance_topup_only' || config.expectedServiceName.trim() !== 'Pay') {
      return 'squarespaceProvider.validationDedicatedScope'
    }
  } else if (config.orderScopeMode === 'fixed_product') {
    if (!isValidSquarespaceProductId(config.productId)) return 'squarespaceProvider.validationProductId'
  } else return 'squarespaceProvider.validationScopeMode'
  if (!['receipt_otp', 'reference'].includes(config.paymentClaimMode)) return 'squarespaceProvider.validationClaimMode'
  if (!isValidSquarespacePayLink(config.payLinkUrl)) return 'squarespaceProvider.validationPayLink'
}

function serializeConfig(draft: Draft, fields: ProviderField[], methods: EasyPayCustomMethod[], origin: string) {
  const { config, cleared, callbacks } = draft.credentials
  if (draft.key === 'dfy_checkout') {
    // A blank edit keeps the existing secret. Never round-trip returned credentials or callback URLs.
    const fixed: DfyProviderConfig = { currency: 'CNY' }
    if (config.partnerSecret) fixed.partnerSecret = config.partnerSecret
    return { ...fixed }
  }
  const result: Record<string, string> = {}
  // Keep legacy settings such as WeChat mpAppId. Squarespace accepts only public form fields.
  if (draft.key !== 'squarespace') {
    const known = new Set(PROVIDER_CONFIG_FIELDS[draft.key]?.map(field => field.key))
    for (const [key, value] of Object.entries(config)) {
      if (!known.has(key) && value?.trim()) result[key] = value
    }
  }
  // Hidden fields skip both validation and submission. A blank secret means keep it.
  for (const { key, clearable, sensitive } of fields) {
    const value = config[key]
    if (clearable && (cleared[key] || (!sensitive && value != null && !value.trim()))) result[key] = ''
    else if (value?.trim()) result[key] = draft.key === 'squarespace' ? value.trim() : value
  }
  if (draft.key === 'easypay') result.customMethods = serializeEasyPayCustomMethods(methods)
  if (draft.key === 'squarespace') {
    result.currency = 'GBP'
    if (result.orderScopeMode === 'dedicated_site_service') result.productId = ''
    else {
      result.productId = result.productId.toLowerCase()
      result.paymentPurpose = ''
      result.expectedServiceName = ''
    }
  }
  for (const callback of callbacks) {
    result[callback.key] = (callback.base.trim() || origin).replace(/\/+$/, '') + callback.path
  }
  return result
}

interface EditorOptions {
  editing: ProviderInstance | null
  allPaymentTypes: TypeOption[]
  redirectLabel: string
}

export function useProviderDraft(props: EditorOptions) {
  const { t } = useI18n()
  const draft = ref(createDraft(props.editing ?? 'easypay'))
  const feeError = ref(false)
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const canRefund = computed(() => providerSupportsRefunds(draft.value.key))
  const paymentModes = computed(() => (modes[draft.value.key] ?? []).map(({ value, label }) => ({ value, label: t(label) })))
  const fields = computed<ProviderField[]>(() => {
    const { key, credentials: { config } } = draft.value
    return getVisibleProviderConfigFields(key, config).map(field => ({
      ...field,
      label: field.label || t(field.labelKey || `admin.settings.payment.field_${field.key}`),
      required: !field.optional && !(props.editing && field.sensitive),
      options: field.options?.map(option => ({ ...option, label: option.labelKey ? t(option.labelKey) : option.label })),
    }))
  })

  const choices = computed(() => getAvailableTypes(draft.value.key, props.allPaymentTypes, props.redirectLabel).map(option => {
    if (option.label !== option.value) return option
    const value = option.value
    const labelKey = value === 'gelv_alipay' ? 'gelv.alipayName' : value === 'gelv' ? 'gelv.name' : `payment.methods.${value}`
    return { value, label: t(labelKey, value) }
  }))
  const custom = computed(() => normalizeMethods(draft.value.customMethods))
  const methods = computed(() => {
    const { key, selected, savedCustomTypes } = draft.value
    const labels = new Map(choices.value.map(option => [option.value, option.label]))
    let supported = [...selected]
    if (key === 'easypay') {
      // A complete custom row is enabled automatically, even before the first save.
      const customTypes = new Set<string>()
      for (const { type, upstreamType, displayName } of custom.value) {
        if (!type || !upstreamType) continue
        customTypes.add(type)
        if (!labels.has(type)) labels.set(type, displayName || type)
      }
      supported = [...new Set([...selected.map(normalizeCode).filter(type => labels.has(type)), ...customTypes])]
    }
    const option = (value: string) => ({
      value, label: labels.get(value) ?? props.allPaymentTypes.find(type => type.value === value)?.label ?? value,
    })
    return {
      supported,
      removed: savedCustomTypes.filter(type => !supported.includes(type)),
      fees: feeMethods(key, supported).map(option),
      // Stripe has one shared set of limits but separate fees for each method.
      limits: key === 'stripe' ? [{ value: 'stripe', label: 'Stripe' }] : supported.filter(type => type !== 'easypay').map(option),
    }
  })

  function open(source: string | ProviderInstance) {
    draft.value = createDraft(source)
    feeError.value = false
  }

  function changeKey(key: string) {
    if (props.editing || key === draft.value.key) return
    const { name, enabled, refund, userRefund } = draft.value
    open(key)
    draft.value.name = name
    if (key !== 'dfy_checkout') draft.value.enabled = enabled
    if (canRefund.value) setRefund(refund, userRefund)
  }

  function setRefund(enabled: boolean, userRefund = draft.value.userRefund) {
    draft.value.refund = enabled
    draft.value.userRefund = enabled && userRefund
  }

  watch(() => [draft.value.credentials.config.orderScopeMode, draft.value.credentials.config.paymentClaimMode], () => {
    if (draft.value.key === 'squarespace') applyDefaults('squarespace', draft.value.credentials.config)
  })

  function prepareSave(): ProviderPayload | string | null {
    feeError.value = false
    const form = draft.value
    const { key, credentials: { config } } = form
    if (!form.name.trim()) return t('admin.settings.payment.validationNameRequired')
    const invalidMethod = methodError(custom.value)
    if (invalidMethod) return t(invalidMethod)
    if (key === 'dfy_checkout' && config.partnerSecret) {
      const bytes = new TextEncoder().encode(config.partnerSecret).length
      if (bytes < 32 || bytes > 512 || /\s/.test(config.partnerSecret) || config.partnerSecret.includes('\0')) {
        return t('payment.dfy.invalidSecret')
      }
    }
    if (key === 'gelv' && config.alipayFeeRateBps && !isValidAlipayFeeRateBps(config.alipayFeeRateBps)) {
      return t('gelv.alipayFeeRateInvalid')
    }
    const { supported, fees, removed } = methods.value
    const terms = serializeTerms(form.terms, fees.map(method => method.value), removed)
    if (!terms) {
      feeError.value = true
      return null
    }
    const missing = fields.value.find(field => field.required && !config[field.key]?.trim())
    if (missing) return t('admin.settings.payment.validationFieldRequired', { field: missing.label })
    if (key === 'squarespace') {
      const invalid = squarespaceError(config)
      if (invalid) return t(invalid)
    }
    const refund = canRefund.value && form.refund
    return {
      provider_key: key, name: form.name, enabled: form.enabled, supported_types: [...supported],
      payment_mode: form.paymentMode, refund_enabled: refund, allow_user_refund: refund && form.userRefund,
      config: serializeConfig(form, fields.value, custom.value, origin), ...terms,
    }
  }
  return { draft, fields, choices, methods, canRefund, paymentModes, origin, feeError, open, changeKey, setRefund, prepareSave }
}
