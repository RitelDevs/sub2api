
import { createPinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import AvailableChannelsList from '../AvailableChannelsList.vue'
import type { UserAvailableChannel } from '@/api/channels'

vi.mock('@/navigation/useConsoleNavSource', () => ({ useConsoleNav: () => ({ sections: { value: [] } }) }))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

const rows: UserAvailableChannel[] = [
  {
    name: 'Primary channel',
    description: 'Fast and reliable access',
    platforms: [
      {
        platform: 'anthropic',
        groups: [
          {
            id: 1,
            name: 'Exclusive Pro',
            platform: 'anthropic',
            subscription_type: 'standard',
            rate_multiplier: 1.2,
            peak_rate_enabled: true,
            peak_start: '08:00',
            peak_end: '10:00',
            peak_rate_multiplier: 1.5,
            is_exclusive: true,
          },
          {
            id: 2,
            name: 'Public',
            platform: 'anthropic',
            subscription_type: 'standard',
            rate_multiplier: 1,
            peak_rate_enabled: false,
            peak_start: '',
            peak_end: '',
            peak_rate_multiplier: 1,
            is_exclusive: false,
          },
        ],
        supported_models: [{ name: 'claude-test', platform: 'anthropic', pricing: null }],
      },
    ],
  },
]

function mountList(props = {}) {
  return mount(AvailableChannelsList, {
    props: { rows, loading: false, userGroupRates: { 1: 0.8 }, ...props },
    global: {
      plugins: [createPinia()],
      stubs: {
        Icon: { props: ['name'], template: '<i :data-icon="name" />' },
        PlatformIcon: true,
        RouterLink: true,
        SupportedModelChip: {
          props: ['model', 'noPricingLabel'],
          template: '<span data-model-chip>{{ model.name }}:{{ noPricingLabel }}</span>',
        },
      },
    },
  })
}

describe('AvailableChannelsList', () => {
  it('shows a markup at its actual rate and strikes the local price only for a genuine discount', async () => {
    const wrapper = mountList({ userGroupRates: { 1: 1.5, 2: 0 } })
    const [markedUp, free] = wrapper.findAll('[data-testid="channel-group"] b')
    expect(markedUp.text()).toBe('1.5×')
    expect(markedUp.find('del').exists()).toBe(false)
    expect(free.get('del').text()).toBe('1×')
    expect(free.text()).toBe('1×0×')

    await wrapper.setProps({ userGroupRates: { 1: 1.2, 2: 1 - Number.EPSILON } })
    expect(markedUp.text()).toBe('1.2×')
    expect(wrapper.find('del').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows every group with its own rate, peak window and access, and every model with pricing', () => {
    const channel = mountList().get('[data-testid="channel"]')
    expect(channel.text()).toContain('Primary channel')
    expect(channel.text()).toContain('Fast and reliable access')
    expect(channel.text()).toContain('Anthropic')
    const [exclusive, open] = channel.findAll('[data-testid="channel-group"]')
    expect(exclusive.text()).toContain('Exclusive Pro')
    expect(exclusive.get('del').text()).toBe('1.2×')
    expect(exclusive.get('b').text()).toContain('0.8×')
    expect(exclusive.text()).toContain('availableChannels.exclusive')
    expect(exclusive.text()).toContain('08:00')
    expect(exclusive.text()).toContain('10:00')
    expect(exclusive.text()).toContain('×1.5')
    expect(open.get('b').text()).toBe('1×')
    expect(open.attributes('title')).toBe('availableChannels.publicTooltip')
    expect(open.text()).not.toContain('08:00')
    expect(channel.get('[data-model-chip]').text()).toBe('claude-test:availableChannels.noPricing')
  })

  it('shows missing access once per platform and keeps model prices available', async () => {
    const wrapper = mountList({ rows: [{ name: 'Fallback channel', description: '', platforms: [{ platform: 'openai', groups: [], supported_models: [] }] }] })
    expect(wrapper.text()).toContain('Fallback channel')
    expect(wrapper.text()).toContain('OpenAI')
    const [groups, models] = wrapper.findAll('dd')
    expect(groups.text()).toBe('noGroup')
    expect(models.text()).toBe('availableChannels.noModels')

    const platform = { ...rows[0].platforms[0], groups: [], supported_models: ['a', 'b'].map(name => ({ name, platform: 'anthropic', pricing: null })) }
    await wrapper.setProps({ rows: [{ ...rows[0], platforms: [platform] }] })
    expect(wrapper.text().match(/noGroup/g)).toHaveLength(1)
    expect(wrapper.findAll('.base-price')).toHaveLength(2)
    expect(wrapper.find('.model-setup, .model-actions').exists()).toBe(false)
  })

  it('provides loading and empty states', async () => {
    const wrapper = mountList({ loading: true, rows: [] })
    expect(wrapper.find('[role="status"]').exists()).toBe(true)
    await wrapper.setProps({ loading: false })
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('availableChannels.empty')
  })
})
