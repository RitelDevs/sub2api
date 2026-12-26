import { beforeEach, describe, expect, it, vi } from 'vitest'

const post = vi.fn()

vi.mock('@/api/client', () => ({
  apiClient: {
    post
  }
}))

describe('oauth adoption auth api', () => {
  beforeEach(() => {
    post.mockReset()
    post.mockResolvedValue({ data: {} })
    localStorage.clear()
  })

  const decisions = (adoptDisplayName: boolean, adoptAvatar: boolean) => ({ adoptDisplayName, adoptAvatar })
  const adopted = (adopt_display_name: boolean, adopt_avatar: boolean) => ({ adopt_display_name, adopt_avatar })
  const invited = { invitation_code: 'invite-code' }

  it.each<[string, unknown[], string, Record<string, unknown>]>([
    ['exchangePendingOAuthCompletion', [decisions(false, true)], 'pending/exchange', adopted(false, true)],
    ['completePendingOAuthBindLogin', [decisions(true, false)], 'pending/exchange', adopted(true, false)],
    ['completeLinuxDoOAuthRegistration', ['invite-code', decisions(true, false)], 'linuxdo/complete-registration', { ...invited, ...adopted(true, false) }],
    ['createPendingLinuxDoOAuthAccount', ['invite-code', decisions(false, true)], 'linuxdo/complete-registration', { ...invited, ...adopted(false, true) }],
    ['completeLinuxDoOAuthRegistration', ['invite-code', decisions(true, false), ' AFF123 '], 'linuxdo/complete-registration', { ...invited, aff_code: 'AFF123', ...adopted(true, false) }],
    ['completeOIDCOAuthRegistration', ['invite-code', decisions(false, true)], 'oidc/complete-registration', { ...invited, ...adopted(false, true) }],
    ['createPendingOIDCOAuthAccount', ['invite-code', decisions(true, false)], 'oidc/complete-registration', { ...invited, ...adopted(true, false) }],
    ['completeWeChatOAuthRegistration', ['invite-code', decisions(true, true)], 'wechat/complete-registration', { ...invited, ...adopted(true, true) }],
    ['createPendingWeChatOAuthAccount', ['invite-code', decisions(false, false)], 'wechat/complete-registration', { ...invited, ...adopted(false, false) }],
    ['createPendingWeChatOAuthAccount', ['invite-code', decisions(false, true), 'WXAFF'], 'wechat/complete-registration', { ...invited, aff_code: 'WXAFF', ...adopted(false, true) }]
  ])('%s(%j) posts to %s', async (name, args, path, body) => {
    const api = (await import('@/api/auth')) as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>

    await api[name](...args)

    expect(post).toHaveBeenCalledWith(`/auth/oauth/${path}`, body)
  })

  it('classifies oauth completion results as login or bind', async () => {
    const { getOAuthCompletionKind } = await import('@/api/auth')

    expect(getOAuthCompletionKind({ access_token: 'access-token' })).toBe('login')
    expect(getOAuthCompletionKind({ redirect: '/profile' })).toBe('bind')
  })

  it('provides bind-login utility helpers for invitation and suggested profile states', async () => {
    const {
      getPendingOAuthBindLoginKind,
      hasPendingOAuthSuggestedProfile,
      isPendingOAuthCreateAccountRequired
    } = await import('@/api/auth')

    expect(getPendingOAuthBindLoginKind({ access_token: 'access-token' })).toBe('login')
    expect(getPendingOAuthBindLoginKind({ redirect: '/profile' })).toBe('bind')
    expect(
      isPendingOAuthCreateAccountRequired({
        error: 'invitation_required'
      })
    ).toBe(true)
    expect(
      isPendingOAuthCreateAccountRequired({
        error: 'other'
      })
    ).toBe(false)
    expect(
      hasPendingOAuthSuggestedProfile({
        suggested_display_name: 'OAuth Nick'
      })
    ).toBe(true)
    expect(
      hasPendingOAuthSuggestedProfile({
        suggested_avatar_url: 'https://cdn.example/avatar.png'
      })
    ).toBe(true)
    expect(hasPendingOAuthSuggestedProfile({})).toBe(false)
  })

  it('requests an HttpOnly oauth bind cookie before redirect binding', async () => {
    localStorage.setItem('auth_token', 'access-token-value')
    const { prepareOAuthBindAccessTokenCookie } = await import('@/api/auth')

    await prepareOAuthBindAccessTokenCookie()

    expect(post).toHaveBeenCalledWith('/auth/oauth/bind-token')
  })
})
