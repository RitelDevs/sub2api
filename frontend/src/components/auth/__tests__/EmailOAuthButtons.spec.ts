import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import EmailOAuthButtons from '@/components/auth/EmailOAuthButtons.vue'

const routeState = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
}))

vi.mock('vue-router', () => ({
  useRoute: () => routeState,
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, string>) => {
      if (key === 'auth.oidc.signIn') {
        return `使用 ${params?.providerName ?? ''} 登录`
      }
      return key
    },
  }),
}))

const mountButtons = (props: { githubEnabled: boolean; googleEnabled: boolean; promoCode?: string }) =>
  mount(EmailOAuthButtons, { props, global: { stubs: { GitHubMark: true, GoogleMark: true } } })

describe('EmailOAuthButtons', () => {
  beforeEach(() => {
    routeState.query = { redirect: '/billing?plan=pro', aff: 'AFF123' }
    window.localStorage.clear()
    window.sessionStorage.clear()
  })

  it.each([
    ['github', ' PROMO123 ', { promo_code: 'PROMO123' }],
    ['google', 'PROMO456', { promo_code: 'PROMO456' }],
    ['github', '   ', {}],
  ])('emits the %s OAuth request for promo code %j without navigating', async (provider, promoCode, promo) => {
    const originalHref = window.location.href
    const wrapper = mountButtons({ githubEnabled: provider === 'github', googleEnabled: provider === 'google', promoCode })

    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('start')).toEqual([[
      { provider, params: { redirect: '/billing?plan=pro', aff_code: 'AFF123', ...promo } }
    ]])
    expect(window.sessionStorage.getItem('oauth_aff_code')).toBe('AFF123')
    expect(window.sessionStorage.getItem('email_oauth_pending_provider')).toBe(provider)
    expect(window.location.href).toBe(originalHref)
  })

  it('uses a descriptive button for one provider and compact labels for both', () => {
    expect(mountButtons({ githubEnabled: true, googleEnabled: false }).get('button').text()).toContain('使用 GitHub 登录')

    const buttons = mountButtons({ githubEnabled: true, googleEnabled: true }).findAll('button')
    expect(buttons).toHaveLength(2)
    expect(buttons[0].text()).toContain('GitHub')
    expect(buttons[0].text()).not.toContain('使用 GitHub 登录')
    expect(buttons[1].text()).toContain('Google')
    expect(buttons[1].text()).not.toContain('使用 Google 登录')
  })
})
