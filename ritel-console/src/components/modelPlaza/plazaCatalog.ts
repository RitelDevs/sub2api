import type { ModelPlazaGroup, PlazaModel, PlazaTimePricingPeriod } from '@/api/modelPlaza'
import type { UserPricingInterval } from '@/api/channels'
import type { BillingMode } from '@/constants/channel'
import { formatPlazaPrice, type PlazaPriceDisplay } from '@/utils/plazaCurrency'
import { resolveIntervalPrices } from '@/utils/pricing'
import { platformLabel } from '@/utils/platformColors'

// Receipts identify a public model. Channel links also identify its platform.
export interface PlazaTarget {
  name: string
  platform?: string
}

export interface PlazaOffer {
  group: ModelPlazaGroup
  model: PlazaModel
}

export interface CatalogEntry {
  key: string
  name: string
  platform: string
  offers: PlazaOffer[]
}

export function isVisibleModel(model: PlazaModel) {
  return model.profile?.status !== 'hidden'
}

export function matchesModel(model: PlazaModel, query: string) {
  const { profile } = model
  const matches = (value?: string) => value?.toLowerCase().includes(query) ?? false
  return matches(model.name) || matches(profile?.display_name) || matches(model.provider) ||
    matches(profile?.provider) || profile?.tags?.some(matches) || !!profile?.endpoints?.some(matches)
}

export function modelProvider(model: PlazaModel) {
  return model.provider || model.profile?.provider || platformLabel(model.platform)
}

// The group can be composite. Preserve the model's own platform and exact API ID.
export function buildCatalog(groups: ModelPlazaGroup[]): CatalogEntry[] {
  const entries = new Map<string, CatalogEntry>()
  for (const group of groups) {
    for (const model of group.models) {
      if (!isVisibleModel(model)) continue
      const { name, platform } = model
      const key = JSON.stringify([platform, name])
      let entry = entries.get(key)
      if (!entry) {
        entry = { key, name, platform, offers: [] }
        entries.set(key, entry)
      }
      entry.offers.push({ group, model })
    }
  }
  return [...entries.values()]
}

export const billingLabels = {
  token: 'modelPlaza.catalog.token',
  image: 'modelPlaza.table.perImage',
  video: 'modelPlaza.table.perSecond',
  per_request: 'modelPlaza.table.perRequest',
  expression: 'modelPlaza.catalog.rulePricing',
  unknown: 'modelPlaza.detail.noPricing'
}

export const tokenPriceColumns = [
  { label: 'modelPlaza.table.input', field: 'input_price' },
  { label: 'modelPlaza.table.output', field: 'output_price' },
  { label: 'modelPlaza.catalog.cacheRead', field: 'cache_read_price' },
  { label: 'modelPlaza.catalog.cacheWrite', field: 'cache_write_price' }
] as const

// 显式费率即使为空也不推断时长。普通写入和每种时长可以同时计价。
export function explicitCacheWrites(price: number | null | undefined, rates: NonNullable<PlazaModel['token_rates']>) {
  return [
    { duration: '', price },
    { duration: '5m', price: rates.write_5m },
    { duration: '30m', price: rates.write_30m },
    { duration: '1h', price: rates.write_1h },
    { duration: '12h', price: rates.write_12h }
  ].filter(write => write.price != null)
}

// 旧响应只显示平台对应的两种时长，避免把 OpenAI 阶梯继承的 1h 当作独立报价。
export function catalogCacheWrites(
  platform: string, pricing: PlazaModel['pricing'] | UserPricingInterval, rates?: PlazaModel['token_rates']
) {
  const openAI = platform === 'openai'
  const writes = rates ? explicitCacheWrites(pricing?.cache_write_price, rates) : [
    { duration: openAI ? '30m' : '5m', price: pricing?.cache_write_price },
    { duration: openAI ? '12h' : '1h', price: openAI ? pricing?.cache_write_12h_price : pricing?.cache_write_1h_price }
  ].filter(write => write.price != null)
  return writes.length ? writes : [{ duration: '', price: null }]
}

// 附加费率在详情中列出。仅有媒体或存储报价的模型也有定价。
export function extraTokenRates({ pricing, token_rates: rates, tariff_mode }: PlazaModel) {
  if (tariff_mode === 'expression' || pricing?.billing_mode !== 'token') return []
  return ([
    ['modelPlaza.catalog.imageTokenInput', pricing.image_input_price],
    ['modelPlaza.catalog.imageTokenCached', rates?.image_cached],
    ['modelPlaza.catalog.imageTokenOutput', pricing.image_output_price],
    ['modelPlaza.catalog.audioTokenInput', rates?.audio_input],
    ['modelPlaza.catalog.audioTokenCached', rates?.audio_cached],
    ['modelPlaza.catalog.audioTokenOutput', rates?.audio_output],
    ['modelPlaza.catalog.storageTokenHour', rates?.storage_per_hour]
  ] as const).flatMap(([label, value]) => value != null && Number.isFinite(value) ? [{ label, value }] : [])
}

