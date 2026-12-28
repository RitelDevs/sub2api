import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import Table from '../ChannelCostTable.vue'
import { listChannelCostRecords, type ChannelCostPage } from '@/api/admin/channelCostRecords'
import accountOps from '@/i18n/locales/zh/accountOps'
import common from '@/i18n/locales/zh/common'
import zh from '@/i18n/locales/zh/profitOps'
vi.mock('@/api/admin/channelCostRecords', () => ({
  CHANNEL_PAYMENT_METHODS: ['wechat', 'alipay', 'binance', 'okx'],
  listChannelCostRecords: vi.fn(),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1 } }) }))
vi.mock('@/components/common/NewFeatureBadge.vue', () => ({ default: { template: '<span />' } }))
const list = vi.mocked(listChannelCostRecords)
const data: ChannelCostPage = { channels: [{ id: 'manual-example7', name: '渠道七' }, { id: 'manual-example8', name: '渠道八' }], items: [], total: 0, page: 1, page_size: 20 }
const open = () => mount(Table, { global: { plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh: { ...common, accountOps, profitOps: zh } } })] } })
beforeEach(() => { vi.resetAllMocks(); list.mockResolvedValue(data) })
it('sends combined filters to the server and resets pagination', async () => {
  const w = open(); await flushPromises()
  await w.get('[data-testid="cost-filter-channel"]').setValue('manual-example7'); await flushPromises()
  await w.get('[data-testid="cost-filter-method"]').setValue('okx'); await flushPromises()
  expect(list).toHaveBeenLastCalledWith({ channel_id: 'manual-example7', payment_method: 'okx', page: 1 }, expect.anything())
  await w.vm.showChannel('manual-example8'); await flushPromises()
  expect(list).toHaveBeenLastCalledWith({ channel_id: 'manual-example8', payment_method: '', page: 1 }, expect.anything())
  w.unmount()
})
it('ignores an older response after the user changes filters', async () => {
  const w = open(); await flushPromises()
  let resolve!: (data: ChannelCostPage) => void
  list.mockImplementationOnce(() => new Promise(done => { resolve = done }))
  await w.get('[data-testid="cost-filter-channel"]').setValue('manual-example7')
  list.mockResolvedValueOnce({ ...data, total: 0 })
  await w.get('[data-testid="cost-filter-method"]').setValue('alipay'); await flushPromises()
  resolve({ ...data, total: 99 }); await flushPromises()
  expect(w.text()).toContain('共 0 条')
  expect(w.text()).not.toContain('99')
  w.unmount()
})
it('retries a failed page with the same channel and displays the original currency and local time', async () => {
  list.mockResolvedValue({ ...data, total: 21 })
  const w = open()
  await flushPromises()
  await w.vm.showChannel('manual-example7')
  list.mockRejectedValueOnce(new Error('offline'))
  await w.findAll('button').find(button => button.text() === zh.next)!.trigger('click')
  await flushPromises()
  expect(w.get('[role="alert"]').text()).toContain(zh.costRecords.loadError)
  list.mockResolvedValueOnce({ ...data, page: 2, total: 21, items: [{
    id: 21, channel_id: 'manual-example7', channel_name: '渠道七', currency: 'USD', amount: '1.25', payment_method: 'wechat',
    recharged_at: '2026-12-22T09:30:12', created_at: '2026-12-22T09:31:00',
  }] })
  await w.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(list).toHaveBeenLastCalledWith({ channel_id: 'manual-example7', payment_method: '', page: 2 }, expect.anything())
  const row = w.get('tbody tr')
  expect(row.text()).toContain('1.25 USD')
  await row.get('[data-test="toggle-details"]').trigger('click')
  expect(w.text()).toContain(zh.costRecords.USD)
  expect(row.text()).toContain(zh.costRecords.methods.wechat)
  expect(row.get('time').text()).toBe('2026-12-22 09:30')
  w.unmount()
})
