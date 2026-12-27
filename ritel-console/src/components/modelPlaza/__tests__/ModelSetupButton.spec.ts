import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { computed, reactive, ref, shallowRef, type Ref } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import zh from '@/i18n/locales/zh/dashboard'
import core from '@/i18n/locales/zh/core'
import { ConsoleNavSourceKey } from '@/navigation/consoleContext'
import ModelSetupButton from '../ModelSetupButton.vue'
import { plazaGroupAccess } from '../plazaAccess'

enableAutoUnmount(afterEach)
const auth = reactive({ isAuthenticated: true })
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
const name = 'Vendor/X+1:rev@2'
const groups = [7, 8, 9].map(id => ({ id, platform: 'composite', name: `Group ${id}`, is_exclusive: id === 9, subscription_type: 'standard' }))

async function render(ids: number[] | null, platform = 'openai', loggedIn = true, paths?: Ref<string[]>) {
  auth.isAuthenticated = loggedIn
  const access = shallowRef<ReadonlySet<number> | null>(ids ? new Set(ids) : null)
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:rest(.*)', component: { template: '<main />' } }] })
  await router.push('/model-plaza')
  const view = mount(ModelSetupButton, {
    props: { groups, platform, name, preferredId: 7 },
    global: {
      provide: {
        [plazaGroupAccess as symbol]: access,
        ...(paths && { [ConsoleNavSourceKey as symbol]: {
          sections: computed(() => [{ tabs: paths.value.map(path => ({ path })) }])
        } })
      },
      stubs: { teleport: true, Icon: true },
      plugins: [router, createI18n({ legacy: false, locale: 'zh', messages: { zh: { ...core, ...zh } } })]
    }
  })
  const target = (button = 'connect') => router.resolve(view.get(`[data-setup-${button}]`).attributes('href'))
  return { view, target, router, access }
}

describe('Model setup handoff', () => {
  it('closes setup on connect revocation and never offers a round trip through keys alone', async () => {
    const paths = ref<string[]>([])
    const { view, target } = await render([7], 'openai', true, paths)
    expect(view.find('[aria-haspopup="dialog"]').exists()).toBe(false)
    paths.value = ['/connect', '/keys']
    await view.vm.$nextTick()
    await view.get('[aria-haspopup="dialog"]').trigger('click')
    expect(target('create').query.returnTo).toBe('connect')
    paths.value = ['/keys']
    await view.vm.$nextTick()
    expect(view.find('[role=dialog], [aria-haspopup="dialog"], a').exists()).toBe(false)
    paths.value = ['/keys', '/connect']
    await view.vm.$nextTick()
    expect(view.find('[aria-haspopup="dialog"]').exists()).toBe(true)
    expect(view.find('[role=dialog], a').exists()).toBe(false)
  })

  it('only offers key creation while both console destinations are visible', async () => {
    const paths = ref(['/connect'])
    const { view, target } = await render([7, 8], 'openai', true, paths)
    await view.get('.model-setup').trigger('click')
    await view.findAll('input[type=radio]')[1].setValue(true)
    expect(view.find('[data-setup-create]').exists()).toBe(false)
    expect(target()).toMatchObject({ path: '/connect', query: { group_id: '8', model: name } })
    paths.value = ['/connect', '/keys']
    await view.vm.$nextTick()
    expect(target('create')).toMatchObject({ path: '/keys', query: { create: '1', returnTo: 'connect', group_id: '8', model: name } })
    paths.value = ['/connect']
    await view.vm.$nextTick()
    expect(view.find('[data-setup-create]').exists()).toBe(false)
    expect(target().query.group_id).toBe('8')
  })

  it('requires an explicit choice before replacing a blocked or revoked group in both destinations', async () => {
    const { view, target, access } = await render([8, 9])
    await view.get('.model-setup').trigger('click')
    const [blocked, first, other] = view.findAll('input[type=radio]')
    expect(blocked.element.disabled).toBe(true)
    expect(view.find('input:checked, a').exists()).toBe(false)
    await first.setValue(true)
    expect(first.element.checked).toBe(true)
    expect(target().query.group_id).toBe('8')
    await other.setValue(true)
    const hints = { client: 'codex', group_id: '9', model: name }
    expect(target()).toMatchObject({ path: '/connect', query: hints })
    expect(target('create')).toMatchObject({ path: '/keys', query: { ...hints, create: '1', returnTo: 'connect' } })
    access.value = new Set([8])
    await view.vm.$nextTick()
    expect(other.element.disabled).toBe(true)
    expect(view.find('input:checked, a').exists()).toBe(false)
    await first.setValue(true)
    expect(target().query.group_id).toBe('8')
    expect(first.element.checked).toBe(true)
    access.value = new Set()
    await view.vm.$nextTick()
    expect(view.find('[role=dialog], .model-setup, a').exists()).toBe(false)
  })

  it('preserves an exact public model and group through the nested login URL', async () => {
    const { view, target, router } = await render(null, 'anthropic', false)
    await view.get('.model-setup').trigger('click')
    const radios = view.findAll('input[type=radio]')
    expect(radios[2].element.disabled).toBe(true)
    await radios[1].setValue(true)
    expect(view.find('[data-setup-create]').exists()).toBe(false)
    expect(target().path).toBe('/login')
    expect(router.resolve(String(target().query.redirect))).toMatchObject({
      path: '/connect', query: { client: 'claude', group_id: '8', model: name }
    })
  })

  it('never routes an unconfirmed group, invalid ID or malformed model hint', async () => {
    const { view, access } = await render(null)
    expect(view.find('.model-setup').exists()).toBe(false)
    access.value = new Set([0, 7])
    await view.setProps({ groups: [{ ...groups[0], id: 0 }] })
    expect(view.find('.model-setup').exists()).toBe(false)
    await view.setProps({ groups, name: 'not a model#' })
    expect(view.find('.model-setup').exists()).toBe(false)
  })

  it.each([['gemini', 'gemini'], ['grok', 'grok'], ['kimi', 'kimi'], ['deepseek', 'dsh'], ['minimax', 'mcode']])(
    'prefers the %s client in a composite group', async (platform, client) => {
      const { view, target } = await render([7], platform)
      await view.get('.model-setup').trigger('click')
      expect(target().query).toEqual({ client, group_id: '7', model: name })
    })
})
