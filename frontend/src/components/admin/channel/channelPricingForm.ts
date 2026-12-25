import type { ChannelModelPricing, ChannelSaleDiscount } from '@/api/admin/channels'
import {
  apiIntervalsToForm, apiTimePricingToForm, formIntervalsToAPI, formReasoningEffortMultipliersToAPI,
  formTimePricingToAPI, mTokToPerToken, perTokenToMTok, toNullableNumber, type PricingFormEntry,
} from './types'

export const salePriceLabels = {
  input_price: 'inputPrice',
  output_price: 'outputPrice',
  cache_write_price: 'cacheWrite30mPrice',
  cache_write_12h_price: 'cacheWrite12hPrice',
  cache_read_price: 'cacheReadPrice',
} as const

type TextPrices = Omit<ChannelSaleDiscount, 'multiplier'>
const textFields = Object.keys(salePriceLabels) as (keyof TextPrices)[]

// Six decimals in the editor (per million) correspond to twelve per token.
// Reject any fractional storage unit instead of rounding a customer's price.
function positiveUnits(value: number | string | null | undefined, scale: number) {
  const n = Number(value)
  const units = Math.round(n * scale)
  return units > 0 && Number.isSafeInteger(units) && units / scale === n ? units : null
}

export function hasOtherSalePrices(entry: PricingFormEntry): boolean {
  return [entry.cache_write_1h_price, entry.image_input_price, entry.image_output_price,
    entry.per_request_price, entry.image_minimum_charge].some(v => v != null && v !== '')
}

export function salePricePerMillion(perToken: number): number {
  return Math.round(perToken * 1e12) / 1e6
}

export function saleDiscountPreview(entry: PricingFormEntry, platform: string) {
  if (entry.sale_multiplier == null) return { error: null, prices: null }
  if (platform !== 'openai' || entry.billing_mode !== 'token' || entry.models.some(model => model.includes('*')) ||
      entry.intervals.length || hasOtherSalePrices(entry)) {
    return { error: 'admin.channels.form.saleScopeError', prices: null }
  }
  const basisPoints = positiveUnits(entry.sale_multiplier, 10_000)
  if (basisPoints == null || basisPoints >= 10_000) {
    return { error: 'admin.channels.form.saleMultiplierError', prices: null }
  }
  const original = {} as TextPrices
  const effective = {} as TextPrices
  for (const key of textFields) {
    const units = positiveUnits(entry[key], 1_000_000)
    if (units == null) return { error: 'admin.channels.form.salePricesError', prices: null }
    const scaled = BigInt(units) * BigInt(basisPoints)
    if (scaled % 10_000n !== 0n) return { error: 'admin.channels.form.salePrecisionError', prices: null }
    original[key] = units / 1e12
    effective[key] = Number(scaled / 10_000n) / 1e12
  }
  return {
    error: null,
    prices: { ...effective, sale_discount: { multiplier: basisPoints / 10_000, ...original } },
  }
}

// Single editor, bulk editor and file transfer share one projection. Never take
// the already discounted prices as the starting point when reopening a sale.
export function channelPriceToForm(row: ChannelModelPricing): PricingFormEntry {
  const price = (key: keyof TextPrices) => row.sale_discount
    ? salePricePerMillion(row.sale_discount[key])
    : perTokenToMTok(row[key])
  return {
    models: [...(row.models || [])],
    billing_mode: row.billing_mode,
    ...(row.sale_discount ? { sale_multiplier: row.sale_discount.multiplier } : {}),
    input_price: price('input_price'),
    output_price: price('output_price'),
    cache_write_price: price('cache_write_price'),
    cache_write_1h_price: perTokenToMTok(row.cache_write_1h_price),
    cache_write_12h_price: price('cache_write_12h_price'),
    cache_read_price: price('cache_read_price'),
    fast_multiplier: row.fast_multiplier ?? null,
    flex_multiplier: row.flex_multiplier ?? null,
    ...(row.ultrafast_multiplier !== undefined ? { ultrafast_multiplier: row.ultrafast_multiplier } : {}),
    reasoning_effort_multipliers: row.reasoning_effort_multipliers ? { ...row.reasoning_effort_multipliers } : null,
    image_input_price: perTokenToMTok(row.image_input_price),
    image_output_price: perTokenToMTok(row.image_output_price),
    per_request_price: row.per_request_price,
    intervals: apiIntervalsToForm(row.intervals || []),
    time_pricing: apiTimePricingToForm(row.time_pricing),
  }
}

export function channelPriceToAPI(entry: PricingFormEntry, platform: string): ChannelModelPricing {
  const sale = saleDiscountPreview(entry, platform)
  if (sale.error) throw new Error(sale.error)
  return {
    platform,
    models: [...entry.models],
    billing_mode: entry.billing_mode,
    ...(sale.prices ?? {
      sale_discount: null,
      input_price: mTokToPerToken(entry.input_price),
      output_price: mTokToPerToken(entry.output_price),
      cache_write_price: mTokToPerToken(entry.cache_write_price),
      cache_write_12h_price: mTokToPerToken(entry.cache_write_12h_price),
      cache_read_price: mTokToPerToken(entry.cache_read_price),
    }),
    cache_write_1h_price: mTokToPerToken(entry.cache_write_1h_price),
    image_input_price: mTokToPerToken(entry.image_input_price),
    image_output_price: mTokToPerToken(entry.image_output_price),
    per_request_price: toNullableNumber(entry.per_request_price),
    fast_multiplier: toNullableNumber(entry.fast_multiplier),
    flex_multiplier: toNullableNumber(entry.flex_multiplier),
    ultrafast_multiplier: toNullableNumber(entry.ultrafast_multiplier),
    reasoning_effort_multipliers: formReasoningEffortMultipliersToAPI(entry.reasoning_effort_multipliers),
    intervals: formIntervalsToAPI(entry.intervals || []),
    time_pricing: formTimePricingToAPI(entry.time_pricing),
  }
}
