import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Table from '../UserRechargeTable.vue'
import { listUserRecharges, type UserRechargePage } from '@/api/admin/userRecharges'
import accountOps from '@/i18n/locales/en/accountOps'
import zhOps from '@/i18n/locales/zh/accountOps'
import hkOps from '@/i18n/locales/zh-Hant-HK/accountOps'
import fundsLedger from '@/i18n/locales/en/fundsLedger'
import zhLedger from '@/i18n/locales/zh/fundsLedger'
import hkLedger from '@/i18n/locales/zh-Hant-HK/fundsLedger'
import hkCommon from '@/i18n/locales/zh-Hant-HK/common'
import hkProfitOps from '@/i18n/locales/zh-Hant-HK/profitOps'
import hkMessages from '@/i18n/locales/zh-Hant-HK/userRecharges'
import enCommon from '@/i18n/locales/en/common'
import zhCommon from '@/i18n/locales/zh/common'
import profitOps from '@/i18n/locales/en/profitOps'
import zhProfitOps from '@/i18n/locales/zh/profitOps'
import messages from '@/i18n/locales/en/userRecharges'
import zhMessages from '@/i18n/locales/zh/userRecharges'

vi.mock('@/api/admin/userRecharges', () => ({
  USER_RECHARGE_METHODS: ['binance_pay', 'okx_pay', 'bepusdt', 'easypay', 'alipay', 'wxpay', 'stripe', 'airwallex', 'unknown'],
  USER_RECHARGE_SOURCES: ['payment', 'card_auto', 'redeem', 'admin'],
  listUserRecharges: vi.fn(),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1 } }) }))
vi.mock('@/components/common/NewFeatureBadge.vue', () => ({ default: { template: '<span />' } }))
const list = vi.mocked(listUserRecharges)
const response: UserRechargePage = {
  items: [{ id: 'payment:1', user_id: 3, user_account: 'demo@example.invalid', user_name: 'Demo', source: 'payment', kind: 'subscription', amount: '66.00', currency: 'CNY', amount_basis: 'order_amount', credited_amount: null, method: 'binance_pay', method_detail: '', status: 'COMPLETED', refund_amount: null, refund_currency: null, recharged_at: '2026-12-01T00:00:00Z' }],
  total: 1, page: 1, page_size: 20, queried_at: '2026-12-01T01:00:00Z', unlinked_legacy_card_orders: 0,
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(new Date('2026-12-21T00:00:00Z'))
  vi.resetAllMocks()
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  list.mockResolvedValue(response)
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
function open(active = true, locale = 'en') {
  const i18n = createI18n({ legacy: false, locale, messages: {
    en: { ...enCommon, accountOps, fundsLedger, profitOps, userRecharges: messages },
    zh: { ...zhCommon, accountOps: zhOps, fundsLedger: zhLedger, profitOps: zhProfitOps, userRecharges: zhMessages },
    'zh-Hant-HK': { ...hkCommon, accountOps: hkOps, fundsLedger: hkLedger, profitOps: hkProfitOps, userRecharges: hkMessages },
  } })
  return mount(Table, { props: { active }, global: { plugins: [i18n] } })
}
it.each(['en', 'zh'])('displays CNY order and refund amounts in %s', async locale => {
  list.mockResolvedValue({ ...response, items: [{ ...response.items[0], status: 'PARTIALLY_REFUNDED', refund_amount: '6.00', refund_currency: 'CNY' }] })
  const w = open(true, locale); await flushPromises()
  const row = w.get('tbody tr')
  expect(row.get('[data-column-key=amount]').text()).toContain('66.00')
  expect(row.get('[data-column-key=status]').text()).toContain(locale === 'zh' ? '已退款 6.00 CNY' : 'Refunded 6.00 CNY')
  await row.get('[data-test=toggle-details]').trigger('click')
  expect(w.get('[data-field=currency] dd').text()).toBe(locale === 'zh' ? '人民币（CNY）' : 'Chinese yuan (CNY)')
  expect(w.text()).not.toMatch(/USD|USDT|订单币种|order currency/)
  w.unmount()
})
it('only polls the visible active tab and refreshes immediately on return', async () => {
  const w = open(false); await flushPromises()
  await vi.advanceTimersByTimeAsync(10000)
  expect(list).not.toHaveBeenCalled()
  await w.setProps({ active: true }); await flushPromises()
  expect(list).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(5000); await flushPromises()
  expect(list).toHaveBeenCalledTimes(2)
  await w.setProps({ active: false })
  await vi.advanceTimersByTimeAsync(10000)
  expect(list).toHaveBeenCalledTimes(2)
  await w.setProps({ active: true }); await flushPromises()
  expect(list).toHaveBeenCalledTimes(3)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(10000)
  expect(list).toHaveBeenCalledTimes(3)
  w.unmount()
})
it('retains records on failed refresh and recovers on the next interval', async () => {
  const w = open(); await flushPromises()
  list.mockRejectedValueOnce(new Error('offline'))
  await vi.advanceTimersByTimeAsync(5000); await flushPromises()
  expect(w.get('[role="alert"]').text()).toContain('last result is retained')
  expect(w.html()).not.toContain('demo@example.invalid')
  expect(w.text()).toContain('66.00')
  expect(w.text()).toContain('CNY')
  await w.get('[data-test=toggle-details]').trigger('click')
  expect(w.text()).toContain('Subscription purchase')
  await vi.advanceTimersByTimeAsync(5000); await flushPromises()
  expect(w.find('[role="alert"]').exists()).toBe(false)
  w.unmount()
})
it('does not overlap a slow poll and aborts it when the tab is closed', async () => {
  const w = open(); await flushPromises()
  list.mockImplementationOnce(() => new Promise(() => {}))
  await vi.advanceTimersByTimeAsync(5000)
  await vi.advanceTimersByTimeAsync(15000)
  expect(list).toHaveBeenCalledTimes(2)
  const signal = list.mock.calls[1][1]
  w.unmount()
  expect(signal?.aborted).toBe(true)
})
it('passes account, source and method filters without fetching secrets', async () => {
  const w = open(); await flushPromises()
  await w.get('[data-testid="user-recharge-search"]').setValue('demo@example.invalid')
  await w.get('[data-testid="user-recharge-method"]').setValue('okx_pay'); await flushPromises()
  expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'demo@example.invalid', method: 'okx_pay', page: 1 }), expect.anything())
  w.unmount()
})
it('paginates the last successful snapshot with submitted filters and pauses polling on history', async () => {
  list.mockImplementation(async query => ({ ...response, page: query.page, total: 21 }))
  const w = open()
  await flushPromises()
  await w.get('[data-testid="user-recharge-search"]').setValue('  demo  ')
  await w.get('[data-testid="user-recharge-period"]').setValue('7')
  await flushPromises()
  const initial = list.mock.calls.at(-1)![0]
  expect(initial).toMatchObject({ search: 'demo', from: '2026-12-14T00:00:00.000Z' })
  await w.get('[data-testid="user-recharge-search"]').setValue('unsent draft')
  list.mockRejectedValueOnce(new Error('poll failed'))
  await vi.advanceTimersByTimeAsync(5000)
  await w.findAll('button').find(button => button.text() === profitOps.next)!.trigger('click')
  await flushPromises()
  expect(list).toHaveBeenLastCalledWith({ ...initial, page: 2 }, expect.anything())
  expect(w.text()).toContain(messages.historyPage)
  const calls = list.mock.calls.length
  await vi.advanceTimersByTimeAsync(10000)
  expect(list).toHaveBeenCalledTimes(calls)
  await w.findAll('button').find(button => button.text() === profitOps.previous)!.trigger('click')
  await flushPromises()
  expect(list.mock.calls.at(-1)![0].until).not.toBe(initial.until)
  await w.get('[data-testid="user-recharge-auto"]').trigger('click')
  await vi.advanceTimersByTimeAsync(10000)
  expect(list).toHaveBeenCalledTimes(calls + 1)
  w.unmount()
})

