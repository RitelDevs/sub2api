import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import type { Account, AccountUsageInfo } from '@/types'
import AccountUsageCell from '../AccountUsageCell.vue'

const { getUsage } = vi.hoisted(() => ({ getUsage: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { accounts: { getUsage } } }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key })
}))

enableAutoUnmount(afterEach)
beforeEach(() => { getUsage.mockReset() })
afterEach(() => { vi.unstubAllGlobals() })

function account(platform: Account['platform'], id = 1, type: Account['type'] = 'oauth') {
  return { id, platform, type, extra: {} } as Account
}

function snapshot(percent: number): AccountUsageInfo {
  return {
    updated_at: null, seven_day: null, seven_day_sonnet: null,
    five_hour: { utilization: percent, resets_at: null, remaining_seconds: 0 }
  }
}

function deferUsage() {
  let resolve!: (data: AccountUsageInfo) => void
  const promise = new Promise<AccountUsageInfo>(done => { resolve = done })
  getUsage.mockReturnValueOnce(promise)
  return resolve
}

describe('AccountUsageCell refresh ownership', () => {
  it('ignores an earlier request even when the same account has a new sample', async () => {
    const finishFirst = deferUsage()
    const finishSecond = deferUsage()
    const row = account('anthropic')
    const cell = mount(AccountUsageCell, { props: { account: row } })
    await cell.setProps({ account: { ...row, last_used_at: '2026-12-21T02:00:00Z' } })
    finishFirst(snapshot(90))
    await flushPromises()
    expect(cell.attributes('aria-busy')).toBe('true')
    expect(cell.emitted('usage-loaded')).toBeUndefined()
    finishSecond(snapshot(35))
    await flushPromises()
    expect(cell.text()).toContain('35%')
    expect(cell.emitted('usage-loaded')).toEqual([[snapshot(35)]])
  })

  it.each(['antigravity', 'grok'])('reloads a reused %s row even without a refresh key', async platform => {
    const finishFirst = deferUsage()
    const current = { ...snapshot(35), needs_reauth: true }
    getUsage.mockResolvedValueOnce(current)
    const cell = mount(AccountUsageCell, { props: { account: account(platform) } })
    await cell.setProps({ account: account(platform, 2) })
    await flushPromises()
    expect(getUsage.mock.calls).toEqual([[1], [2]])
    finishFirst(snapshot(90))
    await flushPromises()
    expect(cell.emitted('usage-loaded')).toEqual([[current]])
    expect(cell.text()).toContain('admin.accounts.needsReauth')
  })

  it('switches to batch ownership without an in-flight direct read replacing the batch', async () => {
    const finish = deferUsage()
    const row = account('anthropic')
    const cell = mount(AccountUsageCell, { props: { account: row } })
    const requestBatchedUsage = vi.fn()
    await cell.setProps({ requestBatchedUsage, batchedUsage: snapshot(10) })
    finish(snapshot(90))
    await flushPromises()
    expect(cell.text()).toContain('10%')
    expect(cell.emitted('usage-loaded')).toEqual([[snapshot(10)]])
    expect(requestBatchedUsage.mock.calls).toEqual([[row, undefined]])
  })

  it('queues only one batch when row, snapshot and refresh token change together', async () => {
    const requestBatchedUsage = vi.fn()
    const cell = mount(AccountUsageCell, { props: { account: account('openai'), requestBatchedUsage } })
    const next = account('openai', 2)
    await cell.setProps({ account: next, manualRefreshToken: 1 })
    expect(requestBatchedUsage.mock.calls).toEqual([
      [account('openai'), undefined], [next, { force: true }]
    ])
    expect(getUsage).not.toHaveBeenCalled()
  })

  it('does not schedule an extra passive read on visibility after an explicit refresh', async () => {
    let intersect!: IntersectionObserverCallback
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) { intersect = callback }
      observe() {}
      disconnect() {}
    })
    const finish = deferUsage()
    const cell = mount(AccountUsageCell, { props: { account: account('anthropic', 3, 'setup-token') } })
    await flushPromises()
    expect(getUsage).not.toHaveBeenCalled()
    await cell.setProps({ manualRefreshToken: 1 })
    intersect([{ isIntersecting: true }] as IntersectionObserverEntry[], {} as IntersectionObserver)
    finish(snapshot(12))
    await flushPromises()
    expect(getUsage.mock.calls).toEqual([[3, 'passive', true]])
    expect(cell.text()).toContain('12%')
  })

  it('forces only the OpenAI snapshot refresh and keeps explicit queries direct in batch mode', async () => {
    const requestBatchedUsage = vi.fn()
    const row = account('openai')
    const cell = mount(AccountUsageCell, {
      props: { account: row, compact: true, requestBatchedUsage, batchedUsage: snapshot(10) },
      global: { stubs: { OpenAIQuotaResetCell: { template: '<div><slot name="pre-actions" /></div>' } } }
    })
    const reset = { ...row, updated_at: '2026-12-22T00:00:00Z' }
    await cell.setProps({ account: reset })
    expect(requestBatchedUsage.mock.calls).toEqual([[row, undefined], [reset, { force: true }]])
    const finish = deferUsage()
    await cell.get('button').trigger('click')
    expect(getUsage.mock.calls).toEqual([[row.id, 'active', true]])
    expect(cell.get('button').attributes('disabled')).toBeDefined()
    finish(snapshot(50))
    await flushPromises()
    expect(cell.text()).toContain('50%')
    expect(cell.emitted('usage-loaded')).toEqual([[snapshot(10)], [snapshot(50)]])
  })

  it.each([true, false])('reloads Grok after a probe through the current request owner (batch %s)', async batch => {
    const requestBatchedUsage = vi.fn()
    const row = account('grok')
    getUsage.mockResolvedValue(snapshot(10))
    const cell = mount(AccountUsageCell, {
      props: { account: row, ...(batch ? { requestBatchedUsage, batchedUsage: snapshot(10) } : {}) },
      global: { stubs: { GrokQuotaProbeCell: { template: `<button @click="$emit('probed')">probe</button>` } } }
    })
    await flushPromises()
    await cell.get('button').trigger('click')
    expect(requestBatchedUsage.mock.calls).toEqual(batch ? [[row, undefined], [row, { force: true }]] : [])
    expect(getUsage.mock.calls).toEqual(batch ? [] : [[row.id], [row.id, 'active', true]])
  })

  it('prioritizes Antigravity verification and preserves local stats and recovery actions', async () => {
    const url = 'https://example.test/verify'
    const cell = mount(AccountUsageCell, {
      props: {
        account: account('antigravity'), requestBatchedUsage: vi.fn(),
        batchedUsage: { ...snapshot(90), is_forbidden: true, forbidden_type: 'validation', validation_url: url,
          needs_reauth: true, error: 'denied', ai_credits: [{ amount: 12 }] },
        todayStats: { requests: 99, tokens: 5, cost: 1 }
      },
      global: { plugins: [createPinia()] }
    })
    await flushPromises()
    expect(cell.text()).toContain('admin.accounts.forbiddenValidation')
    expect(cell.text()).not.toContain('admin.accounts.needsReauth')
    expect(cell.text()).not.toContain('admin.accounts.aiCreditsBalance')
    expect(cell.text()).toContain('99 req')
    expect(cell.get('a').attributes('href')).toBe(url)
    expect(cell.get('a').attributes('rel')).toContain('noopener')
    expect(cell.get('[title="admin.accounts.copyLink"]').exists()).toBe(true)
    getUsage.mockResolvedValueOnce({ ai_credits: [{ amount: 18 }, { amount: 7 }] })
    await cell.get('[data-testid="antigravity-active-query"]').trigger('click')
    await flushPromises()
    expect(cell.find('a').exists()).toBe(false)
    expect(cell.text()).toContain('25')
    expect(getUsage.mock.calls).toEqual([[1, 'active', true]])
  })

  it('separates a saved DeepSeek balance, unknown API equivalent cost and retryable stats', async () => {
    const row = { ...account('deepseek', 4, 'apikey'), extra: { deepseek_balance: 12.34 } }
    const cell = mount(AccountUsageCell, { props: {
      account: row, todayStats: { requests: 1, tokens: 15, cost: 2, standard_cost: 3, user_cost: 4 },
      todayStatsError: 'offline'
    } })
    expect(cell.get('[data-test="cn-provider-balance-value"]').text()).toBe('¥ 12.34')
    expect(cell.get('[data-test="api-equivalent-cost"]').text()).toBe('A —')
    expect(cell.get('[title="usage.userBilled"]').text()).toBe('U $4.00')
    await cell.get('[data-testid="account-stats-read-status"] button').trigger('click')
    expect(cell.emitted('retry-stats')).toEqual([[]])
    await cell.setProps({ compact: true })
    expect(cell.find('[data-testid="account-stats-read-status"]').exists()).toBe(false)
    expect(cell.find('[data-test="api-equivalent-cost"]').exists()).toBe(false)
    expect(cell.findAll('[data-test="cn-provider-balance-value"]')).toHaveLength(1)
    expect(getUsage).not.toHaveBeenCalled()
  })
})
