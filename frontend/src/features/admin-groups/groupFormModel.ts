import type { AdminGroup, CodexModelsManifestConfig, CreateGroupRequest, GroupPlatform, UpdateGroupRequest } from '@/types'
import { buildModelAllowlistConfig, hydrateModelAllowlistState } from '@/views/admin/groupModelAllowlist'
import { defaultAllowImageGenerationForPlatform } from '@/views/admin/groupsImagePricing'
import { normalizeSupportedModelScopesForPlatform } from '@/views/admin/groupsSupportedModelScopes'
import { normalizeGroupOpenAIFast } from '@/views/admin/groupsOpenAIFast'
import {
  messagesDispatchConfigToFormState, messagesDispatchFormStateToConfig,
  resetMessagesDispatchFormState, supportsMessagesDispatchPlatform,
} from '@/views/admin/groupsMessagesDispatch'
import {
  normalizeReasoningEffortForPlatform, normalizeReasoningEffortOverLimit, reasoningEffortMappingsToAPI,
  reasoningEffortMappingsToRows, supportsReasoningEffortPolicyPlatform,
} from '@/views/admin/groupsReasoningEffort'
import {
  isProfitControlPlatform, profitPercentToDecimal, profitDecimalToPercent, validateProfitControlFormState,
} from '@/views/admin/groupsProfitControl'
import { multiplier, normalizeImageOptions, readMedia, writeMedia } from './mediaPricing'
import { pricingError, readPricing, writePricing } from './modelPricing'
import { readRoutes, supportsAccountFilters, supportsInvalidFallback, writeRoutes } from './groupRules'

export type GroupMode = 'create' | 'edit'
export type GroupPayload = CreateGroupRequest & UpdateGroupRequest

function manifestConfig(saved?: CodexModelsManifestConfig): CodexModelsManifestConfig {
  return {
    enabled: saved?.enabled ?? false,
    account_ids: [...(saved?.account_ids ?? [])],
    fallback_to_scheduler: saved?.fallback_to_scheduler ?? false,
    keep_hidden_auto_modes: saved?.keep_hidden_auto_modes ?? false,
  }
}

function peakRate(group?: AdminGroup) {
  return {
    peak_rate_enabled: group?.peak_rate_enabled ?? false,
    peak_start: group?.peak_start ?? '',
    peak_end: group?.peak_end ?? '',
    peak_rate_multiplier: group?.peak_rate_multiplier ?? 1,
  }
}

function profitControl(group?: AdminGroup) {
  return {
    profit_control_enabled: group?.profit_control_enabled ?? false,
    profit_min_margin_percent: profitDecimalToPercent(group?.profit_min_margin),
    profit_safety_buffer_percent: profitDecimalToPercent(group?.profit_safety_buffer),
  }
}

const tierFlags = [
  'force_openai_fast', 'force_openai_ultrafast', 'force_openai_fast_oauth_only',
  'force_openai_ultrafast_oauth_only', 'free_openai_fast', 'free_openai_ultrafast',
] as const
export type TierSettings = Record<typeof tierFlags[number], boolean>
function tiers(platform: GroupPlatform, source?: Partial<TierSettings>): TierSettings {
  const settings = {} as TierSettings
  for (const key of tierFlags) settings[key] = normalizeGroupOpenAIFast(platform, source?.[key] ?? false)
  return settings
}

