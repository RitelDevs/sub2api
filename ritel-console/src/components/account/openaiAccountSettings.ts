import type { Account, AccountType } from '@/types'
import { accountVideoReadMode, videoAudioMode, videoAudioSetting, writeVideoReadMode, type VideoReadMode } from '@/utils/codexVideoRead'
import { parseExtraImageModels, readExtraImageModels } from '@/utils/extraImageModels'
import { applyOpenAIProtocol, readOpenAIProtocol } from './openaiProtocolFields'
import { OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY as ignoreTierKey, isCustomOpenAIBaseUrl } from './openaiServiceTierBilling'
import { writeOptIn } from './accountApiKeyFields'

type Extra = Record<string, unknown>
export const fingerprintModes = ['off', 'device', 'session', 'full'] as const
export type CodexFingerprintMode = typeof fingerprintModes[number]

function fingerprint(value: unknown): CodexFingerprintMode {
  return fingerprintModes.find(mode => mode === value) ?? 'off'
}

// API Key 不继承渠道或全局开关，关闭时清除覆盖。OAuth 则保留显式关闭和继承的区别。
export function readVideoBridge(apiKey: boolean, extra?: Extra): VideoReadMode {
  const mode = accountVideoReadMode(extra)
  return apiKey && mode === 'inherit' ? 'disabled' : mode
}

export function writeVideoBridge(extra: Extra, mode: VideoReadMode, apiKey: boolean, bulk = false) {
  writeVideoReadMode(extra, apiKey && mode === 'disabled' ? 'inherit' : mode, bulk)
}

export function readOpenAISettings(account?: Pick<Account, 'type' | 'extra' | 'credentials'>, baseUrl?: string) {
  const extra = account?.extra
  const key = account?.type === 'apikey'
  const oauth = account?.type === 'oauth'
  const codex = oauth || account?.type === 'setup-token'
  return {
    protocol: readOpenAIProtocol(extra, key ? account.credentials?.openai_capabilities : undefined),
    routing: {
      timezone: typeof extra?.openai_request_timezone === 'string' ? extra.openai_request_timezone : 'Asia/Singapore',
      passthrough: extra?.openai_passthrough === true || extra?.openai_oauth_passthrough === true,
      filter: extra?.openai_passthrough_model_filter === true,
      flatten: oauth && extra?.openai_responses_flatten_namespaces === true,
      accelerate: oauth && extra?.openai_oauth_ws_sse_acceleration === true
    },
    copilot: key && extra?.openai_copilot_sdk === true,
    images: {
      models: readExtraImageModels(extra?.extra_image_models),
      prefixes: readExtraImageModels(extra?.extra_image_model_prefixes),
      backfill: extra?.images_url_to_b64_json === true
    },
    billing: {
      longContext: extra?.openai_long_context_billing_enabled === true,
      longContextTouched: false,
      responseTier: key && extra?.openai_response_tier_billing_enabled === true,
      ignoreDowngrade: key && isCustomOpenAIBaseUrl(baseUrl) && extra?.[ignoreTierKey] === true
    },
    codex: {
      cliOnly: codex && extra?.codex_cli_only === true,
      allowAppServer: codex && extra?.codex_cli_only_allow_app_server === true,
      compression: codex && extra?.codex_request_compression === true,
      video: readVideoBridge(key, extra),
      audio: videoAudioMode(extra?.codex_video_read_audio),
      fingerprint: fingerprint(oauth ? extra?.codex_fingerprint_mode : undefined)
    }
  }
}

export type OpenAISettings = ReturnType<typeof readOpenAISettings>

export function bypassesModelRestriction({ routing, copilot }: OpenAISettings) {
  return (routing.passthrough && !routing.filter) || copilot
}

