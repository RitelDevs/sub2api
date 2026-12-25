import { describe, expect, it } from 'vitest'
import type { ApiKey, Group } from '@/types'
import { buildKeySave, createKeyDraft } from '../keyDraft'

const record = {
  id: 18, name: 'Editor', status: 'active', group_id: 7, group_ids: [7, 8],
  quota: 20, rate_limit_5h: 5, rate_limit_1d: 15, rate_limit_7d: 40,
  ip_whitelist: ['192.0.2.1'], ip_blacklist: ['203.0.113.0/24'],
  expires_at: '2026-11-01T01:05:24.123-08:00',
} as ApiKey
const groups = [{ id: 7, platform: 'anthropic' }, { id: 8, platform: 'openai' }] as Group[]

describe('shared key form payload', () => {
  it('normalizes the same fields for creation and editing without mutating the record', () => {
    const draft = createKeyDraft(record)
    draft.name = '  Sample  '
    draft.group_ids.push(7, 8)
    draft.ip_whitelist = ' 192.0.2.1 \n\n  192.0.2.2\r\n'
    draft.force_openai_fast = true
    draft.enable_expiration = false
    const { create } = buildKeySave(draft, undefined, groups, true)
    const { update } = buildKeySave(draft, record, groups, true)
    const common = {
      name: 'Sample', quota: 20, group_id: 7, group_ids: [7, 8], concurrency_limit: 0,
      ip_whitelist: ['192.0.2.1', '192.0.2.2'], ip_blacklist: ['203.0.113.0/24'],
    }
    const rates = { rate_limit_5h: 5, rate_limit_1d: 15, rate_limit_7d: 40 }
    expect(create).toMatchObject({ ...common, rates, fast: true, expiresAt: undefined })
    expect(update).toEqual({ ...common, ...rates, force_openai_fast: true, status: 'active', expires_at: '' })
    expect(record.group_ids).toEqual([7, 8])
  })

  it('preserves the exact saved instant when the visible local minute did not change', () => {
    const draft = createKeyDraft(record)
    draft.name = 'Other name'
    expect(buildKeySave(draft, record, groups, true).update?.expires_at).toBe(record.expires_at)
    draft.expiration_date = '2027-02-30T11:25'
    expect(buildKeySave(draft, record, groups, true).error).toBe('keys.bulkEdit.invalidExpiration')
  })

  it('clears disabled restrictions and omits unavailable controls', () => {
    const draft = createKeyDraft(record)
    draft.enable_ip_restriction = false
    draft.enable_rate_limit = false
    draft.force_openai_fast = true
    draft.use_custom_key = true
    draft.custom_key = 'not-valid'
    const { update } = buildKeySave(draft, record, groups, false)
    expect(update).toMatchObject({ ip_whitelist: [], ip_blacklist: [], rate_limit_5h: 0, rate_limit_1d: 15, rate_limit_7d: 0 })
    expect(update).not.toHaveProperty('custom_key')
    expect(update).not.toHaveProperty('group_ids')
    expect(update).not.toHaveProperty('force_openai_fast')
  })

  it.each(['expired', 'quota_exhausted'] as const)('preserves %s unless explicitly enabled', status => {
    const key = { ...record, status }
    const draft = createKeyDraft(key)
    expect(buildKeySave(draft, key, groups, true).update).not.toHaveProperty('status')
    draft.status = 'active'
    expect(buildKeySave(draft, key, groups, true).update?.status).toBe('active')
  })

  it.each([
    [{ name: '  ' }, 'common.required'],
    [{ group_id: 0 }, 'keys.groupRequired'],
    [{ quota: -1 }, 'keys.bulkEdit.invalidLimit'],
    [{ rate_limit_5h: Number.NaN }, 'keys.bulkEdit.invalidLimit'],
    [{ enable_rate_limit: false, rate_limit_1d: -1 }, 'keys.bulkEdit.invalidLimit'],
    [{ concurrency_limit: '9007199254740992' }, 'keys.concurrencyLimitInvalid'],
  ] as const)('rejects invalid fields in both modes (%o)', (change, error) => {
    const draft = { ...createKeyDraft(record), ...change }
    for (const key of [undefined, record]) expect(buildKeySave(draft, key, groups, true)).toEqual({ error })
  })

  it.each([
    ['', 'keys.customKeyRequired'], ['short', 'keys.customKeyTooShort'], ['invalid fixture!', 'keys.customKeyInvalidChars'],
  ])('validates opt-in custom keys (%s)', (custom_key, error) => {
    const draft = { ...createKeyDraft(), name: 'Sample', group_id: 7, use_custom_key: true, custom_key }
    expect(buildKeySave(draft, undefined, groups, true)).toEqual({ error })
    draft.use_custom_key = false
    expect(buildKeySave(draft, undefined, groups, true).create?.customKey).toBeUndefined()
  })
})
