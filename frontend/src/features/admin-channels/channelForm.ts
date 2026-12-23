import type { AccountStatsPricingRule, Channel, ChannelModelPricing, CreateChannelRequest } from '@/api/admin/channels'
import {
  apiIntervalsToForm, apiTimePricingToForm, formIntervalsToAPI, formReasoningEffortMultipliersToAPI,
  formTimePricingToAPI, mTokToPerToken, perTokenToMTok, toNullableNumber, type PricingFormEntry,
} from '@/components/admin/channel/types'
import { listPlatformIds } from '@/constants/platformCatalog'
import type { AdminGroup, GroupPlatform } from '@/types'
import { videoReadMode } from '@/utils/codexVideoRead'
import type { PricingBundle } from '@/views/admin/channelPricingBundle'

export const channelStatuses = { active: 'admin.channels.statusActive', disabled: 'admin.channels.statusDisabled' }
export const billingSources = {
  channel_mapped: 'admin.channels.form.billingModelSourceChannelMapped',
  requested: 'admin.channels.form.billingModelSourceRequested',
  upstream: 'admin.channels.form.billingModelSourceUpstream',
  response_model: 'admin.channels.form.billingModelSourceResponse',
}

// The gateway only accepts web search overrides for these platforms.
export const webSearchPlatforms = new Set(['anthropic', 'openai', 'command_code', 'opencode_go', 'minimax', 'zhipu'])

export function pricingEntry(row?: ChannelModelPricing): PricingFormEntry {
  return {
    models: [...(row?.models ?? [])],
    billing_mode: row?.billing_mode ?? 'token',
    input_price: perTokenToMTok(row?.input_price),
    output_price: perTokenToMTok(row?.output_price),
    cache_write_price: perTokenToMTok(row?.cache_write_price),
    cache_write_1h_price: perTokenToMTok(row?.cache_write_1h_price),
    cache_write_12h_price: perTokenToMTok(row?.cache_write_12h_price),
    cache_read_price: perTokenToMTok(row?.cache_read_price),
    image_input_price: perTokenToMTok(row?.image_input_price),
    image_output_price: perTokenToMTok(row?.image_output_price),
    per_request_price: row?.per_request_price ?? null,
    fast_multiplier: row?.fast_multiplier ?? null,
    flex_multiplier: row?.flex_multiplier ?? null,
    ultrafast_multiplier: row?.ultrafast_multiplier ?? null,
    reasoning_effort_multipliers: row?.reasoning_effort_multipliers ? { ...row.reasoning_effort_multipliers } : null,
    intervals: apiIntervalsToForm(row?.intervals ?? []),
    time_pricing: apiTimePricingToForm(row?.time_pricing),
  }
}

function serializePricing(platform: string, entries: PricingFormEntry[], scope: 'channel' | 'stats'): ChannelModelPricing[] {
  return entries.filter(entry => entry.models.length).map(entry => ({
    platform,
    models: [...entry.models],
    billing_mode: entry.billing_mode,
    input_price: mTokToPerToken(entry.input_price),
    output_price: mTokToPerToken(entry.output_price),
    cache_write_price: mTokToPerToken(entry.cache_write_price),
    cache_write_1h_price: mTokToPerToken(entry.cache_write_1h_price),
    cache_write_12h_price: mTokToPerToken(entry.cache_write_12h_price),
    cache_read_price: mTokToPerToken(entry.cache_read_price),
    image_input_price: mTokToPerToken(entry.image_input_price),
    image_output_price: mTokToPerToken(entry.image_output_price),
    per_request_price: toNullableNumber(entry.per_request_price),
    reasoning_effort_multipliers: formReasoningEffortMultipliersToAPI(entry.reasoning_effort_multipliers),
    intervals: formIntervalsToAPI(entry.intervals),
    ...(scope === 'channel' ? {
      fast_multiplier: toNullableNumber(entry.fast_multiplier),
      flex_multiplier: toNullableNumber(entry.flex_multiplier),
      ultrafast_multiplier: toNullableNumber(entry.ultrafast_multiplier),
      time_pricing: formTimePricingToAPI(entry.time_pricing),
    } : { time_pricing: null }),
  }))
}

export function statsRule(rule?: AccountStatsPricingRule) {
  return {
    key: Symbol(), name: rule?.name ?? '',
    group_ids: [...(rule?.group_ids ?? [])],
    account_ids: [...(rule?.account_ids ?? [])],
    pricing: (rule?.pricing ?? []).map(pricingEntry),
  }
}

