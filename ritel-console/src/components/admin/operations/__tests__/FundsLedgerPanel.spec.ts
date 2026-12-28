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
 expect(w.text()).toContain(accountOps.desk.zeroBase)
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
  expect(w.text()).toContain(accountOps.desk.incomplete)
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

it('preserves the signed percentage returned by the server and labels the two bases without claiming profit', async () => {
  read.mockResolvedValueOnce({ ...base, summary: { ...base.summary, profit: '-0.00000001', margin: '-0.00000001' }, unlinked_legacy_card_orders: 2 })
  const w = open(); await flushPromises()
  expect(w.get('[data-summary=margin]').text()).toBe('-0.00000001%')
  expect(w.get('[data-summary=profit]').text()).toBe('¥ -0.00000001')
  for (const key of ['included', 'costs', 'difference', 'share', 'noDeduction', 'ledgerUnit'] as const) expect(w.text()).toContain(accountOps.desk[key])
  expect(w.text()).toContain(accountOps.desk.legacy.replace('{count}', '2'))
  expect(w.text()).not.toContain(fundsLedger.profit)
  w.unmount()
})

it('distinguishes period totals, excluded rows, refund amounts and refund statuses across detail pages', async () => {
  const row = { id: 'payment:7', source: 'payment' as const, kind: 'balance' as const, user_id: 12, user_account: '', user_name: '',
    amount: '0', amount_basis: 'paid' as const, currency: 'CNY', method: 'alipay' as const, method_detail: '', credited_amount: null,
    included: true, status: 'REFUND_FAILED', refund_amount: null, refund_currency: 'CNY', recharged_at: base.from }
  read.mockImplementation(async q => ({ ...base, summary: { ...base.summary, complete: false, unknown_income: 1, refunded_orders: 1 },
    income: { ...base.income, page: q.income_page, items: q.income_page === 1 ? [row] : [row, { ...row, id: 'payment:8', amount: null, included: false, status: 'REFUND_PENDING', refund_amount: '3.00' }] },
    costs: { ...base.costs, page: q.cost_page },
  }))
  const w = open(); await flushPromises()
  await w.get('[data-testid=ledger-side-costs]').trigger('click')
  await w.get('[data-testid=funds-costs]').findAll('button').at(-1)!.trigger('click'); await flushPromises()
  await w.get('[data-testid=review-excluded]').trigger('click')
  const rows = w.get('[data-testid=funds-income]')
  expect(rows.text()).toContain(accountOps.desk.pageEmpty)
  expect(read).toHaveBeenCalledTimes(2)
  await rows.findAll('button').at(-1)!.trigger('click'); await flushPromises()
  expect(read).toHaveBeenLastCalledWith({ ...read.mock.calls[0][0], income_page: 2, cost_page: 2 }, expect.anything())
  expect(rows.findAll('[data-testid=check-income]')).toHaveLength(1)
  expect(rows.text()).toContain(fundsLedger.notCounted)
  await w.get('[data-testid=review-refunds]').trigger('click')
  expect(rows.findAll('[data-testid=check-income]')).toHaveLength(1)
  expect(rows.text()).toContain(userRecharges.states.REFUND_PENDING)
  await rows.get('[data-testid=scope-refunds]').trigger('click')
  expect(rows.findAll('[data-testid=check-income]')).toHaveLength(2)
  expect(read).toHaveBeenCalledTimes(3)
  w.unmount()
})

it('refreshes a failed rolling preset on returning from a save without overwriting unsubmitted dates', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-10T13:59:04.121Z'))
  const w = open(); await flushPromises()
  read.mockRejectedValueOnce(new Error('offline'))
  await w.get('[data-testid=funds-last24h]').trigger('click'); await flushPromises()
  await w.get('[data-testid=funds-from]').setValue('2026-01-01T01:00')
  await w.setProps({ active: false })
  vi.setSystemTime(new Date('2026-12-10T14:00:01.406Z'))
  await w.setProps({ active: true, revision: 1 }); await flushPromises()
  expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2026-12-09T14:00:01.406Z', until: '2026-12-10T14:00:01.406Z' }), expect.anything())
  expect(w.get<HTMLInputElement>('[data-testid=funds-from]').element.value).toBe('2026-01-01T01:00')
  w.unmount()
})

