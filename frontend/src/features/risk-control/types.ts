import type { ContentModerationConfig, ModerationCategorySettings, ModerationEngine, UpdateContentModerationConfig } from '@/api/admin/riskControl'

export const settingsTabs = ['basic', 'scope', 'riskThresholds', 'keywords', 'response', 'runtime', 'retention'] as const
export type SettingsTab = typeof settingsTabs[number]

export type EngineDraft = Pick<ContentModerationConfig,
  'base_url' | 'model' | 'proxy_id' | 'timeout_ms' | 'retry_count' | 'thresholds' |
  'api_key_configured' | 'api_key_count' | 'api_key_statuses'
> & {
  engine: ModerationEngine
  category_settings: ModerationCategorySettings
  api_keys_text: string
  api_keys_mode: NonNullable<UpdateContentModerationConfig['api_keys_mode']>
  clear_api_key: boolean
  pendingDeletes: string[]
}

export type PersistKeyUrl = (hash: string, url: string, expected: string) => Promise<void>
export type RefreshStatus = (silent?: boolean, isCurrent?: () => boolean) => Promise<void>

export type ScopeDraft = Required<Pick<ContentModerationConfig,
  'upstream_account_scope' | 'upstream_account_ids' | 'all_groups' | 'group_ids' | 'excluded_accounts' | 'model_filter'
>>
export type ResponseDraft = Pick<ContentModerationConfig,
  'block_status' | 'block_message' | 'email_on_hit' | 'auto_ban_enabled' | 'cyber_policy_exclude_from_ban_count' |
  'ban_threshold' | 'violation_window_hours'
>