// One draft per opening. Never bind the editor to arrays or translations on a table row.
export function createGroupDraft(group?: AdminGroup, mediaEntry = false) {
  const platform: GroupPlatform = group?.platform ?? (mediaEntry ? 'openai' : 'anthropic')
  const media = readMedia(group)
  if (!group && mediaEntry) media.allow_image_generation = true
  normalizeImageOptions(media, platform)
  return {
    id: group?.id,
    platform,
    identity: {
      name: group?.name ?? '', description: group?.description ?? '',
      i18n: Object.fromEntries(Object.entries(group?.i18n ?? {}).map(([key, value]) => [key, { ...value }])),
    },
    status: group?.status ?? 'active',
    billing: {
      rate_multiplier: group?.rate_multiplier ?? 1,
      rpm_limit: group?.rpm_limit ?? 0,
      is_exclusive: group?.is_exclusive ?? false,
      subscription_type: group?.subscription_type ?? 'standard',
      subscription_fallback_group_id: group?.subscription_fallback_group_id ?? null,
      daily_limit_usd: group?.daily_limit_usd ?? null,
      weekly_limit_usd: group?.weekly_limit_usd ?? null,
      monthly_limit_usd: group?.monthly_limit_usd ?? null,
      ...peakRate(group),
    },
    profit: profitControl(group),
    access: {
      codex_cli_only: group?.codex_cli_only ?? false,
      block_subagents: group?.block_subagents ?? false,
      stream_only: group?.stream_only ?? false,
      require_oauth_only: group?.require_oauth_only ?? false,
      require_privacy_set: group?.require_privacy_set ?? false,
      claude_code_only: group?.claude_code_only ?? false,
      fallback_group_id: group?.fallback_group_id ?? null,
      fallback_group_id_on_invalid_request: group?.fallback_group_id_on_invalid_request ?? null,
      supported_model_scopes: [...(group?.supported_model_scopes ?? ['claude', 'gemini_text', 'gemini_image'])],
      mcp_xml_inject: group?.mcp_xml_inject ?? true,
    },
    copyFrom: [] as number[],
    reasoning: {
      maximum: normalizeReasoningEffortForPlatform(platform, group?.max_reasoning_effort),
      overLimit: normalizeReasoningEffortOverLimit(group?.max_reasoning_effort_over_limit),
      mappings: reasoningEffortMappingsToRows(group?.reasoning_effort_mappings, platform),
    },
    allowlist: hydrateModelAllowlistState(group?.model_allowlist, []),
    manifest: manifestConfig(group?.codex_models_manifest_config),
    routing: { enabled: group?.model_routing_enabled ?? false, rules: readRoutes(group?.model_routing ?? null) },
    messages: {
      ...messagesDispatchConfigToFormState(group?.messages_dispatch_model_config),
      allow_messages_dispatch: group?.allow_messages_dispatch ?? false,
    },
    live: group?.allow_live ?? false,
    tiers: tiers(platform, group),
    pricing: readPricing(platform, group?.model_pricing ?? []),
    longContext: group?.long_context_pricing_enabled ?? true,
    media,
  }
}
export type GroupDraft = ReturnType<typeof createGroupDraft>

export function changePlatform(draft: GroupDraft, platform: GroupPlatform) {
  if (draft.id != null || draft.platform === platform) return
  draft.platform = platform
  draft.copyFrom = []
  draft.billing.subscription_fallback_group_id = null
  draft.allowlist = hydrateModelAllowlistState(null, [])
  if (!supportsInvalidFallback(platform)) draft.access.fallback_group_id_on_invalid_request = null
  if (!supportsMessagesDispatchPlatform(platform)) {
    resetMessagesDispatchFormState(draft.messages)
    draft.live = false
  }
  if (!isProfitControlPlatform(platform)) draft.profit = profitControl()
  if (!supportsAccountFilters(platform)) {
    draft.access.require_oauth_only = false
    draft.access.require_privacy_set = false
  }
  const policy = draft.reasoning
  policy.maximum = normalizeReasoningEffortForPlatform(platform, policy.maximum)
  policy.overLimit = normalizeReasoningEffortOverLimit(supportsReasoningEffortPolicyPlatform(platform) ? policy.overLimit : '')
  policy.mappings = reasoningEffortMappingsToRows(reasoningEffortMappingsToAPI(policy.mappings), platform)
  draft.media.allow_image_generation = defaultAllowImageGenerationForPlatform(platform)
  normalizeImageOptions(draft.media, platform)
}

export function changeBilling(draft: GroupDraft, type: AdminGroup['subscription_type']) {
  if (draft.id != null || draft.billing.subscription_type === type) return
  draft.billing.subscription_type = type
  if (type === 'subscription') {
    draft.billing.is_exclusive = true
    draft.access.fallback_group_id_on_invalid_request = null
  } else {
    draft.billing.subscription_fallback_group_id = null
    Object.assign(draft.billing, peakRate())
  }
}

