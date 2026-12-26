import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WechatOAuthSection from '@/components/auth/WechatOAuthSection.vue'
import { useAppStore } from '@/stores'
import type { PublicSettings } from '@/types'

const routeState = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
}))

let pinia: ReturnType<typeof createPinia>

vi.mock('vue-router', () => ({
  useRoute: () => routeState,
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      locale: { value: 'en' },
      t: (key: string, params?: Record<string, string>) => {
        if (key === 'auth.wechatProviderName') {
          return 'Mock WeChat'
        }
        if (key === 'auth.oidc.signIn') {
          return `Continue with ${params?.providerName ?? ''}`.trim()
        }
        if (key === 'auth.oauthFlow.wechatSystemBrowserOnly') {
          return 'MOCK-SYSTEM-BROWSER-ONLY'
        }
        if (key === 'auth.oauthFlow.wechatBrowserOnly') {
          return 'MOCK-WECHAT-BROWSER-ONLY'
        }
        if (key === 'auth.oauthFlow.wechatNotConfigured') {
          return 'MOCK-NOT-CONFIGURED'
        }
        return key
      },
    }),
  }
})

type WeChatPublicSettings = PublicSettings & {
  wechat_oauth_open_enabled?: boolean
  wechat_oauth_mp_enabled?: boolean
}

function mountSection(userAgent: string, settings: Partial<WeChatPublicSettings>) {
  Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: userAgent })
  useAppStore().cachedPublicSettings = { wechat_oauth_enabled: true, ...settings } as WeChatPublicSettings
  return mount(WechatOAuthSection, { global: { plugins: [pinia] } })
}

const BROWSER = 'Mozilla/5.0'
const WECHAT = 'Mozilla/5.0 MicroMessenger'

describe('WechatOAuthSection', () => {
  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    routeState.query = { redirect: '/billing?plan=pro' }
  })

  it.each([
    ['open', 'open mode is configured', BROWSER, { wechat_oauth_open_enabled: true, wechat_oauth_mp_enabled: false }],
    ['mp', 'mp mode is configured inside WeChat', WECHAT, { wechat_oauth_open_enabled: false, wechat_oauth_mp_enabled: true }],
    ['open', 'only the legacy overall flag is present', BROWSER, {}],
  ])('starts the %s flow with the current redirect when %s', async (mode, _case, userAgent, settings) => {
    const wrapper = mountSection(userAgent, settings)

    expect(wrapper.text()).toContain('Mock WeChat')

    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('start')?.[0]?.[0]).toEqual({
      provider: 'wechat',
      params: { mode, redirect: '/billing?plan=pro' }
    })
  })

  it.each([
    ['MOCK-WECHAT-BROWSER-ONLY', BROWSER, { wechat_oauth_open_enabled: false, wechat_oauth_mp_enabled: true }],
    ['MOCK-SYSTEM-BROWSER-ONLY', WECHAT, { wechat_oauth_open_enabled: true, wechat_oauth_mp_enabled: false }],
    ['MOCK-NOT-CONFIGURED', BROWSER, { wechat_oauth_enabled: false, wechat_oauth_open_enabled: false, wechat_oauth_mp_enabled: false }],
  ])('disables the button and explains %s', async (hint, userAgent, settings) => {
    const wrapper = mountSection(userAgent, settings)

    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain(hint)

    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('start')).toBeUndefined()
  })
})
