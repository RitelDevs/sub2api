import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import core from '@/i18n/locales/zh/core'
import dashboard from '@/i18n/locales/zh/dashboard'
import ModelPlazaView from '@/views/ModelPlazaView.vue'

enableAutoUnmount(afterEach)
const { getModelPlaza, getAvailable } = vi.hoisted(() => ({ getModelPlaza: vi.fn(), getAvailable: vi.fn() }))
const auth = { isAuthenticated: true, user: { id: 1 } }
vi.mock('@/api/modelPlaza', () => ({ getModelPlaza }))
vi.mock('@/api/groups', () => ({ default: { getAvailable } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ fetchPublicSettings: vi.fn() }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('@/components/modelPlaza/PlazaNavBar.vue', () => ({ default: { template: '<nav />' } }))

const name = 'Vendor/X+1'
function model(id = name, platform = 'openai') {
  return { name: id, platform, official_pricing: null, pricing: { billing_mode: 'token', input_price: 2e-6, output_price: 4e-6 } }
}
const groups = [
  { id: 1, name: 'Direct', models: [model(), model(`${name}-mini`), model(name.toLowerCase())] },
  { id: 2, name: 'Mixed', models: [model(), model(name, 'gemini')] },
  { id: 3, name: 'Hidden', models: [{ ...model(), profile: { status: 'hidden' } }] }
].map(group => ({ ...group, platform: 'composite', rate_multiplier: group.id, subscription_type: 'standard', is_exclusive: group.id === 2 }))

async function render(mode: 'v1' | 'v2', loggedIn = true) {
  auth.isAuthenticated = loggedIn
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/model-plaza', component: ModelPlazaView }, { path: '/login', component: { template: '<main />' } }
  ] })
  await router.push('/model-plaza?embedded=1&model=Vendor%2FX%2B1&from=usage#rates')
  getModelPlaza.mockResolvedValue({ mode, description: '', groups })
  getAvailable.mockResolvedValue([{ id: 1, status: 'active' }, { id: 2, status: 'inactive' }])
  const view = mount(ModelPlazaView, { global: {
    plugins: [router, createI18n({ legacy: false, locale: 'zh', messages: { zh: { ...core, ...dashboard } } })],
    stubs: { teleport: true, Icon: true, PlatformIcon: true }
  } })
  await flushPromises()
  await vi.dynamicImportSettled()
  const quotes = () => view.findAll(mode === 'v1' ? '[data-model-name]' : '[data-plaza-offer] h3').map(row => row.text())
  async function filterBy(field: 'group' | 'platform', label: string) {
    await view.findAll('button').find(button => button.text() === '筛选')!.trigger('click')
    if (mode === 'v1') {
      const select = view.get(`[data-testid="plaza-filter-${field}"]`)
      await select.setValue(select.findAll('option').find(option => option.text() === label)!.attributes('value'))
    } else {
      await view.findAll(`[data-filter="${field}"]`).find(button => button.text().includes(label))!.trigger('click')
      if (view.find('[role=dialog]').exists()) await view.get('[role=dialog] .btn-primary').trigger('click')
    }
  }
  return { router, view, quotes, filterBy }
}

