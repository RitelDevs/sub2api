import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PublicTransitView from '../PublicTransitView.vue'

const snapshot = vi.hoisted(() => vi.fn())
vi.mock('@/api/publicTransit', () => ({ getPublicTransitSnapshotAuto: snapshot }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
vi.mock('vue-i18n', async importOriginal => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
const fixture = (name: string) => ({
  station: { name }, endpoints: {}, billing: { recharge_ratio: '1:1' }, monitoring_mode: 'v2', monitoring: [],
  groups: [{ name: 'Gemini', platform: 'gemini', rate_multiplier: 1, models: [
    { standard_model: 'test-model', billing_mode: 'token', price: { input_usd_per_token: 0.000002 } },
  ] }],
})
const openPage = (adminPreview = false) => mount(PublicTransitView, {
  props: { adminPreview }, global: { stubs: {
    PublicHeader: true, RouterLink: true, BaseDialog: true, PlatformIcon: true, Icon: true,
    PublicPassiveMonitorPanel: { props: ['error'], emits: ['update:range', 'retry'], template: `<div><button class="day" @click="$emit('update:range', '7d')"/><button class="month" @click="$emit('update:range', '30d')"/><button v-if="error" class="retry" @click="$emit('retry')"/></div>` },
  } },
})
beforeEach(() => { snapshot.mockReset().mockResolvedValue(fixture('Station')) })

describe('public transit', () => {
  it('keeps the preview title in the console and exposes group prices by button', async () => {
    const page = openPage(true)
    await flushPromises()
    expect(page.find('h1').exists()).toBe(false)
    expect(snapshot.mock.calls[0][0].cacheBust).toEqual(expect.any(Number))
    const group = page.get('.transit-group')
    expect(group.attributes('aria-expanded')).toBe('false')
    expect(group.text()).not.toContain('0.0%')
    await group.trigger('click')
    expect(group.attributes('aria-expanded')).toBe('true')
    expect(page.text()).toContain('test-model')
    expect(page.text()).toContain('$2')
  })
  it('ignores late responses and retries the selected range after a failure', async () => {
    const page = openPage()
    await flushPromises()
    let finish!: (data: unknown) => void
    snapshot.mockReturnValueOnce(new Promise(resolve => { finish = resolve })).mockRejectedValueOnce(new Error('offline'))
    await page.get('.day').trigger('click')
    await page.get('.month').trigger('click')
    await flushPromises()
    expect(snapshot.mock.calls[1][0].signal.aborted).toBe(true)
    snapshot.mockResolvedValueOnce(fixture('Current'))
    await page.get('.retry').trigger('click')
    await flushPromises()
    finish(fixture('Stale'))
    await flushPromises()
    expect(snapshot.mock.calls.at(-1)![0].range).toBe('30d')
    expect(page.text()).toContain('Current')
    expect(page.text()).not.toContain('Stale')
  })
})
