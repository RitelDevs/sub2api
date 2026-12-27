import type { Account } from '@/types'
import { describe, expect, it } from 'vitest'
import {
  accountMatchesCurrentFilters,
  emptyAccountFilters,
  loadInitialAccountFilterValues,
  loadInitialAccountSortState,
  saveAccountFilterValues,
  type AccountQueryFilters
} from '../accountQuery'

const sortState = { sort_by: 'name', sort_order: 'asc' as const }
const filters = (overrides: Partial<AccountQueryFilters> = {}): AccountQueryFilters => ({
  ...emptyAccountFilters, ...sortState,
  ...overrides
})

const account = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  name: 'Daily Claude',
  platform: 'anthropic',
  type: 'oauth',
  status: 'active',
  schedulable: true,
  group_ids: [12],
  extra: {},
  ...overrides
}) as Account

describe('admin account query ownership', () => {
  it('normalizes persisted filters and rejects unsupported status values', () => {
    const storage = { getItem: () => JSON.stringify({ platform: 'gemini', status: 'removed' }) }
    expect(loadInitialAccountFilterValues(storage)).toEqual({ platform: 'gemini', status: '' })
  })

  it('keeps persistence isolated from the browser global', () => {
    const values: Record<string, string> = {}
    const storage = { setItem: (key: string, value: string) => { values[key] = value } }
    saveAccountFilterValues({ platform: 'openai', status: 'error' }, storage)
    expect(JSON.parse(values['account-filter-values']!)).toEqual({ platform: 'openai', status: 'error' })
  })

  it('restores capacity sorting as the server concurrency key', () => {
    const storage = { getItem: () => JSON.stringify({ key: 'capacity', order: 'desc' }) }
    expect(loadInitialAccountSortState(storage)).toEqual({ sort_by: 'current_concurrency', sort_order: 'desc' })
  })

  it('distinguishes rate-limited accounts from active accounts', () => {
    expect(accountMatchesCurrentFilters(account({ rate_limit_reset_at: '2099-01-01T00:00:00Z' }), filters({ status: 'rate_limited' }), Date.parse('2026-01-01'))).toBe(true)
    expect(accountMatchesCurrentFilters(account({ rate_limit_reset_at: '2099-01-01T00:00:00Z' }), filters({ status: 'active' }), Date.parse('2026-01-01'))).toBe(false)
  })

  it('matches group, privacy and name together', () => {
    const selected = account({ name: 'Billing OAuth', extra: { privacy_mode: 'training_off' } })
    expect(accountMatchesCurrentFilters(selected, filters({ group: '12', privacy_mode: 'training_off', search: 'billing' }))).toBe(true)
    expect(accountMatchesCurrentFilters(selected, filters({ group: '13', privacy_mode: 'training_off', search: 'billing' }))).toBe(false)
  })
})
