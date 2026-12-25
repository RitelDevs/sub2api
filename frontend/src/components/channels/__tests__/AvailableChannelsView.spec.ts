import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import type { UserAvailableChannel, UserSupportedModelPricing } from '@/api/channels'
import zh from '@/i18n/locales/zh/dashboard'
import core from '@/i18n/locales/zh/core'
import AvailableChannelsView from '@/views/user/AvailableChannelsView.vue'

enableAutoUnmount(afterEach)
const { load, rates, copy } = vi.hoisted(() => ({ load: vi.fn(), rates: vi.fn(), copy: vi.fn() }))
vi.mock('@/api/channels', () => ({ default: { getAvailable: load } }))
vi.mock('@/api/groups', () => ({ default: { getUserGroupRates: rates } }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: copy }) }))
vi.mock('@/navigation/useConsoleNavSource', () => ({
  useConsoleNav: () => ({ sections: { value: [{ tabs: [{ path: '/model-plaza?embedded=1' }] }] } })
}))
const pricing: UserSupportedModelPricing = {
  billing_mode: 'token', input_price: 1.25e-8, output_price: 0, cache_read_price: null,
  cache_write_price: null, image_input_price: null, image_output_price: null, per_request_price: null, intervals: []
}
const channel: UserAvailableChannel = {
  name: 'Main', description: 'Everyday', platforms: [{
    platform: 'openai', groups: [{ id: 7, name: 'Studio', platform: 'openai', subscription_type: 'standard',
      rate_multiplier: 2, peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1, is_exclusive: false }],
    supported_models: [
      { name: 'Name+X/1', platform: 'openai', pricing },
      { name: 'Video', platform: 'openai', pricing: { ...pricing, billing_mode: 'video', per_request_price: 0.0084 } },
      { name: 'Missing', platform: 'openai', pricing: null }
    ]
  }]
}
function render() {
  return mount(AvailableChannelsView, { global: {
    plugins: [createPinia(), createI18n({ legacy: false, locale: 'zh', messages: { zh: { ...core, ...zh } } })],
    stubs: { AppLayout: { template: '<main><slot /></main>' }, Icon: true, PlatformIcon: true, RouterLink: RouterLinkStub }
  } })
}

describe('Available channels workflow', () => {
  it('keeps base price separate from personal rates, finds exact IDs and sends the correct model to comparison', async () => {
    load.mockResolvedValueOnce([channel])
    rates.mockResolvedValueOnce({ 7: 0 })
    const wrapper = render()
    await flushPromises()
    expect(wrapper.get('.group b').text()).toBe('2×0×')
    const prices = wrapper.findAll('.base-price')
    expect(prices[0].text()).toContain('$0.0125')
    expect(prices[0].text()).toContain('$0.00')
    expect(prices[1].text()).toContain('$0.0084/ 秒')
    expect(prices[2].text()).toBe(zh.availableChannels.noPricing)
    const search = wrapper.get('input[type=text]')
    await search.setValue('  name+X ')
    expect(wrapper.findAll('.model-row')).toHaveLength(1)
    await wrapper.get('button[aria-label="复制模型 ID Name+X/1"]').trigger('click')
    expect(copy).toHaveBeenCalledWith('Name+X/1')
    expect(wrapper.get('.model-setup').attributes('aria-label')).toBe('通过「Studio」接入 Name+X/1')
    expect(wrapper.getComponent(RouterLinkStub).attributes('aria-label')).toBe('查看 Name+X/1 的分组价格')
    expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({
      path: '/model-plaza', query: { model: 'Name+X/1', platform: 'openai', embedded: '1' }
    })
    for (const value of ['studio', 'everyday', 'MAIN', 'OpenAI']) {
      await search.setValue(value)
      expect(wrapper.findAll('.model-row')).toHaveLength(3)
    }
    await search.setValue('not-present')
    expect(wrapper.get('.empty-state').text()).toContain('没有匹配')
    await wrapper.get('.empty-state button').trigger('click')
    expect(wrapper.findAll('.model-row')).toHaveLength(3)
  })

  it('recovers from channel and rate failures independently, preserving the query', async () => {
    load.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue([channel])
    rates.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Busy')).mockResolvedValueOnce({ 7: 0.67 })
    const wrapper = render()
    await flushPromises()
    await wrapper.get('input[type=text]').setValue('Video')
    await wrapper.get('.empty-state button').trigger('click')
    await flushPromises()
    expect(wrapper.get('.group b').text()).toBe('2×')
    expect(wrapper.get('.model-row').text()).toContain('Video')
    await wrapper.get('[role=alert] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(wrapper.get('.group b').text()).toBe('2×0.67×')
    expect(wrapper.findAll('.model-row')).toHaveLength(1)
  })
})