export function offerMode({ model }: PlazaOffer): BillingMode | 'expression' | 'unknown' {
  if (model.tariff_mode === 'expression') return 'expression'
  const mode = model.pricing?.billing_mode
  return mode === 'token' || mode === 'image' || mode === 'video' || mode === 'per_request' ? mode : 'unknown'
}

export function priceSchedule(model: PlazaModel) {
  if (model.pricing?.billing_mode === 'token' || model.tariff_mode === 'per_request' || model.tariff_mode === 'expression') {
    return model.time_pricing
  }
}

export function effectiveRate(group: ModelPlazaGroup) {
  return group.user_rate_multiplier ?? group.rate_multiplier
}

export function offerRate({ group, model }: PlazaOffer): number {
  if (model.pricing?.billing_mode === 'image' && group.image_rate_independent) {
    return group.image_rate_multiplier ?? 1
  }
  if (model.pricing?.billing_mode === 'video' && group.video_rate_independent) {
    return Math.max(0, group.video_rate_multiplier ?? 1)
  }
  return effectiveRate(group)
}

/**
 * 档位标签:优先后端/管理员给出的 tier_label,否则按区间生成统一形态——
 * 有上限为「≤上限」,末档为「>下限」;档位升序排列,相邻的 ≤100K / ≤200K 即表示 (100K,200K]。
 */
export function tierLabel(iv: UserPricingInterval): string {
  if (iv.tier_label) return iv.tier_label
  const { min_tokens: min, max_tokens: max } = iv
  return max == null ? `>${formatTokenCount(min)}` : `≤${formatTokenCount(max)}`
}

function formatTokenCount(n: number): string {
  if (n >= 1_000_000) return `${trimZero(n / 1_000_000)}M`
  if (n >= 1_000) return `${trimZero(n / 1_000)}K`
  return String(n)
}

function trimZero(n: number): string {
  return String(Math.round(n * 100) / 100)
}

/** token 模式的阶梯定价(内联进输入/输出/缓存列)。 */
export function tokenIntervals(m: PlazaModel): UserPricingInterval[] {
  return [...(m.pricing?.intervals ?? [])].sort((a, b) => a.min_tokens - b.min_tokens).map(iv => resolveIntervalPrices(iv, m.pricing!))
}

export function plazaClock(time: string): string {
  return time.replace(/^(\d{2}:\d{2}):00$/, '$1')
}

export interface CatalogPrice {
  label: string
  lines: { value: string; qualifier?: string }[]
  suffix?: string
}

export function mediaTokenPrices(model: PlazaModel, rate: number, scale: number, display?: PlazaPriceDisplay): CatalogPrice[] {
  return extraTokenRates(model).map(({ label, value }) => ({
    label, lines: [{ value: formatPlazaPrice(value * rate, scale, 'credit', display) }]
  }))
}

// Keep the two comparable token columns together. Only fall back to media or cache
// when neither input nor output is priced. A quoted zero is still a price.
export function previewPrices(model: PlazaModel, prices: CatalogPrice[], rate: number, scale: number, display?: PlazaPriceDisplay) {
  const primary = prices.slice(0, 2)
  const cache = prices.slice(2)
  if (model.pricing?.billing_mode !== 'token' || primary.some(p => p.lines.length)) {
    return { primary, additional: cache.some(p => p.lines.length) ? cache : [] }
  }
  const media = mediaTokenPrices(model, rate, scale, display)
  const pricedCache = cache.filter(p => p.lines.length)
  return media.length ? { primary: media, additional: pricedCache } : { primary: pricedCache, additional: [] }
}

// Choose one coherent quote for the preview, sorting and setup. Preserve server order
// within each class. Never combine the input of one group with the output of another.
export function previewOffer(entry: CatalogEntry) {
  return entry.offers.find(offer => summarizeOffer(offer, 1).length)
    ?? entry.offers.find(offer => offerMode(offer) === 'expression' || extraTokenRates(offer.model).length)
    ?? entry.offers[0]
}

