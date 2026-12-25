import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount, type VueWrapper } from '@vue/test-utils'
import DataTable from '@/components/common/DataTable.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ProxiesView from '../ProxiesView.vue'

const { api, app, copy } = vi.hoisted(() => ({
  api: {
    list: vi.fn(), testProxy: vi.fn(), checkProxyQuality: vi.fn(), batchDelete: vi.fn(), exportData: vi.fn(),
  },
  app: { showInfo: vi.fn(), showError: vi.fn(), showSuccess: vi.fn() },
  copy: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('@/api/admin', () => ({ adminAPI: { proxies: api } }))
vi.mock('@/api/admin/autoConfig', () => ({ getAutoConfig: vi.fn().mockResolvedValue({ static_proxy_ids: [] }), saveOAuthProxyPool: vi.fn() }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: copy }) }))
vi.mock('vue-i18n', async () => ({ ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'), useI18n: () => ({
  t: (key: string, params?: object) => params ? `${key} ${JSON.stringify(params)}` : key,
}) }))

let wrapper: VueWrapper
const rows = Array.from({ length: 7 }, (_, index) => ({
  id: index + 1, name: `Test ${index}`, host: '::1', port: 8080, protocol: 'https', username: 'a b', password: 'test@value',
  latency_ms: 100, ip_address: '192.0.2.1', country: 'UK', account_count: index,
}))
const action = (label: string) => wrapper.findAll('button').find(button => button.text() === label)!
function select(ids: number[]) {
  wrapper.getComponent(DataTable).vm.$emit('update:selectedKeys', ids)
  return flushPromises()
}
beforeEach(async () => {
  vi.clearAllMocks()
  api.list.mockResolvedValue({ items: rows.map(row => ({ ...row })), total: rows.length, pages: 1 })
  wrapper = shallowMount(ProxiesView, {
    attachTo: document.body,
    global: { plugins: [createPinia()], stubs: {
      AppLayout: { template: '<div><slot name="actions" /><slot /></div>' },
      TablePageLayout: { template: '<div><slot name="table" /></div>' },
      MoreActions: { template: '<div><slot /></div>' },
      ProxyAddress: false, Teleport: true,
      DataTable: { name: 'DataTable', props: ['data'], template: `<div><section v-for="row in data" :key="row.id">
        <slot name="cell-address" :row="row" /><slot name="cell-actions" :row="row" />
      </section></div>` },
    } },
  })
  await flushPromises()
})
afterEach(() => wrapper.unmount())

describe('proxy operations', () => {
  it('keeps the quick copy and offers masked keyboard and context-menu alternatives', async () => {
    const [quick, more] = wrapper.get('section').findAll('button')
    await quick.trigger('click')
    expect(copy).toHaveBeenCalledWith('https://a%20b:test%40value@[::1]:8080', 'admin.proxies.urlCopied')
    await more.trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    // Teleport stubs replace their slot nodes on a roving tabindex update.
    const items = () => wrapper.findAll('[role="menuitem"]')
    expect(items()).toHaveLength(3)
    expect(document.activeElement).toBe(items()[0].element)
    expect(wrapper.get('[role="menu"]').text()).not.toContain('test%40value')
    await items()[0].trigger('keydown', { key: 'End' })
    await flushPromises()
    expect(document.activeElement).toBe(items()[2].element)
    await items()[2].trigger('keydown', { key: 'Escape' })
    expect(document.activeElement).toBe(more.element)
    await quick.trigger('contextmenu')
    await wrapper.findAll('[role="menuitem"]')[2].trigger('click')
    expect(copy).toHaveBeenLastCalledWith('[::1]:8080', 'admin.proxies.urlCopied')
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
  })

  it('rejects stale batch confirmation and blocks deleting a bound proxy', async () => {
    await wrapper.findAll('section')[1].findAll('button').find(button => button.text() === 'common.delete')!.trigger('click')
    expect(app.showError).toHaveBeenCalledWith('admin.proxies.deleteBlockedInUse')
    expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false)
    await select([1, 2])
    await action('admin.proxies.batchDeleteAction').trigger('click')
    expect(wrapper.getComponent(ConfirmDialog).props('danger')).toBe(true)
    await select([2, 3])
    expect(wrapper.findComponent(ConfirmDialog).exists()).toBe(false)
    expect(api.batchDelete).not.toHaveBeenCalled()
  })

  it('checks only selected rows with five concurrent connections and refreshes once', async () => {
    const release: (() => void)[] = []
    api.testProxy.mockImplementation(() => new Promise(resolve => release.push(() => resolve({ success: true, message: '' }))))
    await select([1, 2, 3, 4, 5, 6])
    await action('admin.proxies.batchTest').trigger('click')
    await flushPromises()
    expect(api.testProxy).toHaveBeenCalledTimes(5)
    release.shift()!()
    await flushPromises()
    expect(api.testProxy.mock.calls.map(([id]) => id)).toEqual([1, 2, 3, 4, 5, 6])
    release.forEach(resolve => resolve())
    await flushPromises()
    expect(api.list).toHaveBeenCalledTimes(2)
    expect(app.showSuccess).toHaveBeenCalledTimes(1)
  })

  it('clears stale exit details on base failure and keeps quality status precedence for the single report', async () => {
    api.checkProxyQuality.mockResolvedValue({
      items: [{ target: 'base_connectivity', status: 'failed' }], summary: 'blocked', checked_at: 42,
      grade: 'D', score: 30, failed_count: 1, challenge_count: 1, warn_count: 1,
    })
    await wrapper.get('[aria-label="admin.proxies.qualityCheck"]').trigger('click')
    await flushPromises()
    expect(wrapper.getComponent(DataTable).props('data')[0]).toMatchObject({
      latency_status: 'failed', latency_ms: undefined, ip_address: undefined, country: undefined,
      quality_status: 'challenge', quality_score: 30, quality_checked: 42,
    })
    expect(wrapper.getComponent({ name: 'ProxyQualityReportDialog' }).props('name')).toBe('Test 0')
    expect(api.list).toHaveBeenCalledTimes(1)
  })
})
