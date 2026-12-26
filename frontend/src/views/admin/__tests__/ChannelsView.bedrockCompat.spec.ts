import { clickButton, mountChannelView, platformCheckbox, type View } from './channelViewTestUtils'
import { defineComponent } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel, CreateChannelRequest, UpdateChannelRequest } from '@/api/admin/channels'

const { listChannels, createChannel, updateChannel, getGroups, showSuccess, showError } = vi.hoisted(() => ({
  listChannels: vi.fn(),
  createChannel: vi.fn(),
  updateChannel: vi.fn(),
  getGroups: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    channels: { list: listChannels, create: createChannel, update: updateChannel },
    groups: { getAll: getGroups },
    settings: { getWebSearchEmulationConfig: vi.fn().mockResolvedValue({ enabled: false }) }
  }
}))

vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess, showError }) }))

vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key })
}))

function mountView() {
  return mountChannelView({
    Select: defineComponent({
      props: ['modelValue', 'options'],
      emits: ['update:modelValue'],
      template: '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option></select>'
    }),
  })
}

function makeChannel(features: Record<string, unknown>): Channel {
  return {
    id: 1, name: 'Relay', description: '', status: 'active',
    billing_model_source: 'channel_mapped', restrict_models: false,
    features_config: features, group_ids: [11, 22], model_pricing: [], model_mapping: {},
    apply_pricing_to_account_stats: false, account_stats_pricing_rules: [],
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z'
  }
}

function bedrockToggle(wrapper: View) {
  return wrapper.findAll('[role="switch"]')
    .find(toggle => toggle.element.parentElement?.textContent?.includes('admin.channels.form.bedrockCCCompat'))!
}

function exposeSwitch(wrapper: View) {
  return wrapper.get('[data-testid="channel-expose-response-model"]')
}