// Only a common positive currency conversion follows this calculation. Compare
// unrounded rates, within the filtered offers, before formatting any amount.
export function byTokenPrice(entries: CatalogEntry[], field: 'input_price' | 'output_price') {
  return entries.map(entry => {
    let best: PlazaOffer | undefined
    let price = Infinity
    for (const offer of entry.offers) {
      if (offerMode(offer) !== 'token') continue
      const base = (tokenIntervals(offer.model)[0] ?? offer.model.pricing)?.[field]
      if (base == null) continue
      const value = base * offerRate(offer)
      if (Number.isFinite(value) && value < price) {
        best = offer
        price = value
      }
    }
    const result = best && best !== entry.offers[0]
      ? { ...entry, offers: [best, ...entry.offers.filter(offer => offer !== best)] } : entry
    return { entry: result, price }
  }).sort((a, b) => a.price - b.price).map(item => item.entry)
}

// Keep one group and one context tier throughout a quote. A duration is a
// pricing condition, not a range between unrelated cache write prices.
export function summarizeOffer(
  offer: PlazaOffer, scale: number, display?: PlazaPriceDisplay, tierIndex = 0, period?: PlazaTimePricingPeriod
): CatalogPrice[] {
  if (offerMode(offer) === 'unknown') return []
  return summarizePricing(offer.model, offerRate(offer) * (period?.multiplier ?? 1), scale, display, tierIndex)
}

// The default card uses the same units and formatting, with a rate of one.
export function summarizePricing(
  model: PlazaModel, rate: number, scale: number, display?: PlazaPriceDisplay, tierIndex = 0
): CatalogPrice[] {
  const { pricing } = model
  if (!pricing || model.tariff_mode === 'expression') return []
  const unit = pricing.billing_mode === 'token' ? scale : 1
  const line = (price: number | null | undefined, qualifier?: string) =>
    price == null || !Number.isFinite(price) ? [] : [{
      value: formatPlazaPrice(price * rate, unit, 'credit', display), qualifier
    }]

  if (pricing.billing_mode !== 'token') {
    const tiers = (pricing.intervals ?? []).flatMap(iv => line(iv.per_request_price, tierLabel(iv)))
    const lines = tiers.length ? tiers : line(pricing.per_request_price)
    const label = pricing.billing_mode === 'video' ? 'perUnitSecond'
      : pricing.billing_mode === 'image' ? 'perUnitImage' : 'perUnitRequest'
    return lines.length ? [{ label: 'modelPlaza.catalog.standard', lines, suffix: 'modelPlaza.table.' + label }] : []
  }

  const tiers = tokenIntervals(model)
  const row = tiers[tierIndex] ?? tiers[0] ?? pricing
  const prices = tokenPriceColumns.map(({ label, field }) => ({
    label,
    lines: field === 'cache_write_price'
      ? catalogCacheWrites(model.platform, row, model.token_rates).flatMap(write => line(write.price, write.duration))
      : line(row[field])
  }))
  return prices.some(price => price.lines.length) ? prices : []
}

/** 工具栏里的一个筛选维度。count 是命中的模型数，disabled 表示和其他条件凑不出结果。 */
export interface PlazaFilterSection {
  id: string
  label: string
  options: { id: string; label: string; count?: number; rate?: number; disabled?: boolean }[]
}

// 分组选择按生效倍率排序，图片和视频的独立倍率只用于具体报价。
export function catalogGroups(entries: CatalogEntry[], excluded: ModelPlazaGroup[] = []) {
  const groups = new Map<number, ModelPlazaGroup>()
  for (const entry of entries) {
    for (const { group } of entry.offers) groups.set(group.id, group)
  }
  // Keep a selected group identifiable when “Available only” excludes its quotes.
  return [...groups.values(), ...excluded.filter(group => group.models.length)]
    .map(group => ({ id: String(group.id), label: group.name, rate: effectiveRate(group), disabled: !groups.has(group.id) }))
    .sort((a, b) => a.rate - b.rate || a.label.localeCompare(b.label))
}

// Counts describe distinct models, not the number of quotes.
export function catalogOptions(entries: CatalogEntry[], get: (offer: PlazaOffer) => [string, string], excluded: ModelPlazaGroup[] = []) {
  const options = new Map<string, { id: string; label: string; count: number }>()
  for (const entry of entries) {
    for (const [id, label] of new Map(entry.offers.map(get))) {
      const option = options.get(id) ?? { id, label, count: 0 }
      option.count++
      options.set(id, option)
    }
  }
  for (const group of excluded) {
    for (const model of group.models) {
      const [id, label] = get({ group, model })
      if (!options.has(id)) options.set(id, { id, label, count: 0 })
    }
  }
  return [...options.values()].map(option => ({ ...option, disabled: !option.count })).sort((a, b) => b.count - a.count)
}
