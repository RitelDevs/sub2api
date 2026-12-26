import { describe, expect, it } from 'vitest'
import type { ContentModerationConfig } from '@/api/admin/riskControl'
import { auditParameters, createSettingsDraft, prepareUpdate } from '../riskControlRules'

function fixture(): ContentModerationConfig {
  return {
    enabled: true, mode: 'observe', engine: 'openai', model: 'fixture', base_url: 'https://example.test',
    proxy_id: null, timeout_ms: 900, retry_count: 0, sample_rate: 0,
    api_key_count: 0, api_key_configured: false, api_key_masked: '', api_key_masks: [], api_key_statuses: [],
    upstream_account_scope: 'all', upstream_account_ids: [14], all_groups: true, group_ids: [13],
    excluded_account_ids: [89], excluded_accounts: [{ id: 89, name: 'Excluded', platform: 'openai', type: 'oauth' }],
    model_filter: { type: 'all', models: ['leftover'] }, blocked_keywords: [' First ', 'FIRST', '', 'Second'],
    keyword_blocking_mode: 'keyword_only', worker_count: 8, queue_size: 1000, pre_hash_check_enabled: false,
    thresholds: { sexual: 0.7387, jailbreak: 1 }, category_settings: { jailbreak: { enabled: true } },
    record_non_hits: true, hit_retention_days: 120, non_hit_retention_days: 13, block_status: 403, block_message: '',
    email_on_hit: false, auto_ban_enabled: false, cyber_policy_exclude_from_ban_count: true,
    ban_threshold: 6, violation_window_hours: 24,
  }
}

describe('risk control settings wire format', () => {
  it('shares normalized parameters between test, legacy update and the selected engine', () => {
    const config = fixture()
    const draft = createSettingsDraft(config, 'fallback')
    const profile = draft.profiles.openai
    profile.api_keys_text = 'A\r\nA\na\n b '
    profile.pendingDeletes = ['old-key']
    profile.thresholds.hate = 75.555
    draft.profiles.typesafe.thresholds.jailbreak = 101
    draft.profiles.typesafe.proxy_id = 17
    const update = prepareUpdate(draft, 'fallback')
    if (!update.ok) throw Error(update.error)
    const { payload } = update
    const params = auditParameters(profile)
    expect(params).toMatchObject({ proxy_id: 0, timeout_ms: 900, thresholds: { sexual: 0.7387, hate: 0.7556 }, category_settings: {} })
    expect(params.thresholds).not.toHaveProperty('jailbreak')
    const active = { ...params, api_keys: ['A', 'a', 'b'], api_keys_mode: 'append', delete_api_key_hashes: ['old-key'], retry_count: 0 }
    expect(payload).toMatchObject(active)
    expect(payload.engine_configs?.openai).toMatchObject(active)
    expect(payload.engine_configs?.typesafe).toMatchObject({
      thresholds: { jailbreak: 1 }, category_settings: { jailbreak: { enabled: false } }, proxy_id: 17, delete_api_key_hashes: [],
    })
    expect(config).toEqual(fixture())
  })

  it('drops hidden IDs, normalizes keywords, preserves false and zero and clamps non-hit retention', () => {
    const draft = createSettingsDraft(fixture(), 'fallback')
    expect(draft.retention.non_hit_retention_days).toBe(3)
    draft.retention.non_hit_retention_days = -1
    const update = prepareUpdate(draft, 'fallback')
    if (!update.ok) throw Error(update.error)
    expect(update.payload).toMatchObject({
      upstream_account_ids: [], group_ids: [], excluded_account_ids: [89], model_filter: { type: 'all', models: [] },
      blocked_keywords: ['First', 'Second'], keyword_blocking_mode: 'keyword_only', sample_rate: 0,
      email_on_hit: false, auto_ban_enabled: false, cyber_policy_exclude_from_ban_count: true,
      non_hit_retention_days: 1, hit_retention_days: 120, block_message: 'fallback',
    })
    expect(update.payload).not.toHaveProperty('api_keys_mode')
    expect(update.payload).not.toHaveProperty('delete_api_key_hashes')
    expect(update.payload).not.toHaveProperty('excluded_accounts')
  })

  it('reports the exact invalid section without changing the active draft', () => {
    const draft = createSettingsDraft(fixture(), 'fallback')
    draft.scope.model_filter = { type: 'exclude', models: [' '] }
    draft.profiles.typesafe.api_keys_mode = 'replace'
    expect(prepareUpdate(draft, 'fallback')).toMatchObject({ ok: false, tab: 'scope' })
    draft.scope.model_filter.models = ['fixture']
    expect(prepareUpdate(draft, 'fallback')).toMatchObject({ ok: false, tab: 'basic', engine: 'typesafe' })
    expect(draft.engine).toBe('openai')
  })
})
