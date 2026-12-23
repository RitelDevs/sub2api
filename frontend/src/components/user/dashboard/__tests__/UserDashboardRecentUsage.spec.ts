import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import enDashboard from '@/i18n/locales/en/dashboard'
import UserDashboardRecentUsage from '../UserDashboardRecentUsage.vue'
import { overviewDuration, overviewTokenTotal, recentOverviewRequests } from '../overviewRequests'
import type { UsageLog, UserErrorRequest } from '@/types'

vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: {} }) }))
vi.mock('@/utils/format', () => ({ formatDateTime: (value: string) => value }))
enableAutoUnmount(afterEach)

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
    expect(wrapper.get('[data-request="usage:3"]').text()).toContain(enDashboard.usage.unknown)
    expect(wrapper.get('[data-request="usage:4"]').text()).toContain('Success')
    await wrapper.setProps({ prism: true })
    expect(wrapper.findAll('.recent-image-failure')).toHaveLength(2)
    const dialog = wrapper.get('dialog')
    const panel = dialog.element as HTMLDialogElement
    panel.showModal = () => { panel.open = true }
    await wrapper.get('[data-usage-receipt="1"]').trigger('click')
    await flushPromises()
    expect(dialog.text()).toContain(enDashboard.usage.imageSafetyRejected)
    expect(dialog.get('footer strong').text()).toBe('$0.00')
    expect(dialog.text()).not.toContain('Success')
  })

  it('keeps failures linked to their filters and opens only the matching billed receipt', async () => {
    const rawKey = 'sk-receipt-test-1345'
    const row = usage(4, 8, {
      request_id: 'request-4',
      actual_cost: .00000014,
      api_key: { name: 'Development', key: rawKey } as UsageLog['api_key'],
      upstream_response_model: 'private-upstream',
    })
    const wrapper = await render([row], [failure(4, 9)], 'zh-Hant-HK', { prism: true })
    const error = wrapper.get('[data-request="error:4"]')
    expect(error.find('button').exists()).toBe(false)
    expect(error.get('a').attributes('href')).toContain('tab=errors&status_code=429&model=failed-4')
    const dialog = wrapper.get('dialog')
    const panel = dialog.element as HTMLDialogElement
    panel.showModal = () => { panel.open = true }
    const trigger = wrapper.get('[data-usage-receipt="4"]')
    expect(trigger.text()).toContain('$0.00000014')
    await trigger.trigger('click')
    await flushPromises()
    expect(panel.open).toBe(true)
    expect(dialog.get('h2').text()).toBe('請求回執')
    expect(dialog.get('footer strong').text()).toBe('$0.00000014')
    expect(dialog.text()).toContain('sk-rec...1345')
    expect(dialog.text()).not.toContain(rawKey)
    expect(dialog.text()).not.toContain('private-upstream')
    expect(dialog.get('.ticket-no').text()).toContain('request-4')
    expect(dialog.get('a').attributes('href')).toBe(wrapper.get('.recent-detail-link').attributes('href'))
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
    const wrapper = await render([row], [], 'en', { prism: true })
    const dialog = wrapper.get('dialog')
    const panel = dialog.element as HTMLDialogElement
    panel.showModal = () => { panel.open = true }
    await wrapper.get('[data-usage-receipt="8"]').trigger('click')
    await flushPromises()
    const detail = dialog.get('.slip section')
    expect(dialog.text()).toContain('#802')
    expect(dialog.get('footer strong').text()).toBe('$0.20')
    expect(detail.text()).not.toMatch(/\$12\.00|\$6\.00|\$18\.00/)
    expect(detail.get('dd').text()).toBe(valid ? '$0.33' : '—')
    expect(detail.text().includes('$0.40')).toBe(valid)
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
    const wrapper = await render([row], [], 'en', { prism: true })
    const dialog = wrapper.get('dialog')
    const panel = dialog.element as HTMLDialogElement
    panel.showModal = () => { panel.open = true }
    await wrapper.get('[data-usage-receipt="10"]').trigger('click')
    await flushPromises()
    const text = dialog.get('.slip section').text()
    expect(text).toContain('Free Fast')
    expect(text).toContain('Model list price$100.00')
    expect(text).toContain('Model discount (×0.60)−$40.00')
    expect(text).toContain('Discounted price$60.00')
    expect(text).toContain('Customer rate×0.60')
    expect(text).toContain('Charges incl. retries2')
    expect(text).not.toMatch(/1\.20|\$240\.00|\$120\.00/)
    expect(dialog.get('footer strong').text()).toBe('$72.00')
  })

  it('merges the latest five without dropping colliding source IDs or mutating input', () => {
    const data = [usage(1, 1), usage(2, 5), usage(3, 3), usage(4, 8)]
    const errors = [failure(4, 9), failure(2, 4), failure(6, 0)]
    expect(recentOverviewRequests(data, errors).map(row => row.key)).toEqual(['error:4', 'usage:4', 'usage:2', 'error:2', 'usage:3'])
    expect(data.map(row => row.id)).toEqual([1, 2, 3, 4])
    expect(overviewTokenTotal(usage(1, 1, { cache_creation_5m_tokens: 30, cache_creation_1h_tokens: 0 }))).toBe(200)
  })

  it('compares sub-millisecond timestamps across offsets before using source-local ids', () => {
    const data = [usage(900, 0, { created_at: '2026-10-25T12:00:15.123101Z' })]
    const errors = [
      { ...failure(3, 0), created_at: '2026-10-25T14:00:15.1234+02:00' },
      { ...failure(4, 0), created_at: '2026-10-25T12:00:15.123Z' },
    ]
    expect(recentOverviewRequests(data, errors).map(row => row.key)).toEqual(['error:3', 'usage:900', 'error:4'])
  })

  it('shows cache-inclusive tokens, actual charge, duration with plain model text', async () => {
    const wrapper = await render([usage(4, 8)])
    const row = wrapper.get('[data-request="usage:4"]')
    expect(row.get('[data-metric="tokens"] > span:last-child').text()).toBe('200')
    expect(row.get('[data-metric="duration"] > span:last-child').text()).toBe('1.23s')
    expect(row.get('[data-metric="cost"] > span:last-child').text()).toMatch(/^\$0\.20+$/)
    expect(row.text()).toContain('Success')
    expect(row.find('a').exists()).toBe(false)
    expect(row.get('.recent-model').text()).toBe('model-4')
    expect(wrapper.get('header a').attributes('href')).toBe('/usage?view=records')
  })

  it('shows unknown failure metrics and a non-interactive model name', async () => {
    const wrapper = await render([usage(4, 8)], [failure(4, 9)])
    const row = wrapper.get('[data-request="error:4"]')
    expect(row.text()).toContain('Failed · 429')
    for (const metric of ['tokens', 'duration', 'cost']) expect(row.get(`[data-metric="${metric}"] > span:last-child`).text()).toBe('—')
    expect(row.find('button').exists()).toBe(false)
    expect(row.find('a').exists()).toBe(false)
    expect(row.get('.recent-model').text()).toBe('failed-4')
  })

  it.each([false, true])('explains failures after HTTP 200 and preserves the status filter (prism %s)', async prism => {
    const wrapper = await render([], [{ ...failure(4, 9), status_code: 200, category: 'transport_error' }], 'en', { prism })
    const row = wrapper.get('[data-request="error:4"]')
    expect(row.text()).toContain('Stream interrupted')
    expect(row.text()).not.toContain('Failed · 200')
    if (prism) expect(row.get('a').attributes('href')).toContain('status_code=200')
  })

  it.each([false, true])('distinguishes tiny, zero and unavailable receipt costs (prism %s)', async prism => {
    const wrapper = await render([
      usage(1, 1, { actual_cost: 0.000000001 }), usage(2, 2, { actual_cost: 0 }), usage(3, 3, { actual_cost: undefined }),
    ], [], 'en', { prism })
    const cost = (id: number) => wrapper.get(`[data-request="usage:${id}"] [data-metric="cost"]`).text()
    expect(cost(1)).toContain('<$0.00000001')
    expect(cost(2)).toContain('$0.00')
    expect(cost(3)).toContain('—')
  })

  it.each([['zh', '状态', '失败'], ['zh-Hant-HK', '狀態', '失敗']])('localizes %s request labels', async (locale, status, failed) => {
    const wrapper = await render([], [failure(8, 1)], locale)
    expect(wrapper.text()).toContain(status)
    expect(wrapper.text()).toContain(failed)
  })

  it('distinguishes loading, failure and empty, and exposes retry', async () => {
    const wrapper = await render([], [], 'en', { loading: true })
    expect(wrapper.get('[role="status"]').text()).toBe('Loading…')
    expect(wrapper.text()).not.toContain('No requests yet')
    await wrapper.setProps({ loading: false, error: true })
    await wrapper.get('[role="alert"] button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await wrapper.setProps({ error: false })
    expect(wrapper.text()).toContain('No requests yet')
  })

  it.each([false, true])('marks a partial list busy while keeping all five rows readable (prism %s)', async prism => {
    const data = [1, 2, 3, 4, 5].map(id => usage(id, id))
    const wrapper = await render(data, [], 'en', { prism, loading: true })
    expect(wrapper.findAll('[data-request]')).toHaveLength(5)
    expect(wrapper.get('section').attributes('aria-busy')).toBe('true')
    expect(wrapper.find('header [role="status"]').exists()).toBe(true)
    await wrapper.setProps({ errors: [failure(1, 6)], loading: false })
    expect(wrapper.get('section').attributes('aria-busy')).toBe('false')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-request]')).toHaveLength(5)
  })

  it('returns focus to all requests only when the focused row leaves the latest five', async () => {
    const wrapper = await render([usage(1, 1)], [], 'en', { prism: true, loading: true })
    const button = wrapper.get<HTMLButtonElement>('[data-usage-receipt="1"]').element
    button.focus()
    await wrapper.setProps({ errors: [failure(1, 2)] })
    expect(document.activeElement).toBe(button)
    await wrapper.setProps({ errors: [1, 2, 3, 4, 5].map(id => failure(id, id + 1)), loading: false })
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('header a').element)
  })

  it('leaves the receipt focused when its trigger drops out of the latest five', async () => {
    const wrapper = await render([usage(1, 1)], [], 'en', { prism: true, loading: true })
    const panel = wrapper.get<HTMLDialogElement>('dialog').element
    panel.showModal = () => { panel.open = true }
    await wrapper.get('[data-usage-receipt="1"]').trigger('click')
    await flushPromises()
    const close = wrapper.get<HTMLButtonElement>('.dialog-close').element
    close.focus()
    await wrapper.setProps({ errors: [1, 2, 3, 4, 5].map(id => failure(id, id + 1)), loading: false })
    await flushPromises()
    expect(panel.open).toBe(true)
    expect(document.activeElement).toBe(close)
  })

  it('does not redirect focus once the user has moved to another action', async () => {
    const wrapper = await render([], [failure(1, 1)], 'en', { prism: true, loading: true })
    wrapper.get<HTMLAnchorElement>('.recent-error').element.focus()
    await wrapper.setProps({ data: [1, 2, 3, 4, 5].map(id => usage(id, id + 1)), loading: false })
    const next = wrapper.get<HTMLAnchorElement>('.recent-detail-link').element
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