it('does not stretch fixed periods and checks the receipt by recharge time even if server clocks differ', async () => {
  const w = open(); await flushPromises()
  await w.get('[data-testid=funds-from]').setValue('2026-01-02T10:00')
  await w.get('[data-testid=funds-until]').setValue('2026-01-02T11:00')
  read.mockRejectedValueOnce(new Error('offline'))
  await w.get('form').trigger('submit'); await flushPromises()
  const fixed = read.mock.calls.at(-1)![0]
  const receipt = { id: 3, channel_id: 'demo', channel_name: 'Demo', payment_method: 'alipay' as const,
    amount: '9.10', currency: 'CNY' as const, recharged_at: fixed.until, created_at: fixed.from }
  await w.setProps({ active: false }); await w.setProps({ active: true, revision: 1, receipt }); await flushPromises()
  expect(read).toHaveBeenLastCalledWith(fixed, expect.anything())
  expect(w.get('[data-testid=ledger-receipt]').text()).toContain(accountOps.desk.receiptOutside)
  await w.get('[data-testid=inspect-receipt]').trigger('click')
  expect(w.emitted('inspect')?.[0]).toEqual([{ row: receipt, ledger: false }])
  await w.setProps({ receipt: { ...receipt, recharged_at: fixed.from, created_at: fixed.until } })
  expect(w.get('[data-testid=ledger-receipt]').text()).toContain(accountOps.desk.receiptInside)
  w.unmount()
})

it('keeps the failed period and its exact retry through income, cost and failed page reads', async () => {
  const w = open(); await flushPromises()
  const initial = read.mock.calls[0][0]
  read.mockRejectedValueOnce(new Error('offline'))
  await w.get('[data-testid=funds-lastMonth]').trigger('click'); await flushPromises()
  const failed = read.mock.calls[1][0]
  const error = () => w.get('[data-testid=range-error]')
  expect(error().text()).toContain(profitOps.lastMonth)
  expect(error().text()).toContain(profitOps.thisMonth)
  read.mockImplementationOnce(() => new Promise(() => {}))
  await w.get('[data-testid=funds-income]').findAll('button').at(-1)!.trigger('click'); await flushPromises()
  await w.setProps({ active: false })
  expect(read.mock.calls.at(-1)![1]?.aborted).toBe(true)
  await w.setProps({ active: true }); await flushPromises()
  expect(read).toHaveBeenLastCalledWith({ ...initial, income_page: 2 }, expect.anything())
  expect(error().text()).toContain(profitOps.lastMonth)
  await w.get('[data-testid=ledger-side-costs]').trigger('click')
  read.mockRejectedValueOnce(new Error('page offline'))
  await w.get('[data-testid=funds-costs]').findAll('button').at(-1)!.trigger('click'); await flushPromises()
  expect(w.findAll('[role=alert]')).toHaveLength(2)
  await w.get('[data-testid=page-error] button').trigger('click'); await flushPromises()
  expect(read).toHaveBeenLastCalledWith({ ...initial, income_page: 2, cost_page: 2 }, expect.anything())
  expect(error().text()).toContain(profitOps.thisMonth)
  await error().get('button').trigger('click'); await flushPromises()
  expect(read).toHaveBeenLastCalledWith({ ...failed, income_page: 1, cost_page: 1 }, expect.anything())
  expect(w.get('[data-testid=funds-applied-range]').text()).toContain(profitOps.lastMonth)
  expect(w.find('[role=alert]').exists()).toBe(false)
  w.unmount()
})
