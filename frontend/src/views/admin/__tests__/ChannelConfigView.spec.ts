import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { createRouter, createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import ChannelConfig from '../ChannelConfigView.vue'
import { profitScopeFromQuery } from '../channelConfigScope'
import channelConfig from '@/i18n/locales/en/channelConfig'
import upstreamEntities from '@/i18n/locales/en/upstreamEntities'
import profitOps from '@/i18n/locales/en/profitOps'
import common from '@/i18n/locales/en/common'

const api = vi.hoisted(() => ({
  listUpstreamChannels: vi.fn(), getChannelMembers: vi.fn(), getUpstreamChannel: vi.fn(),
  listProviders: vi.fn(), listProfitProviders: vi.fn(), linkProfitChannel: vi.fn(),
}))
vi.mock('@/api/admin/upstreamChannels', () => api)
vi.mock('@/api/admin/profitOperations', () => api)
vi.mock('@/api/admin/matureProviders', () => api)
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1, role: 'admin' } }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot name="actions" /><slot /></main>' } }))
vi.mock('@/components/admin/operations/UpstreamPools.vue', () => ({ default: {
  props: { userId: Number, inDialog: Boolean }, emits: ['changed'],
  template: `<button data-testid="pools" :data-dialog="inDialog" @click="$emit('changed')">{{ userId }}</button>`
} }))
vi.mock('@/components/admin/operations/MatureProvidersPanel.vue', () => ({ default: {
  props: { passive: Boolean }, emits: ['changed'],
  template: `<button data-testid="provider-save" :data-passive="passive" @click="$emit('changed')" />`
} }))
vi.mock('@/components/admin/operations/ProfitAnalytics.vue', () => ({ default: { template: '<div data-testid="profit" />' } }))
vi.mock('@/components/account/AccountUpstreamChannelBinding.vue', () => ({ default: {
  props: ['accountIds'], emits: ['saved'], template: `<button data-testid="bind" @click="$emit('saved')">{{ accountIds.join(',') }}</button>`
} }))
vi.mock('../AccountOpsView.vue', () => ({ default: {
  props: ['channelId', 'accountId', 'embedded'], template: '<div data-testid="accounts">{{ channelId }}/{{ accountId }}</div>'
} }))

const channel = { id: 7, name: 'Alpha', code: 'alpha', members: 1, remark: '', revision: 2 }
const relay = { provider_id: 3, provider_name: 'Relay', channel_id: 7, revision: 4 }
const candidate = { provider_id: 4, provider_name: 'West', channel_id: null, revision: 6 }
enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.resetAllMocks()
  api.listUpstreamChannels.mockResolvedValue({ items: [channel], total: 1 })
  api.getChannelMembers.mockResolvedValue({ items: [{ account_id: 31, account_name: 'First' }], total: 1 })
  api.listProfitProviders.mockResolvedValue({ items: [relay, candidate], total: 2, page: 1, page_size: 20 })
  api.listProviders.mockResolvedValue({ items: [{ id: 3, status: 'connected', low_balance_threshold: 5, metrics: { balance: 0 } }], total: 1 })
})
async function open(query = '') {
  const router = createRouter({ history: createMemoryHistory(), routes: ['/admin/channel-config', '/admin/channels/pricing', '/admin/profit-operations']
    .map(path => ({ path, component: ChannelConfig })) })
  await router.push('/admin/channel-config' + query)
  const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false,
    messages: { en: { ...common, channelConfig, profitOps, upstreamEntities } } })
  const w = mount(ChannelConfig, { global: { plugins: [router, createPinia(), i18n], stubs: { teleport: true } } })
  await vi.waitFor(() => expect(w.find('[data-testid="accounts"]').exists()).toBe(true))
  await flushPromises()
  return { w, router }
}

