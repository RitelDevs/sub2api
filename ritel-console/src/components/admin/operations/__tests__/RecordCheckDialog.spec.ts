import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, expect, it, vi } from 'vitest'
import { listUserRecharges, type UserRechargeRecord } from '@/api/admin/userRecharges'
import { listChannelCostRecords, type ChannelCostRecord } from '@/api/admin/channelCostRecords'
import { readFundsLedger } from '@/api/admin/fundsLedger'
import accountOps from '@/i18n/locales/en/accountOps'
import common from '@/i18n/locales/en/common'
import userRecharges from '@/i18n/locales/en/userRecharges'
import profitOps from '@/i18n/locales/en/profitOps'
import fundsLedger from '@/i18n/locales/en/fundsLedger'
import RecordCheckDialog from '../RecordCheckDialog.vue'
import type { Entry } from '../reconciliation'

vi.mock('@/api/admin/channelCostRecords', () => ({ listChannelCostRecords: vi.fn() }))
vi.mock('@/api/admin/userRecharges', () => ({ listUserRecharges: vi.fn() }))
vi.mock('@/api/admin/fundsLedger', () => ({ readFundsLedger: vi.fn() }))
const at = '2026-12-11T08:00:00.123456Z'
const income: UserRechargeRecord = {
  id: 'payment:12345', source: 'payment', user_id: 8, user_account: 'sample@example.invalid', user_name: 'Test customer',
  amount: '56.00', currency: 'CNY', amount_basis: 'order_amount', credited_amount: '60.00', status: 'REFUND_PENDING',
  refund_amount: '10.00', refund_currency: 'CNY', recharged_at: at, kind: 'balance', method: 'alipay', method_detail: '',
}
const cost: ChannelCostRecord = {
  id: 45, channel_id: 'manual-example', channel_name: 'Example', amount: '56.00', currency: 'USD',
  payment_method: 'wechat', recharged_at: at, created_at: at,
}
const pagination = { page: 1, page_size: 20, total: 80 }
function open(entry: Entry) {
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en: { ...common, accountOps, userRecharges, profitOps, fundsLedger } } })
  return mount(RecordCheckDialog, { props: { entry }, global: { plugins: [i18n], stubs: { teleport: true } } })
}
afterEach(() => vi.resetAllMocks())
it('compares only the full income ID, never sends a private search, and reveals identity on demand', async () => {
  vi.mocked(listUserRecharges).mockResolvedValue({ ...pagination, queried_at: at, unlinked_legacy_card_orders: 0, items: [
    { ...income, id: 'redeem:12345', amount: '999' }, { ...income, status: 'PARTIALLY_REFUNDED' },
  ] })
  const w = open({ row: { ...income, included: true }, ledger: true })
  await flushPromises()
  expect(listUserRecharges).toHaveBeenCalledWith({ from: '2026-12-11T08:00:00.123Z', until: '2026-12-11T08:00:00.124Z', page: 1, page_size: 20, search: '', method: 'alipay', source: 'payment' }, expect.anything())
  expect(w.text()).toContain(accountOps.desk.sameId)
  expect(w.text()).toContain('Refunded 10.00 CNY')
  expect(w.text()).toContain('Refund amount 10.00 CNY')
  expect(w.text()).not.toContain('999')
  expect(w.text()).toContain('60.00')
  for (const field of [income.user_account, income.user_name, income.id]) expect(w.html()).not.toContain(field)
  await w.get('[data-testid=reveal-entry]').trigger('click')
  for (const field of [income.user_account, income.user_name, income.id]) expect(w.text()).toContain(field)
  await w.get('[data-testid=reveal-entry]').trigger('click')
  expect(w.text()).not.toContain(income.id)
  w.unmount()
})
it('never scans beyond one filtered cost page or assumes the ledger currency was the original one', async () => {
  vi.mocked(listChannelCostRecords).mockResolvedValue({ ...pagination, channels: [], items: [{ ...cost, id: 46 }] })
  const w = open({ row: { ...cost, currency: 'CNY' }, ledger: true })
  await flushPromises()
  expect(listChannelCostRecords).toHaveBeenCalledTimes(1)
  expect(listChannelCostRecords).toHaveBeenCalledWith({ channel_id: cost.channel_id, payment_method: cost.payment_method, page: 1 }, expect.anything())
  expect(w.text()).toContain(accountOps.desk.recentMiss)
  expect(w.get('[data-testid=original-value]').text()).toBe('—')
  expect(w.text()).not.toContain('USD')
  w.unmount()
})
it('retries a failed comparison without replacing the original and cancels on close', async () => {
  vi.mocked(readFundsLedger).mockRejectedValueOnce(new Error('offline')).mockImplementationOnce(() => new Promise(() => {}))
  const w = open({ row: cost, ledger: false })
  await flushPromises()
  expect(w.get('[role=alert]').text()).toContain(accountOps.desk.lookupFailed)
  expect(w.get('[data-testid=original-value]').text()).toBe('56.00 USD')
  await w.findAll('button').find(button => button.text() === common.common.retry)!.trigger('click')
  const calls = vi.mocked(readFundsLedger).mock.calls
  expect(calls).toHaveLength(2)
  expect(calls[1][0]).toEqual(calls[0][0])
  w.unmount()
  expect(calls[1][1]?.aborted).toBe(true)
})

it('keeps the selected amount but never pairs or reveals a rounded ID in either direction', async () => {
  const unsafe = Number.MAX_SAFE_INTEGER + 1
  for (const ledger of [true, false]) {
    for (const row of [{ ...cost, id: unsafe }, { ...income, user_id: unsafe }]) {
      const w = open({ row, ledger })
      await flushPromises()
      expect(w.text()).toContain(accountOps.desk.impreciseId)
      expect(w.text()).not.toContain(accountOps.desk.sameId)
      expect(w.find('[data-testid=reveal-entry]').exists()).toBe(false)
      expect(w.get(`[data-testid=${ledger ? 'original' : 'book'}-value]`).text()).toBe('—')
      expect(w.get(`[data-testid=${ledger ? 'book' : 'original'}-value]`).text()).toContain('56.00')
      w.unmount()
    }
  }
  for (const read of [readFundsLedger, listUserRecharges, listChannelCostRecords]) expect(read).not.toHaveBeenCalled()
})

it('keeps exact string references and safe integers at the boundary', async () => {
  const exact = { ...income, id: 'payment:9007199254740993', user_id: Number.MAX_SAFE_INTEGER }
  vi.mocked(listUserRecharges).mockResolvedValue({ ...pagination, queried_at: at, unlinked_legacy_card_orders: 0,
    items: [{ ...exact, id: 'payment:9007199254740992', amount: '99' }, exact] })
  const w = open({ row: exact, ledger: true })
  await flushPromises()
  expect(w.text()).toContain(accountOps.desk.sameId)
  expect(w.get('[data-testid=original-value]').text()).toBe('56.00 CNY')
  expect(w.html()).not.toContain(exact.id)
  w.unmount()
})
