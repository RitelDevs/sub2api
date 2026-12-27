import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import enDashboard from '@/i18n/locales/en/dashboard'
import UserDashboardRecentUsage from '../UserDashboardRecentUsage.vue'
import { overviewDuration, recentOverviewRequests, requestModel } from '../overviewRequests'
import type { UsageLog, UserErrorRequest } from '@/types'

vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: {} }) }))
vi.mock('@/utils/format', () => ({ formatDateTime: (value: string) => value }))
enableAutoUnmount(afterEach)
afterEach(() => { document.body.innerHTML = '' })
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')

function usage(id: number, minute: number, extra: Partial<UsageLog> = {}): UsageLog {
  return { id, model: `model-${id}`, created_at: `2026-10-25T12:${String(minute).padStart(2, '0')}:00Z`, input_tokens: 100,
    output_tokens: 20, cache_creation_tokens: 30, cache_read_tokens: 50, total_cost: .4, actual_cost: .2,
    duration_ms: 1234, ...extra } as UsageLog
}
function failure(id: number, minute: number): UserErrorRequest {
  return { id, model: `failed-${id}`, created_at: `2026-10-25T12:${String(minute).padStart(2, '0')}:00Z`,
    status_code: 429, category: 'rate_limit', message: 'Rate limit', platform: 'openai', inbound_endpoint: '/v1/responses', key_name: 'Key', key_deleted: false }
}
async function render(data: UsageLog[], errors: UserErrorRequest[] = [], locale = 'en', options = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { template: '<div />' } }, { path: '/usage', component: { template: '<div />' } }] })
  await router.push('/'); await router.isReady()
  const i18n = createI18n({ legacy: false, locale, missingWarn: false, fallbackWarn: false, messages: { en: enDashboard, zh: {}, 'zh-Hant-HK': {} } })
  return mount(UserDashboardRecentUsage, { attachTo: document.body, props: { data, errors, loading: false, ...options }, global: { plugins: [router, i18n] } })
}

