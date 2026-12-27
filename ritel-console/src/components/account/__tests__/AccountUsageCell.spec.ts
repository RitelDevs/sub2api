import { describe, expect, it, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { formatTimestamp } from '@/utils/consoleDisplay'
import AccountUsageCell from '../AccountUsageCell.vue'
import accountMessages from '@/i18n/locales/en/admin/accounts'
import usageChain from '../../../../../contracts/fixtures/issue1100-usage-chain.json'
import type { Account, AccountUsageInfo } from '@/types'

const { getUsage } = vi.hoisted(() => ({
  getUsage: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    accounts: {
      getUsage
    }
  }
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key === 'admin.accounts.usageWindow.standardWindowShort' ? accountMessages.accounts.usageWindow.standardWindowShort : key
    })
  }
})

function makeAccount(overrides: Partial<Account>): Account {
  return {
    id: 1,
    name: 'account',
    platform: 'antigravity',
    type: 'oauth',
    proxy_id: null,
    concurrency: 1,
    priority: 1,
    status: 'active',
    error_message: null,
    last_used_at: null,
    expires_at: null,
    auto_pause_on_expired: true,
    created_at: '2026-03-15T00:00:00Z',
    updated_at: '2026-03-15T00:00:00Z',
    schedulable: true,
    rate_limited_at: null,
    rate_limit_reset_at: null,
    overload_until: null,
    temp_unschedulable_until: null,
    temp_unschedulable_reason: null,
    session_window_start: null,
    session_window_end: null,
    session_window_status: null,
    ...overrides,
  }
}

function makeOllamaUsage(accountId: number, overrides: Partial<NonNullable<Account['ollama_cloud_usage']>> = {}) {
  return {
    account_id: accountId,
    eligible: true,
    configured: true,
    auto_refresh_enabled: true,
    encryption_key_configured: true,
    snapshot: {
      status: 'ok' as const,
      last_attempt_at: '2026-07-23T00:00:00Z',
      next_refresh_at: '2026-07-23T01:00:00Z',
      data: {
        five_hour: { used_percent: 12 },
        seven_day: { used_percent: 34 }
      }
    },
    ...overrides,
  }
}

function makeOpenCodeGoUsage(accountId: number, overrides: Partial<NonNullable<Account['opencode_go_usage']>> = {}) {
  return {
    account_id: accountId,
    eligible: true,
    auto_refresh_enabled: true,
    snapshot: {
      status: 'ok' as const,
      fetched_at: '2026-07-22T12:00:00Z',
      last_attempt_at: '2026-07-22T12:00:00Z',
      next_refresh_at: '2026-07-22T13:00:00Z',
      data: {
        rolling: { percent: 5.6, resets_at: '2026-07-23T03:00:00Z' },
        weekly: { percent: 14.2, resets_at: '2026-07-29T00:00:00Z' },
        monthly: { percent: 33.3, resets_at: '2026-08-01T00:00:00Z' }
      }
    },
    ...overrides,
  }
}

// Renders the given UsageProgressBar props as text, separated by "|".
const usageBar = (...shown: string[]) => ({
  props: ['label', 'utilization', 'resetsAt', 'windowStats', 'color', 'title', 'estimatedTotalCost', 'remainingCapacity'],
  template: `<div class="usage-bar">${shown.map(expression => `{{ ${expression} }}`).join('|')}</div>`
})
const barGlobal = (...shown: string[]) => ({ stubs: { UsageProgressBar: usageBar(...shown), AccountQuotaInfo: true } })
const quotaInfoStub = { stubs: { AccountQuotaInfo: true } }
const barStubbed = { stubs: { UsageProgressBar: true, AccountQuotaInfo: true } }

// CN 平台 Ollama Cloud / OpenCode Go 用例共用的子组件 stub：按 data-test 断言渲染与否
const cnUsageCellStubs = {
  OllamaCloudUsageCell: {
    props: ['account'],
    template: '<div data-test="embedded-ollama">ollama</div>'
  },
  OpenCodeGoUsageCell: {
    props: ['account'],
    template: '<div data-test="opencode-go-cell" />'
  },
  CNProviderQuotaCell: {
    template: '<div data-test="cn-quota-cell" />'
  },
  CNProviderBalanceCell: {
    template: '<div data-test="cn-balance-cell" />'
  }
}

