import type { PriceEdit, PriceProfile, PriceProfileEdit, PriceRow, PriceTariff } from '@/api/admin/priceCatalog'
import { perMillion, rates } from './catalogPricing'

export const rateLabels = {
  write_5m: 'write5m', write_30m: 'write30m', write_1h: 'write1h', write_12h: 'write12h',
  storage_per_hour: 'storagePerHour', image_input: 'imageInput', image_cached: 'imageCached',
  image_output: 'imageOutput', audio_input: 'audioInput', audio_cached: 'audioCached', audio_output: 'audioOutput',
} as const
export const rateGroups = [
  { label: 'cacheRates', fields: ['write_5m', 'write_30m', 'write_1h', 'write_12h', 'storage_per_hour'] },
  { label: 'mediaRates', fields: ['image_input', 'image_cached', 'image_output', 'audio_input', 'audio_cached', 'audio_output'] },
] as const
export const usageLabels = {
  p: 'textInput', c: 'textOutput', cr: 'textRead', cc: 'otherWrite',
  cc5m: 'write5m', cc30m: 'write30m', cc1h: 'write1h', cc12h: 'write12h',
  img: 'imageInput', ic: 'imageCached', io: 'imageOutput',
  ai: 'audioInput', ac: 'audioCached', ao: 'audioOutput', requests: 'requests',
} as const

type UsageKey = keyof typeof usageLabels
type OptionalRate = keyof typeof rateLabels | 'per_request'
type Translate = (key: string) => string
const tokenRates = rateGroups.flatMap(group => [...group.fields])
const split = (s: string) => s.split(/[,，]/).map(item => item.trim()).filter(Boolean)

export function createPriceDraft(row: PriceRow | null) {
  const profile = row?.profile
  const tariff = row?.tariff
  const amounts: Partial<Record<OptionalRate, number | string>> = {}
  for (const key of [...tokenRates, 'per_request'] as const) amounts[key] = tariff?.[key] ?? ''
  const base = { input: 0, output: 0, read: 0, write: 0 }
  if (row) for (const key of rates) base[key] = perMillion(row, key)
  return {
    form: { model: row?.model ?? '', provider: row?.litellm_provider ?? '', ...base },
    profileEnabled: !!profile,
    profile: {
      display_name: profile?.display_name ?? '', provider: profile?.provider ?? '',
      icon: profile?.icon ?? '', description: profile?.description ?? '', status: profile?.status ?? 'active',
      tags: profile?.tags?.join(', ') ?? '', endpoints: profile?.endpoints?.join(', ') ?? '',
    },
    tariffEnabled: !!tariff,
    mode: tariff?.mode ?? 'token',
    timezone: tariff?.timezone ?? '', expression: tariff?.expression ?? '', amounts,
  }
}

type PriceDraft = ReturnType<typeof createPriceDraft>
export const fixedPrice = (draft: PriceDraft) => draft.tariffEnabled && draft.mode === 'per_request'
export const hasStorage = (draft: PriceDraft) =>
  draft.tariffEnabled && !fixedPrice(draft) && draft.amounts.storage_per_hour !== ''
export const usageKeys = (draft: PriceDraft): UsageKey[] =>
  fixedPrice(draft) ? ['requests'] : Object.keys(usageLabels) as UsageKey[]

// Ignore inactive inputs so visiting a different mode cannot turn a profile edit into a price override.
function applicableRates(draft: PriceDraft): readonly OptionalRate[] {
  if (!draft.tariffEnabled) return []
  return fixedPrice(draft) ? ['per_request'] : tokenRates
}

export function pricingState(draft: PriceDraft) {
  const mode = draft.tariffEnabled && draft.mode
  return JSON.stringify([draft.form, mode, applicableRates(draft).map(key => draft.amounts[key]),
    mode === 'expression' && [draft.timezone, draft.expression]])
}

function profileFields(draft: PriceDraft, row: PriceRow | null, p: Translate): Pick<PriceEdit, 'profile' | 'clear_profile'> {
  if (!draft.profileEnabled) return row?.profile ? { clear_profile: true } : {}
  const { profile } = draft
  const icon = profile.icon.trim()
  if (icon && !/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(icon)) throw new Error(p('invalidIcon'))
  const display: PriceProfile = { status: profile.status }
  if (profile.display_name.trim()) display.display_name = profile.display_name.trim()
  if (profile.provider.trim()) display.provider = profile.provider.trim()
  if (profile.description.trim()) display.description = profile.description.trim()
  if (icon) display.icon = icon
  if (profile.tags.trim()) display.tags = split(profile.tags)
  if (profile.endpoints.trim()) display.endpoints = split(profile.endpoints)
  return { profile: display }
}

export function profileEdit(draft: PriceDraft, row: PriceRow, p: Translate): PriceProfileEdit {
  return { model: row.model, profile_only: true, ...profileFields(draft, row, p) }
}

const validPrice = (value: number) => Number.isFinite(value) && value >= 0 && value <= 1e9

export function buildEdit(draft: PriceDraft, row: PriceRow | null, p: Translate): PriceEdit {
  const { form, mode, expression, timezone } = draft
  if (!form.model.trim() || /\s/.test(form.model.trim())) throw new Error(p('invalidModel'))
  const edit: PriceEdit = { ...form, ...profileFields(draft, row, p) }
  if (rates.some(key => !validPrice(form[key]))) throw new Error(p('invalidNumber'))
  if (!draft.tariffEnabled) {
    if (row?.tariff) edit.clear_tariff = true
    return edit
  }
  const tariff: PriceTariff = { mode }
  for (const key of applicableRates(draft)) {
    const raw = String(draft.amounts[key] ?? '').trim()
    if (!raw) continue
    const value = Number(raw)
    if (!validPrice(value)) throw new Error(p('invalidNumber'))
    tariff[key] = value
  }
  if (mode === 'per_request' && !tariff.per_request) throw new Error(p('invalidFixed'))
  if (mode === 'expression') {
    if (!expression.trim() || !timezone.trim()) throw new Error(p('invalidExpression'))
    try {
      new Intl.DateTimeFormat('en', { timeZone: timezone.trim() })
    } catch {
      throw new Error(p('invalidExpression'))
    }
    tariff.expression = expression.trim()
    tariff.timezone = timezone.trim()
  }
  edit.tariff = tariff
  return edit
}

export interface QuoteInput {
  quantities: Partial<Record<UsageKey, string | number>>
  storageHours: string | number
  at: string
}

export function buildQuote(draft: PriceDraft, row: PriceRow | null, input: QuoteInput, p: Translate) {
  const payload = buildEdit(draft, row, p)
  const usage: Record<string, number> = {}
  for (const key of usageKeys(draft)) {
    const raw = String(input.quantities[key] ?? '').trim()
    const min = key === 'requests' ? 1 : 0
    const value = raw ? Number(raw) : min
    if (!Number.isSafeInteger(value) || value < min || value > 1e12) throw new Error(p('invalidUsage'))
    usage[key] = value
  }
  const hours = hasStorage(draft) ? Number(input.storageHours) : 0
  if (!Number.isFinite(hours) || hours < 0 || hours > 1e12) throw new Error(p('invalidStorage'))
  let at: string | undefined
  if (payload.tariff?.mode === 'expression' && input.at) {
    const date = new Date(input.at)
    if (!Number.isFinite(date.getTime())) throw new Error(p('invalidDate'))
    at = date.toISOString()
  }
  return { ...payload, usage, ...(at ? { at } : {}), ...(hours ? { storage_token_hours: hours } : {}) }
}
