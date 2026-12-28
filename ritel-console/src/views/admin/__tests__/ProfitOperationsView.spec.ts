import { reactive } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProfitOperationsView from '../ProfitOperationsView.vue'
import type { RechargeQuery, RechargeSummary } from '@/api/admin/profitOperations'
import accountOps from '@/i18n/locales/en/accountOps'
import common from '@/i18n/locales/en/common'
import profitOps from '@/i18n/locales/en/profitOps'
import fundsLedger from '@/i18n/locales/en/fundsLedger'
import userRecharges from '@/i18n/locales/en/userRecharges'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/api/client', () => ({ apiClient: { get }, default: { get } }))
const auth = reactive({ user: { id: 41 }, isAdmin: true })
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('@/components/common/NewFeatureBadge.vue', () => ({ default: { template: '<span />' } }))
const cash = '/admin/profit-operations/recharge-summary'
const usage = '/admin/profit-operations/snapshot'
const dates = { from: '2026-12-19T00:00:00Z', until: '2026-12-19T17:32:51Z' }
function recharge(query: RechargeQuery): RechargeSummary {
  return {
    ...dates, currency: 'CNY', queried_at: dates.until, unlinked_legacy_card_orders: 1,
    summary: { income: '20', cost: '32', profit: '-12', margin: '-60', complete: false, unknown_income: 1, refunded_orders: 1, book_value_income: 0 },
    rows: [
      { channel_id: 'manual-fixture1', channel_name: 'Alpha', cost: '32', income: null, profit: '-32', records: 13 },
      { channel_id: '', channel_name: '', income: '20', cost: '0', profit: '20', records: 2 },
    ],
    costs: { items: [{ id: 1, channel_id: 'manual-fixture1', channel_name: 'Alpha', payment_method: 'wechat', amount: '32', currency: 'CNY',
      recharged_at: dates.from, created_at: dates.from }], total: 13, page: query.cost_page, page_size: 10 },
    income: { items: [{ id: 'payment:12345', user_id: 1, user_account: 'customer', user_name: '', source: 'payment', kind: 'balance', method: 'alipay',
      method_detail: '', amount_basis: 'order_amount', amount: null, included: false, currency: null, credited_amount: null, status: 'COMPLETED',
      refund_amount: null, refund_currency: null, recharged_at: dates.from }], total: 2, page: query.income_page, page_size: 10 },
  }
}
async function open(query = '') {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/admin/profit-operations', component: ProfitOperationsView }] })
  await router.push('/admin/profit-operations' + query)
  const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: { ...common, accountOps, profitOps, fundsLedger, userRecharges } } })
  const wrapper = mount(ProfitOperationsView, { global: { plugins: [router, createPinia(), i18n], stubs: { teleport: true } } })
  await flushPromises()
  return { wrapper, router }
}
enableAutoUnmount(afterEach)
beforeEach(() => {
  auth.isAdmin = true
  get.mockReset().mockImplementation(async (url, { params }) => {
    if (url === cash) return { data: recharge(params) }
    if (url === usage) return { data: { scope: params, currency: 'USD', usage: { basis: 'account_usage',
      summary: { requests: 1, gross_profit: 0.123456 }, rows: [], accounts: [], total: 1 }, quality: {}, errors: {} } }
    throw new Error(url)
  })
})

it('loads the actual cash endpoint on demand and preserves independent reports, filters and detail pages', async () => {
  const { wrapper: w, router } = await open('?channel_id=7&model=fixture')
  expect(get).toHaveBeenCalledOnce()
  expect(get).toHaveBeenCalledWith(usage, expect.objectContaining({ params: expect.objectContaining({ channel_id: 7, model: 'fixture', basis: 'account_usage' }) }))
  expect(w.find('[data-testid="upstream-channel-manager"]').exists()).toBe(false)
  expect(w.get('[data-field="gross_profit"]').text()).toBe('0.12')
  await w.get('[data-testid="model-filter"]').setValue('unsaved')
  await w.get('#profit-tab-usage').trigger('keydown', { key: 'ArrowRight' })
  await flushPromises()
  expect(router.currentRoute.value.query).toMatchObject({ basis: 'cash', channel_id: '7' })
  expect(get).toHaveBeenLastCalledWith(cash, { params: { from: expect.any(String), until: expect.any(String), page_size: 10, income_page: 1, cost_page: 1 }, signal: expect.any(AbortSignal), timeout: 15000 })
  const panel = w.get('#profit-panel-cash')
  expect(panel.get('[data-summary="profit"]').text()).toContain('-12.00')
  expect(panel.text()).toContain(fundsLedger.knownOnly)
  await panel.get('input').setValue('2026-12-17T00:00')
  await panel.findAll('[data-testid="cash-drill"]')[0]!.trigger('click'); await flushPromises()
  expect(get.mock.lastCall![1].params).toMatchObject({ ...dates, cost_channel_id: 'manual-fixture1', cost_page: 1 })
  expect(panel.get('[data-testid="cash-details"]').text()).toContain(profitOps.costRecords.methods.wechat)
  await panel.get('[data-testid="cash-details"]').findAll('button').at(-1)!.trigger('click'); await flushPromises()
  expect(get.mock.lastCall![1].params).toMatchObject({ ...dates, cost_channel_id: 'manual-fixture1', cost_page: 2 })
  await panel.findAll('[data-testid="cash-drill"]')[1]!.trigger('click'); await flushPromises()
  expect(get.mock.lastCall![1].params).toEqual({ ...dates, income_page: 1, cost_page: 1, page_size: 10 })
  expect(panel.text()).toContain(fundsLedger.notCounted)
  const details = panel.get('[data-testid="cash-details"]')
  const row = details.get('tbody tr').text()
  expect(row).toContain('c•••r')
  expect(row).toContain('•••345')
  expect(details.text()).toContain(accountOps.desk.pageLabel.replace('{page}', '1'))
  expect(details.html()).not.toContain('customer')
  expect(details.html()).not.toContain('payment:12345')
  await w.get('#profit-tab-usage').trigger('click'); await flushPromises()
  expect(w.get('[data-testid="model-filter"]').element).toHaveProperty('value', 'unsaved')
  await w.get('#profit-tab-cash').trigger('click'); await flushPromises()
  expect(get).toHaveBeenCalledTimes(5)
  const restored = panel.get('[data-testid="cash-details"]')
  expect(restored.get('tbody tr').text()).toBe(row)
  expect(restored.html()).not.toContain('customer')
  expect(restored.html()).not.toContain('payment:12345')
})