describe('AccountUsageCell', () => {
  beforeEach(() => {
    getUsage.mockReset()
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: true,
        media: '(min-width: 768px)',
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))
    })
  })

  it('shows small nonzero Antigravity quota usage', async () => {
    getUsage.mockResolvedValue({
      antigravity_quota: {
        'claude-sonnet-4-5': { utilization: 0.021136, reset_time: '2026-10-21T01:00:00Z' }
      }
    })
    const wrapper = mount(AccountUsageCell, {
      props: { account: makeAccount({ id: 6401 }) },
      global: quotaInfoStub
    })
    await flushPromises()
    expect(wrapper.text()).toContain('0.02%')
    wrapper.unmount()
  })

  it.each([
    ['access_token_expired', false, 'accessTokenExpired'],
    ['unauthenticated', false, 'usageAuthenticationFailed'],
    ['unauthenticated', true, 'needsReauth'],
  ])('labels Antigravity usage error %s (reauth %s)', async (errorCode, needsReauth, label) => {
    getUsage.mockResolvedValue({ error_code: errorCode, error: 'quota unavailable', needs_reauth: needsReauth })
    const wrapper = mount(AccountUsageCell, {
      props: { account: makeAccount({ id: 6403 }) },
      global: quotaInfoStub
    })
    await flushPromises()

    expect(wrapper.text()).toContain(`admin.accounts.${label}`)
    expect(wrapper.text().includes('admin.accounts.needsReauth')).toBe(needsReauth)
    wrapper.unmount()
  })

  it('shows the standard API key usage row for a DeepSeek key', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({ platform: 'deepseek', type: 'apikey', credentials: { base_url: 'https://relay.example.invalid' }, extra: {} }),
        todayStatsLoading: true
      },
      global: { stubs: cnUsageCellStubs }
    })

    expect(wrapper.find('.animate-pulse').exists()).toBe(true)
    await wrapper.setProps({
      todayStatsLoading: false,
      todayStats: { requests: 1200, tokens: 75_100_000, cost: 67.83, standard_cost: 67.83, api_equivalent_cost: 71.35, user_cost: 15.63 }
    })
    expect(wrapper.findAll('span').map(badge => badge.text())).toEqual([
      '1.2K req', '75.1M', 'A $71.35', 'U $15.63'
    ])
    expect(wrapper.find('[data-test="cn-balance-cell"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    ['anthropic', 'oauth'], ['anthropic', 'setup-token'], ['gemini', 'oauth'], ['gemini', 'apikey']
  ] as const)('refreshes %s %s snapshots without forcing upstream reads and reuses the new cache', async (platform, type) => {
    const account = makeAccount({ id: 98200 + (platform === 'gemini' ? 10 : 0) + (type === 'oauth' ? 1 : 2), platform, type, extra: {} })
    getUsage.mockResolvedValue({ five_hour: { utilization: 21 }, seven_day: { utilization: 31 }, gemini_shared_daily: { utilization: 31 } })
    const wrapper = mount(AccountUsageCell, { props: { account } })
    await flushPromises()
    expect(getUsage).toHaveBeenCalledTimes(1)
    getUsage.mockResolvedValue({ five_hour: { utilization: 44 }, seven_day: { utilization: 54 }, gemini_shared_daily: { utilization: 54 } })
    const next = { ...account, last_used_at: platform === 'gemini' ? '2026-11-16T10:00:00Z' : null, extra: { passive_usage_7d_utilization: 0.54 } }
    await wrapper.setProps({ account: next })
    await flushPromises()
    expect(getUsage).toHaveBeenCalledTimes(2)
    expect(getUsage).toHaveBeenLastCalledWith(...(platform === 'anthropic' ? [account.id, 'passive', false] : [account.id]))
    expect(wrapper.text()).toContain('54')
    await wrapper.setProps({ account: { ...next, updated_at: 'unrelated', current_concurrency: 3 } })
    await flushPromises()
    expect(getUsage).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('refetches Gemini usage when the account quota tier changes', async () => {
    const account = makeAccount({ id: 98210, platform: 'gemini', type: 'oauth', credentials: { oauth_type: 'google_one', tier_id: 'google_ai_pro' } })
    getUsage.mockResolvedValue({ gemini_shared_daily: { utilization: 31 } })
    const wrapper = mount(AccountUsageCell, { props: { account } })
    await flushPromises()
    expect(getUsage).toHaveBeenCalledTimes(1)
    expect(getUsage).toHaveBeenLastCalledWith(account.id)
    await wrapper.setProps({ account: { ...account, credentials: { ...account.credentials, tier_id: 'google_ai_ultra' } } })
    await flushPromises()
    expect(getUsage).toHaveBeenCalledTimes(2)
    expect(getUsage).toHaveBeenLastCalledWith(account.id)
    wrapper.unmount()
  })

  it.each([
    { batch: false, baseUrl: 'https://generativelanguage.googleapis.com', requests: 1 },
    { batch: true, baseUrl: 'https://generativelanguage.googleapis.com', requests: 1 },
    { batch: false, baseUrl: 'https://relay2.example', requests: 0 },
    { batch: true, baseUrl: 'https://relay2.example', requests: 0 }
  ])('sends $requests usage requests when a relay Gemini base_url becomes $baseUrl (batch $batch)', async ({ batch, baseUrl, requests }) => {
    const requestBatchedUsage = vi.fn()
    const relayAccount = (url: string) => makeAccount({
      id: 98220,
      platform: 'gemini',
      type: 'apikey',
      credentials: { base_url: url, tier_id: 'aistudio_free' }
    })
    const wrapper = mount(AccountUsageCell, {
      props: { account: relayAccount('https://relay.example'), ...(batch ? { requestBatchedUsage } : {}) }
    })
    const calls = () => (batch ? requestBatchedUsage.mock.calls.length : getUsage.mock.calls.length)
    await flushPromises()
    const before = calls()
    await wrapper.setProps({ account: relayAccount(baseUrl) })
    await flushPromises()
    expect(calls() - before).toBe(requests)
    if (!batch && requests) expect(getUsage).toHaveBeenLastCalledWith(98220)
    wrapper.unmount()
  })

  it.each(['anthropic', 'gemini'] as const)('asks the desktop batch manager to refresh %s without force', async (platform) => {
    const account = makeAccount({ id: 98301, platform, extra: {} })
    const requestBatchedUsage = vi.fn()
    const wrapper = mount(AccountUsageCell, { props: { account, requestBatchedUsage } })
    await flushPromises()
    requestBatchedUsage.mockClear()
    await wrapper.setProps({ account: { ...account, last_used_at: '2026-11-16T10:00:00Z' } })
    expect(requestBatchedUsage).toHaveBeenCalledTimes(1)
    expect(requestBatchedUsage).toHaveBeenCalledWith(expect.objectContaining({ id: account.id }), undefined)
    expect(getUsage).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each(['anthropic', 'gemini'] as const)('defers mobile %s snapshot refresh until visible', async (platform) => {
    vi.mocked(window.matchMedia).mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList)
    let notify: IntersectionObserverCallback = () => {}
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) { notify = callback }
      observe() {}
      disconnect() {}
    })
    const account = makeAccount({ id: 98401, platform, extra: {} })
    getUsage.mockResolvedValue({ five_hour: { utilization: 44 }, gemini_shared_daily: { utilization: 44 } })
    const wrapper = mount(AccountUsageCell, { props: { account } })
    try {
      await flushPromises()
      await wrapper.setProps({ account: { ...account, last_used_at: '2026-11-16T10:00:00Z' } })
      expect(getUsage).not.toHaveBeenCalled()
      notify([{ isIntersecting: true }] as IntersectionObserverEntry[], {} as IntersectionObserver)
      await flushPromises()
      expect(getUsage).toHaveBeenCalledTimes(1)
      expect(getUsage).toHaveBeenLastCalledWith(...(platform === 'anthropic' ? [account.id, 'passive', false] : [account.id]))
      await wrapper.setProps({ account: { ...account, last_used_at: '2026-11-16T10:01:00Z' } })
      await flushPromises()
      expect(getUsage).toHaveBeenCalledTimes(2)
    } finally {
      wrapper.unmount()
      vi.unstubAllGlobals()
    }
  })

  it('shows Antigravity local usage and separate API-equivalent and user costs when the upstream query fails', async () => {
    getUsage.mockRejectedValue(new Error('upstream quota unavailable'))
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({ id: 6401 }),
        todayStats: { requests: 56, tokens: 5715898, cost: 2.6253228, api_equivalent_cost: 1.5, user_cost: 0.003426 }
      },
      global: quotaInfoStub
    })
    await flushPromises()
    expect(wrapper.text()).toContain('56 req')
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A $1.50')
    expect(wrapper.find('[title="usage.userBilled"]').text()).toBe('· U $0.00')
    wrapper.unmount()
  })

  it('renders zero local usage without inventing a user cost', async () => {
    getUsage.mockResolvedValue({})
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({ id: 6402 }),
        todayStats: { requests: 0, tokens: 0, cost: 0, api_equivalent_cost: 0 }
      },
      global: quotaInfoStub
    })
    await flushPromises()
    expect(wrapper.text()).toContain('0 req')
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A $0.00')
    expect(wrapper.find('[title="usage.userBilled"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([[1440, '1d'], [10080, '7d'], [43200, '30d']] as const)(
    'renders only the observed OpenAI long window of %i minutes when 5h is a placeholder', async (minutes, label) => {
      const windowStats = { requests: 204, tokens: 518000, standard_cost: 1132.15, cost: 4.98, reference_cost: 898.398006 }
      getUsage.mockResolvedValue({
        long_window_only: true, updated_at: '2026-12-23T14:18:22Z',
        five_hour: { utilization: 0, resets_at: null, remaining_seconds: 0 },
        seven_day: { utilization: 40, window_minutes: minutes, resets_at: '2099-10-25T12:00:00Z',
          window_starts_at: new Date(Date.now() - 3600000).toISOString(),
          window_stats_until: new Date(Date.now() - 5000).toISOString(), window_stats: windowStats }
      })
      const wrapper = mount(AccountUsageCell, {
        props: { account: makeAccount({ id: 9802 + minutes, platform: 'openai' }), compact: true },
        global: { stubs: { AccountQuotaInfo: true } }
      })
      await flushPromises()
      // The countdown text may itself contain '5h', so compare the row labels.
      expect(wrapper.findAllComponents({ name: 'UsageProgressBar' }).map(bar => bar.props('label'))).toEqual([label])
      expect(wrapper.text()).toContain(label)
      expect(wrapper.text()).toContain('40%')
      expect(wrapper.get('[data-test="reference-window-cost"]').text()).toContain('$898.40')
      expect(wrapper.text()).toContain('admin.accounts.usageWindow.quotaObservedAt')
      expect(wrapper.get('time').attributes('datetime')).toBe('2026-12-23T14:18:22Z')
      expect(wrapper.get('time').text()).toBe(formatTimestamp('2026-12-23T14:18:22Z'))
      expect(wrapper.findAll('button')).toHaveLength(3)
      wrapper.unmount()
    }
  )

  it('keeps legacy standard billing and the first three actions in compact OpenAI rows', async () => {
    const windowStats = { requests: 204, tokens: 518000, standard_cost: 3.21, cost: 4.98, user_cost: 4.98, api_equivalent_cost: 8.3 }
    const until = new Date(Date.now() - 5000).toISOString()
    const start = new Date(Date.now() - 3600000).toISOString()
    getUsage.mockResolvedValue({
      five_hour: { utilization: 70, resets_at: '2099-10-20T12:00:00Z', window_starts_at: start, window_stats_until: until, window_stats: windowStats },
      seven_day: { utilization: 41, resets_at: '2099-10-25T12:00:00Z', window_starts_at: start, window_stats_until: until, window_stats: { ...windowStats, standard_cost: 45.67 } }
    })
    const wrapper = mount(AccountUsageCell, {
      props: { account: makeAccount({ id: 9801, platform: 'openai', type: 'oauth' }), compact: true },
      global: quotaInfoStub
    })
    await flushPromises()
    expect(wrapper.text()).toContain('5h')
    expect(wrapper.text()).toContain('70%')
    expect(wrapper.text()).toContain('7d')
    expect(wrapper.text()).toContain('41%')
    expect(wrapper.findAll('[data-test="standard-window-cost"]').map(node => node.text())).toEqual(['Std $3.21', 'Std $45.67'])
    expect(wrapper.text()).toContain('admin.accounts.usageWindow.quotaObservationUnknown')
    expect(wrapper.find('time').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('204 req')
    expect(wrapper.text()).not.toContain('518.0K')
    expect(wrapper.find('[data-test="api-equivalent-cost"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('U $')
    expect(wrapper.findAll('button').map(button => button.text())).toEqual([
      'admin.accounts.usageWindow.activeQuery',
      'admin.accounts.openaiQuotaReset.count',
      'admin.accounts.openaiQuotaReset.reset'
    ])
    expect(getUsage).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it.each([
    { platform: 'openai', type: 'apikey' },
    { platform: 'gemini', type: 'service_account' }
  ] as const)('shows API equivalent for $platform $type while preserving user cost', async ({ platform, type }) => {
    getUsage.mockResolvedValue({})
    const stats = { requests: 1700, tokens: 558800000, cost: 836, user_cost: 1394.83 }
    const wrapper = mount(AccountUsageCell, {
      props: { account: makeAccount({ platform, type }), todayStats: { ...stats, api_equivalent_cost: 1421.375 } },
      global: barStubbed
    })
    await flushPromises()
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A $1421.38')
    expect(wrapper.text().replace(/,/g, '')).toContain('U $1394.83')
    expect(wrapper.text()).not.toContain('A $836.00')

    await wrapper.setProps({ todayStats: { ...stats, api_equivalent_cost: 1421.375, api_equivalent_unpriced_requests: 2 } })
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A ≥$1421.38')
    expect(wrapper.text().replace(/,/g, '')).toContain('U $1394.83')

    await wrapper.setProps({ todayStats: stats })
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A —')
    expect(wrapper.text().replace(/,/g, '')).toContain('U $1394.83')
    wrapper.unmount()
  })

  it.each(['oauth', 'setup-token'] as const)('renders Codex ticket status for OpenAI %s accounts', async (type) => {
    getUsage.mockResolvedValue({})
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: type === 'oauth' ? 9701 : 9702,
          platform: 'openai',
          type,
          codex_turn_tickets: [
            { model: 'gpt-6-astra', ready: true, remaining_seconds: 2520, blocked: false },
            { model: 'gpt-5.6-sol', ready: false, remaining_seconds: 0, blocked: true },
            { model: 'custom-model', ready: false, remaining_seconds: 0, blocked: false },
          ],
        }),
      },
      global: { stubs: {
        OpenAIQuotaResetCell: { template: '<div data-test="quota-reset" />' },
        UsageProgressBar: true,
        AccountQuotaInfo: true,
      } },
    })
    await flushPromises()
    expect(wrapper.text()).toContain('42m00s')
    expect(wrapper.text()).toContain('admin.accounts.openai.codexTurnTicketPaused')
    expect(wrapper.text()).toContain('admin.accounts.openai.codexTurnTicketMissing')
    if (type === 'setup-token') {
      expect(getUsage).not.toHaveBeenCalled()
      expect(wrapper.find('[data-test="quota-reset"]').exists()).toBe(false)
    }
    await wrapper.setProps({ account: { ...wrapper.props('account'), codex_turn_tickets: [] } })
    expect(wrapper.text()).not.toContain('codexTurnTicket')
    expect(wrapper.text()).not.toContain('42m00s')
    wrapper.unmount()
  })

  it('keeps cached Claude quota visible while a replacement batch is loading', async () => {
    const requestBatchedUsage = vi.fn()
    const wrapper = mount(AccountUsageCell, {
      props: { account: makeAccount({ id: 98101, platform: 'anthropic', type: 'oauth' }), requestBatchedUsage,
        batchedUsage: { five_hour: { utilization: 21 } }, batchedUsageLoading: false },
      global: { stubs: { UsageProgressBar: { props: ['utilization'], template: '<div data-test="quota">{{ utilization }}</div>' }, AccountQuotaInfo: true } }
    })
    await flushPromises()
    const quota = wrapper.get('[data-test="quota"]').element
    await wrapper.setProps({ batchedUsageLoading: true })
    expect(wrapper.get('[data-test="quota"]').text()).toBe('21')
    expect(wrapper.get('[data-test="quota"]').element).toBe(quota)
    expect(wrapper.find('.animate-pulse').exists()).toBe(false)
    expect(wrapper.attributes('aria-busy')).toBe('true')
    await wrapper.setProps({ batchedUsage: { five_hour: { utilization: 44 } }, batchedUsageLoading: false })
    expect(wrapper.get('[data-test="quota"]').text()).toBe('44')
    expect(wrapper.get('[data-test="quota"]').element).toBe(quota)
    wrapper.unmount()
  })

  it('renders eligible Ollama Cloud state and forwards query updates', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9001,
          platform: 'openai',
          type: 'apikey',
          ollama_cloud_usage: {
            account_id: 9001,
            eligible: true,
            configured: true,
            auto_refresh_enabled: true,
            encryption_key_configured: true,
            snapshot: {
              status: 'ok',
              last_attempt_at: '2026-07-23T00:00:00Z',
              next_refresh_at: '2026-07-23T01:00:00Z',
              data: {
                five_hour: { used_percent: 12 },
                seven_day: { used_percent: 34 }
              }
            }
          }
        })
      },
      global: {
        stubs: {
          OllamaCloudUsageCell: {
            props: ['account'],
            emits: ['updated'],
            template: '<button data-test="embedded-ollama" @click="$emit(\'updated\', { ...account.ollama_cloud_usage, auto_refresh_enabled: false })">{{ account.ollama_cloud_usage.snapshot.data.five_hour.used_percent }}</button>'
          },
          UsageProgressBar: true,
          AccountQuotaInfo: true
        }
      }
    })

    expect(wrapper.get('[data-test="embedded-ollama"]').text()).toBe('12')
    expect(getUsage).not.toHaveBeenCalled()

    await wrapper.get('[data-test="embedded-ollama"]').trigger('click')

    const updatedAccount = wrapper.emitted<Account[]>('account-updated')?.[0]?.[0]
    expect(updatedAccount?.id).toBe(9001)
    expect(updatedAccount?.ollama_cloud_usage?.auto_refresh_enabled).toBe(false)
  })

  it.each(['kimi', 'zhipu', 'deepseek', 'minimax'] as const)(
    '%s apikey 账号 Ollama Cloud eligible 时渲染 Ollama 用量单元格并跳过 CN 子单元格',
    async (platform) => {
      const wrapper = mount(AccountUsageCell, {
        props: {
          account: makeAccount({
            id: 9002,
            platform,
            type: 'apikey',
            credentials: { account_mode: 'coding' },
            ollama_cloud_usage: makeOllamaUsage(9002)
          })
        },
        global: {
          stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
        }
      })

      await flushPromises()

      expect(wrapper.find('[data-test="embedded-ollama"]').exists()).toBe(true)
      expect(wrapper.find('[data-test="cn-quota-cell"]').exists()).toBe(false)
      expect(wrapper.find('[data-test="cn-balance-cell"]').exists()).toBe(false)
      expect(wrapper.find('div[title="admin.accounts.cnProviders.noBalanceEndpoint"]').exists()).toBe(false)
      expect(getUsage).not.toHaveBeenCalled()
    }
  )

  it('CN 平台 Ollama Cloud eligible 账号的用量更新经 account-updated 透传', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9003,
          platform: 'kimi',
          type: 'apikey',
          credentials: { account_mode: 'coding' },
          ollama_cloud_usage: makeOllamaUsage(9003)
        })
      },
      global: {
        stubs: {
          ...cnUsageCellStubs,
          OllamaCloudUsageCell: {
            props: ['account'],
            emits: ['updated'],
            template: '<button data-test="embedded-ollama" @click="$emit(\'updated\', { ...account.ollama_cloud_usage, auto_refresh_enabled: false })" />'
          },
          UsageProgressBar: true,
          AccountQuotaInfo: true
        }
      }
    })

    await wrapper.get('[data-test="embedded-ollama"]').trigger('click')

    const updatedAccount = wrapper.emitted<Account[]>('account-updated')?.[0]?.[0]
    expect(updatedAccount?.id).toBe(9003)
    expect(updatedAccount?.ollama_cloud_usage?.auto_refresh_enabled).toBe(false)
  })

  it.each([
    { name: '无 ollama_cloud_usage', usage: undefined },
    { name: 'eligible=false', usage: makeOllamaUsage(9004, { eligible: false }) }
  ])('普通 kimi apikey 账号（$name）仍渲染 CN 子单元格', async ({ usage }) => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9004,
          platform: 'kimi',
          type: 'apikey',
          credentials: { account_mode: 'coding' },
          ollama_cloud_usage: usage
        })
      },
      global: {
        stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-test="cn-quota-cell"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="cn-balance-cell"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="embedded-ollama"]').exists()).toBe(false)
  })

  // ollama_cloud 本体平台：eligible 由后端下发，api key 账号走通用 apikey 根
  // 分支（OllamaCloudUsageCell + today-stats），不进滚动用量窗口根分支，也不
  // 拉取通用 /usage（后端对 apikey 账号一律拒绝）。
  it('ollama_cloud apikey eligible 渲染 OllamaCloudUsageCell 且不经 /usage 拉取', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9100,
          platform: 'ollama_cloud',
          type: 'apikey',
          ollama_cloud_usage: makeOllamaUsage(9100)
        })
      },
      global: {
        stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-test="embedded-ollama"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="cn-quota-cell"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="cn-balance-cell"]').exists()).toBe(false)
    expect(getUsage).not.toHaveBeenCalled()
  })

  it('ollama_cloud apikey 账号（无 ollama_cloud_usage）渲染占位而非 CN quota 格', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9101,
          platform: 'ollama_cloud',
          type: 'apikey',
          ollama_cloud_usage: undefined
        })
      },
      global: {
        stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-test="embedded-ollama"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="cn-quota-cell"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="cn-balance-cell"]').exists()).toBe(false)
    expect(getUsage).not.toHaveBeenCalled()
  })

  // 不合格（如反代 base_url）：后端也下发 state（带 eligible_reason），cell
  // 照常挂载以展示可解释提示，而不是空白占位。
  it('ollama_cloud apikey 账号（eligible=false）仍渲染 OllamaCloudUsageCell 展示原因', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9102,
          platform: 'ollama_cloud',
          type: 'apikey',
          ollama_cloud_usage: makeOllamaUsage(9102, {
            eligible: false,
            eligible_reason: 'unsupported_base_url'
          })
        })
      },
      global: {
        stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-test="embedded-ollama"]').exists()).toBe(true)
    expect(getUsage).not.toHaveBeenCalled()
  })

  it.each(['opencode_go', 'kimi', 'zhipu', 'deepseek', 'minimax'] as const)(
    '%s 平台 OpenCode Go eligible 时只渲染 OpenCode 用量单元格并跳过 CN 子单元格',
    async (platform) => {
      const wrapper = mount(AccountUsageCell, {
        props: {
          account: makeAccount({
            id: 9100,
            platform,
            type: 'apikey',
            credentials: { account_mode: platform === 'opencode_go' ? 'go' : 'coding' },
            opencode_go_usage: makeOpenCodeGoUsage(9100)
          })
        },
        global: {
          stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
        }
      })

      await flushPromises()

      // 同一账号只渲染一次 OpenCode 用量单元格
      expect(wrapper.findAll('[data-test="opencode-go-cell"]')).toHaveLength(1)
      expect(wrapper.find('[data-test="cn-quota-cell"]').exists()).toBe(false)
      expect(wrapper.find('[data-test="cn-balance-cell"]').exists()).toBe(false)
      expect(wrapper.find('[data-test="embedded-ollama"]').exists()).toBe(false)
      expect(wrapper.find('div[title="admin.accounts.cnProviders.noBalanceEndpoint"]').exists()).toBe(false)
      expect(getUsage).not.toHaveBeenCalled()
    }
  )

  it.each([
    { name: 'opencode_go（go 模式）', platform: 'opencode_go' as const, mode: 'go' },
    { name: 'kimi（coding 模式）', platform: 'kimi' as const, mode: 'coding' }
  ])('OpenCode Go 不合格时（$name）仍渲染 CN 子单元格', async ({ platform, mode }) => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9101,
          platform,
          type: 'apikey',
          credentials: { account_mode: mode },
          opencode_go_usage: makeOpenCodeGoUsage(9101, { eligible: false })
        })
      },
      global: {
        stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-test="cn-quota-cell"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-test="opencode-go-cell"]')).toHaveLength(0)
  })

  it('openai apikey 挂载 OpenCode Go 时在非 CN 分支渲染一次且不渲染占位符', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9102,
          platform: 'openai',
          type: 'apikey',
          opencode_go_usage: makeOpenCodeGoUsage(9102)
        })
      },
      global: {
        stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
      }
    })

    await flushPromises()

    expect(wrapper.findAll('[data-test="opencode-go-cell"]')).toHaveLength(1)
    expect(wrapper.find('[data-test="cn-quota-cell"]').exists()).toBe(false)
    // 用量单元格已渲染时不再叠加 `-` 占位符
    expect(wrapper.text()).not.toContain('-')
  })

  it('Command Code 账号渲染额度与积分余额单元格', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9103,
          platform: 'command_code',
          type: 'apikey',
          credentials: { api_key: 'user_test_key', account_mode: 'payg' }
        })
      },
      global: {
        stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-test="cn-quota-cell"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="cn-balance-cell"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('-')
  })

  it('自定义中转的 Command Code 账号没有可查的用量接口，显示占位符', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9105,
          platform: 'command_code',
          type: 'apikey',
          credentials: { api_key: 'user_test_key', account_mode: 'payg', base_url: 'https://relay.example.com/v1' }
        })
      },
      global: {
        stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
      }
    })

    await flushPromises()

    expect(wrapper.find('div[title="admin.accounts.cnProviders.noBalanceEndpoint"]').exists()).toBe(true)
  })

  it('Cline 账号渲染 ClinePass 窗口与积分余额单元格', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9104,
          platform: 'cline',
          type: 'apikey',
          credentials: { api_key: 'sk-cline' }
        })
      },
      global: {
        stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-test="cn-quota-cell"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="cn-balance-cell"]').exists()).toBe(true)
    // 子单元格可见时不显示 `-` 占位符（按量账号与订阅账号用同一套单元格）。
    expect(wrapper.text()).not.toContain('-')
  })

  it('Mistral 官方端点账号渲染月度预算窗口与剩余额度单元格，自定义中转显示占位符', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9106,
          platform: 'mistral',
          type: 'apikey',
          credentials: { api_key: 'mstrl_test', base_url: 'https://api.mistral.ai/v1' }
        })
      },
      global: {
        stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-test="cn-quota-cell"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="cn-balance-cell"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('-')

    const relayWrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 9107,
          platform: 'mistral',
          type: 'apikey',
          credentials: { api_key: 'mstrl_test', base_url: 'https://relay.example.com/v1' }
        })
      },
      global: {
        stubs: { ...cnUsageCellStubs, UsageProgressBar: true, AccountQuotaInfo: true }
      }
    })

    await flushPromises()

    expect(relayWrapper.find('div[title="admin.accounts.cnProviders.noBalanceEndpoint"]').exists()).toBe(true)
  })

  it('Antigravity 图片用量会聚合新旧 image 模型', async () => {
    getUsage.mockResolvedValue({
      antigravity_quota: {
        'gemini-2.5-flash-image': {
          utilization: 45,
          reset_time: '2026-03-01T11:00:00Z'
        },
        'gemini-3.1-flash-image': {
          utilization: 20,
          reset_time: '2026-03-01T10:00:00Z'
        },
        'gemini-3-pro-image': {
          utilization: 70,
          reset_time: '2026-03-01T09:00:00Z'
        }
      }
    })

    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 1001,
          platform: 'antigravity',
          type: 'oauth',
          extra: {}
        })
      },
      global: barGlobal('label', 'utilization', 'resetsAt')
    })

    await flushPromises()

    expect(wrapper.text()).toContain('admin.accounts.usageWindow.gemini3Image|70|2026-03-01T09:00:00Z')
  })

  it('Antigravity shows the 5-hour and weekly window of each quota group when the summary is present', async () => {
    getUsage.mockResolvedValue({
      antigravity_quota: {
        'gemini-3-flash': { utilization: 99, reset_time: '2026-11-11T15:52:48Z' }
      },
      antigravity_quota_groups: [
        {
          key: 'gemini',
          name: 'Gemini Models',
          windows: [
            { window: '5h', utilization: 60, resets_at: '2026-11-04T20:52:48Z' },
            { window: 'weekly', utilization: 25, resets_at: '2026-11-11T15:52:48Z' }
          ]
        },
        {
          key: '3p',
          name: 'Claude and GPT models',
          windows: [
            { window: '5h', utilization: 0, resets_at: null },
            { window: 'weekly', utilization: 10, resets_at: '2026-11-11T15:52:48Z' }
          ]
        },
        {
          key: 'gemini-argon-wtu',
          name: 'Gemini 4 Argon',
          windows: [{ window: 'weekly', utilization: 20, resets_at: '2026-11-11T17:11:15Z' }]
        }
      ]
    })

    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({ id: 1003, platform: 'antigravity', type: 'oauth', extra: {} })
      },
      global: barGlobal('label', 'utilization', 'resetsAt')
    })

    await flushPromises()

    const bars = wrapper.findAll('.usage-bar').map((bar) => bar.text())
    expect(bars).toEqual([
      'admin.accounts.usageWindow.antigravityGemini5h|60|2026-11-04T20:52:48Z',
      'admin.accounts.usageWindow.antigravityGeminiWeekly|25|2026-11-11T15:52:48Z',
      'admin.accounts.usageWindow.antigravityOther5h|0|',
      'admin.accounts.usageWindow.antigravityOtherWeekly|10|2026-11-11T15:52:48Z',
      // Pro plans' separate Argon quota is its own row, not a second Claude/GPT week.
      'admin.accounts.usageWindow.antigravityArgonWeekly|20|2026-11-11T17:11:15Z'
    ])
    // The per-model figure (one tighter window per model) is not shown next to the real windows.
    expect(wrapper.text()).not.toContain('gemini3Flash')
  })

  it('Antigravity query button refreshes past the server cache', async () => {
    const first = {
      antigravity_quota_groups: [
        { key: '3p', name: 'Claude and GPT models', windows: [{ window: 'weekly', utilization: 100, resets_at: '2026-11-12T03:39:37Z' }] }
      ]
    }
    const upgraded = {
      antigravity_quota_groups: [
        { key: '3p', name: 'Claude and GPT models', windows: [{ window: 'weekly', utilization: 0, resets_at: '2026-11-14T21:22:49Z' }] }
      ]
    }
    getUsage.mockResolvedValueOnce(first).mockResolvedValueOnce(upgraded)

    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({ id: 1006, platform: 'antigravity', type: 'oauth', extra: {} })
      },
      global: barGlobal('label', 'utilization', 'resetsAt')
    })
    await flushPromises()
    expect(wrapper.find('.usage-bar').text()).toContain('|100|')

    const button = wrapper.find('[data-testid="antigravity-active-query"]')
    expect(button.exists()).toBe(true)
    expect(button.text()).toContain('admin.accounts.usageWindow.activeQuery')
    await button.trigger('click')
    await flushPromises()

    // An active query that bypasses the cache (an upgrade or reset shows at once).
    expect(getUsage).toHaveBeenLastCalledWith(1006, 'active', true)
    expect(wrapper.find('.usage-bar').text()).toContain('|0|2026-11-14T21:22:49Z')
  })

  it.each([
    { id: 9801, reset: '', initial: null, reopened: null },
    { id: 9802, reset: '2026-10-18T11:00:00Z', initial: '3h 0m', reopened: '2h 0m' }
  ])('Antigravity 重新进入页面不生成满额倒计时，保留不足 1% 用量的真实时间 ($id)', async ({ id, reset, initial, reopened }) => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-18T08:00:00Z'))
    getUsage.mockResolvedValue({
      antigravity_quota: { 'gemini-3-flash': { utilization: 0, reset_time: reset } }
    })
    const open = () => mount(AccountUsageCell, {
      props: { account: makeAccount({ id }) },
      global: quotaInfoStub
    })
    let wrapper = open()
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('0%')
      if (initial) expect(wrapper.text()).toContain(initial)
      else expect(wrapper.text()).not.toMatch(/\d+h \d+m/)
      wrapper.unmount()
      vi.setSystemTime(new Date('2026-10-18T09:00:00Z'))
      wrapper = open()
      await flushPromises()
      expect(getUsage).toHaveBeenCalledTimes(2)
      if (reopened) expect(wrapper.text()).toContain(reopened)
      else expect(wrapper.text()).not.toMatch(/\d+h \d+m/)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('Antigravity 会显示 AI Credits 余额信息', async () => {
    getUsage.mockResolvedValue({
      ai_credits: [
        {
          credit_type: 'GOOGLE_ONE_AI',
          amount: 25,
          minimum_balance: 5
        }
      ]
    })

    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 1002,
          platform: 'antigravity',
          type: 'oauth',
          extra: {}
        })
      },
      global: barStubbed
    })

    await flushPromises()

    expect(wrapper.text()).toContain('admin.accounts.aiCreditsBalance')
    expect(wrapper.text()).toContain('25')
  })


  describe('OpenAI quota freshness', () => {
    const observedAt = '2026-11-11T03:33:55Z'
    const snapshot = (): AccountUsageInfo => ({
      source: 'passive',
      updated_at: observedAt,
      five_hour: null,
      seven_day: { utilization: 100, resets_at: null, remaining_seconds: 0 },
      seven_day_sonnet: null
    })
    const stubs = {
      UsageProgressBar: usageBar('label', 'utilization'),
      OpenAIQuotaResetCell: { template: '<div><slot name="pre-actions" /></div>' }
    }

    it('distinguishes a missing short window from a genuine 0% short window in batched data', async () => {
      const wrapper = mount(AccountUsageCell, {
        props: { account: makeAccount({ id: 8100, platform: 'openai' }), requestBatchedUsage: vi.fn(), batchedUsage: snapshot() },
        global: { stubs }
      })
      await flushPromises()
      expect(wrapper.findAll('.usage-bar').map(bar => bar.text())).toEqual(['7d|100'])
      await wrapper.setProps({ batchedUsage: {
        ...snapshot(), long_window_only: false,
        five_hour: { utilization: 0, window_minutes: 300, remaining_seconds: 0, resets_at: null }
      } })
      await flushPromises()
      expect(wrapper.findAll('.usage-bar').map(bar => bar.text())).toEqual(['5h|0', '7d|100'])
      wrapper.unmount()
    })

    it('marks a degraded HTTP 200 response as failed without hiding the last observation', async () => {
      getUsage.mockResolvedValue({
        ...snapshot(),
        error_code: 'quota_refresh_failed',
        error: 'Could not refresh quota'
      })
      const wrapper = mount(AccountUsageCell, {
        props: { account: makeAccount({ id: 8101, platform: 'openai', type: 'oauth' }) },
        global: { stubs }
      })
      await flushPromises()
      expect(wrapper.get('[role="alert"]').text()).toContain('quotaRefreshFailedCached')
      expect(wrapper.text()).toContain('7d|100')
      expect(wrapper.get('time').attributes('datetime')).toBe(observedAt)
      wrapper.unmount()
    })

    it('shows a failed manual refresh and clears the warning only after a successful retry', async () => {
      getUsage.mockResolvedValueOnce(snapshot()).mockRejectedValueOnce(new Error('401'))
      const wrapper = mount(AccountUsageCell, {
        props: { account: makeAccount({ id: 8102, platform: 'openai', type: 'oauth' }) },
        global: { stubs }
      })
      await flushPromises()
      await wrapper.get('button').trigger('click')
      await flushPromises()
      expect(getUsage).toHaveBeenLastCalledWith(8102, 'active', true)
      expect(wrapper.get('[role="alert"]').text()).toContain('quotaRefreshFailedCached')
      expect(wrapper.text()).toContain('7d|100')
      expect(wrapper.get('time').attributes('datetime')).toBe(observedAt)

      const refreshedAt = '2026-11-12T15:08:56Z'
      getUsage.mockResolvedValueOnce({
        ...snapshot(), source: 'active', updated_at: refreshedAt,
        seven_day: { utilization: 0, resets_at: null, remaining_seconds: 0 }
      })
      await wrapper.get('button').trigger('click')
      await flushPromises()
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      expect(wrapper.text()).toContain('7d|0')
      expect(wrapper.get('time').attributes('datetime')).toBe(refreshedAt)
      wrapper.unmount()
    })

    it('shows batch refresh failure alongside the retained snapshot', async () => {
      const wrapper = mount(AccountUsageCell, {
        props: {
          account: makeAccount({ id: 8103, platform: 'openai', type: 'oauth' }),
          batchedUsage: snapshot(), batchedUsageError: 'Failed', requestBatchedUsage: vi.fn()
        },
        global: { stubs }
      })
      await flushPromises()
      expect(wrapper.get('[role="alert"]').text()).toContain('quotaRefreshFailedCached')
      expect(wrapper.get('time').attributes('datetime')).toBe(observedAt)
      await wrapper.setProps({ compact: true })
      expect(wrapper.get('time').attributes('datetime')).toBe(observedAt)
      await wrapper.setProps({ batchedUsage: { ...snapshot(), updated_at: null } })
      expect(wrapper.find('time').exists()).toBe(false)
      expect(wrapper.text()).toContain('admin.accounts.usageWindow.quotaObservationUnknown')
      wrapper.unmount()
    })

    it('shows local usage with an unknown percentage when no quota has been fetched', async () => {
      getUsage.mockResolvedValue({
        ...snapshot(), updated_at: null,
        seven_day: {
          utilization: 0,
          utilization_unknown: true,
          resets_at: null,
          remaining_seconds: 0,
          window_stats: { requests: 2, tokens: 100, cost: 0, standard_cost: 0, user_cost: 0 }
        },
        error_code: 'quota_refresh_failed', error: 'Could not refresh quota'
      })
      const wrapper = mount(AccountUsageCell, {
        props: { account: makeAccount({ id: 8104, platform: 'openai', type: 'oauth' }) },
        global: { stubs: { OpenAIQuotaResetCell: stubs.OpenAIQuotaResetCell } }
      })
      await flushPromises()
      expect(wrapper.get('[role="alert"]').text()).toContain('quotaRefreshFailedUnknown')
      expect(wrapper.find('time').exists()).toBe(false)
      expect(wrapper.text()).toContain('2 req')
      expect(wrapper.text()).toContain('—')
      expect(wrapper.text()).not.toContain('0%')
      expect(wrapper.text()).not.toContain('usage.resetNow')
      await wrapper.setProps({ compact: true })
      expect(wrapper.text()).not.toContain('admin.accounts.usageWindow.quotaObservedAt')
      expect(wrapper.text()).not.toContain('admin.accounts.usageWindow.quotaObservationUnknown')
      wrapper.unmount()
    })
  })

  it.each<[string, Partial<Account>, number, number, number, string | null, string | null]>([
    ['快照已过期时首屏会重新请求 usage', { id: 2000, extra: {
      codex_usage_updated_at: '2026-03-07T00:00:00Z',
      codex_5h_used_percent: 12,
      codex_5h_reset_at: '2026-03-08T12:00:00Z',
      codex_7d_used_percent: 34,
      codex_7d_reset_at: '2026-03-13T12:00:00Z'
    } }, 15, 77, 300, '2026-03-08T12:00:00Z', '2026-03-13T12:00:00Z'],
    // 单一数据源：始终使用 /usage API 返回值，忽略 codex 快照
    ['有 codex 快照时仍然使用 /usage API 数据渲染', { id: 2001, extra: {
      codex_usage_updated_at: '2099-03-07T10:00:00Z',
      codex_5h_used_percent: 12,
      codex_5h_reset_at: '2099-03-07T12:00:00Z',
      codex_7d_used_percent: 34,
      codex_7d_reset_at: '2099-03-13T12:00:00Z'
    } }, 18, 36, 900, '2099-03-07T12:00:00Z', '2099-03-13T12:00:00Z'],
    ['无 codex 快照时会回退显示 usage 接口窗口', { id: 2002, extra: {} }, 0, 0, 27700, null, null],
    ['已限额时显示 /usage API 返回的限额数据', {
      id: 2004,
      rate_limit_reset_at: '2099-03-07T12:00:00Z',
      extra: { codex_5h_used_percent: 0, codex_7d_used_percent: 0 }
    }, 100, 100, 106540000, '2026-03-07T12:00:00Z', '2026-03-13T12:00:00Z']
  ])('OpenAI OAuth %s', async (_title, overrides, fiveHour, sevenDay, tokens, fiveHourReset, sevenDayReset) => {
    const quotaWindow = (utilization: number, resets_at: string | null) => ({
      utilization, resets_at, remaining_seconds: 3600,
      window_stats: { requests: 3, tokens, cost: 0.03, standard_cost: 0.03, user_cost: 0.03 }
    })
    getUsage.mockResolvedValue({ five_hour: quotaWindow(fiveHour, fiveHourReset), seven_day: quotaWindow(sevenDay, sevenDayReset) })

    const wrapper = mount(AccountUsageCell, {
      props: { account: makeAccount({ platform: 'openai', type: 'oauth', ...overrides }) },
      global: barGlobal('label', 'utilization', 'windowStats?.tokens')
    })

    await flushPromises()

    expect(getUsage).toHaveBeenCalledWith(overrides.id)
    expect(wrapper.text()).toContain(`5h|${fiveHour}|${tokens}`)
    expect(wrapper.text()).toContain(`7d|${sevenDay}|${tokens}`)
  })

  it.each(['oauth', 'setup-token'] as const)('Claude %s 分别估算 5h 和 7d，不混用模型专属窗口费用', async (type) => {
    getUsage.mockResolvedValue({
      five_hour: {
        utilization: 25, resets_at: null, remaining_seconds: 0,
        window_stats: { requests: 1, tokens: 100, cost: 2, user_cost: 20 }
      },
      seven_day: {
        utilization: 40, resets_at: null, remaining_seconds: 0,
        window_stats: { requests: 2, tokens: 200, cost: 12, user_cost: 120 }
      },
      seven_day_sonnet: { utilization: 50, resets_at: null, remaining_seconds: 0 },
      seven_day_fable: { utilization: 60, resets_at: null, remaining_seconds: 0 }
    })
    const wrapper = mount(AccountUsageCell, {
      props: { account: makeAccount({ id: type === 'oauth' ? 6761 : 6762, platform: 'anthropic', type }) },
      global: {
        stubs: {
          UsageProgressBar: usageBar('label', 'windowStats?.cost ?? "none"', 'estimatedTotalCost ?? "none"'),
          ClaudeResetCreditsCell: true
        }
      }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('5h|2|8')
    expect(wrapper.text()).toContain('7d|12|30')
    expect(wrapper.text()).toContain('7d S|none|none')
    expect(wrapper.text()).toContain('7d F|none|none')
    wrapper.unmount()
  })

  it.each([
    { utilization: 0, cost: 12 },
    { utilization: -1, cost: 12 },
    { utilization: Number.NaN, cost: 12 },
    { utilization: Number.POSITIVE_INFINITY, cost: 12 },
    { utilization: 40, cost: 0 },
    { utilization: 40, cost: -1 },
    { utilization: 40, cost: Number.POSITIVE_INFINITY },
    { utilization: 40, cost: undefined },
    { utilization: undefined, cost: 12 }
  ])('Claude 缺少有效费用或使用率时隐藏估算 (%o)', async ({ utilization, cost }) => {
    const window = {
      utilization, resets_at: null, remaining_seconds: 0,
      window_stats: { requests: 1, tokens: 100, cost }
    }
    getUsage.mockResolvedValue({ five_hour: window, seven_day: window })
    const wrapper = mount(AccountUsageCell, {
      props: { account: makeAccount({ id: 6763, platform: 'anthropic', type: 'setup-token' }) },
      global: {
        stubs: {
          UsageProgressBar: usageBar('label', 'estimatedTotalCost ?? "none"'),
          ClaudeResetCreditsCell: true
        }
      }
    })
    await flushPromises()
    expect(wrapper.text()).toContain('5h|none')
    expect(wrapper.text()).toContain('7d|none')
    wrapper.unmount()
  })

  it('仅为 OpenAI OAuth 7d 窗口计算预计总费用', async () => {
    getUsage.mockResolvedValue({
      five_hour: {
        utilization: 25,
        resets_at: null,
        remaining_seconds: 0,
        window_stats: { requests: 1, tokens: 100, cost: 2 }
      },
      seven_day: {
        utilization: 40,
        resets_at: null,
        remaining_seconds: 0,
        window_stats: { requests: 2, tokens: 200, cost: 8, api_equivalent_cost: 12 }
      }
    })

    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({ id: 6752, platform: 'openai', type: 'oauth' })
      },
      global: barGlobal('label', 'estimatedTotalCost ?? "none"')
    })

    await flushPromises()

    expect(wrapper.text()).toContain('5h|none')
    expect(wrapper.text()).toContain('7d|none')
  })

  it.each([
    { id: 6790, utilization: 40, api_equivalent_cost: undefined, api_equivalent_unpriced_requests: 0 },
    { id: 6791, utilization: 40, api_equivalent_cost: null, api_equivalent_unpriced_requests: 2 },
    { id: 6792, utilization: 40, api_equivalent_cost: 12, api_equivalent_unpriced_requests: 2 },
    { id: 6801, utilization: 0, api_equivalent_cost: 12 },
    { id: 6802, utilization: -1, api_equivalent_cost: 12 },
    { id: 6803, utilization: Number.NaN, api_equivalent_cost: 12 },
    { id: 6804, utilization: 40, api_equivalent_cost: 0 },
    { id: 6805, utilization: 40, api_equivalent_cost: Number.POSITIVE_INFINITY }
  ])('hides the OpenAI weekly forecast when its inputs are invalid or incomplete (%o)', async ({ id, utilization, ...costStats }) => {
    getUsage.mockResolvedValue({
      seven_day: {
        utilization, resets_at: null, remaining_seconds: 0,
        window_stats: { requests: 2, tokens: 200, cost: 8, ...costStats }
      }
    })
    const wrapper = mount(AccountUsageCell, {
      props: { account: makeAccount({ id, platform: 'openai', type: 'oauth' }) },
      global: barGlobal('label', 'estimatedTotalCost ?? "none"')
    })
    await flushPromises()
    expect(wrapper.text()).toContain('7d|none')
    expect(wrapper.text()).not.toMatch(/Infinity|NaN/)
    wrapper.unmount()
  })

  it('OpenAI OAuth 有现成快照时，手动刷新信号会触发 usage 重拉', async () => {
    getUsage.mockResolvedValue({
      five_hour: {
        utilization: 18,
        resets_at: '2099-03-07T12:00:00Z',
        remaining_seconds: 3600,
        window_stats: {
          requests: 9,
          tokens: 900,
          cost: 0.09,
          standard_cost: 0.09,
          user_cost: 0.09
        }
      },
      seven_day: {
        utilization: 36,
        resets_at: '2099-03-13T12:00:00Z',
        remaining_seconds: 3600,
        window_stats: {
          requests: 9,
          tokens: 900,
          cost: 0.09,
          standard_cost: 0.09,
          user_cost: 0.09
        }
      }
    })

    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 2010,
          platform: 'openai',
          type: 'oauth',
          extra: {
            codex_usage_updated_at: '2099-03-07T10:00:00Z',
            codex_5h_used_percent: 12,
            codex_5h_reset_at: '2099-03-07T12:00:00Z',
            codex_7d_used_percent: 34,
            codex_7d_reset_at: '2099-03-13T12:00:00Z'
          },
          rate_limit_reset_at: null
        }),
        manualRefreshToken: 0
      },
      global: barGlobal('label', 'utilization', 'windowStats?.tokens')
    })

    await flushPromises()
    // mount 时已经拉取一次
    expect(getUsage).toHaveBeenCalledTimes(1)

    await wrapper.setProps({ manualRefreshToken: 1 })
    await flushPromises()

    // 手动刷新再拉一次
    expect(getUsage).toHaveBeenCalledTimes(2)
    expect(getUsage).toHaveBeenCalledWith(2010)
    // 单一数据源：始终使用 /usage API 值
    expect(wrapper.text()).toContain('5h|18|900')
  })

  it('OpenAI OAuth 在行数据刷新但仍无 codex 快照时会重新拉取 usage', async () => {
    const usage = (tokens: number) => ({
      five_hour: { utilization: 0, resets_at: null, remaining_seconds: 0, window_stats: { requests: 1, tokens, cost: 0.01 } },
      seven_day: null
    })
    getUsage.mockResolvedValueOnce(usage(100)).mockResolvedValueOnce(usage(200))
    const account = makeAccount({ id: 2003, platform: 'openai', type: 'oauth', updated_at: '2026-03-07T10:00:00Z', extra: {} })
    const wrapper = mount(AccountUsageCell, { props: { account }, global: barGlobal('label', 'utilization', 'windowStats?.tokens') })

    await flushPromises()
    expect(wrapper.text()).toContain('5h|0|100')
    expect(getUsage).toHaveBeenCalledTimes(1)

    await wrapper.setProps({ account: { ...account, updated_at: '2026-03-07T10:01:00Z' } })
    await flushPromises()
    expect(getUsage).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('5h|0|200')
  })

  it('OpenAI 重置响应更新账号行后重新拉取 usage', async () => {
    getUsage.mockResolvedValue({
      five_hour: {
        utilization: 0,
        resets_at: null,
        remaining_seconds: 0
      },
      seven_day: null
    })
    const account = makeAccount({
      id: 2004,
      platform: 'openai',
      type: 'oauth',
      updated_at: '2026-03-07T10:00:00Z',
      extra: {}
    })
    const wrapper = mount(AccountUsageCell, {
      props: { account },
      global: {
        stubs: {
          UsageProgressBar: true,
          AccountQuotaInfo: true,
          OpenAIQuotaResetCell: {
            props: ['account'],
            emits: ['account-updated'],
            template: '<button data-test="quota-reset-result" @click="$emit(\'account-updated\', { ...account, updated_at: \'2026-03-07T10:01:00Z\' })" />'
          }
        }
      }
    })

    await flushPromises()
    expect(getUsage).toHaveBeenCalledTimes(1)

    await wrapper.get('[data-test="quota-reset-result"]').trigger('click')
    const updatedAccount = wrapper.emitted<Account[]>('account-updated')?.[0]?.[0]
    expect(updatedAccount?.updated_at).toBe('2026-03-07T10:01:00Z')

    await wrapper.setProps({ account: updatedAccount as Account })
    await flushPromises()

    expect(getUsage).toHaveBeenCalledTimes(2)
  })

  it('issue1100: persisted OpenAI Key contract completes loading and distinguishes unpriced API-equivalent usage', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({ id: 1100, platform: 'openai', type: 'apikey' }),
        todayStats: null,
        todayStatsLoading: true
      },
      global: barStubbed
    })
    expect(wrapper.find('.animate-pulse').exists()).toBe(true)
    // Go validates this same contract against migrated PostgreSQL and handlers.
    await wrapper.setProps({ todayStats: usageChain.today, todayStatsLoading: false })
    await flushPromises()
    expect(wrapper.find('.animate-pulse').exists()).toBe(false)
    expect(wrapper.text()).toContain('100')
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A —')
    expect(wrapper.get('[data-test="api-equivalent-cost"]').attributes('title')).toContain('usage.apiEquivalentUnpriced')
    expect(wrapper.text()).toContain('U $3.00')
    expect(getUsage).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('Key 账号会展示 today stats 徽章并带 A/U 提示', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 3001,
          platform: 'anthropic',
          type: 'apikey'
        }),
        todayStats: {
          requests: 1_000_000,
          tokens: 1_000_000_000,
          cost: 9,
          api_equivalent_cost: 12.345,
          standard_cost: 12.345,
          user_cost: 6.789
        }
      },
      global: barStubbed
    })

    await flushPromises()

    expect(wrapper.text()).toContain('1.0M req')
    expect(wrapper.text()).toContain('1.0B')
    expect(wrapper.text()).toContain('A $12.35')
    expect(wrapper.text()).toContain('U $6.79')

    const badges = wrapper.findAll('span[title]')
    expect(badges.some(node => node.attributes('title') === 'usage.apiEquivalentCostTooltip')).toBe(true)
    expect(badges.some(node => node.attributes('title') === 'usage.userBilled')).toBe(true)
  })

  async function mountGrok(id: number, usage: object, shown: string[] | null, todayStats?: object) {
    getUsage.mockResolvedValue(usage)
    const wrapper = mount(AccountUsageCell, {
      props: { account: makeAccount({ id, platform: 'grok', type: 'oauth', extra: {} }), todayStats: todayStats as never },
      global: shown ? barGlobal(...shown) : barStubbed
    })
    await flushPromises()
    return wrapper
  }

  it.each<{ title: string; id: number; usage: object; shown: string[] | null; todayStats?: object; bars?: number; contains: string[]; excludes: string[] }>([
    {
      title: 'OAuth compact UI drops local chips and header quota bars',
      id: 3861,
      usage: {
        grok_local_usage: {
          requests: 4,
          tokens: 1200,
          cost: 0.12,
          standard_cost: 0.12,
          user_cost: 0.34
        },
        grok_request_quota: {
          limit: 10,
          remaining: -2,
          reset_at: '2026-07-09T16:00:00Z'
        },
        grok_quota_snapshot_state: 'observed'
      },
      shown: ['label', 'utilization', 'resetsAt'],
      contains: [],
      excludes: ['4 req', 'admin.accounts.usageWindow.grokRequests|']
    },
    {
      title: 'paid monthly limits show 30d bar without free 24h',
      id: 4402,
      usage: {
        grok_billing: {
          period_type: 'weekly',
          usage_percent: null,
          used_percent: 12,
          monthly_limit_cents: 25_000,
          used_cents: 3_000,
          plan: ''
        },
        grok_entitlement_status: 'free',
        grok_token_quota: { limit: 1_000, remaining: 250 }
      },
      shown: ['label', 'utilization'],
      contains: ['30d|'],
      excludes: ['24h|']
    },
    {
      title: 'OAuth uses the official weekly billing percentage',
      id: 4201,
      usage: {
        grok_billing: {
          period_type: 'weekly',
          usage_percent: 37,
          period_end: '2026-07-16T03:25:00Z',
          plan: 'SuperGrok'
        },
        grok_local_usage: {
          requests: 5,
          tokens: 2_200_000,
          cost: 4.42,
          standard_cost: 4.42,
          user_cost: 0.44
        },
        grok_request_quota: { limit: 100, remaining: 100 },
        grok_token_quota: { limit: 2_000_000, remaining: 2_000_000 }
      },
      shown: ['label', 'utilization', 'resetsAt', 'remainingCapacity'],
      contains: ['7d|37|2026-07-16T03:25:00Z'],
      excludes: ['admin.accounts.usageWindow.grokRequests|', 'admin.accounts.usageWindow.grokTokens|', '2M|']
    },
    {
      title: 'Free uses rolling 24h usage instead of today-only usage',
      id: 4398,
      usage: {
        grok_free_token_limit: 1_000_000,
        grok_billing: { period_type: 'weekly', usage_percent: null, plan: '' },
        grok_local_usage: {
          requests: 2,
          tokens: 250_000,
          cost: 0,
          standard_cost: 0
        },
        grok_local_usage_24h: {
          requests: 12,
          tokens: 750_000,
          cost: 0,
          standard_cost: 0
        }
      },
      shown: ['label', 'utilization', 'title'],
      todayStats: { requests: 2, tokens: 200_000, cost: 0, standard_cost: 0 },
      contains: ['24h|75|admin.accounts.usageWindow.grokFreeQuota24hHint'],
      excludes: ['7d|', '200.0K', '250.0K']
    },
    {
      title: 'Free does not substitute today stats when rolling 24h usage is unavailable',
      id: 4399,
      usage: {
        grok_free_token_limit: 1_000_000,
        grok_billing: { period_type: 'weekly', usage_percent: null, plan: '' },
        grok_local_usage: {
          requests: 1,
          tokens: 250_000,
          cost: 0,
          standard_cost: 0,
          user_cost: 0
        }
      },
      shown: ['label', 'utilization'],
      todayStats: { requests: 4, tokens: 1_000_000, cost: 0, standard_cost: 0, user_cost: 0 },
      bars: 0,
      contains: [],
      excludes: ['24h|', '1.0M', '250.0K']
    },
    {
      title: 'JWT free tier shows 24h bar despite leftover Heavy billing metrics',
      id: 4404,
      usage: {
        grok_free_token_limit: 500_000,
        subscription_tier: 'free',
        grok_billing: {
          plan: 'SuperGrok Heavy',
          monthly_limit_cents: 150_000,
          usage_percent: 10,
          used_percent: 5
        },
        grok_local_usage_24h: {
          requests: 2,
          tokens: 250_000,
          cost: 0,
          standard_cost: 0
        }
      },
      shown: ['label', 'utilization'],
      contains: ['24h|'],
      excludes: ['7d|', '30d|']
    },
    {
      title: 'SuperGrok Lite stays on paid 7d bar, not free 24h',
      id: 4405,
      usage: {
        subscription_tier: 'supergrok_lite',
        grok_billing: {
          period_type: 'weekly',
          plan: 'SuperGrok',
          usage_percent: 20
        },
        grok_local_usage_24h: {
          requests: 1,
          tokens: 100,
          cost: 0,
          standard_cost: 0
        }
      },
      shown: ['label', 'utilization'],
      contains: ['7d|'],
      excludes: ['24h|']
    },
    {
      title: 'credential Free tier keeps the 1M fallback when billing is unavailable',
      id: 4403,
      usage: {
        grok_free_token_limit: 1_000_000,
        subscription_tier: 'FREE',
        grok_local_usage_24h: {
          requests: 3,
          tokens: 1_000_000,
          cost: 0,
          standard_cost: 0
        }
      },
      shown: ['label', 'utilization'],
      contains: ['24h|100'],
      excludes: []
    },
    {
      title: 'Free 24h bar shows rolling local usage chips',
      id: 4410,
      usage: {
        grok_free_token_limit: 1_000_000,
        grok_billing: { period_type: 'weekly', usage_percent: null, plan: '' },
        grok_local_usage: {
          requests: 2,
          tokens: 250_000,
          cost: 0,
          standard_cost: 0
        },
        grok_local_usage_24h: {
          requests: 12,
          tokens: 750_000,
          cost: 0.12,
          standard_cost: 0.12,
          user_cost: 0.04
        }
      },
      shown: ['label', 'utilization', 'windowStats?.tokens'],
      contains: ['24h|75|750000'],
      excludes: ['|250000', '7d|']
    },
    {
      title: 'SuperGrok and Heavy bars show period-aligned local 7d and 30d usage',
      id: 4411,
      usage: {
        subscription_tier: 'SuperGrok Heavy',
        grok_billing: {
          period_type: 'weekly',
          usage_percent: 37,
          used_percent: 12,
          monthly_limit_cents: 150_000,
          period_end: '2026-07-16T03:25:00Z',
          billing_period_end: '2026-08-01T00:00:00Z',
          plan: 'SuperGrok Heavy'
        },
        grok_local_usage: {
          requests: 1,
          tokens: 99,
          cost: 0,
          standard_cost: 0
        },
        grok_local_usage_24h: {
          requests: 2,
          tokens: 100,
          cost: 0,
          standard_cost: 0
        },
        grok_local_usage_7d: {
          requests: 8,
          tokens: 2_200_000,
          cost: 4.42,
          standard_cost: 4.42
        },
        grok_local_usage_monthly: {
          requests: 20,
          tokens: 8_000_000,
          cost: 18.5,
          standard_cost: 18.5
        }
      },
      shown: ['label', 'utilization', 'windowStats?.tokens'],
      contains: ['7d|37|2200000', '30d|12|8000000'],
      excludes: ['|99', '|100', '24h|']
    },
    {
      title: 'paid bars fall back to official seven_day and thirty_day window_stats',
      id: 4412,
      usage: {
        subscription_tier: 'SuperGrok',
        grok_billing: {
          period_type: 'weekly',
          usage_percent: 20,
          used_percent: 8,
          monthly_limit_cents: 25_000,
          plan: 'SuperGrok'
        },
        seven_day: {
          utilization: 20,
          window_stats: {
            requests: 6,
            tokens: 1_500_000,
            cost: 3.1,
            standard_cost: 3.1
          }
        },
        thirty_day: {
          utilization: 8,
          window_stats: {
            requests: 14,
            tokens: 4_400_000,
            cost: 9.2,
            standard_cost: 9.2
          }
        }
      },
      shown: ['label', 'utilization', 'windowStats?.tokens'],
      contains: ['7d|20|1500000', '30d|8|4400000'],
      excludes: []
    },
    {
      title: 'paid hides zero prepaid and hides used/limit when monthly limit is 0',
      id: 4413,
      usage: {
        subscription_tier: 'SuperGrok',
        grok_billing: {
          period_type: 'weekly',
          usage_percent: 20,
          prepaid_balance: 0,
          monthly_limit: 0,
          monthly_used: 3.5,
          plan: 'SuperGrok'
        }
      },
      shown: null,
      contains: [],
      excludes: ['admin.accounts.usageWindow.grokPrepaid', 'admin.accounts.usageWindow.grokUsed', '3.5/0']
    },
    {
      title: 'paid shows used/limit without prepaid',
      id: 4414,
      usage: {
        subscription_tier: 'SuperGrok',
        grok_billing: {
          period_type: 'weekly',
          usage_percent: 20,
          monthly_limit: 25,
          monthly_used: 3.5,
          plan: 'SuperGrok'
        }
      },
      shown: null,
      contains: ['admin.accounts.usageWindow.grokUsed', '3.50/25.0'],
      excludes: ['admin.accounts.usageWindow.grokPrepaid']
    },
    {
      title: 'paid shows prepaid without a zero monthly limit',
      id: 4415,
      usage: {
        subscription_tier: 'SuperGrok Heavy',
        grok_billing: {
          period_type: 'weekly',
          usage_percent: 20,
          prepaid_balance: 12.5,
          monthly_limit: 0,
          monthly_used: 8,
          plan: 'SuperGrok Heavy'
        }
      },
      shown: null,
      contains: ['admin.accounts.usageWindow.grokPrepaid', '$12.5'],
      excludes: ['admin.accounts.usageWindow.grokUsed', '8.00/0']
    }
  ])('Grok $title', async ({ id, usage, shown, todayStats, bars, contains, excludes }) => {
    const wrapper = await mountGrok(id, usage, shown, todayStats)

    expect(getUsage).toHaveBeenCalledWith(id)
    if (bars !== undefined) expect(wrapper.findAll('.usage-bar')).toHaveLength(bars)
    for (const text of contains) expect(wrapper.text()).toContain(text)
    for (const text of excludes) expect(wrapper.text()).not.toContain(text)
  })

  it.each([
    { tokens: 0, expected: 0 },
    { tokens: 500_000, expected: 50 },
    { tokens: 1_000_000, expected: 100 },
    { tokens: 1_100_000, expected: 100 }
  ])('Grok Free derives its 1M quota from local tokens: $tokens -> $expected%', async ({ tokens, expected }) => {
    const wrapper = await mountGrok(4300 + expected, {
      grok_free_token_limit: 1_000_000,
      grok_billing: {
        period_type: 'weekly',
        usage_percent: null,
        plan: ''
      },
      grok_local_usage_24h: {
        requests: 5,
        tokens,
        cost: 0,
        standard_cost: 0,
        user_cost: 0
      },
      grok_request_quota: { limit: 100, remaining: 100 },
      grok_token_quota: { limit: 1_000_000, remaining: 1_000_000 }
    }, ['label', 'utilization'])

    expect(wrapper.text()).toContain(`24h|${expected}`)
    expect(wrapper.findAll('.usage-bar')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('admin.accounts.usageWindow.grokRequests|')
    expect(wrapper.text()).not.toContain('admin.accounts.usageWindow.grokTokens|')
    expect(wrapper.text()).not.toContain('7d|')
  })

  it('Key 账号在 today stats loading 时显示骨架屏', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 3002,
          platform: 'anthropic',
          type: 'apikey'
        }),
        todayStats: null,
        todayStatsLoading: true
      },
      global: barStubbed
    })

    await flushPromises()

    expect(wrapper.findAll('.animate-pulse').length).toBeGreaterThan(0)
  })

  it('Key 账号在无 today stats 且无配额时显示兜底短横线', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 3003,
          platform: 'anthropic',
          type: 'apikey',
          quota_limit: 0,
          quota_daily_limit: 0,
          quota_weekly_limit: 0
        }),
        todayStats: null,
        todayStatsLoading: false
      },
      global: barStubbed
    })

    await flushPromises()

    expect(wrapper.text().trim()).toBe('-')
  })

  it('Vertex 账号会在 Gemini 用量窗口里展示 today stats 徽章', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 4001,
          platform: 'gemini',
          type: 'service_account',
          credentials: {
            tier_id: 'vertex',
            project_id: 'vertex-proj',
            client_email: 'svc@vertex-proj.iam.gserviceaccount.com',
            location: 'global'
          },
          extra: {}
        }),
        todayStats: {
          requests: 0,
          tokens: 0,
          cost: 0,
          api_equivalent_cost: 0,
          standard_cost: 0,
          user_cost: 0
        }
      },
      global: barStubbed
    })

    await flushPromises()

    expect(wrapper.text()).toContain('0 req')
    expect(wrapper.text()).toContain('0')
    expect(wrapper.text()).toContain('A $0.00')
    expect(wrapper.text()).toContain('U $0.00')
    expect(wrapper.text()).toContain('vertex')
    expect(wrapper.text()).not.toContain('admin.accounts.gemini.quotaPolicy.title')
    expect(wrapper.text()).not.toContain('admin.accounts.gemini.rateLimit.unlimited')
    await wrapper.setProps({ compact: true })
    expect(wrapper.text()).not.toContain('admin.accounts.gemini.rateLimit.unlimited')
    expect(wrapper.find('[data-test="api-equivalent-cost"]').exists()).toBe(false)
    expect(getUsage).not.toHaveBeenCalled()
  })

  it('Vertex 账号不设上限时不显示配额进度条', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 4011,
          platform: 'gemini',
          type: 'service_account',
          credentials: { tier_id: 'vertex', project_id: 'vertex-proj', location: 'global' },
          extra: {}
        }),
        todayStats: {
          requests: 3,
          tokens: 1200,
          cost: 0.42,
          standard_cost: 0.42,
          api_equivalent_cost: 0.42,
          user_cost: 0.5
        }
      },
      global: barStubbed
    })

    await flushPromises()

    expect(wrapper.text()).toContain('A $0.42')
    expect(wrapper.text()).toContain('U $0.50')
    expect(wrapper.findAll('usage-progress-bar-stub')).toHaveLength(0)
    expect(getUsage).not.toHaveBeenCalled()

    // Legacy account/standard costs never stand in for missing API-equivalent pricing.
    await wrapper.setProps({ todayStats: { requests: 3, tokens: 1200, cost: 0.42, standard_cost: 0.42, user_cost: 0.5 } })
    expect(wrapper.get('[data-test="api-equivalent-cost"]').text()).toBe('A —')
    expect(wrapper.text()).toContain('U $0.50')
    expect(wrapper.findAll('usage-progress-bar-stub')).toHaveLength(0)
    expect(getUsage).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('Vertex 账号设置了配额上限时显示配额进度条', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 4012,
          platform: 'gemini',
          type: 'service_account',
          credentials: { tier_id: 'vertex', project_id: 'vertex-proj', location: 'global' },
          extra: { quota_daily_start: new Date().toISOString() },
          quota_used: 123.456,
          quota_limit: 500,
          quota_daily_limit: 50,
          quota_daily_used: 12.5
        }),
        todayStats: null,
        todayStatsLoading: false
      },
      global: barStubbed
    })

    await flushPromises()

    const bars = wrapper.findAll('usage-progress-bar-stub')
    expect(bars.map((bar) => bar.attributes('label'))).toEqual(['1d', 'total'])
    expect(getUsage).not.toHaveBeenCalled()
  })

  it('Gemini 第三方上游 API Key 按普通 Key 账号展示今日统计与额度，不显示 Gemini 徽章', async () => {
    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 4002,
          platform: 'gemini',
          type: 'apikey',
          credentials: {
            base_url: 'https://relay.example.com/gemini',
            api_key: 'sk-relay',
            tier_id: 'aistudio_free'
          },
          extra: {},
          quota_daily_limit: 10,
          quota_daily_used: 2.5
        }),
        todayStats: {
          requests: 123,
          tokens: 2300000,
          cost: 1.79,
          standard_cost: 1.79,
          api_equivalent_cost: 2.57,
          user_cost: 0
        }
      },
      global: barStubbed
    })

    await flushPromises()

    const text = wrapper.text()
    expect(text).not.toContain('api key')
    expect(text).not.toContain('ai studio')
    expect(text).not.toContain('free')
    expect(text).not.toContain('relay.example.com')
    expect(wrapper.find('account-quota-info-stub').exists()).toBe(false)
    expect(text).toContain('123 req')
    expect(text).toContain('A $2.57')
    expect(text).not.toContain('A $1.79')
    expect(text).toContain('U $0.00')
    const bars = wrapper.findAll('usage-progress-bar-stub')
    expect(bars.map((bar) => bar.attributes('label'))).toEqual(['1d'])
    expect(text).not.toContain('admin.accounts.gemini.quotaPolicy.title')
    expect(text).not.toContain('admin.accounts.gemini.quotaPolicy.simulatedNote')
    expect(text).not.toContain('admin.accounts.gemini.rateLimit.unlimited')
    expect(getUsage).not.toHaveBeenCalled()
  })

  it('Gemini 官方 API Key 保留 AI Studio 等级与模拟配额', async () => {
    getUsage.mockResolvedValue({
      gemini_pro_daily: {
        utilization: 20,
        resets_at: '2026-10-11T07:00:00Z',
        remaining_seconds: 3600
      }
    })

    const wrapper = mount(AccountUsageCell, {
      props: {
        account: makeAccount({
          id: 4003,
          platform: 'gemini',
          type: 'apikey',
          credentials: {
            base_url: 'https://generativelanguage.googleapis.com',
            api_key: 'AIza-official',
            tier_id: 'aistudio_paid'
          },
          extra: {}
        })
      },
      global: barStubbed
    })

    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('ai studio paid')
    expect(wrapper.findComponent({ name: 'HelpTooltip' }).exists()).toBe(true)
    expect(text).toContain('admin.accounts.gemini.quotaPolicy.simulatedNote')
    expect(getUsage).toHaveBeenCalledWith(4003)
  })

  it.each<[string, number, Record<string, number>, string[], string[]]>([
    ['会渲染 7d F (Fable) 进度条，且 7d S 逻辑保留', 3001, { seven_day_sonnet: 30, seven_day_fable: 100 }, ['7d S|30', '7d F|100'], []],
    ['无 Fable 数据时不渲染 7d F 进度条', 3002, {}, [], ['7d S', '7d F']]
  ])('Anthropic OAuth %s', async (_title, id, scoped, shown, hidden) => {
    const window = (utilization: number, resets_at = '2026-07-06T22:00:00Z', remaining_seconds = 300000) =>
      ({ utilization, resets_at, remaining_seconds })
    getUsage.mockResolvedValue({
      source: 'passive',
      five_hour: window(41, '2026-07-03T10:00:00Z', 3600),
      seven_day: window(56),
      ...Object.fromEntries(Object.entries(scoped).map(([key, utilization]) => [key, window(utilization)]))
    })

    const wrapper = mount(AccountUsageCell, {
      props: { account: makeAccount({ id, platform: 'anthropic', type: 'oauth', extra: {} }) },
      global: barGlobal('label', 'utilization')
    })

    await flushPromises()

    for (const text of ['5h|41', '7d|56', ...shown]) expect(wrapper.text()).toContain(text)
    for (const text of hidden) expect(wrapper.text()).not.toContain(text)
  })
})
