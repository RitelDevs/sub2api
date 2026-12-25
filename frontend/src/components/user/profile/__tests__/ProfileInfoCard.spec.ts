import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ProfileInfoCard from '@/components/user/profile/ProfileInfoCard.vue'
import type { User } from '@/types'

const account = vi.hoisted(() => ({ central: false }))
vi.mock('@/utils/accountConfig', async importOriginal => ({
  ...await importOriginal<typeof import('@/utils/accountConfig')>(),
  get centralAccountEnabled() { return account.central },
  accountPageURL: (page: string) => `/account/#${page}`
}))

vi.mock('@/components/user/UserAutoCredit.vue', () => ({ default: { template: '<div data-testid="auto-credit-stub" />' } }))

vi.mock('vue-router', () => ({
  useRoute: () => ({
    fullPath: '/profile'
  })
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    user: null
  })
}))

const app = vi.hoisted(() => ({
  cachedPublicSettings: { balance_low_notify_enabled: false }, showError: vi.fn(), showSuccess: vi.fn()
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: Record<string, string>) => {
        if (key === 'profile.accountBalance') return 'Account Balance'
        if (key === 'profile.concurrencyLimit') return 'Concurrency Limit'
        if (key === 'profile.memberSince') return 'Member Since'
        if (key === 'profile.authBindings.providers.linuxdo') return 'LinuxDo'
        if (key === 'profile.authBindings.providers.dingtalk') return 'DingTalk'
        if (key === 'profile.authBindings.providers.oidc') return params?.providerName || 'OIDC'
        if (key === 'profile.authBindings.source.avatar') {
          return `Avatar synced from ${params?.providerName || 'provider'}`
        }
        if (key === 'profile.authBindings.source.username') {
          return `Username synced from ${params?.providerName || 'provider'}`
        }
        return key
      }
    })
  }
})

function createUser(overrides: Partial<User> = {}): User {
  return {
    id: 5,
    username: 'alice',
    email: 'alice@example.com',
    avatar_url: null,
    role: 'user',
    balance: 10,
    concurrency: 2,
    status: 'active',
    allowed_groups: null,
    balance_notify_enabled: true,
    balance_notify_threshold: null,
    balance_notify_extra_emails: [],
    created_at: '2026-04-20T00:00:00Z',
    updated_at: '2026-04-20T00:00:00Z',
    ...overrides
  }
}

function mountCard(props: Partial<InstanceType<typeof ProfileInfoCard>['$props']> = {}) {
  return mount(ProfileInfoCard, {
    props: { user: createUser(), ...props },
    global: { stubs: { Icon: true } },
  })
}

describe('ProfileInfoCard', () => {
  it('keeps the three account center targets and removes local identity controls in central mode', () => {
    account.central = true
    try {
      const wrapper = mountCard({ linuxdoEnabled: true })
      expect(wrapper.findAll('a').map(link => link.attributes('href'))).toEqual([
        '/account/#profile', '/account/#security', '/account/#sessions'
      ])
      expect(wrapper.find('[data-testid=profile-auth-bindings-panel]').exists()).toBe(false)
      expect(wrapper.find('[data-testid=profile-overview-hero] :is(button, input)').exists()).toBe(false)
      wrapper.unmount()
    } finally {
      account.central = false
    }
  })

  it('only offers notification recipients when enabled, and clears drafts on account changes', async () => {
    const hidden = mountCard()
    expect(hidden.find('[data-testid=balance-notify-recipients]').exists()).toBe(false)
    hidden.unmount()
    app.cachedPublicSettings.balance_low_notify_enabled = true
    const wrapper = mountCard()
    try {
      const field = wrapper.get<HTMLInputElement>('[data-testid=balance-notify-recipients] input[type=email]')
      expect(field.element.value).toBe('alice@example.com')
      await field.setValue('draft@example.org')
      await wrapper.setProps({ user: createUser({ id: 8, email: 'bob@example.com' }) })
      expect(wrapper.get<HTMLInputElement>('[data-testid=balance-notify-recipients] input[type=email]').element.value).toBe('bob@example.com')
      await wrapper.setProps({ user: createUser({ balance_notify_enabled: false }) })
      expect(wrapper.find('[data-testid=balance-notify-recipients]').exists()).toBe(false)
    } finally {
      wrapper.unmount()
      app.cachedPublicSettings.balance_low_notify_enabled = false
    }
  })

  it('distinguishes a missing balance from zero', async () => {
    const wrapper = mountCard({ user: createUser({ balance: undefined }) })
    const balance = wrapper.get('[data-testid="profile-overview-metric-balance"]')
    expect(balance.text()).toContain('—')
    await wrapper.setProps({ user: createUser({ balance: 0 }) })
    expect(balance.text()).toContain('$0.00')
  })

  const dingtalkHints = ['Avatar synced from DingTalk', 'Username synced from DingTalk']

  it.each([
    ['DingTalk source fields', { avatar_source: 'dingtalk', username_source: 'dingtalk' }, { dingtalkEnabled: true }, dingtalkHints],
    ['DingTalk profile sources', { profile_sources: { avatar: { provider: 'dingtalk' }, username: { provider: 'dingtalk' } } }, { dingtalkEnabled: true }, dingtalkHints],
    ['LinuxDo profile sources', {
      avatar_url: 'https://cdn.example.com/linuxdo.png',
      profile_sources: {
        avatar: { provider: 'linuxdo', source: 'linuxdo' },
        username: { provider: 'linuxdo', source: 'linuxdo' }
      }
    }, {}, ['Avatar synced from LinuxDo', 'Username synced from LinuxDo']],
    ['the configured OIDC provider name', { profile_sources: { username: { provider: 'oidc', source: 'oidc' } } }, { oidcProviderName: 'ExampleID' }, ['Username synced from ExampleID']],
  ])('shows source hints from %s', (_name, user, props, hints) => {
    const wrapper = mountCard({ user: createUser(user), ...props })
    for (const hint of hints) expect(wrapper.text()).toContain(hint)
  })

  it.each([
    { email: 'legacy-user@oidc-connect.invalid', email_bound: false, auth_bindings: { email: { bound: false } } },
    { email: 'legacy-user@wechat-connect.invalid', identity_bindings: { email: { bound: false } } },
  ])('does not display the synthetic oauth-only email $email as a real bound email', (overrides) => {
    const wrapper = mountCard({ user: createUser(overrides) })
    expect(wrapper.text()).not.toContain(overrides.email)
  })

  it('shows identity, account figures and sign-in methods', () => {
    const wrapper = mountCard()

    expect(wrapper.get('[data-testid="profile-overview-hero"]').text()).toContain('alice@example.com')
    expect(wrapper.get('[data-testid="profile-overview-metric-balance"]').text()).toContain('Account Balance')
    expect(wrapper.get('[data-testid="profile-overview-metric-concurrency"]').text()).toContain('Concurrency Limit')
    expect(wrapper.get('[data-testid="profile-overview-metric-member-since"]').text()).toContain('Member Since')
    expect(wrapper.find('[data-testid="profile-binding-email-status"]').exists()).toBe(true)
  })
})
