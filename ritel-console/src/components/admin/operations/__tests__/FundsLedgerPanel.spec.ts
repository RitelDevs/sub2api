import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import Panel from '../FundsLedgerPanel.vue'
import { readFundsLedger, type FundsLedgerSnapshot } from '@/api/admin/fundsLedger'
import accountOps from '@/i18n/locales/en/accountOps'
import common from '@/i18n/locales/en/common'
import userRecharges from '@/i18n/locales/en/userRecharges'
import fundsLedger from '@/i18n/locales/en/fundsLedger'
import profitOps from '@/i18n/locales/en/profitOps'
vi.mock('@/api/admin/fundsLedger', () => ({ readFundsLedger: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1 } }) }))
vi.mock('@/components/common/NewFeatureBadge.vue', () => ({ default: { template: '<span />' } }))
const read = vi.mocked(readFundsLedger)
const base: FundsLedgerSnapshot = {
 from: '2026-12-01T00:00:00Z', until: '2026-12-20T00:00:00Z', queried_at: '2026-12-21T00:00:00Z', currency: 'CNY',
 summary: { income: '100.00000000', cost: '70.00000000', profit: '30.00000000', margin: '30.00000000', complete: true, unknown_income: 0, book_value_income: 1, refunded_orders: 0 },
 income: { items: [], total: 40, page: 1, page_size: 20 }, costs: { items: [], total: 50, page: 1, page_size: 20 }, unlinked_legacy_card_orders: 0,
}
const open = () => mount(Panel, { global: { plugins: [createPinia(), createI18n({ legacy: false, locale: 'en', messages: { en: { ...common, accountOps, userRecharges, fundsLedger, profitOps } } })] } })
beforeEach(() => {
 vi.resetAllMocks()
 read.mockImplementation(async query => ({ ...base, from: query.from, until: query.until, income: { ...base.income, page: query.income_page }, costs: { ...base.costs, page: query.cost_page } }))
})
it('uses CNY only and keeps whole-period totals when income and costs paginate independently', async () => {
 const w = open(); await flushPromises()
 expect(w.findAll('[data-rate]')).toHaveLength(0)
 expect(w.get('[data-summary="profit"]').text()).toContain('30.00')
 expect(w.get('[data-summary="margin"]').text()).toBe('30.00%')
 const initial = read.mock.calls[0][0]
 expect(initial).not.toHaveProperty('rates')
 expect(initial).not.toHaveProperty('currency')
 await w.get('[data-testid="funds-income"]').findAll('button').at(-1)!.trigger('click'); await flushPromises()
 expect(read).toHaveBeenLastCalledWith({ ...initial, income_page: 2 }, expect.anything())
 expect(w.get('[data-summary="profit"]').text()).toContain('30.00')
 await w.get('[data-testid="ledger-side-costs"]').trigger('click')
 await w.get('[data-testid="funds-costs"]').findAll('button').at(-1)!.trigger('click'); await flushPromises()
 expect(read).toHaveBeenLastCalledWith({ ...initial, income_page: 2, cost_page: 2 }, expect.anything())
 w.unmount()
})
it('rejects reversed dates before fetching and does not invent a zero-income margin', async () => {
 read.mockResolvedValue({ ...base, summary: { ...base.summary, income: '0', cost: '5', profit: '-5', margin: null } })
 const w = open(); await flushPromises()
 expect(w.get('[data-summary="margin"]').text()).toBe('—')
 expect(w.get('[data-summary="profit"]').text()).toContain('-5.00')
 await w.get('[data-testid="funds-from"]').setValue('2026-12-21T12:00')
 await w.get('[data-testid="funds-until"]').setValue('2026-12-20T12:00')
 await w.get('form').trigger('submit'); await flushPromises()
 expect(read).toHaveBeenCalledTimes(1)
 expect(w.get('[role="alert"]').text()).toContain('end time after the start')
 w.unmount()
})