export function platformSection(platform: GroupPlatform, features: Record<string, unknown> = {}) {
  function override(key: string) {
    const value = features[key]
    return value && typeof value === 'object' ? (value as Record<string, unknown>)[platform] : undefined
  }
  const video = features.codex_video_read_bridge
  return {
    platform, enabled: true,
    group_ids: [] as number[],
    mappings: [] as { source: string; target: string }[],
    pricing: [] as PricingFormEntry[],
    rules: [] as ReturnType<typeof statsRule>[],
    web_search_emulation: override('web_search_emulation') === true,
    codex_image_generation_bridge: override('codex_image_generation_bridge') === true,
    codex_video_read_bridge: videoReadMode(typeof video === 'object' ? override('codex_video_read_bridge') : video),
    bedrock_cc_compat: features.bedrock_cc_compat === true,
  }
}
export type PlatformSection = ReturnType<typeof platformSection>

function editPlatforms(channel: Channel, groups: AdminGroup[]) {
  const groupPlatform = new Map(groups.map(group => [group.id, group.platform]))
  const sections = new Map<string, PlatformSection>()
  for (const platform of listPlatformIds()) {
    const ids = (channel.group_ids ?? []).filter(id => [platform, 'composite'].includes(groupPlatform.get(id) ?? ''))
    const pricing = (channel.model_pricing ?? []).filter(row => (row.platform || 'anthropic') === platform)
    const mapping = channel.model_mapping?.[platform]
    if (!ids.length && !pricing.length && !mapping) continue
    const section = platformSection(platform, channel.features_config)
    section.group_ids = ids
    section.pricing = pricing.map(pricingEntry)
    section.mappings = Object.entries(mapping ?? {}).map(([source, target]) => ({ source, target }))
    sections.set(platform, section)
  }
  // A composite group belongs to all providers. A flat stats rule belongs to just one.
  for (const rule of channel.account_stats_pricing_rules ?? []) {
    const concrete = (rule.group_ids ?? []).map(id => groupPlatform.get(id)).find(id => id && id !== 'composite')
    const platform = concrete ?? rule.pricing?.[0]?.platform
    if (platform) sections.get(platform)?.rules.push(statsRule(rule))
  }
  return [...sections.values()]
}

export function channelForm(groups: AdminGroup[], channel?: Channel, draft?: PricingBundle) {
  return {
    name: channel?.name ?? draft?.name ?? '',
    description: channel?.description ?? '',
    status: channel?.status ?? 'active',
    restrict_models: channel?.restrict_models ?? false,
    expose_response_model: channel?.features_config?.expose_response_model === true,
    billing_model_source: channel?.billing_model_source || 'channel_mapped',
    apply_pricing_to_account_stats: channel?.apply_pricing_to_account_stats ?? false,
    platforms: channel ? editPlatforms(channel, groups) : (draft?.platforms ?? []).map(({ platform, entries }) => ({
      ...platformSection(platform), pricing: entries,
    })),
  }
}
export type ChannelForm = ReturnType<typeof channelForm>

function featuresFor(form: ChannelForm, enabled: PlatformSection[], previous?: Channel['features_config']) {
  const features = { ...previous }
  // Explicit false clears an old override when a platform is disabled.
  const search = form.platforms.filter(section => webSearchPlatforms.has(section.platform))
  if (search.length) features.web_search_emulation = Object.fromEntries(search.map(s => [s.platform, s.enabled && s.web_search_emulation]))
  else delete features.web_search_emulation

  const openai = enabled.find(s => s.platform === 'openai')
  if (openai) features.codex_image_generation_bridge = { openai: openai.codex_image_generation_bridge }
  else delete features.codex_image_generation_bridge
  if (openai && openai.codex_video_read_bridge !== 'inherit') {
    features.codex_video_read_bridge = { openai: openai.codex_video_read_bridge === 'enabled' }
  } else delete features.codex_video_read_bridge
  features.bedrock_cc_compat = enabled.some(s => s.platform === 'anthropic' && s.bedrock_cc_compat)
  features.expose_response_model = form.expose_response_model
  return features
}

export function channelRequest(form: ChannelForm, channel?: Channel): CreateChannelRequest & { status?: Channel['status'] } {
  const enabled = form.platforms.filter(section => section.enabled)
  return {
    name: form.name.trim(),
    description: form.description.trim() || undefined,
    ...(channel && { status: form.status }),
    billing_model_source: form.billing_model_source,
    restrict_models: form.restrict_models,
    apply_pricing_to_account_stats: form.apply_pricing_to_account_stats,
    features_config: featuresFor(form, enabled, channel?.features_config),
    group_ids: [...new Set(enabled.flatMap(s => s.group_ids))],
    model_mapping: Object.fromEntries(enabled.filter(s => s.mappings.length).map(s => [
      s.platform, Object.fromEntries(s.mappings.map(row => [row.source.trim(), row.target])),
    ])),
    model_pricing: enabled.flatMap(s => serializePricing(s.platform, s.pricing, 'channel')),
    account_stats_pricing_rules: enabled.flatMap(s => s.rules.map(rule => ({
      name: rule.name, group_ids: [...rule.group_ids], account_ids: [...rule.account_ids],
      pricing: serializePricing(s.platform, rule.pricing, 'stats'),
    }))),
  }
}
