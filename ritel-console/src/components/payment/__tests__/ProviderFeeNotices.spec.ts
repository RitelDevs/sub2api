import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ProviderCard from '@/components/payment/ProviderCard.vue'
import type { ProviderInstance } from '@/types/payment'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string, values?: Record<string, unknown>) => `${key}${values && typeof values === 'object' ? ` ${Object.values(values).join(' ')}` : ''}` }),
}))

const provider: ProviderInstance = {
  id: 1, name: 'Example provider', provider_key: 'airwallex', config: {},
  supported_types: ['airwallex'], enabled: true, payment_mode: '',
  refund_enabled: false, allow_user_refund: false, limits: '', sort_order: 0,
  fee_rate: null, method_fee_rates: { airwallex: 0 },
}

describe('provider fee summaries', () => {
  it('hides unsupported Qufu refund controls even with stale enabled flags', () => {
    const wrapper = mount(ProviderCard, { props: {
      provider: { ...provider, provider_key: 'qufu', refund_enabled: true, allow_user_refund: true },
      enabled: true, availableTypes: [],
    } })
    expect(wrapper.findAll('[role="switch"]').map(toggle => toggle.attributes('aria-label'))).toEqual(['common.enabled'])
  })

  it('distinguishes inherited rates, explicit zero, and method overrides on cards', async () => {
    const wrapper = mount(ProviderCard, { props: { provider, enabled: true, availableTypes: [], globalFeeRate: 2.5 } })
    expect(wrapper.get('[data-testid="provider-card-fee"]').text()).toContain('feeGlobalSummary 2.5')
    expect(wrapper.text()).toContain('feeMethodOverrides 1')
    await wrapper.setProps({ provider: { ...provider, fee_rate: 0 } })
    expect(wrapper.get('[data-testid="provider-card-fee"]').text()).toContain('feeCustomSummary 0')
  })

  it.each(['gelv', 'squarespace'])('omits generic fee summaries for signed-quote provider %s', (providerKey) => {
    const wrapper = mount(ProviderCard, { props: {
      provider: { ...provider, provider_key: providerKey }, enabled: true, availableTypes: [], globalFeeRate: 2.5,
    } })
    expect(wrapper.find('[data-testid="provider-card-fee"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('feeMethodOverrides')
  })
})
