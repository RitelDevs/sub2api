import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createPinia } from 'pinia'
import type { ApiKey } from '@/types'
import UseKeyModal from '../UseKeyModal.vue'

enableAutoUnmount(afterEach)
afterEach(() => vi.unstubAllGlobals())

// Both the first key on the dashboard and a direct visit to /keys can open
// this dialog before the console locale bundle has ever loaded.
describe('personal entry points', () => {
  it.each([
    ['zh', '复制命令'], ['zh-Hant-HK', '複製指令'], ['en', 'Copy command'],
  ])('renders app selection and setup with only %s core and personal messages', async (locale, copy) => {
    const [core, personal] = await Promise.all([
      import(`@/i18n/locales/${locale}/core.ts`), import(`@/i18n/locales/${locale}/personal.ts`),
    ])
    const missing = vi.fn()
    const i18n = createI18n({ legacy: false, locale, fallbackLocale: false, missing,
      messages: { [locale]: { ...core.default, ...personal.default } } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: async () => JSON.stringify({ models: [{ slug: 'gpt-6.1-sol' }] }) }))
    const wrapper = mount(UseKeyModal, {
      props: { show: true, initialModel: 'gpt-not-available', platform: 'openai', baseUrl: 'https://example.invalid', apiKey: 'fixture-secret', keyRecord: { id: 1, name: 'Test' } as ApiKey },
      global: { plugins: [createPinia(), i18n], stubs: { teleport: true } },
    })
    await vi.dynamicImportSettled()
    await flushPromises()
    await wrapper.get('[data-app-tab="codex"]').trigger('click')
    expect(wrapper.find('[data-testid=copy-step-0]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=model-hint-unavailable]').text()).toContain('gpt-not-available')
    await wrapper.get('[data-testid=use-default-model]').trigger('click')
    const urls = locale === 'en'
      ? ['https://usemagpie.ai/#get', 'https://ccswitch.io/en/download']
      : ['https://usemagpie.ai/zh/#get', 'https://ccswitch.io/zh/download']
    expect(wrapper.get('[data-testid=download-magpie]').attributes('href')).toBe(urls[0])
    await wrapper.get('[data-testid=setup-mode-ccswitch]').trigger('click')
    expect(wrapper.get('[data-testid=download-ccswitch]').attributes('href')).toBe(urls[1])
    await wrapper.get('[data-testid=setup-mode-manual]').trigger('click')
    expect(wrapper.get('[data-testid=copy-step-0]').text()).toBe(copy)
    expect(wrapper.html()).not.toContain('fixture-secret')
    expect(missing.mock.calls.map(call => call[1])).toEqual([])
  })
})