describe('Model Plaza receipt links', () => {
  it.each(['v1', 'v2'] as const)('distinguishes an empty catalogue from an unmatched search in %s', async mode => {
    getModelPlaza.mockResolvedValueOnce({ mode, description: '', groups: [] })
    const { view } = await render(mode)
    expect(view.text()).toContain('没有匹配的模型')
    await view.get('[data-testid="plaza-clear-target"]').trigger('click')
    await flushPromises()
    expect(view.text()).toContain(mode === 'v1' ? '暂无可展示的分组' : '暂无可展示的模型')
  })

  it.each(['v1', 'v2'] as const)('shows every visible exact quote across platforms in %s', async mode => {
    const { view, quotes } = await render(mode)
    expect(quotes()).toEqual(mode === 'v1' ? [name, name, name] : ['Direct', 'Mixed', 'Mixed'])
    expect(view.text()).not.toContain('Hidden')
    expect(view.text()).not.toContain('-mini')
    expect(view.findAll('[data-setup-unavailable]')).toHaveLength(2)
  })

  it.each(['v1', 'v2'] as const)('limits to bindable groups and clears the entire lookup without leaving %s', async mode => {
    const { view, quotes, router } = await render(mode)
    const available = view.get('button[aria-pressed="false"]')
    expect(available.text()).toBe('仅看可用')
    await available.trigger('click')
    expect(quotes()).toEqual([mode === 'v1' ? name : 'Direct'])
    const clear = view.get('[data-testid="plaza-clear-target"]')
    expect(clear.text()).toContain('精确匹配')
    await clear.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/model-plaza?embedded=1&from=usage#rates')
    expect(view.get('input[type=text]').element.value).toBe('')
    expect(view.text()).toContain(`${name}-mini`)
    expect(view.text()).toContain('Mixed')
    expect(available.attributes('aria-pressed')).toBe('false')
    expect(view.find('[data-testid="plaza-clear-target"]').exists()).toBe(false)
  })

  it.each(['v1', 'v2'] as const)('does not substitute a different group when availability excludes the chosen one in %s', async mode => {
    const { view, quotes, filterBy } = await render(mode)
    const available = view.get('button[aria-pressed="false"]')
    await filterBy('group', 'Mixed')
    expect(quotes()).toHaveLength(2)
    await available.trigger('click')
    expect(quotes()).toEqual([])
    expect(view.text()).toContain('暂无可用分组')
    await available.trigger('click')
    expect(quotes()).toHaveLength(2)
    await view.get('[data-testid="plaza-clear-target"]').trigger('click')
    expect(view.text()).toContain(`${name}-mini`)
    await available.trigger('click')
    await view.get('input[type=text]').setValue('missing')
    expect(view.text()).toContain('没有匹配的模型')
  })

  it('keeps the selected platform when its last offer is excluded', async () => {
    const { view, quotes, filterBy } = await render('v2')
    const available = view.get('button[aria-pressed="false"]')
    await filterBy('platform', 'Gemini')
    expect(quotes()).toEqual(['Mixed'])
    await available.trigger('click')
    expect(quotes()).toEqual([])
    await available.trigger('click')
    expect(quotes()).toEqual(['Mixed'])
  })

  it('updates an existing guest page for a platform link and clears it from inside the drawer', async () => {
    getAvailable.mockClear()
    const { view, router, quotes } = await render('v2', false)
    expect(getAvailable).not.toHaveBeenCalled()
    expect(view.text()).not.toContain('仅看可用')
    await router.push({ query: { ...router.currentRoute.value.query, platform: 'gemini' }, hash: '#rates' })
    await flushPromises()
    expect(quotes()).toEqual(['Mixed'])
    const dialog = view.get('[role=dialog]')
    expect(dialog.get('[data-setup-unavailable]').text()).toBe('暂不可绑定')
    expect(dialog.find('[aria-haspopup="dialog"]').exists()).toBe(false)
    await dialog.findAll('button').find(button => button.text() === '查看全部模型')!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/model-plaza?embedded=1&from=usage#rates')
    expect(view.find('[role=dialog]').exists()).toBe(false)
    expect(router.resolve(view.get('a').attributes('href')).query.redirect).toBe('/model-plaza?embedded=1&from=usage#rates')
    expect(view.findAll('[data-model-card]')).toHaveLength(4)
  })

  it.each(['v1', 'v2'] as const)('keeps an unmatched link exact until a manual search replaces it in %s', async mode => {
    const { view, router, quotes } = await render(mode)
    await router.push({ query: { embedded: '1', model: 'Vendor/X' } })
    await flushPromises()
    expect(quotes()).toEqual([])
    expect(view.text()).toContain('没有匹配的模型')
    const search = view.get('input[type=text]')
    await search.setValue('mini')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ embedded: '1' })
    expect(search.element.value).toBe('mini')
    expect(view.get(mode === 'v1' ? '[data-model-name]' : '[data-model-card] h2').text()).toBe(`${name}-mini`)
  })
})