// 创建时 OAuth 与 API Key 可以来回切换。保留各自的 WS 模式，离开平台才清除。
export function leaveOpenAIPlatform(fields: OpenAISettings) {
  const defaults = readOpenAISettings()
  fields.copilot = false
  fields.routing = { ...defaults.routing, timezone: fields.routing.timezone }
  fields.billing.ignoreDowngrade = false
  fields.protocol.capabilities = defaults.protocol.capabilities
  fields.protocol.azureHeaders = false
  fields.protocol.ws = defaults.protocol.ws
  resetCodexOptions(fields)
}

export function resetCodexOptions(fields: OpenAISettings, apiKey = false) {
  const { fingerprint } = fields.codex
  fields.codex = { ...readOpenAISettings().codex, video: readVideoBridge(apiKey), fingerprint }
}

interface SaveOptions {
  operation: 'create' | 'update'
  type: AccountType
  baseUrl: string
  video: boolean
  shadow?: boolean
}

export function applyOpenAISettings(extra: Extra, fields: OpenAISettings, options: SaveOptions) {
  const { routing, billing, images, codex, protocol } = fields
  const { type, baseUrl, shadow } = options
  const creating = options.operation === 'create'
  const key = type === 'apikey'
  const oauth = type === 'oauth'
  extra.openai_request_timezone = routing.timezone
  applyOpenAIProtocol(extra, protocol, key ? 'apikey' : 'oauth')
  if (creating && !key) {
    delete extra.openai_responses_mode
    delete extra.openai_azure_response_headers
  }
  writeOptIn(extra, 'openai_oauth_ws_sse_acceleration', oauth && routing.accelerate)
  writeOptIn(extra, 'openai_copilot_sdk', key && fields.copilot)
  writeOptIn(extra, 'openai_passthrough', routing.passthrough)
  if (!routing.passthrough) delete extra.openai_oauth_passthrough
  writeOptIn(extra, 'openai_passthrough_model_filter', routing.passthrough && routing.filter)
  writeOptIn(extra, 'openai_responses_flatten_namespaces', oauth && routing.flatten)
  if (shadow) delete extra.openai_long_context_billing_enabled
  else extra.openai_long_context_billing_enabled = billing.longContext
  writeOptIn(extra, 'openai_response_tier_billing_enabled', key && billing.responseTier)
  writeOptIn(extra, ignoreTierKey, key && isCustomOpenAIBaseUrl(baseUrl) && billing.ignoreDowngrade)
  if (key) {
    extra.extra_image_models = parseExtraImageModels(images.models)
    extra.extra_image_model_prefixes = parseExtraImageModels(images.prefixes)
    writeOptIn(extra, 'images_url_to_b64_json', images.backfill)
  } else if (creating) {
    delete extra.images_url_to_b64_json
  }

  if (creating || !key) {
    // 编辑时关闭已启用的选项需要显式写 false，其余缺省项不落键。
    const writeFlag = (name: string, enabled: boolean) => {
      if (!creating && extra[name] === true) extra[name] = enabled
      else writeOptIn(extra, name, enabled)
    }
    writeFlag('codex_cli_only', !key && codex.cliOnly)
    writeFlag('codex_request_compression', !key && codex.compression)
    delete extra.codex_cli_only_allowed_clients
    writeOptIn(extra, 'codex_cli_only_allow_app_server', !key && codex.cliOnly && codex.allowAppServer)
  }
  if (options.video) {
    writeVideoBridge(extra, codex.video, key)
    if (!key && (codex.audio !== 'frames' || (!creating && 'codex_video_read_audio' in extra))) {
      extra.codex_video_read_audio = videoAudioSetting(codex.audio)
    }
  }
  if (creating || oauth) {
    if (codex.fingerprint === 'off') delete extra.codex_fingerprint_mode
    else extra.codex_fingerprint_mode = codex.fingerprint
  }
}

export const fingerprintLabels = {
  off: 'admin.accounts.openai.codexFingerprintOff',
  device: 'admin.accounts.openai.codexFingerprintDevice',
  session: 'admin.accounts.openai.codexFingerprintSession',
  full: 'admin.accounts.openai.codexFingerprintFull'
}
