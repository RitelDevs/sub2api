import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import OpenAIEndpointCapabilities from '../OpenAIEndpointCapabilities.vue'
import OpenAIProtocolMode from '../OpenAIProtocolMode.vue'
import {
  applyOpenAIEndpointCapabilities, applyOpenAIProtocol, applyWSMode, normalizeCapabilities,
  readOpenAIProtocol, responsesOverride
} from '../openaiProtocolFields'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

describe('OpenAI account protocol fields', () => {
  it('accepts legacy boolean maps and deduplicates known endpoints in display order', () => {
    expect(normalizeCapabilities({ embeddings: true, videos: true, seedance: 1 })).toEqual(['embeddings', 'videos'])
    expect(normalizeCapabilities(['videos', 'chat_completions', 'videos', 'unknown'])).toEqual(['chat_completions', 'videos'])
    expect(normalizeCapabilities([])).toEqual(['chat_completions', 'embeddings'])
    expect(normalizeCapabilities({ videos: false })).toEqual(['chat_completions', 'embeddings'])
  })

  it('restores defaults by deleting the key on replacement and writing null on merge', () => {
    const credentials: Record<string, unknown> = { openai_capabilities: ['videos'], other: 1 }
    applyOpenAIEndpointCapabilities(credentials, ['embeddings', 'chat_completions'])
    expect(credentials).toEqual({ other: 1 })
    applyOpenAIEndpointCapabilities(credentials, normalizeCapabilities(), 'merge')
    expect(credentials).toEqual({ other: 1, openai_capabilities: null })
    applyOpenAIEndpointCapabilities(credentials, ['videos', 'seedance'], 'merge')
    expect(credentials.openai_capabilities).toEqual(['seedance', 'videos'])
  })

  it('drops stale overrides while preserving detection metadata and migrating legacy WS settings', () => {
    const extra = {
      openai_compact_mode: 'unknown', openai_compact_supported: false,
      openai_responses_mode: 'force_responses', openai_responses_supported: true,
      openai_ws_enabled: true, openai_apikey_responses_websockets_v2_enabled: false
    }
    const fields = readOpenAIProtocol(extra, { videos: true })
    expect(fields).toEqual({ capabilities: ['videos'], compact: 'auto', responses: 'auto', azureHeaders: false, ws: { oauth: 'ctx_pool', apikey: 'off' } })
    applyOpenAIProtocol(extra, fields, 'apikey')
    expect(extra).toEqual({
      openai_compact_supported: false, openai_responses_supported: true,
      openai_apikey_responses_websockets_v2_mode: 'off', openai_apikey_responses_websockets_v2_enabled: false
    })
  })

  it('keeps Responses independently editable when endpoint changes are excluded from a batch', () => {
    expect(responsesOverride('force_chat_completions', ['embeddings'])).toBeNull()
    expect(responsesOverride('force_chat_completions')).toBe('force_chat_completions')
    expect(responsesOverride('follow_inbound', ['videos'])).toBeNull()
    expect(responsesOverride('follow_inbound')).toBe('follow_inbound')
    expect(responsesOverride('unknown')).toBeNull()
  })

  it('keeps typed WS modes separate, including legacy aliases and HTTP bridge', () => {
    const fields = readOpenAIProtocol({ openai_oauth_responses_websockets_v2_mode: 'dedicated', openai_compact_mode: 'force_off' })
    expect(fields.ws).toEqual({ oauth: 'ctx_pool', apikey: 'off' })
    const extra = {}
    applyOpenAIProtocol(extra, fields, 'oauth')
    expect(extra).toEqual({ openai_oauth_responses_websockets_v2_mode: 'ctx_pool', openai_oauth_responses_websockets_v2_enabled: true, openai_compact_mode: 'force_off' })
    const patch = {}
    applyWSMode(patch, 'apikey', 'http_bridge')
    expect(patch).toEqual({ openai_apikey_responses_websockets_v2_mode: 'http_bridge', openai_apikey_responses_websockets_v2_enabled: true })
  })

  it('updates the detected label and restores the last checked endpoint in the DOM', async () => {
    const wrapper = mount(OpenAIEndpointCapabilities, {
      props: {
        modelValue: normalizeCapabilities(), responses: 'auto', responsesSupported: false,
        'onUpdate:modelValue': value => wrapper.setProps({ modelValue: value })
      },
      global: { stubs: { NewFeatureBadge: true } }
    })
    expect(wrapper.text()).toContain('capabilityChatCompletionsAuto')
    await wrapper.setProps({ responses: 'follow_inbound' })
    expect(wrapper.text()).toContain('responsesModeFollowInbound')
    await wrapper.setProps({ responses: 'force_responses' })
    expect(wrapper.text()).toContain('capabilityResponses')
    await wrapper.get('[data-testid="openai-endpoint-capability-chat_completions"]').setValue(false)
    expect(wrapper.emitted('update:responses')).toEqual([['auto']])
    const last = wrapper.get<HTMLInputElement>('[data-testid="openai-endpoint-capability-embeddings"]')
    await last.setValue(false)
    expect(last.element.checked).toBe(true)
    expect(wrapper.props('modelValue')).toEqual(['embeddings'])
  })

  it('disables batch mode controls until selected and shows the WS hint', async () => {
    const wrapper = mount(OpenAIProtocolMode, {
      props: { kind: 'ws', bulkId: 'bulk-edit-openai-ws-mode', modelValue: 'http_bridge', enabled: false },
      global: { stubs: { Select: true } }
    })
    const select = wrapper.getComponent('select-stub')
    expect(select.props('disabled')).toBe(true)
    expect(wrapper.text()).toContain('wsModeHttpBridgeHint')
    await wrapper.setProps({ enabled: true })
    expect(select.props('disabled')).toBe(false)
    expect(select.props('options').map((item: { value: string }) => item.value)).toEqual(['off', 'ctx_pool', 'passthrough', 'http_bridge'])
  })
})