it('keeps the amount, status and refund together on a narrow Traditional Chinese record', async () => {
  vi.stubGlobal('innerWidth', 390)
  list.mockResolvedValueOnce({ ...response, items: [{
    ...response.items[0], status: 'PARTIALLY_REFUNDED', refund_amount: '6.00', refund_currency: 'CNY',
  }] })
  const w = open(true, 'zh-Hant-HK')
  await flushPromises()
  const card = w.get('.table-record')
  expect(card.get('[data-field="amount"]').text()).toContain('66.00')
  expect(card.get('[data-status="PARTIALLY_REFUNDED"]').text()).toBe(hkMessages.states.PARTIALLY_REFUNDED)
  expect(card.get('[data-field="status"]').text()).toContain('已退款 6.00 CNY')
  w.unmount()
})

it('distinguishes requested refunds from settled refunds and filters only this page', async () => {
  const row = response.items[0]
  list.mockResolvedValueOnce({ ...response, items: [row, { ...row, id: 'payment:2', status: 'REFUND_REQUESTED', refund_amount: '6', refund_currency: 'CNY' }] })
  const w = open(); await flushPromises()
  await w.get('[data-testid=scope-refunds]').trigger('click')
  expect(w.findAll('tbody .table-row')).toHaveLength(1)
  expect(w.text()).toContain('Refund amount 6.00 CNY')
  expect(w.text()).not.toContain('Refunded 6.00')
  await w.get('[data-testid=check-income]').trigger('click')
  expect(w.emitted('inspect')?.[0]).toEqual([{ row: expect.objectContaining({ id: 'payment:2' }), ledger: false }])
  expect(list).toHaveBeenCalledTimes(1)
  w.unmount()
})
