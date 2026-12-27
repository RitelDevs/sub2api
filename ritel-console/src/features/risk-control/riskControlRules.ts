import type {
  ContentModerationConfig, ContentModerationModelFilter, KeywordBlockingMode, ModerationEngine,
  UpdateContentModerationConfig, UpdateModerationEngineConfig,
} from '@/api/admin/riskControl'
import { moderationCategorySettings, moderationThresholdDefaults } from '@/utils/contentModerationCategories'
import type { EngineDraft, ScopeDraft } from './types'

export const engineDefaults = {
  openai: { label: 'OpenAI', base_url: 'https://api.openai.com', model: 'omni-moderation-latest' },
  typesafe: { label: 'TypeSafe AI', base_url: 'https://api.typesafe.ai', model: 'jev-latest' },
}

export function engineProfile(config: ContentModerationConfig, engine: ModerationEngine) {
  return config.engine_configs?.[engine] ?? ((config.engine ?? 'openai') === engine ? config : undefined)
}

export function parseApiKeys(text: string) {
  return [...new Set(text.split(/\r?\n/).map(line => line.trim()).filter(Boolean))]
}

// Model names and keywords ignore case but preserve the first spelling. Keys remain case sensitive.
function uniqueNames(values: string[]) {
  const names = new Map<string, string>()
  for (const value of values) {
    const name = String(value ?? '').trim()
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name)
  }
  return [...names.values()]
}

export function parseBlockedKeywords(text: string) {
  return uniqueNames(text.split(/\r?\n/))
}

export function normalizeModelFilter(filter?: ContentModerationModelFilter): ContentModerationModelFilter {
  if (filter?.type !== 'include' && filter?.type !== 'exclude') return { type: 'all', models: [] }
  return { type: filter.type, models: Array.isArray(filter.models) ? uniqueNames(filter.models) : [] }
}

export function clampPercent(value: number) {
  return Number.isFinite(Number(value)) ? Math.min(100, Math.max(0, value)) : 0
}

function engineDraft(config: ContentModerationConfig, engine: ModerationEngine): EngineDraft {
  const profile = engineProfile(config, engine)
  const thresholds = moderationThresholdDefaults(engine)
  for (const category of Object.keys(thresholds)) {
    const value = profile?.thresholds?.[category]
    if (value !== undefined && Number.isFinite(value)) thresholds[category] = clampPercent(value * 100)
  }
  return {
    engine, thresholds,
    category_settings: moderationCategorySettings(engine, profile?.category_settings),
    base_url: profile?.base_url || engineDefaults[engine].base_url,
    model: profile?.model || engineDefaults[engine].model,
    proxy_id: profile?.proxy_id ?? null,
    timeout_ms: profile?.timeout_ms ?? 3000,
    retry_count: profile?.retry_count ?? 2,
    api_key_configured: profile?.api_key_configured ?? false,
    api_key_count: profile?.api_key_count ?? 0,
    api_key_statuses: [...(profile?.api_key_statuses ?? [])],
    api_keys_text: '', api_keys_mode: 'append', clear_api_key: false, pendingDeletes: [],
  }
}

export function upstreamScope(config: ContentModerationConfig) {
  return {
    upstream_account_scope: config.upstream_account_scope ?? 'all',
    upstream_account_ids: [...(config.upstream_account_ids ?? [])],
  }
}

function nonHitDays(days: number) {
  return Math.min(3, Math.max(1, Number(days) || 3))
}

export function createSettingsDraft(config: ContentModerationConfig, defaultMessage: string) {
  const scope: ScopeDraft = {
    ...upstreamScope(config), all_groups: config.all_groups, group_ids: [...(config.group_ids ?? [])],
    excluded_accounts: (config.excluded_accounts ?? []).map(account => ({ ...account })),
    model_filter: normalizeModelFilter(config.model_filter),
  }
  const mode = config.keyword_blocking_mode
  const strategy: KeywordBlockingMode = mode === 'api_only' || mode === 'keyword_only' ? mode : 'keyword_and_api'
  return {
    engine: config.engine ?? 'openai',
    profiles: { openai: engineDraft(config, 'openai'), typesafe: engineDraft(config, 'typesafe') },
    enabled: config.enabled, mode: config.mode, sample_rate: config.sample_rate ?? 100,
    scope, strategy, keywords: config.blocked_keywords?.join('\n') ?? '',
    response: {
      block_status: config.block_status || 403, block_message: config.block_message || defaultMessage,
      email_on_hit: config.email_on_hit ?? true, auto_ban_enabled: config.auto_ban_enabled ?? true,
      cyber_policy_exclude_from_ban_count: config.cyber_policy_exclude_from_ban_count ?? false,
      ban_threshold: config.ban_threshold || 10, violation_window_hours: config.violation_window_hours || 720,
    },
    runtime: {
      worker_count: config.worker_count || 4, queue_size: config.queue_size || 32768,
      pre_hash_check_enabled: config.pre_hash_check_enabled ?? false,
    },
    retention: {
      record_non_hits: config.record_non_hits, hit_retention_days: config.hit_retention_days || 180,
      non_hit_retention_days: nonHitDays(config.non_hit_retention_days),
    },
  }
}