describe('ChannelsView channel features', () => {
  let stored: Channel[]

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    stored = []
    listChannels.mockImplementation(async () => ({ items: stored, total: stored.length }))
    getGroups.mockResolvedValue([
      { id: 11, name: 'Anthropic group', platform: 'anthropic', rate_multiplier: 1 },
      { id: 22, name: 'OpenAI group', platform: 'openai', rate_multiplier: 1 }
    ])
    createChannel.mockImplementation(async (request: CreateChannelRequest) => {
      const channel = makeChannel(request.features_config || {})
      channel.group_ids = request.group_ids || []
      stored = [channel]
      return channel
    })
    updateChannel.mockImplementation(async (_id: number, request: UpdateChannelRequest) => {
      stored = [{ ...stored[0], ...request } as Channel]
      return stored[0]
    })
  })

  describe('Bedrock compatibility', () => {
    it.each([true, false])('creates and reopens a channel with compatibility %s', async enabled => {
      const wrapper = mountView()
      await flushPromises()
      await clickButton(wrapper, 'admin.channels.createChannel')
      await wrapper.get('input[required]').setValue('Bedrock relay')
      await platformCheckbox(wrapper, 'anthropic').setValue(true)
      await clickButton(wrapper, 'admin.groups.platforms.anthropic')
      await wrapper.findAll('label').find(label => label.text().includes('Anthropic group'))!
        .get('input[type="checkbox"]').setValue(true)
      if (enabled) await bedrockToggle(wrapper).trigger('click')

      await wrapper.get('#channel-form').trigger('submit')
      await flushPromises()
      expect(showError).not.toHaveBeenCalled()
      expect(createChannel).toHaveBeenCalledOnce()
      expect(createChannel.mock.calls[0][0].features_config.bedrock_cc_compat).toBe(enabled)

      await clickButton(wrapper, 'common.edit')
      await clickButton(wrapper, 'admin.groups.platforms.anthropic')
      expect(bedrockToggle(wrapper).attributes('aria-checked')).toBe(String(enabled))
      wrapper.unmount()
    })

    it.each([true, false])('updates compatibility to %s while preserving other features', async enabled => {
      stored = [makeChannel({ bedrock_cc_compat: true, future_feature: { enabled: true } })]
      const wrapper = mountView()
      await flushPromises()
      await clickButton(wrapper, 'common.edit')
      await clickButton(wrapper, 'admin.groups.platforms.anthropic')
      expect(bedrockToggle(wrapper).attributes('aria-checked')).toBe('true')
      if (!enabled) await bedrockToggle(wrapper).trigger('click')

      await wrapper.get('#channel-form').trigger('submit')
      await flushPromises()
      expect(showError).not.toHaveBeenCalled()
      expect(updateChannel).toHaveBeenCalledOnce()
      expect(updateChannel.mock.calls[0][1].features_config).toMatchObject({
        bedrock_cc_compat: enabled,
        future_feature: { enabled: true }
      })

      await clickButton(wrapper, 'common.edit')
      await clickButton(wrapper, 'admin.groups.platforms.anthropic')
      expect(bedrockToggle(wrapper).attributes('aria-checked')).toBe(String(enabled))
      wrapper.unmount()
    })

    it('explicitly disables compatibility when the Anthropic section is removed', async () => {
      stored = [makeChannel({ bedrock_cc_compat: true, future_feature: { enabled: true } })]
      const wrapper = mountView()
      await flushPromises()
      await clickButton(wrapper, 'common.edit')
      await platformCheckbox(wrapper, 'anthropic').setValue(false)

      await wrapper.get('#channel-form').trigger('submit')
      await flushPromises()
      expect(showError).not.toHaveBeenCalled()
      expect(updateChannel).toHaveBeenCalledOnce()
      expect(updateChannel.mock.calls[0][1]).toMatchObject({
        group_ids: [22],
        features_config: { bedrock_cc_compat: false, future_feature: { enabled: true } }
      })
      wrapper.unmount()
    })
  })

  describe('expose response model', () => {
    it.each([true, false])('creates and reopens a channel with expose_response_model %s', async enabled => {
      const wrapper = mountView()
      await flushPromises()
      await clickButton(wrapper, 'admin.channels.createChannel')
      expect(exposeSwitch(wrapper).attributes('aria-checked')).toBe('false')
      if (enabled) await exposeSwitch(wrapper).trigger('click')
      await wrapper.get('input[required]').setValue('Relay')
      await platformCheckbox(wrapper, 'anthropic').setValue(true)
      await clickButton(wrapper, 'admin.groups.platforms.anthropic')
      await wrapper.findAll('label').find(label => label.text().includes('Anthropic group'))!
        .get('input[type="checkbox"]').setValue(true)

      await wrapper.get('#channel-form').trigger('submit')
      await flushPromises()
      expect(showError).not.toHaveBeenCalled()
      expect(createChannel).toHaveBeenCalledOnce()
      expect(createChannel.mock.calls[0][0].features_config.expose_response_model).toBe(enabled)

      await clickButton(wrapper, 'common.edit')
      expect(exposeSwitch(wrapper).attributes('aria-checked')).toBe(String(enabled))
      wrapper.unmount()
    })

    it('turns the toggle off on update while preserving other features', async () => {
      stored = [makeChannel({ expose_response_model: true, future_feature: { enabled: true } })]
      const wrapper = mountView()
      await flushPromises()
      await clickButton(wrapper, 'common.edit')
      expect(exposeSwitch(wrapper).attributes('aria-checked')).toBe('true')
      await exposeSwitch(wrapper).trigger('click')

      await wrapper.get('#channel-form').trigger('submit')
      await flushPromises()
      expect(showError).not.toHaveBeenCalled()
      expect(updateChannel).toHaveBeenCalledOnce()
      const features = updateChannel.mock.calls[0][1].features_config
      expect(features.expose_response_model).toBe(false)
      expect(features.future_feature).toEqual({ enabled: true })
      wrapper.unmount()
    })
  })

  describe('Codex video_read bridge', () => {
    it('omits codex_video_read_bridge when left as inherit and submits explicit true/false overrides', async () => {
      const wrapper = mountView()
      await flushPromises()
      await clickButton(wrapper, 'admin.channels.createChannel')
      await wrapper.get('input[required]').setValue('OpenAI video channel')
      await platformCheckbox(wrapper, 'openai').setValue(true)
      await clickButton(wrapper, 'admin.groups.platforms.openai')
      await wrapper.findAll('label').find(label => label.text().includes('OpenAI group'))!
        .get('input[type="checkbox"]').setValue(true)

      expect(
        (wrapper.get('[data-testid="channel-codex-video-read-bridge-select"]').element as HTMLSelectElement).value
      ).toBe('inherit')

      expect(wrapper.find('[data-testid="channel-codex-video-read-audio"]').exists()).toBe(false)
      await wrapper.get('#channel-form').trigger('submit')
      await flushPromises()
      expect(showError).not.toHaveBeenCalled()
      expect(createChannel).toHaveBeenCalledOnce()
      expect(createChannel.mock.calls[0][0].features_config).not.toHaveProperty('codex_video_read_bridge')

      await clickButton(wrapper, 'common.edit')
      await clickButton(wrapper, 'admin.groups.platforms.openai')
      await wrapper.get('[data-testid="channel-codex-video-read-bridge-select"]').setValue('enabled')
      await wrapper.get('#channel-form').trigger('submit')
      await flushPromises()
      expect(updateChannel).toHaveBeenCalledOnce()
      expect(updateChannel.mock.calls[0][1].features_config?.codex_video_read_bridge).toEqual({ openai: true })

      updateChannel.mockClear()
      await clickButton(wrapper, 'common.edit')
      await clickButton(wrapper, 'admin.groups.platforms.openai')
      expect(
        (wrapper.get('[data-testid="channel-codex-video-read-bridge-select"]').element as HTMLSelectElement).value
      ).toBe('enabled')
      await wrapper.get('[data-testid="channel-codex-video-read-bridge-select"]').setValue('disabled')
      await wrapper.get('#channel-form').trigger('submit')
      await flushPromises()
      expect(updateChannel.mock.calls[0][1].features_config?.codex_video_read_bridge).toEqual({ openai: false })

      updateChannel.mockClear()
      await clickButton(wrapper, 'common.edit')
      await clickButton(wrapper, 'admin.groups.platforms.openai')
      await wrapper.get('[data-testid="channel-codex-video-read-bridge-select"]').setValue('inherit')
      await wrapper.get('#channel-form').trigger('submit')
      await flushPromises()
      expect(updateChannel.mock.calls[0][1].features_config).not.toHaveProperty('codex_video_read_bridge')
      wrapper.unmount()
    })

    it('hydrates boolean shorthand codex_video_read_bridge from existing channel config', async () => {
      stored = [makeChannel({ codex_video_read_bridge: true })]
      const wrapper = mountView()
      await flushPromises()
      await clickButton(wrapper, 'common.edit')
      await clickButton(wrapper, 'admin.groups.platforms.openai')
      expect(
        (wrapper.get('[data-testid="channel-codex-video-read-bridge-select"]').element as HTMLSelectElement).value
      ).toBe('enabled')
      wrapper.unmount()
    })
  })
})
