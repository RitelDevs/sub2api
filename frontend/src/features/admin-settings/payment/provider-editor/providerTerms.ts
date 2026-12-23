import { isBuiltInAlipayMethod, isBuiltInWxpayMethod, supportsProviderFees } from '@/components/payment/providerConfig'
import type { ProviderInstance } from '@/types/payment'

export const limitFields = [
  { key: 'singleMin', label: 'admin.settings.payment.limitSingleMin' },
  { key: 'singleMax', label: 'admin.settings.payment.limitSingleMax' },
  { key: 'dailyLimit', label: 'admin.settings.payment.limitDaily' },
] as const

type Limits = Record<string, Record<string, number>>
type FeeInput = string | number
export interface ProviderTerms {
  limits: Limits
  expanded: boolean
  feeMode: 'inherit' | 'custom'
  feeRate: FeeInput
  methodRates: Record<string, FeeInput>
  savedRates: Record<string, number>
}

function readLimits(raw?: string): Limits {
  const limits: Limits = Object.create(null)
  if (!raw) return limits
  try {
    for (const [type, fields] of Object.entries(JSON.parse(raw))) {
      if (!fields || typeof fields !== 'object' || Array.isArray(fields)) continue
      const values = Object.entries(fields).filter(([, value]) => typeof value === 'number' && Number.isFinite(value) && value > 0)
      if (values.length) limits[type] = Object.fromEntries(values)
    }
  } catch { /* Ignore malformed legacy limits. */ }
  return limits
}

export function createTerms(provider?: ProviderInstance): ProviderTerms {
  const limits = readLimits(provider?.limits)
  const savedRates = { ...provider?.method_fee_rates }
  return {
    limits, expanded: Object.keys(limits).length > 0,
    feeMode: provider?.fee_rate == null ? 'inherit' : 'custom',
    feeRate: provider?.fee_rate ?? 0,
    methodRates: Object.assign(Object.create(null), savedRates),
    savedRates,
  }
}

export function updateLimit(limits: Limits, type: string, field: string, input: string) {
  const value = Number(input)
  if (Number.isFinite(value) && value > 0) {
    const row = limits[type] ??= {}
    row[field] = value
  } else if (input === '' && limits[type]) {
    delete limits[type][field]
    if (!Object.keys(limits[type]).length) delete limits[type]
  }
}

export function feeMethods(key: string, supported: string[]) {
  if (!supportsProviderFees(key)) return []
  if (key === 'airwallex' || (!supported.length && ['wxpay', 'alipay'].includes(key))) return [key]
  const methods = new Set<string>()
  for (const type of supported) {
    if (type === 'easypay') continue
    if (isBuiltInAlipayMethod(type)) methods.add('alipay')
    else if (isBuiltInWxpayMethod(type)) methods.add('wxpay')
    else methods.add(type)
  }
  return [...methods]
}

export function parseFeeRate(input: FeeInput) {
  if (!/^\d+(?:\.\d{0,2})?$/.test(String(input).trim())) return null
  const rate = Number(input)
  return rate <= 100 ? rate : null
}

export function serializeTerms(terms: ProviderTerms, activeMethods: string[], removedMethods: string[]) {
  const feeRate = terms.feeMode === 'inherit' ? null : parseFeeRate(terms.feeRate)
  if (terms.feeMode === 'custom' && feeRate == null) return null

  // PATCH replaces the whole map. Disabled methods keep their last saved rate,
  // while deleting a custom mapping removes its override permanently.
  const rates = new Map(Object.entries(terms.savedRates))
  for (const type of removedMethods) rates.delete(type)
  for (const type of activeMethods) {
    const input = terms.methodRates[type]
    if (input == null) {
      rates.delete(type)
      continue
    }
    const rate = parseFeeRate(input)
    if (rate == null) return null
    rates.set(type, rate)
  }
  return {
    fee_rate: feeRate,
    method_fee_rates: Object.fromEntries(rates),
    limits: Object.keys(terms.limits).length ? JSON.stringify(terms.limits) : '',
  }
}
