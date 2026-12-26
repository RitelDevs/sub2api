import type { PricingFormEntry } from '@/components/admin/channel/types'
import {
  apiIntervalsToForm,
  createDefaultTimePricingForm,
  formIntervalsToAPI,
  formReasoningEffortMultipliersToAPI,
  mTokToPerToken,
  perTokenToMTok,
  toNullableNumber,
  validateReasoningEffortMultipliers,
} from '@/components/admin/channel/types'
import type { ChannelModelPricing } from '@/api/admin/channels'
import {
  deepseekTools, matchesToolModel, splitDeepseekToolPrices, type DeepseekToolPrices,
} from '@/components/admin/group/deepseekToolPricing'
export const emptyGroupPricing = (): PricingFormEntry => ({
  models: [],
  billing_mode: 'token',
  input_price: null,
  output_price: null,
  cache_write_price: null,
  cache_write_1h_price: null,
  cache_write_12h_price: null,
  cache_read_price: null,
  reasoning_effort_multipliers: null,
  image_input_price: null,
  image_output_price: null,
  per_request_price: null,
  intervals: [],
  time_pricing: createDefaultTimePricingForm(),
})

export function toolPriceConflict(previous: PricingFormEntry, entry: PricingFormEntry, prices: DeepseekToolPrices) {
  if (entry.billing_mode !== 'per_request') return
  const oldModels = previous.billing_mode === entry.billing_mode ? previous.models : []
  return entry.models.find(pattern => !oldModels.includes(pattern) &&
    deepseekTools.some(tool => matchesToolModel(pattern, tool) &&
      (!pattern.trim().endsWith('*') || prices[tool.id])))
}

type GroupPricingEntry = PricingFormEntry & { platform?: string }

const groupPricingFromAPI = (
  pricing: ChannelModelPricing[] | undefined,
): GroupPricingEntry[] =>
  (pricing || []).map((entry) => ({
    platform: entry.platform,
    models: [...(entry.models || [])],
    billing_mode: entry.billing_mode || 'token',
    input_price: perTokenToMTok(entry.input_price),
    output_price: perTokenToMTok(entry.output_price),
    cache_write_price: perTokenToMTok(entry.cache_write_price),
    cache_write_1h_price: perTokenToMTok(entry.cache_write_1h_price),
    cache_write_12h_price: perTokenToMTok(entry.cache_write_12h_price),
    cache_read_price: perTokenToMTok(entry.cache_read_price),
    reasoning_effort_multipliers: entry.reasoning_effort_multipliers
      ? { ...entry.reasoning_effort_multipliers }
      : null,
    image_input_price: perTokenToMTok(entry.image_input_price),
    image_output_price: perTokenToMTok(entry.image_output_price),
    image_minimum_charge: entry.image_minimum_charge ?? null,
    per_request_price: entry.per_request_price,
    intervals: apiIntervalsToForm(entry.intervals || []),
    time_pricing: createDefaultTimePricingForm(),
  }))

const groupPricingToAPI = (
  pricing: GroupPricingEntry[],
  platform: string,
  toolPrices: DeepseekToolPrices,
): ChannelModelPricing[] => {
  const entries: ChannelModelPricing[] = pricing
    .map((entry) => ({
      ...entry,
      models: platform === 'deepseek' || platform === 'composite'
        ? [...entry.models]
        : entry.models.filter((model) => !model.trim().toLowerCase().startsWith('deepseek-tools-')),
    }))
    .filter((entry) => entry.models.length > 0)
    .map((entry) => ({
      platform: platform === 'composite' ? entry.platform || platform : platform,
      models: entry.models,
      billing_mode: entry.billing_mode,
      input_price: mTokToPerToken(entry.input_price),
      output_price: mTokToPerToken(entry.output_price),
      cache_write_price: mTokToPerToken(entry.cache_write_price),
      cache_write_1h_price: mTokToPerToken(entry.cache_write_1h_price),
      cache_write_12h_price: mTokToPerToken(entry.cache_write_12h_price),
      cache_read_price: mTokToPerToken(entry.cache_read_price),
      reasoning_effort_multipliers: formReasoningEffortMultipliersToAPI(
        entry.reasoning_effort_multipliers,
      ),
      image_input_price: mTokToPerToken(entry.image_input_price),
      image_output_price: mTokToPerToken(entry.image_output_price),
      image_minimum_charge: entry.billing_mode === 'token' ? toNullableNumber(entry.image_minimum_charge) : null,
      per_request_price: toNullableNumber(entry.per_request_price),
      intervals:
        entry.billing_mode === 'token'
          ? []
          : formIntervalsToAPI(entry.intervals || []),
      time_pricing: null,
    }))
  if (platform === 'deepseek') {
    const patterns = entries.filter(entry => entry.billing_mode === 'per_request').flatMap(entry => entry.models)
    for (const tool of deepseekTools) {
      const price = toolPrices[tool.id]
      if (price && !patterns.some(pattern => matchesToolModel(pattern, tool))) {
        entries.push(price)
      }
    }
  }
  return entries
}

export function readPricing(platform: string, pricing: ChannelModelPricing[] = []) {
  const { generic, tools } = splitDeepseekToolPrices(platform, pricing)
  return { entries: groupPricingFromAPI(generic), tools }
}

export type GroupPricing = ReturnType<typeof readPricing>

export function writePricing(platform: string, prices: GroupPricing) {
  return groupPricingToAPI(prices.entries, platform, prices.tools)
}

export function pricingError(prices: GroupPricing, t: Parameters<typeof validateReasoningEffortMultipliers>[1]) {
  for (const entry of prices.entries) {
    const error = validateReasoningEffortMultipliers(entry.reasoning_effort_multipliers, t)
    if (error) return `${entry.models.join(', ') || t('admin.channels.form.unnamed')}: ${error}`
  }
}
