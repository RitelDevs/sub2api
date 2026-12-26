import { flushPromises, shallowMount, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { realDataTable } from '@/__tests__/realDataTable'
import en from '@/i18n/locales/en'
import zh from '@/i18n/locales/zh'
import hk from '@/i18n/locales/zh-Hant-HK'
import GroupsView from '../GroupsView.vue'

const groups = vi.hoisted(() => ({ list: vi.fn(), getUsageSummary: vi.fn(), getCapacitySummary: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { groups } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isSimpleMode: false }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({}) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }))

const subscription = { id: 7, name: 'Studio', platform: 'openai', status: 'active', subscription_type: 'subscription', daily_limit_usd: 12 }
const zero = { group_id: 7, today_cost: 0, yesterday_cost: 0, total_cost: 0 }
const messages = { zh, 'zh-Hant-HK': hk, en }
let view: VueWrapper
const usage = () => view.get('[data-field="usage"] > dd')
const billing = () => view.get('[data-field="billing_type"] > dd')
const retry = () => view.get('[role="alert"] button').trigger('click')

async function render(locale: keyof typeof messages = 'zh') {
  view = shallowMount(GroupsView, { global: {
    plugins: [createI18n({ legacy: false, locale, messages })],
    stubs: {
      ...realDataTable, GroupBillingCell: false, GroupCapacityBadge: false, RefreshButton: false,
      AppLayout: { template: '<main><slot name="actions"/><slot/></main>' },
      TablePageLayout: { template: '<div><slot name="table"/></div>' }
    }
  } })
  await flushPromises()
  await view.get('[data-test="toggle-details"]').trigger('click')
}

beforeEach(() => {
  localStorage.clear()
  groups.list.mockReset().mockResolvedValue({ items: [subscription], pages: 1 })
  groups.getUsageSummary.mockReset().mockResolvedValue([zero])
  groups.getCapacitySummary.mockReset().mockResolvedValue([{ group_id: 7, concurrency_used: 2, concurrency_max: 8 }])
})
afterEach(() => view.unmount())

describe('group usage and subscription charges', () => {
  it.each([
    ['zh', '用量汇总加载失败', '不可用', '重试'],
    ['zh-Hant-HK', '未能載入用量摘要', '不可用', '重試'],
    ['en', 'Could not load usage totals', 'N/A', 'Retry']
  ] as const)('shows failed usage and recovers genuine zeros in %s', async (locale, warning, unavailable, action) => {
    groups.getUsageSummary.mockRejectedValueOnce({ status: 500 })
    await render(locale)
    expect(usage().text()).toBe(unavailable)
    expect(billing().text()).toContain(`${unavailable} / $12.00`)
    expect(billing().text()).not.toContain('$0.00')
    expect(view.get('[data-field="capacity"]').text()).toContain('2/8')
    expect(view.get('[role="alert"]').text()).toContain(warning)
    expect(view.get('[role="alert"] button').text()).toBe(action)
    await retry()
    await flushPromises()
    expect(view.find('[role="alert"]').exists()).toBe(false)
    expect(usage().findAll('dd').map(cell => cell.text())).toEqual(['$0.00', '$0.00', '$0.00'])
    expect(billing().text()).toContain('$0.00 / $12.00')
    expect(billing().text()).toContain(`${messages[locale].admin.groups.usageTotal} $0.00`)
    expect(groups.getCapacitySummary).toHaveBeenCalledTimes(1)
  })

  it('marks only missing or invalid readings and retains valid sub-cent charges', async () => {
    groups.list.mockResolvedValue({ items: [subscription, { ...subscription, id: 8, name: 'Pro' }], pages: 1 })
    groups.getUsageSummary.mockResolvedValueOnce([{ ...zero, group_id: 8, today_cost: 0.001, yesterday_cost: null, total_cost: 5 }])
    await render()
    expect(usage().text()).toBe('不可用')
    expect(billing().text()).not.toContain('$0.00')
    expect(view.get('[role="alert"]').text()).toContain('用量汇总不完整')
    await view.findAll('[data-test="toggle-details"]')[1].trigger('click')
    const second = view.findAll('[data-field="usage"] > dd')[1]
    expect(second.findAll('dd').map(cell => cell.text())).toEqual(['$0.001', '不可用', '$5.00'])
    expect(view.findAll('[data-field="billing_type"]')[1].text()).toContain('$0.001 / $12.00')
  })

  it('ignores late totals when the refreshed main row has an empty summary', async () => {
    localStorage.setItem('table-columns:groups:v1', JSON.stringify({ version: 2, primary: { usage: true } }))
    let finish!: (rows: typeof zero[]) => void
    groups.getUsageSummary.mockReturnValueOnce(new Promise(resolve => { finish = resolve })).mockResolvedValueOnce([])
    await render()
    const mainUsage = () => view.get('td[data-column-key="usage"]').text()
    expect(mainUsage()).toBe('—')
    expect(view.find('[role="alert"]').exists()).toBe(false)
    await view.get('.refresh-button').trigger('click')
    await flushPromises()
    finish([{ ...zero, today_cost: 4, total_cost: 4 }])
    await flushPromises()
    expect(mainUsage()).toBe('不可用')
    expect(view.get('[role="alert"]').text()).toContain('用量汇总不完整')
    await retry()
    await flushPromises()
    expect(mainUsage()).toContain('今日$0.00')
    expect(view.find('[role="alert"]').exists()).toBe(false)
  })

  it('keeps valid usage during capacity retries and discards stale amounts on a failed refresh', async () => {
    groups.getUsageSummary.mockResolvedValueOnce([{ ...zero, today_cost: 10, total_cost: 11 }]).mockRejectedValueOnce({ status: 500 })
    groups.getCapacitySummary.mockRejectedValueOnce({ status: 500 })
    await render()
    expect(view.get('[role="alert"]').text()).toContain('容量汇总加载失败')
    expect(usage().text()).toContain('$10.00')
    await retry()
    await flushPromises()
    expect(groups.getUsageSummary).toHaveBeenCalledTimes(1)
    expect(view.find('[role="alert"]').exists()).toBe(false)
    await view.get('.refresh-button').trigger('click')
    await flushPromises()
    const toggle = view.get('[data-test="toggle-details"]')
    if (toggle.attributes('aria-expanded') === 'false') await toggle.trigger('click')
    expect(usage().text()).toBe('不可用')
    expect(billing().text()).not.toMatch(/\$(10|11|0)\.00/)
  })
})
