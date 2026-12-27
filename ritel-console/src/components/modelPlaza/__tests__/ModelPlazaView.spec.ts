import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { reactive } from 'vue'
import { createI18n } from 'vue-i18n'
import dashboard from '@/i18n/locales/zh/dashboard'
import common from '@/i18n/locales/zh/common'
import ModelPlazaView from '@/views/ModelPlazaView.vue'
import ModelPlazaContent from '../ModelPlazaContent.vue'

enableAutoUnmount(afterEach)
const zh = { ...common, ...dashboard }
const { getModelPlaza, fetchPublicSettings } = vi.hoisted(() => ({
  getModelPlaza: vi.fn(),
  fetchPublicSettings: vi.fn()
}))
const app = reactive({ cachedPublicSettings: {} as { model_plaza_mode?: string }, fetchPublicSettings })
const route = reactive({ fullPath: '/model-plaza', query: { embedded: '' } })
const auth = reactive({ isAuthenticated: false })

vi.mock('@/api/modelPlaza', () => ({ getModelPlaza }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<section><slot /></section>' } }))
vi.mock('@/components/modelPlaza/PlazaNavBar.vue', () => ({ default: { template: '<nav />' } }))
vi.mock('@/components/modelPlaza/PlazaCatalog.vue', () => ({ __esModule: true, default: { template: '<div data-catalog />' } }))
vi.mock('@/components/modelPlaza/PlazaGroupSection.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/modelPlaza/PlazaFilterBar.vue', () => ({ default: { template: '<div data-classic />' } }))

describe('ModelPlazaView', () => {
  it('prefers the mode returned with the data over stale public settings', async () => {
    app.cachedPublicSettings = { model_plaza_mode: 'v1' }
    getModelPlaza.mockResolvedValueOnce({ mode: 'v2', groups: [], description: '' })
    const wrapper = mount(ModelPlazaView, { global: {
      stubs: { RouterLink: true },
      plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh } })]
    } })
    await flushPromises()
    expect(wrapper.find('[data-catalog]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('官方')
  })

  it('keeps the current model, filters and fragment in the sign-in return path', async () => {
    auth.isAuthenticated = false
    getModelPlaza.mockResolvedValueOnce({ mode: 'v2', groups: [], description: '' })
    const wrapper = mount(ModelPlazaView, { global: {
      stubs: { RouterLink: RouterLinkStub },
      plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh } })]
    } })
    for (const fullPath of ['/model-plaza?model=first', '/model-plaza?model=new&platform=openai#rates']) {
      route.fullPath = fullPath
      await flushPromises()
      expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({ path: '/login', query: { redirect: fullPath } })
    }
  })

  it('discards a late personal quote when the viewer signs out of the embedded page', async () => {
    route.query.embedded = '1'
    auth.isAuthenticated = true
    let finish!: (result: { description: string; groups: never[] }) => void
    getModelPlaza.mockReset().mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce({ groups: [], description: 'Public quote' })
    const wrapper = mount(ModelPlazaView, { global: {
      stubs: { RouterLink: true },
      plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh } })]
    } })
    auth.isAuthenticated = false
    await flushPromises()
    expect(getModelPlaza.mock.calls[0][0].signal.aborted).toBe(true)
    finish({ description: 'Private quote', groups: [] })
    await flushPromises()
    expect(wrapper.text()).toContain('Public quote')
    expect(wrapper.text()).not.toContain('Private quote')
    expect(wrapper.getComponent(ModelPlazaContent).props('embedded')).toBe(false)
  })

  it.each([
    { embedded: '', login: false, inApp: false },
    { embedded: '1', login: false, inApp: false },
    { embedded: '1', login: true, inApp: true }
  ])('shares the site mode across layouts ($embedded / $login)', async ({ embedded, login, inApp }) => {
    route.query.embedded = embedded
    auth.isAuthenticated = login
    app.cachedPublicSettings = {}
    getModelPlaza.mockReset().mockResolvedValue({
      groups: [{ id: 1, platform: 'openai', name: 'Empty', rate_multiplier: 1, models: [] }],
      description: '**Notice**<script>alert(1)</script>'
    })
    const wrapper = mount(ModelPlazaView, { global: {
      stubs: { RouterLink: true },
      plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh } })]
    } })
    await flushPromises()
    expect(wrapper.getComponent(ModelPlazaContent).props('embedded')).toBe(inApp)
    expect(wrapper.find('nav').exists()).toBe(!inApp)
    expect(wrapper.find('[data-classic]').exists()).toBe(true)
    expect(wrapper.text()).toContain('官方参考价')

    app.cachedPublicSettings.model_plaza_mode = 'v2'
    await flushPromises()
    expect(wrapper.find('[data-catalog]').exists()).toBe(true)
    expect(wrapper.find('[data-classic]').exists()).toBe(false)
    expect(wrapper.find('h1').exists()).toBe(!inApp)
    expect(wrapper.text()).not.toContain('官方')
    expect(wrapper.text()).toContain('共 0 个模型，覆盖 0 个分组')
    expect(wrapper.get('strong').text()).toBe('Notice')
    expect(wrapper.find('script').exists()).toBe(false)

    app.cachedPublicSettings.model_plaza_mode = 'v3'
    await flushPromises()
    expect(wrapper.find('[data-classic]').exists()).toBe(true)
    expect(getModelPlaza).toHaveBeenCalledTimes(1)
  })
})