describe('overview recent requests', () => {
  it('accepts the public model directly from either kind of record and rejects a custom key inside it', () => {
    expect(requestModel(usage(1, 1, { model: 'Vendor/X+1:rev' }))).toBe('Vendor/X+1:rev')
    expect(requestModel(failure(2, 2))).toBe('failed-2')
    expect(requestModel(usage(3, 3, { model: 'Vendor/custom-key-17', api_key: { key: 'custom-key-17' } as UsageLog['api_key'] }))).toBeUndefined()
  })

  it('keeps free text and key material out of error and receipt links, even for syntactically valid model IDs', async () => {
    const raw = 'private-fixture-91678'
    const alias = 'sk-another-private-4391'
    const billed = usage(5, 5, { model: `Vendor/${raw}`, api_key_id: 23, api_key: { id: 23, name: alias, key: raw } as UsageLog['api_key'] })
    const wrapper = await render([billed], [
      { ...failure(1, 3), model: 'unvalidated text?key=value', category: 'custom-category' },
      { ...failure(2, 4), model: `vendor/${alias}`, key_name: alias },
    ])
    const links = wrapper.findAll('[data-request] a').map(link => link.attributes('href'))
    expect(links).toHaveLength(2)
    expect(links.join(' ')).not.toMatch(/model=|custom-category|sk-another|unvalidated/)
    expect(wrapper.html()).not.toMatch(/sk-another|unvalidated|private-fixture/)
    expect(wrapper.get('[data-request="usage:5"]').text()).toContain('#23')
    await wrapper.get('[data-request="usage:5"] button').trigger('click')
    await flushPromises()
    const receipt = dialog()!
    expect(receipt.textContent).not.toContain(alias)
    expect(receipt.querySelector('a[href^="/usage"]')!.getAttribute('href')).not.toMatch(/model=|private-fixture/)
  })

  it('identifies the key on each row and keeps only public, source-specific filters on drill-down', async () => {
    const secret = 'sk-private-dashboard-1234'
    const date = '2026-10-25T16:02:01'
    const charge = usage(14, 2, {
      created_at: date, user_id: 37, api_key_id: 802, model: 'model/a+b', request_id: 'private-reference',
      api_key: { id: 802, user_id: 37, name: `Dev ${secret}`, key: secret } as UsageLog['api_key'],
    })
    const failed = { ...failure(14, 3), created_at: date, key_name: 'Old workspace', key_deleted: true, message: 'internal diagnostic' }
    const wrapper = await render([charge, usage(15, 1, { api_key_id: 803 })], [failed])
    const error = wrapper.get('[data-request="error:14"] a')
    expect(error.text()).toContain('Old workspace')
    expect(error.text()).toContain('Deleted')
    expect(wrapper.get('[data-request="usage:15"]').text()).toContain('#803')
    const billed = wrapper.get('[data-request="usage:14"] button')
    expect(billed.text()).toContain('#802')
    expect(wrapper.html()).not.toMatch(/sk-private|private-reference|internal diagnostic/)
    const filters = (href: string) => Object.fromEntries(new URL(href, 'https://example.test').searchParams)
    const common = { view: 'records', start_date: '2026-10-25', end_date: '2026-10-25' }
    expect(filters(error.attributes('href'))).toEqual({ ...common, tab: 'errors', error_id: '14', model: 'failed-14', status_code: '429', category: 'rate_limit' })
    await billed.trigger('click')
    await flushPromises()
    expect(filters(dialog()!.querySelector('a[href^="/usage"]')!.getAttribute('href')!)).toEqual({ ...common, usage_id: '14', api_key_id: '802', model: 'model/a+b' })
  })

  it.each([
    ['deleted', undefined],
    ['different ID', { id: 803, user_id: 37, name: 'Unrelated' }],
    ['different owner', { id: 802, user_id: 38, name: 'Unrelated' }],
  ] as const)('keeps historical usage reachable without a key filter for a %s key', async (_, attachment) => {
    const row = usage(18, 4, { created_at: '2026-10-25T16:02:01', user_id: 37, api_key_id: 802, api_key: attachment as UsageLog['api_key'] })
    const wrapper = await render([row])
    const action = wrapper.get('[data-request="usage:18"] button')
    await action.trigger('click')
    await flushPromises()
    const receipt = dialog()!
    const link = receipt.querySelector<HTMLAnchorElement>('a[href^="/usage"]')!
    expect(Object.fromEntries(new URL(link.href).searchParams)).toEqual({
      view: 'records', usage_id: '18', model: 'model-18', start_date: '2026-10-25', end_date: '2026-10-25',
    })
    for (const text of [action.text(), receipt.textContent]) {
      expect(text).toContain('#802')
      expect(text).not.toContain('Unrelated')
    }
  })

  it('shows confirmed image failure reasons without treating uncharged or missing image results as failures', async () => {
    const base = { billing_mode: 'image', image_count: 0, total_cost: 0, actual_cost: 0 }
    const rows = [
      usage(1, 1, { ...base, image_failure_reason: 'safety_rejected' }),
      usage(2, 2, { ...base, image_failure_reason: 'request_failed' }),
      usage(3, 3, base),
      usage(4, 4, { ...base, image_count: 1 }),
    ]
    const wrapper = await render(rows)
    expect(wrapper.get('[data-request="usage:1"]').text()).toContain(enDashboard.usage.imageSafetyRejected)
    expect(wrapper.get('[data-request="usage:2"]').text()).toContain(enDashboard.usage.imageGenerationFailed)
    expect(wrapper.findAll('.recent-image-failure')).toHaveLength(2)
    await wrapper.get('[data-request="usage:1"] button').trigger('click')
    await flushPromises()
    expect(dialog()!.textContent).toContain(enDashboard.usage.imageSafetyRejected)
    expect(dialog()!.querySelector('article footer strong')!.textContent).toBe('$0.00')
  })

  it('keeps failures linked to their filters and opens only the matching billed receipt', async () => {
    const rawKey = 'sk-receipt-test-1345'
    const row = usage(4, 8, {
      request_id: 'request-4',
      actual_cost: .00000014,
      api_key_id: 802, api_key: { id: 802, name: 'Development', key: rawKey } as UsageLog['api_key'],
      upstream_response_model: 'private-upstream',
    })
    const wrapper = await render([row], [failure(4, 9)], 'zh-Hant-HK')
    const error = wrapper.get('[data-request="error:4"]')
    expect(error.find('button').exists()).toBe(false)
    expect(error.get('a').attributes('href')).toContain('tab=errors&status_code=429&model=failed-4')
    const trigger = wrapper.get('[data-request="usage:4"] button')
    expect(trigger.text()).toContain('$0.00000014')
    await trigger.trigger('click')
    await flushPromises()
    const receipt = dialog()!
    expect(receipt.querySelector('h2')!.textContent!.trim()).toBe('請求回執')
    expect(receipt.querySelector('article footer strong')!.textContent).toBe('$0.00000014')
    expect(receipt.textContent).toContain('sk-rec...1345')
    expect(receipt.textContent).not.toContain(rawKey)
    expect(receipt.textContent).not.toContain('private-upstream')
    expect(receipt.querySelector('.receipt-reference')!.textContent).toContain('request-4')
    expect(receipt.querySelector('a')!.getAttribute('href')).toContain('usage_id=4')
  })

  it.each([true, false])('uses the customer snapshot only when its amounts reconcile (%s)', async valid => {
    const row = usage(8, 8, {
      service_tier: 'priority', rate_multiplier: .5, input_cost: 12, output_cost: 6, total_cost: 18,
      actual_cost: .2, api_key_id: 802,
      customer_cost_details: {
        version: 1, free_fast: true, image_input_cost: 0, image_output_cost: 0, cache_creation_cost: 0,
        cache_read_cost: 0, input_cost: .33, output_cost: .07, total_cost: .4, multiplier: .5,
        actual_cost: valid ? .2 : .9,
      },
    })
    const wrapper = await render([row])
    await wrapper.get('[data-request="usage:8"] button').trigger('click')
    await flushPromises()
    const charges = dialog()!.querySelector('.receipt-charges')!
    expect(dialog()!.textContent).toContain('#802')
    expect(dialog()!.querySelector('article footer strong')!.textContent).toBe('$0.20')
    expect(charges.textContent).not.toMatch(/\$12\.00|\$6\.00|\$18\.00/)
    expect(charges.querySelector('dd')!.textContent).toBe(valid ? '$0.33' : '—')
    expect(charges.textContent!.includes('$0.40')).toBe(valid)
  })

  it('itemizes the saved sale separately from the user rate and submitted retries', async () => {
    const row = usage(10, 8, {
      service_tier: 'priority', free_fast_applied: true, rate_multiplier: .6, actual_cost: 72,
      total_cost: 240, input_cost: 120, output_cost: 0, cache_creation_tokens: 0, cache_read_tokens: 0,
      customer_cost_details: {
        version: 1, free_fast: true, image_input_cost: 0, image_output_cost: 0, cache_creation_cost: 0,
        cache_read_cost: 0, input_cost: 60, output_cost: 0, total_cost: 60, multiplier: 1.2, actual_cost: 72,
        model_sale: { multiplier: .6, original_cost: 100, discount_amount: 40, sale_cost: 60, submissions: 2 },
      },
    })
    const wrapper = await render([row])
    await wrapper.get('[data-request="usage:10"] button').trigger('click')
    await flushPromises()
    const receipt = dialog()!
    const text = receipt.querySelector('.receipt-charges')!.textContent
    expect(text).toContain('Free Fast')
    expect(text).toContain('Model list price$100.00')
    expect(text).toContain('Model discount (×0.60)−$40.00')
    expect(text).toContain('Discounted price$60.00')
    expect(text).toContain('Customer rate×0.60')
    expect(text).toContain('Charges incl. retries2')
    expect(text).not.toMatch(/1\.20|\$240\.00|\$120\.00/)
    expect(receipt.querySelector('article footer strong')!.textContent).toBe('$72.00')
  })

  it('merges the latest five without dropping colliding source IDs or mutating input', () => {
    const data = [usage(1, 1), usage(2, 5), usage(3, 3), usage(4, 8)]
    const errors = [failure(4, 9), failure(2, 4), failure(6, 0)]
    expect(recentOverviewRequests(data, errors).map(row => row.key)).toEqual(['error:4', 'usage:4', 'usage:2', 'error:2', 'usage:3'])
    expect(data.map(row => row.id)).toEqual([1, 2, 3, 4])
  })

  it('compares sub-millisecond timestamps across offsets before using source-local ids', () => {
    const data = [usage(900, 0, { created_at: '2026-10-25T12:00:15.123101Z' })]
    const errors = [
      { ...failure(3, 0), created_at: '2026-10-25T14:00:15.1234+02:00' },
      { ...failure(4, 0), created_at: '2026-10-25T12:00:15.123Z' },
    ]
    expect(recentOverviewRequests(data, errors).map(row => row.key)).toEqual(['error:3', 'usage:900', 'error:4'])
  })

  it('omits only today’s date and restores it at local midnight', async () => {
    const row = usage(7, 1, { created_at: '2026-10-25T16:02:01' })
    const wrapper = await render([row], [], 'zh', { today: '2026-10-25' })
    const time = wrapper.get('time')
    expect(time.text()).toBe('16:02')
    expect(time.attributes('title')).toBe('2026-10-25 16:02')
    await wrapper.setProps({ today: '2026-10-26' })
    expect(time.text()).toBe('10-25 16:02')
  })

  it('shows actual charges and duration, and keeps the same failure link when filtered', async () => {
    const wrapper = await render([usage(4, 8)], [failure(4, 9)])
    const row = wrapper.get('[data-request="usage:4"]')
    expect(row.get('strong').text()).toBe('model-4')
    expect(row.get('[data-metric="duration"]').text()).toBe('1.23s')
    expect(row.get('[data-metric="cost"]').text()).toBe('$0.20')
    expect(row.text()).toContain('Charged')
    expect(row.find('a').exists()).toBe(false)
    const failed = wrapper.get('[data-request="error:4"]')
    expect(failed.text()).toContain('Failed · 429')
    expect(failed.find('[data-metric]').exists()).toBe(false)
    expect(wrapper.get('header a[href="/usage?view=records"]').text()).toContain('All')
    expect(failed.get('a').attributes('href')).toContain('error_id=4')
    await wrapper.get('header button[aria-pressed="false"]').trigger('click')
    expect(wrapper.get('[data-request] a').attributes('href')).toBe(failed.get('a').attributes('href'))
    expect(wrapper.find('[data-metric="cost"]').exists()).toBe(false)
  })

  it('finds older failures before taking five, including only confirmed image failures with their own receipts', async () => {
    const data = [usage(5, 10, { actual_cost: 0 }), usage(4, 9, { billing_mode: 'image', image_count: 0 }),
      usage(3, 8), usage(2, 7), usage(1, 6, { image_failure_reason: 'request_failed', actual_cost: .001 })]
    const wrapper = await render(data, [1, 2, 3, 4, 5].map(id => failure(id, id)))
    const visible = () => wrapper.findAll('[data-request]').map(row => row.attributes('data-request'))
    const toggle = wrapper.get('header button[aria-pressed]')
    expect(toggle.text()).toContain('Failures only')
    expect(visible()).toEqual(['usage:5', 'usage:4', 'usage:3', 'usage:2', 'usage:1'])
    await toggle.trigger('click')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(visible()).toEqual(['usage:1', 'error:5', 'error:4', 'error:3', 'error:2'])
    expect(wrapper.get('[data-request="usage:1"] button').text()).toContain('$0.001')
    await toggle.trigger('click')
    expect(visible()).toEqual(['usage:5', 'usage:4', 'usage:3', 'usage:2', 'usage:1'])
  })

  it('explains failures after HTTP 200 and preserves the status filter', async () => {
    const wrapper = await render([], [{ ...failure(4, 9), status_code: 200, category: 'transport_error' }])
    const row = wrapper.get('[data-request="error:4"]')
    expect(row.text()).toContain('Stream interrupted')
    expect(row.text()).not.toContain('Failed · 200')
    expect(row.get('a').attributes('href')).toContain('status_code=200')
  })

  it('distinguishes tiny, zero and unavailable costs', async () => {
    const wrapper = await render([
      usage(1, 1, { actual_cost: 0.000000001 }), usage(2, 2, { actual_cost: 0 }), usage(3, 3, { actual_cost: undefined }),
    ])
    const cost = (id: number) => wrapper.get(`[data-request="usage:${id}"] [data-metric="cost"]`).text()
    expect(cost(1)).toContain('<$0.00000001')
    expect(cost(2)).toContain('$0.00')
    expect(cost(3)).toContain('—')
  })

  it.each([['zh', '最近请求', '失败'], ['zh-Hant-HK', '最近請求', '失敗']])('localizes %s request labels', async (locale, title, failed) => {
    const wrapper = await render([], [failure(8, 1)], locale)
    expect(wrapper.text()).toContain(title)
    expect(wrapper.text()).toContain(failed)
  })

  it('distinguishes loading, failure and empty, and exposes retry', async () => {
    const wrapper = await render([], [], 'en', { loading: true })
    expect(wrapper.get('[role="status"]').attributes('aria-label')).toBe('Loading…')
    expect(wrapper.text()).not.toContain('No requests yet')
    await wrapper.setProps({ loading: false, error: true })
    await wrapper.get('[role="alert"] button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await wrapper.setProps({ error: false })
    expect(wrapper.text()).toContain('No requests yet')
  })

  it('marks a partial list busy while keeping all five rows readable', async () => {
    const data = [1, 2, 3, 4, 5].map(id => usage(id, id))
    const wrapper = await render(data, [], 'en', { loading: true })
    expect(wrapper.findAll('[data-request]')).toHaveLength(5)
    expect(wrapper.get('section').attributes('aria-busy')).toBe('true')
    expect(wrapper.find('header [role="status"]').exists()).toBe(true)
    await wrapper.setProps({ errors: [failure(1, 6)], loading: false })
    expect(wrapper.get('section').attributes('aria-busy')).toBe('false')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-request]')).toHaveLength(5)
  })

  it('returns focus to all requests only when the focused row leaves the latest five', async () => {
    const wrapper = await render([usage(1, 1)], [], 'en', { loading: true })
    const button = wrapper.get<HTMLButtonElement>('[data-request="usage:1"] button').element
    button.focus()
    await wrapper.setProps({ errors: [failure(1, 2)] })
    expect(document.activeElement).toBe(button)
    await wrapper.setProps({ errors: [1, 2, 3, 4, 5].map(id => failure(id, id + 1)), loading: false })
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('header a').element)
  })

  it('leaves the receipt open and focused when its trigger drops out of the latest five', async () => {
    const wrapper = await render([usage(1, 1)], [], 'en', { loading: true })
    await wrapper.get('[data-request="usage:1"] button').trigger('click')
    await flushPromises()
    const close = dialog()!.querySelector<HTMLButtonElement>('.modal-close')!
    close.focus()
    await wrapper.setProps({ errors: [1, 2, 3, 4, 5].map(id => failure(id, id + 1)), loading: false })
    await flushPromises()
    expect(dialog()).not.toBeNull()
    expect(document.activeElement).toBe(close)
  })

  it('does not redirect focus once the user has moved to another action', async () => {
    const wrapper = await render([], [failure(1, 1)], 'en', { loading: true })
    wrapper.get<HTMLAnchorElement>('[data-request="error:1"] a').element.focus()
    await wrapper.setProps({ data: [1, 2, 3, 4, 5].map(id => usage(id, id + 1)), loading: false })
    const next = wrapper.get<HTMLButtonElement>('[data-request="usage:5"] button').element
    next.focus()
    await flushPromises()
    expect(document.activeElement).toBe(next)
  })

  it('keeps missing duration distinct from zero and formats long durations', () => {
    expect(overviewDuration(null)).toBe('—')
    expect(overviewDuration(0)).toBe('0ms')
    expect(overviewDuration(61000)).toBe('1m 1s')
    expect(overviewDuration(3660000)).toBe('1h 1m')
  })
})