export type SettingsDraft = ReturnType<typeof createSettingsDraft>

// Tests, per-engine updates and the legacy top-level fields use the same wire values.
export function auditParameters(profile: EngineDraft) {
  const thresholds = moderationThresholdDefaults(profile.engine)
  for (const category of Object.keys(thresholds)) {
    thresholds[category] = Number((clampPercent(profile.thresholds[category]) / 100).toFixed(4))
  }
  return {
    base_url: profile.base_url, model: profile.model, proxy_id: profile.proxy_id ?? 0,
    timeout_ms: Number(profile.timeout_ms) || 3000, thresholds,
    category_settings: moderationCategorySettings(profile.engine, profile.category_settings),
  }
}

function profilePayload(profile: EngineDraft): UpdateModerationEngineConfig {
  const keys = profile.clear_api_key ? [] : parseApiKeys(profile.api_keys_text)
  return {
    ...auditParameters(profile), retry_count: Number(profile.retry_count) || 0,
    api_keys: keys.length ? keys : undefined, api_keys_mode: profile.api_keys_mode,
    clear_api_key: profile.clear_api_key,
    delete_api_key_hashes: profile.clear_api_key || profile.api_keys_mode === 'replace' ? [] : [...profile.pendingDeletes],
  }
}

type PreparedUpdate =
  | { ok: true; payload: UpdateContentModerationConfig }
  | { ok: false; tab: 'scope'; error: 'admin.riskControl.modelFilterModelsRequired' }
  | { ok: false; tab: 'basic'; error: 'admin.riskControl.apiKeysReplaceNoInput'; engine: ModerationEngine }

export function prepareUpdate(draft: SettingsDraft, defaultMessage: string): PreparedUpdate {
  const { scope, engine, profiles, response, retention, runtime } = draft
  const modelFilter = normalizeModelFilter(scope.model_filter)
  if (modelFilter.type !== 'all' && !modelFilter.models.length) {
    return { ok: false, error: 'admin.riskControl.modelFilterModelsRequired', tab: 'scope' }
  }
  const configs = { openai: profilePayload(profiles.openai), typesafe: profilePayload(profiles.typesafe) }
  for (const profile of Object.values(profiles)) {
    if (!profile.clear_api_key && profile.api_keys_mode === 'replace' && !configs[profile.engine].api_keys?.length) {
      return { ok: false, error: 'admin.riskControl.apiKeysReplaceNoInput', tab: 'basic', engine: profile.engine }
    }
  }
  // The legacy API distinguishes missing key operations from an explicit empty update.
  const { api_keys, api_keys_mode, delete_api_key_hashes, ...active } = configs[engine]
  const payload: UpdateContentModerationConfig = {
    ...active, engine, engine_configs: configs,
    ...(api_keys ? { api_keys, api_keys_mode } : {}),
    ...(delete_api_key_hashes?.length ? { delete_api_key_hashes } : {}),
    enabled: draft.enabled, mode: draft.mode, sample_rate: Number(draft.sample_rate) || 0,
    upstream_account_scope: scope.upstream_account_scope,
    upstream_account_ids: scope.upstream_account_scope === 'all' ? [] : [...scope.upstream_account_ids],
    all_groups: scope.all_groups, group_ids: scope.all_groups ? [] : [...scope.group_ids],
    excluded_account_ids: scope.excluded_accounts.map(account => account.id), model_filter: modelFilter,
    keyword_blocking_mode: draft.strategy, blocked_keywords: parseBlockedKeywords(draft.keywords),
    ...response, block_status: Number(response.block_status) || 403, block_message: response.block_message || defaultMessage,
    ban_threshold: Number(response.ban_threshold) || 10, violation_window_hours: Number(response.violation_window_hours) || 720,
    ...runtime, worker_count: Number(runtime.worker_count) || 4, queue_size: Number(runtime.queue_size) || 32768,
    ...retention, hit_retention_days: Number(retention.hit_retention_days) || 180,
    non_hit_retention_days: nonHitDays(retention.non_hit_retention_days),
  }
  return { ok: true, payload }
}
