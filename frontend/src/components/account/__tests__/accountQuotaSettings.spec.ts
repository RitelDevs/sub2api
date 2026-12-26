import { describe, expect, it } from 'vitest'
import {
  applyAnthropicQuotaSettings, applyStandardQuotaSettings, invalidAnthropicQuotaField,
  readAnthropicQuotaSettings, readStandardQuotaSettings, usesAnthropicQuota,
} from '../accountQuotaSettings'

describe('account quota settings', () => {
  it('only enables the extended fields for Anthropic OAuth and setup tokens', () => {
    expect(usesAnthropicQuota({ platform: 'anthropic', type: 'oauth' })).toBe(true)
    expect(usesAnthropicQuota({ platform: 'anthropic', type: 'setup-token' })).toBe(true)
    expect(usesAnthropicQuota({ platform: 'anthropic', type: 'apikey' })).toBe(false)
    expect(usesAnthropicQuota({ platform: 'anthropic', type: 'bedrock' })).toBe(false)
    expect(usesAnthropicQuota({ platform: 'openai', type: 'oauth' })).toBe(false)
  })

  it('round trips active controls, explicit zero reserve and the random TLS profile', () => {
    const dto = {
      window_cost_limit: 50, window_cost_sticky_reserve: 0,
      max_sessions: 3, session_idle_timeout_minutes: 8,
      base_rpm: 24, rpm_strategy: 'sticky_exempt', rpm_sticky_buffer: 5,
      user_msg_queue_mode: 'serialize', enable_tls_fingerprint: true, tls_fingerprint_profile_id: -1,
      session_id_masking_enabled: true, cache_ttl_override_enabled: true, cache_ttl_override_target: '1h',
      custom_base_url_enabled: true, custom_base_url: 'https://relay.example.com/path/',
    }
    const settings = readAnthropicQuotaSettings(dto)
    settings.customBaseUrl = ` ${dto.custom_base_url} `
    const extra = { unrelated: 1, user_msg_queue_enabled: true }
    applyAnthropicQuotaSettings(extra, settings)
    expect(extra).toEqual({ ...dto, unrelated: 1 })
    applyAnthropicQuotaSettings(extra, readAnthropicQuotaSettings())
    expect(extra).toEqual({ unrelated: 1 })
  })

  it('keeps the message queue independent and uses defaults after clearing optional inputs', () => {
    const settings = readAnthropicQuotaSettings({ window_cost_limit: 12, max_sessions: 4, user_msg_queue_mode: 'throttle' })
    Object.assign(settings, { windowCostStickyReserve: '', sessionIdleTimeout: '', customBaseUrlEnabled: true, customBaseUrl: '  ' })
    const extra = { custom_base_url: 'https://old.example.com', tls_fingerprint_profile_id: 2 }
    expect(invalidAnthropicQuotaField(settings)).toBeNull()
    applyAnthropicQuotaSettings(extra, settings)
    expect(extra).toEqual({
      window_cost_limit: 12, window_cost_sticky_reserve: 10, max_sessions: 4,
      session_idle_timeout_minutes: 5, user_msg_queue_mode: 'throttle',
    })
    settings.rpmLimitEnabled = true
    applyAnthropicQuotaSettings(extra, settings)
    expect(extra).toMatchObject({ base_rpm: 15, rpm_strategy: 'tiered' })
  })

  it('validates only active numeric controls', () => {
    const settings = readAnthropicQuotaSettings()
    settings.baseRpm = 1001
    settings.maxSessions = 1.5
    settings.windowCostStickyReserve = -1
    expect(invalidAnthropicQuotaField(settings)).toBeNull()
    settings.rpmLimitEnabled = true
    expect(invalidAnthropicQuotaField(settings)).toBe('rpmLimit.baseRpm')
    settings.sessionLimitEnabled = true
    expect(invalidAnthropicQuotaField(settings)).toBe('sessionLimit.maxSessions')
    settings.windowCostEnabled = true
    expect(invalidAnthropicQuotaField(settings)).toBe('windowCost.stickyReserve')
  })

  it('preserves fixed Sunday midnight and clears only removed limits and rolling reset fields on edit', () => {
    const limits = readStandardQuotaSettings({
      quota_limit: 12.5, quota_daily_limit: 7, quota_weekly_limit: 9,
      quota_daily_reset_mode: 'fixed', quota_weekly_reset_mode: 'fixed', quota_weekly_reset_day: 0,
    })
    const extra: Record<string, unknown> = { quota_used: 1, quota_daily_used: 2, quota_daily_start: 3, quota_weekly_used: 4 }
    applyStandardQuotaSettings(extra, limits, 'create')
    expect(extra).toMatchObject({
      quota_limit: 12.5, quota_daily_limit: 7, quota_weekly_limit: 9, quota_daily_reset_hour: 0,
      quota_weekly_reset_day: 0, quota_weekly_reset_hour: 0, quota_reset_timezone: 'UTC',
    })
    limits.dailyLimit = null
    limits.dailyResetMode = 'rolling'
    limits.weeklyResetMode = null
    applyStandardQuotaSettings(extra, limits, 'update')
    expect(extra).toEqual({ quota_used: 1, quota_limit: 12.5, quota_weekly_limit: 9, quota_weekly_used: 4 })
  })
})
