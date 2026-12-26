import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { describe, it, expect, vi } from 'vitest'
import ChannelConfig from '../ChannelConfigView.vue'
import { profitScopeFromQuery } from '../channelConfigScope'
vi.mock('vue-i18n',()=>({useI18n:()=>({t:(key:string)=>key})}))
vi.mock('@/stores/auth',()=>({useAuthStore:()=>({user:{id:1}})}))
vi.mock('@/components/layout/AppLayout.vue',()=>({default:{template:'<main><slot /></main>'}}))
vi.mock('@/components/admin/operations/UpstreamPools.vue', () => ({ default: {
  props: ['userId'], emits: ['changed'],
  template: `<button data-testid="pools" @click="$emit('changed')">{{ userId }}</button>`
} }))
const listProfitProviders = vi.hoisted(() => vi.fn(async () => ({ items: [], total: 0, page: 1, page_size: 20 })))
vi.mock('@/api/admin/profitOperations', () => ({ listProfitProviders }))
vi.mock('@/api/admin/upstreamChannels', () => ({ getUpstreamChannel: vi.fn() }))
vi.mock('@/components/admin/operations/MatureProvidersPanel.vue', () => ({ default: {
  props: { passive: Boolean }, emits: ['changed'],
  template: `<button data-testid="provider-save" :data-passive="passive" @click="$emit('changed')" />`
} }))
vi.mock('@/components/admin/operations/UpstreamChannelManager.vue',()=>({default:{template:'<div data-testid="manager" />'}}))
vi.mock('@/components/admin/operations/ProfitAnalytics.vue',()=>({default:{props: ['active'], template: '<div data-testid="profit" :data-active="active" />' }}))
vi.mock('../AccountOpsView.vue',()=>({default:{props: ['active'], template: '<div data-testid="accounts" :data-active="active" />' }}))
describe('channel configuration',()=>{
 it('preserves legacy query filters without adopting arbitrary fields',()=>{
  expect(profitScopeFromQuery({channel_id:'7',account_id:'42',page:'2',model:'fixture',from:'2026-11-01T00:00:00Z',panel:'profit',token:'discard'})).toEqual({channel_id:7,account_id:42,page:2,model:'fixture',from:'2026-11-01T00:00:00Z'})
 })
 it('shows the linked channel and follows navigation', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{path:'/admin/channel-config',component:ChannelConfig}] })
  await router.push('/admin/channel-config?channel_id=3')
  const w = mount(ChannelConfig, { global: { plugins: [router] } })
  await router.replace('/admin/channel-config?channel_id=6')
  await flushPromises()
  expect(w.get('[data-testid="channel-scope"]').text()).toContain('#6')
  await w.get('[data-testid="channel-scope"]').trigger('click'); await flushPromises()
  expect(w.find('[data-testid="channel-scope"]').exists()).toBe(false)
  w.unmount()
 })
 it('keeps upstream pools available across views and deactivates the hidden panel', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/admin/channel-config', component: ChannelConfig }] })
  await router.push('/admin/channel-config?panel=accounts&account_id=42&pool_id=7')
  const w = mount(ChannelConfig, { global: { plugins: [router] } })
  await vi.waitFor(() => expect(w.get('[data-testid="pools"]').text()).toBe('1'))
  expect(w.get('[data-testid="accounts"]').attributes('data-active')).toBe('true')
  expect(w.get('[data-testid="profit"]').attributes('data-active')).toBe('false')
  await w.get('[data-testid="pools"]').trigger('click')
  await w.get('[data-testid="channel-view-profit"]').trigger('click')
  expect(w.get('[role="status"]').text()).toBe('channelConfig.stale')
  expect(w.get('[data-testid="accounts"]').attributes('data-active')).toBe('false')
  expect(w.get('[data-testid="profit"]').attributes('data-active')).toBe('true')
  expect(w.get('[data-testid="pools"]').isVisible()).toBe(true)
  expect(router.currentRoute.value.query).toMatchObject({ pool_id: '7', account_id: '42' })
  w.unmount()
 })
 it('loads connections on demand and refreshes the linked provider data after editing credentials', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/admin/channel-config', component: ChannelConfig }] })
  await router.push('/admin/channel-config?panel=channels')
  const w = mount(ChannelConfig, { global: { plugins: [router] } })
  await flushPromises()
  expect(listProfitProviders).not.toHaveBeenCalled()
  const connections = w.get<HTMLDetailsElement>('[data-testid="channel-connections"]')
  connections.element.open = true
  await connections.trigger('toggle')
  await vi.waitFor(() => expect(listProfitProviders).toHaveBeenCalledTimes(1))
  await flushPromises()
  const save = w.get('[data-testid="provider-save"]')
  expect(save.attributes('data-passive')).toBe('true')
  await save.trigger('click')
  await flushPromises()
  expect(listProfitProviders).toHaveBeenCalledTimes(2)
  expect(w.get('[role="status"]').text()).toBe('channelConfig.stale')
  w.unmount()
 })
 it.each(['', '?panel=accounts', '?panel=channels', '?panel=profit'])('opens the linked view at %s', async query => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{path:'/admin/channel-config',component:ChannelConfig}] })
  await router.push('/admin/channel-config' + query)
  const w = mount(ChannelConfig, {global:{plugins:[router]}})
  await vi.waitFor(() => expect(w.find('[data-testid="accounts"]').exists()).toBe(true))
  const channels = query === '?panel=accounts' || query === '?panel=channels'
  expect((w.get('[data-testid="config-panel-profit"]').element as HTMLElement).style.display).toBe(channels ? 'none' : '')
  expect((w.get('[data-testid="config-panel-channels"]').element as HTMLElement).style.display).toBe(channels ? '' : 'none')
  const directory = w.get('[data-testid="channel-directory"]')
  ;(directory.element as HTMLDetailsElement).open = true
  await directory.trigger('toggle'); await flushPromises()
  await vi.waitFor(() => expect(w.find('[data-testid="manager"]').exists()).toBe(true))
  w.unmount()
 })
})
