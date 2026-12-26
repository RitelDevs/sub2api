import type { OpenAICompactMode, OpenAIEndpointCapability, OpenAIResponsesMode } from '@/types'
import {
  isOpenAIWSModeEnabled,
  normalizeOpenAIWSMode,
  OPENAI_WS_MODE_OFF,
  resolveOpenAIWSModeFromExtra,
  type OpenAIWSMode
} from '@/utils/openaiWsMode'

const defaults: OpenAIEndpointCapability[] = ['chat_completions', 'embeddings']
export const endpointCapabilities: readonly OpenAIEndpointCapability[] = [...defaults, 'seedance', 'videos']

export function normalizeCapabilities(raw?: unknown): OpenAIEndpointCapability[] {
  const selected = endpointCapabilities.filter(key => Array.isArray(raw)
    ? raw.includes(key)
    : raw != null && typeof raw === 'object' && (raw as Record<string, unknown>)[key] === true)
  return selected.length ? selected : [...defaults]
}

export function normalizeCompactMode(mode: unknown): OpenAICompactMode {
  return mode === 'force_on' || mode === 'force_off' ? mode : 'auto'
}

// 未勾选批量修改端点时，不能用未提交的端点草稿限制 Responses。
export function responsesOverride(mode: unknown, capabilities?: OpenAIEndpointCapability[]) {
  if (capabilities && !capabilities.includes('chat_completions')) return null
  return mode === 'follow_inbound' || mode === 'force_responses' || mode === 'force_chat_completions' ? mode : null
}

type WSAccount = 'oauth' | 'apikey'
function wsKeys(type: WSAccount) {
  return {
    modeKey: `openai_${type}_responses_websockets_v2_mode`,
    enabledKey: `openai_${type}_responses_websockets_v2_enabled`,
    fallbackEnabledKeys: ['responses_websockets_v2_enabled', 'openai_ws_enabled']
  }
}

export function applyWSMode(extra: Record<string, unknown>, type: WSAccount, value: OpenAIWSMode) {
  const { modeKey, enabledKey } = wsKeys(type)
  const mode = normalizeOpenAIWSMode(value) ?? OPENAI_WS_MODE_OFF
  extra[modeKey] = mode
  extra[enabledKey] = isOpenAIWSModeEnabled(mode)
}

interface ProtocolFields {
  capabilities: OpenAIEndpointCapability[]
  responses: OpenAIResponsesMode
  azureHeaders: boolean
  compact: OpenAICompactMode
  ws: Record<WSAccount, OpenAIWSMode>
}

export function readOpenAIProtocol(extra?: Record<string, unknown>, rawCapabilities?: unknown): ProtocolFields {
  const capabilities = normalizeCapabilities(rawCapabilities)
  return {
    capabilities,
    responses: responsesOverride(extra?.openai_responses_mode, capabilities) ?? 'auto',
    azureHeaders: extra?.openai_azure_response_headers === true,
    compact: normalizeCompactMode(extra?.openai_compact_mode),
    ws: {
      oauth: resolveOpenAIWSModeFromExtra(extra, wsKeys('oauth')),
      apikey: resolveOpenAIWSModeFromExtra(extra, wsKeys('apikey'))
    }
  }
}

export function applyOpenAIEndpointCapabilities(
  credentials: Record<string, unknown>, values: OpenAIEndpointCapability[], operation: 'replace' | 'merge' = 'replace'
) {
  const selected = normalizeCapabilities(values)
  if (selected.length !== defaults.length || !defaults.every(key => selected.includes(key))) {
    credentials.openai_capabilities = selected
  } else if (operation === 'merge') {
    credentials.openai_capabilities = null
  } else {
    delete credentials.openai_capabilities
  }
}

// 单账户整体覆盖 extra，保留探测结果与其他设置。批量更新只写勾选的键。
export function applyOpenAIProtocol(extra: Record<string, unknown>, fields: ProtocolFields, type: WSAccount) {
  applyWSMode(extra, type, fields.ws[type])
  delete extra.responses_websockets_v2_enabled
  delete extra.openai_ws_enabled
  const compact = normalizeCompactMode(fields.compact)
  if (compact === 'auto') delete extra.openai_compact_mode
  else extra.openai_compact_mode = compact
  if (type === 'apikey') {
    const responses = responsesOverride(fields.responses, fields.capabilities)
    if (responses) extra.openai_responses_mode = responses
    else delete extra.openai_responses_mode
    if (fields.azureHeaders) extra.openai_azure_response_headers = true
    else delete extra.openai_azure_response_headers
  }
}