afterEach(() => vi.useRealTimers())
it.each([
 ['today', [2027, 0, 6, 0, 0, 0], [2027, 0, 6, 12, 34, 56]],
 ['yesterday', [2027, 0, 5, 0, 0, 0], [2027, 0, 6, 0, 0, 0]],
 ['thisWeek', [2027, 0, 4, 0, 0, 0], [2027, 0, 6, 12, 34, 56]],
 ['lastWeek', [2026, 11, 28, 0, 0, 0], [2027, 0, 4, 0, 0, 0]],
 ['last24h', [2027, 0, 5, 12, 34, 56], [2027, 0, 6, 12, 34, 56]],
 ['last48h', [2027, 0, 4, 12, 34, 56], [2027, 0, 6, 12, 34, 56]],
 ['thisMonth', [2027, 0, 1, 0, 0, 0], [2027, 0, 6, 12, 34, 56]],
 ['lastMonth', [2026, 11, 1, 0, 0, 0], [2027, 0, 1, 0, 0, 0]],
] as const)('applies %s with local calendar boundaries and resets both detail pages', async (preset, start, end) => {
 vi.useFakeTimers({ toFake: ['Date'] })
 vi.setSystemTime(new Date(2027, 0, 6, 12, 34, 56))
 const w = open(); await flushPromises()
 await w.get('[data-testid="funds-' + preset + '"]').trigger('click'); await flushPromises()
 expect(read).toHaveBeenLastCalledWith(expect.objectContaining({
  from: new Date(...start).toISOString(), until: new Date(...end).toISOString(),
  income_page: 1, cost_page: 1,
 }), expect.anything())
 w.unmount()
})
it('keeps unknown amounts distinct from zero and retries the failed query without applying later edits', async () => {
  read.mockResolvedValueOnce({
    ...base,
    summary: { ...base.summary, complete: false, unknown_income: 1, refunded_orders: 1 },
    income: { ...base.income, items: [{
      id: 'order:1', user_account: '', user_id: 8, user_name: '', source: 'payment', kind: 'balance', method: 'alipay', method_detail: '',
      amount_basis: 'paid', amount: null, included: false, currency: null, credited_amount: null, status: 'COMPLETED',
      refund_amount: null, refund_currency: null, recharged_at: base.from,
    }] },
    costs: { ...base.costs, items: [{ id: 3, channel_id: 'manual-test', channel_name: 'Channel', payment_method: 'okx',
      amount: '9.10000100', currency: 'CNY', recharged_at: base.from, created_at: base.until }] },
  })
  const w = open()
  await flushPromises()
  expect(w.get('[data-testid="funds-income"]').text()).toContain(fundsLedger.notCounted)
  expect(w.get('[data-testid="funds-costs"]').text()).toContain('¥ 9.100001')
  expect(w.text()).toContain(fundsLedger.knownOnly)
  expect(w.text()).toContain(accountOps.desk.refundCount.replace('{count}', '1'))
  const period = w.get('[data-testid="funds-applied-range"]').text()
  read.mockRejectedValueOnce(new Error('offline'))
  await w.get('[data-testid="funds-yesterday"]').trigger('click')
  await flushPromises()
  const failed = read.mock.calls.at(-1)![0]
  expect(w.get('[data-testid="funds-applied-range"]').text()).toBe(period)
  await w.get('[data-testid="funds-from"]').setValue('2020-01-01T11:00')
  await w.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(read).toHaveBeenLastCalledWith(failed, expect.anything())
  expect(w.find('[role="alert"]').exists()).toBe(false)
  w.unmount()
})

it('discards delayed snapshots after leaving the ledger', async () => {
  let resolve!: (data: FundsLedgerSnapshot) => void
  read.mockImplementationOnce(() => new Promise(done => { resolve = done }))
  const w = open()
  await w.setProps({ active: false })
  expect(read.mock.calls[0][1]?.aborted).toBe(true)
  await w.setProps({ active: true })
  await flushPromises()
  resolve({ ...base, summary: { ...base.summary, profit: '999' } })
  await flushPromises()
  expect(w.get('[data-summary="profit"]').text()).toContain('30.00')
  w.unmount()
})

it('includes a just-recorded cost when returning to a rolling range within the same second', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-10T13:59:04.121Z'))
  const w = open(); await flushPromises()
  await w.setProps({ active: false })
  vi.setSystemTime(new Date('2026-12-10T14:00:01.406Z'))
  await w.setProps({ active: true, revision: 1 }); await flushPromises()
  expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ until: '2026-12-10T14:00:01.406Z' }), expect.anything())
  w.unmount()
})