describe('channel configuration', () => {
  it('preserves legacy query filters without adopting arbitrary fields', () => {
    expect(profitScopeFromQuery({ channel_id: '7', account_id: '42', page: '2', model: 'fixture', from: '2026-11-01T00:00:00Z', panel: 'profit', token: 'discard' }))
      .toEqual({ channel_id: 7, account_id: 42, page: 2, model: 'fixture', from: '2026-11-01T00:00:00Z' })
  })
  it.each(['', '?panel=accounts', '?panel=channels', '?panel=profit'])('keeps the directory and account operations on the channel page at %s', async query => {
    const { w } = await open(query)
    expect(w.get('[data-testid="channel-directory"]').text()).toContain('Alpha')
    expect(w.find('[data-testid="profit"]').exists()).toBe(false)
    expect(w.get('[data-testid="accounts"]').isVisible()).toBe(true)
    expect(w.get('[data-testid="channel-alerts"]').text()).toBe('1')
    expect(w.find('[data-testid="pools"]').exists()).toBe(false)
  })
  it('shows the linked channel, follows navigation and resets the rule scope', async () => {
    const { w, router } = await open('?channel_id=3')
    await router.replace('/admin/channel-config?channel_id=6&account_id=42&token=discard#rules')
    await flushPromises()
    expect(w.get('[data-testid="channel-scope"]').text()).toContain('#6')
    expect(w.get('[data-testid="accounts"]').text()).toBe('6/42')
    expect(w.get('[data-testid="channel-profit-link"]').attributes('href')).toBe('/admin/profit-operations?channel_id=6&account_id=42')
    await w.get('[data-testid="channel-rules"]').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ panel: 'accounts', channel_id: '7' })
    expect(w.get('[data-testid="accounts"]').text()).toBe('7/0')
    await w.get('[data-testid="channel-scope"]').trigger('click'); await flushPromises()
    expect(w.find('[data-testid="channel-scope"]').exists()).toBe(false)
    expect(router.currentRoute.value.hash).toBe('#rules')
  })
  it('opens the requested pool and refreshes the directory without losing the linked account', async () => {
    const { w, router } = await open('?panel=accounts&account_id=42&pool_id=7')
    await vi.waitFor(() => expect(w.get('[data-testid="pools"]').text()).toBe('1'))
    expect(w.get('[data-testid="pools"]').attributes('data-dialog')).toBe('true')
    await w.get('[data-testid="pools"]').trigger('click')
    expect(api.listUpstreamChannels).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.query).toMatchObject({ pool_id: '7', account_id: '42' })
    await w.get('.modal-close').trigger('click'); await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ panel: 'accounts', account_id: '42' })
  })
  it('loads the credential editor on demand and refreshes provider links and directory balances after edits', async () => {
    const { w } = await open('?panel=channels')
    expect(w.find('[data-testid="provider-save"]').exists()).toBe(false)
    await w.get('[data-testid="channel-connections"]').trigger('click')
    await vi.waitFor(() => expect(w.get('[data-testid="provider-save"]').attributes('data-passive')).toBe('true'))
    await flushPromises()
    expect(api.listProfitProviders).toHaveBeenCalledTimes(2)
    await w.get('[data-testid="provider-save"]').trigger('click'); await flushPromises()
    expect(api.listProfitProviders).toHaveBeenCalledTimes(4)
    expect(api.listProviders).toHaveBeenCalledTimes(2)
  })
  it('combines paged providers, excludes muted wallets and keeps missing balance data unknown', async () => {
    api.listProfitProviders.mockImplementation(async page => ({ items: page === 1 ? [relay] : [{ ...candidate, channel_id: 7 }], total: 2 }))
    api.listProviders.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ items: [
      { id: 3, status: 'connected', low_balance_threshold: 5, metrics: { balance: 0 }, suppress_low_balance_alert: true },
      { id: 4, status: 'connected', low_balance_threshold: 2, metrics: { balance: 5 } },
    ], total: 2 })
    const { w } = await open()
    expect(w.get('[data-testid="channel-linked"]').text()).toBe('2')
    expect(w.get('[data-testid="channel-alerts"]').text()).toBe('—')
    expect(w.text()).toContain(channelConfig.unknown)
    expect(w.text()).toContain('West')
    await w.get('[role="alert"] button').trigger('click'); await flushPromises()
    expect(w.get('[data-testid="channel-alerts"]').text()).toBe('0')
    expect(w.text()).toContain(channelConfig.unknown)
    expect(w.find('[role="alert"]').exists()).toBe(false)
  })
  it('requires fresh consent after a provider revision conflict and verifies the saved link', async () => {
    const { w } = await open()
    await w.get('[data-testid="channel-providers"]').trigger('click')
    await vi.waitFor(() => expect(w.find('[data-testid="channel-provider"]').exists()).toBe(true))
    const select = w.get('[data-testid="channel-provider"]')
    await select.setValue('4')
    const save = () => w.get('fieldset button.btn-tonal')
    expect(save().attributes('disabled')).toBeDefined()
    await w.get('fieldset input[type="checkbox"]').setValue(true)
    api.linkProfitChannel.mockRejectedValueOnce({ status: 409 })
    api.listProfitProviders.mockResolvedValueOnce({ items: [relay, { ...candidate, revision: 7 }], total: 2 })
    await save().trigger('click'); await flushPromises()
    expect(api.linkProfitChannel).toHaveBeenCalledWith(4, 7, 6)
    expect(w.get('[role="alert"]').text()).toBe(profitOps.linkConflict)
    expect(w.find('fieldset input[type="checkbox"]').exists()).toBe(false)
    await select.setValue('4')
    await w.get('fieldset input[type="checkbox"]').setValue(true)
    api.listProfitProviders.mockResolvedValueOnce({ items: [relay, { ...candidate, revision: 8, channel_id: 7 }], total: 2 })
    await save().trigger('click'); await flushPromises()
    expect(api.linkProfitChannel).toHaveBeenLastCalledWith(4, 7, 7)
    expect(w.get('[role="status"]').text()).toBe(upstreamEntities.saved)
    expect(w.get('[data-testid="channel-linked"]').text()).toBe('2')
  })
  it('deduplicates member IDs and rereads membership and rules after saving', async () => {
    const { w } = await open('?channel_id=7')
    const previous = w.get('[data-testid="accounts"]').element
    await w.get('[data-testid="channel-members"]').trigger('click')
    await vi.waitFor(() => expect(w.find('[data-testid="bind"]').exists()).toBe(true))
    await w.get('.choice-list input').setValue(true)
    const input = w.get('[data-testid="channel-extra-ids"]')
    await input.setValue('31, -1')
    expect(w.get('[data-testid="bind"]').text()).toBe('')
    await input.setValue('31，42 42')
    expect(w.get('[data-testid="bind"]').text()).toBe('31,42')
    await w.get('[data-testid="bind"]').trigger('click'); await flushPromises()
    expect(api.getChannelMembers).toHaveBeenCalledTimes(2)
    expect(w.get('[data-testid="accounts"]').element).not.toBe(previous)
    expect(w.get('[data-testid="bind"]').text()).toBe('')
  })
})
