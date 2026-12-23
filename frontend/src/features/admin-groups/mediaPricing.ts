import type { AdminGroup, GroupPlatform } from '@/types'
import { formatAmount } from '@/utils/consoleDisplay'
import { createVideoModelPricesForm, serializeVideoModelPrices } from '@/views/admin/groupsVideoModelPricing'
import { getImagePricePlaceholder, getVideoPricePlaceholder } from '@/views/admin/groupsImagePricing'

export const imageTiers = [
  { key: 'image_price_1k', label: '1K' },
  { key: 'image_price_2k', label: '2K' },
  { key: 'image_price_4k', label: '4K' },
] as const
export const videoTiers = [
  { key: 'video_price_480p', label: '480p' },
  { key: 'video_price_720p', label: '720p' },
  { key: 'video_price_1080p', label: '1080p' },
] as const
export const grokPrices = [
  ['search_price_per_1k', 'explicitPricing.searchPricePer1k', 'search-price'],
  ['audio_realtime_price_per_min', 'voicePricing.audioRealtimePerMin', 'audio-realtime-price'],
  ['audio_tts_price_per_million_chars', 'voicePricing.audioTtsPerMillionChars', 'audio-tts-price'],
  ['audio_stt_price_per_hour', 'voicePricing.audioSttPerHour', 'audio-stt-price'],
] as const

const priceKeys = [
  ...imageTiers.map(tier => tier.key), ...videoTiers.map(tier => tier.key),
  ...grokPrices.map(([key]) => key), 'web_search_price_per_call',
] as const
type PriceKey = typeof priceKeys[number]
type Input = number | string | null

export function readMedia(group?: AdminGroup) {
  const prices = {} as Record<PriceKey, Input>
  for (const key of priceKeys) prices[key] = group?.[key] ?? null
  return {
    prices,
    allow_image_generation: group?.allow_image_generation ?? false,
    allow_batch_image_generation: group?.allow_batch_image_generation ?? false,
    image_count_billing: group?.image_count_billing ?? false,
    image_rate_independent: group?.image_rate_independent ?? false,
    image_rate_multiplier: group?.image_rate_multiplier ?? 1,
    batch_image_discount_multiplier: group?.batch_image_discount_multiplier ?? 0.5,
    batch_image_hold_multiplier: group?.batch_image_hold_multiplier ?? 0.6,
    video_rate_independent: group?.video_rate_independent ?? false,
    video_rate_multiplier: group?.video_rate_multiplier ?? 1,
    video_model_prices: createVideoModelPricesForm(group?.video_model_prices),
  }
}
export type MediaPricing = ReturnType<typeof readMedia>

function nonNegative(value: Input | undefined) {
  if (value == null || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : null
}
export function multiplier(value: Input) { return nonNegative(value) ?? 1 }

export function normalizeImageOptions(media: MediaPricing, platform: GroupPlatform) {
  if (platform !== 'gemini' || !media.allow_image_generation) media.allow_batch_image_generation = false
  if (!media.allow_batch_image_generation) {
    media.batch_image_discount_multiplier = 0.5
    media.batch_image_hold_multiplier = 0.6
  }
  if (!media.allow_image_generation || !['openai', 'composite'].includes(platform)) media.image_count_billing = false
}

export function writeMedia(media: MediaPricing, platform: GroupPlatform, editing: boolean) {
  const normalized = { ...media }
  normalizeImageOptions(normalized, platform)
  const { prices, video_model_prices, ...settings } = normalized
  const overrides = serializeVideoModelPrices(video_model_prices)
  const amounts = {} as Record<PriceKey, number | null>
  // PUT treats null as unchanged and a negative price as an explicit clear. Zero means free.
  for (const key of priceKeys) amounts[key] = nonNegative(prices[key]) ?? (editing ? -1 : null)
  return {
    ...settings, ...amounts,
    image_rate_multiplier: multiplier(media.image_rate_multiplier),
    video_rate_multiplier: multiplier(media.video_rate_multiplier),
    batch_image_discount_multiplier: multiplier(normalized.batch_image_discount_multiplier),
    batch_image_hold_multiplier: multiplier(normalized.batch_image_hold_multiplier),
    ...(editing || Object.keys(overrides).length ? { video_model_prices: overrides } : {}),
  }
}

export function previewPrice(value: Input, fallback: Input, rate: Input) {
  const price = nonNegative(value) ?? nonNegative(fallback)
  return price == null ? null : `$${formatAmount(price * multiplier(rate), 6).replace(/0+$/, '').replace(/\.$/, '')}`
}

export function previewTiers(media: MediaPricing, platform: GroupPlatform, groupRate: number, kind: 'image' | 'video') {
  const rate = media[`${kind}_rate_independent`] ? media[`${kind}_rate_multiplier`] : groupRate
  const tiers = kind === 'image'
    ? imageTiers.map(tier => ({ ...tier, placeholder: getImagePricePlaceholder(platform, tier.key) }))
    : videoTiers.map(tier => ({ ...tier, placeholder: getVideoPricePlaceholder(platform, tier.key) }))
  return tiers.map(tier => ({ ...tier, preview: previewPrice(media.prices[tier.key], tier.placeholder, rate) }))
}