it('opens cash directly, retries the failed drilldown with its original scope and rejects invalid dates', async () => {
  const { wrapper: w } = await open('?basis=cash')
  expect(get).toHaveBeenCalledOnce()
  get.mockRejectedValueOnce(new Error('offline'))
  await w.get('[data-testid="cash-drill"]').trigger('click'); await flushPromises()
  expect(w.get('[role="alert"]').text()).toContain(profitOps.cashError)
  const original = get.mock.lastCall![1].params
  await w.get('input').setValue('2020-01-01T00:00')
  await w.get('[role="alert"] button').trigger('click'); await flushPromises()
  expect(get.mock.lastCall![1].params).toEqual(original)
  expect(w.get('[data-testid="cash-details"]').text()).toContain('Alpha')
  await w.get('form').trigger('submit')
  expect(w.get('[role="alert"]').text()).toContain(profitOps.invalidRange)
  expect(get).toHaveBeenCalledTimes(3)
})

it('checks both cash details against their original records and closes a pending lookup on tab change', async () => {
  const { wrapper: w } = await open('?basis=cash')
  const drill = w.findAll('[data-testid=cash-drill]')
  await drill[0].trigger('click'); await flushPromises()
  const result = recharge(get.mock.lastCall![1].params)
  get.mockResolvedValueOnce({ data: { items: [{ ...result.costs.items[0], currency: 'USD' }] } })
  const cost = w.get('[data-testid=check-cost]')
  await Promise.all([cost.trigger('click'), cost.trigger('click')])
  await vi.waitFor(() => expect(w.get('[role=dialog]').text()).toContain(accountOps.desk.sameId))
  expect(get).toHaveBeenCalledTimes(3)
  expect(get.mock.lastCall![0]).toBe('/admin/channel-costs')
  expect(w.get('[data-testid=original-value]').text()).toBe('32.00 USD')
  await w.get('[role=dialog] button').trigger('click')
  await drill[1].trigger('click'); await flushPromises()
  get.mockImplementationOnce(() => new Promise(() => {}))
  await w.get('[data-testid=check-income]').trigger('click'); await flushPromises()
  expect(get.mock.lastCall![0]).toBe('/admin/user-recharges')
  expect(get.mock.lastCall![1].params.search).toBe('')
  const signal = get.mock.lastCall![1].signal
  expect(w.get('[role=dialog]').html()).not.toContain('customer')
  await w.get('#profit-tab-usage').trigger('click'); await flushPromises()
  expect(signal.aborted).toBe(true)
  expect(w.find('[role=dialog]').exists()).toBe(false)
})

it('keeps the page label with the successful rows until a failed page is retried', async () => {
  const { wrapper: w } = await open('?basis=cash')
  const data = recharge(get.mock.lastCall![1].params)
  data.income.total = 11
  get.mockResolvedValueOnce({ data })
  await w.findAll('[data-testid=cash-drill]')[1].trigger('click'); await flushPromises()
  const details = w.get('[data-testid=cash-details]')
  const label = (n: string) => accountOps.desk.pageLabel.replace('{page}', n)
  get.mockRejectedValueOnce(new Error('offline'))
  await details.findAll('button').at(-1)!.trigger('click'); await flushPromises()
  const failed = get.mock.lastCall![1].params
  expect(failed.income_page).toBe(2)
  expect(details.text()).toContain(label('1'))
  expect(details.text()).toContain('•••345')
  const next = recharge(failed)
  next.income.items[0].id = 'payment:67890'
  next.income.total = 11
  get.mockResolvedValueOnce({ data: next })
  await w.get('[role=alert] button').trigger('click'); await flushPromises()
  expect(get.mock.lastCall![1].params).toEqual(failed)
  expect(details.text()).toContain(label('2'))
  expect(details.text()).toContain('•••890')
  expect(details.text()).not.toContain('•••345')
})

it('drops the open detail and cancels the lookup when admin access is lost', async () => {
  const { wrapper: w } = await open('?basis=cash')
  await w.get('[data-testid=cash-drill]').trigger('click'); await flushPromises()
  get.mockImplementationOnce(() => new Promise(() => {}))
  await w.get('[data-testid=check-cost]').trigger('click')
  await vi.waitFor(() => expect(w.find('[role=dialog]').exists()).toBe(true))
  const signal = get.mock.lastCall![1].signal
  auth.isAdmin = false
  await flushPromises()
  expect(signal.aborted).toBe(true)
  expect(w.find('[role=dialog]').exists()).toBe(false)
  expect(w.find('[data-testid=profit-cash]').exists()).toBe(false)
  expect(get).toHaveBeenCalledTimes(3)
})