function limit(value: number | string | null) {
  const amount = Number(value)
  return Number.isFinite(amount) && amount > 0 ? amount : null
}

export function buildGroupPayload(draft: GroupDraft, simple = false): GroupPayload {
  const { platform, billing, access, profit, identity, reasoning } = draft
  const editing = draft.id != null
  if (simple) return editing ? { ...identity } : { ...identity, platform }
  const subscription = billing.subscription_type === 'subscription'
  const clearId = editing ? 0 : null
  const messages = supportsMessagesDispatchPlatform(platform)
  const filters = supportsAccountFilters(platform)
  const supportsProfit = isProfitControlPlatform(platform)
  return {
    ...identity, platform,
    ...(editing ? { status: draft.status, default_mapped_model: '' } : {}),
    ...billing,
    rpm_limit: Number(billing.rpm_limit) || 0,
    daily_limit_usd: limit(billing.daily_limit_usd),
    weekly_limit_usd: limit(billing.weekly_limit_usd),
    monthly_limit_usd: limit(billing.monthly_limit_usd),
    subscription_fallback_group_id: subscription && platform !== 'composite'
      ? billing.subscription_fallback_group_id ?? clearId : clearId,
    ...(subscription ? { peak_rate_multiplier: multiplier(billing.peak_rate_multiplier) } : peakRate()),
    profit_control_enabled: supportsProfit && profit.profit_control_enabled,
    profit_min_margin: supportsProfit ? profitPercentToDecimal(profit.profit_min_margin_percent) : 0,
    profit_safety_buffer: supportsProfit ? profitPercentToDecimal(profit.profit_safety_buffer_percent) : 0,
    ...access,
    require_oauth_only: filters && access.require_oauth_only,
    require_privacy_set: filters && access.require_privacy_set,
    supported_model_scopes: normalizeSupportedModelScopesForPlatform(platform, access.supported_model_scopes),
    fallback_group_id: access.fallback_group_id ?? clearId,
    fallback_group_id_on_invalid_request: !subscription && supportsInvalidFallback(platform)
      ? access.fallback_group_id_on_invalid_request ?? clearId : clearId,
    copy_accounts_from_group_ids: [...draft.copyFrom],
    max_reasoning_effort: reasoning.maximum,
    max_reasoning_effort_over_limit: reasoning.overLimit,
    reasoning_effort_mappings: reasoningEffortMappingsToAPI(reasoning.mappings),
    model_allowlist: buildModelAllowlistConfig(draft.allowlist),
    model_routing_enabled: draft.routing.enabled,
    model_routing: writeRoutes(draft.routing.rules),
    codex_models_manifest_config: manifestConfig(editing && platform === 'openai' ? draft.manifest : undefined),
    allow_messages_dispatch: messages && draft.messages.allow_messages_dispatch,
    messages_dispatch_model_config: platform === 'openai' ? messagesDispatchFormStateToConfig(draft.messages) : undefined,
    allow_live: messages && draft.live,
    ...tiers(platform, draft.tiers),
    long_context_pricing_enabled: draft.longContext,
    model_pricing: writePricing(platform, draft.pricing),
    ...writeMedia(draft.media, platform, editing),
  }
}

export function groupFormError(draft: GroupDraft, simple: boolean, t: Parameters<typeof pricingError>[1]) {
  if (!draft.identity.name.trim()) return { section: 'identity', message: t('admin.groups.nameRequired') }
  if (simple) return
  const profit = validateProfitControlFormState({ platform: draft.platform, ...draft.profit })
  if (profit) return { section: 'pricing', message: t(`admin.groups.profitControl.${profit}`) }
  const error = pricingError(draft.pricing, t)
  if (error) return { section: 'pricing', message: error }
  const allowlist = buildModelAllowlistConfig(draft.allowlist)
  if (allowlist.enabled && !allowlist.models.length) {
    return { section: 'models', message: t('admin.groups.modelAllowlist.emptySelectionError') }
  }
  if (draft.id != null && draft.platform === 'openai' && draft.manifest.enabled && !draft.manifest.account_ids.length) {
    return { section: 'manifest', message: t('admin.groups.codexModelsManifest.selectAtLeastOne') }
  }
}
