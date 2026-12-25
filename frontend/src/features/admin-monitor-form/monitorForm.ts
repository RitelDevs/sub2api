import type { APIMode, ChannelMonitor, CheckMode, CreateParams, Provider, UpdateParams } from '@/api/admin/channelMonitor'
import type { ChannelMonitorTemplate } from '@/api/admin/channelMonitorTemplate'
import {
  API_MODE_CHAT_COMPLETIONS, API_MODE_RESPONSES, CHECK_MODE_PROBE, CHECK_MODE_QUOTA,
  DEFAULT_DEEPSEEK_ENDPOINT, DEFAULT_GROK_ENDPOINT, DEFAULT_GROK_MODEL, DEFAULT_INTERVAL_SECONDS,
  DEFAULT_KIMI_ENDPOINT, DEFAULT_MINIMAX_ENDPOINT, DEFAULT_OLLAMA_CLOUD_ENDPOINT,
  DEFAULT_OPENCODE_GO_ENDPOINT, DEFAULT_ZHIPU_ENDPOINT, PROVIDER_ANTHROPIC, PROVIDER_GROK,
  PROVIDER_OPENAI, QUOTA_ONLY_PROVIDERS,
} from '@/constants/channelMonitor'

export type MonitorDraft = Required<CreateParams>
export const minInterval = 15
export const maxInterval = 3600
const quotaModel = 'quota'

const defaultEndpoints: Partial<Record<Provider, string>> = {
  grok: DEFAULT_GROK_ENDPOINT,
  kimi: DEFAULT_KIMI_ENDPOINT,
  zhipu: DEFAULT_ZHIPU_ENDPOINT,
  deepseek: DEFAULT_DEEPSEEK_ENDPOINT,
  minimax: DEFAULT_MINIMAX_ENDPOINT,
  opencode_go: DEFAULT_OPENCODE_GO_ENDPOINT,
  ollama_cloud: DEFAULT_OLLAMA_CLOUD_ENDPOINT,
}
const streamingProviders: readonly Provider[] = [
  PROVIDER_OPENAI, PROVIDER_GROK, 'kimi', 'zhipu', 'deepseek', 'minimax', 'ollama_cloud',
]

export function monitorFields(draft: MonitorDraft) {
  const probe = draft.check_mode !== CHECK_MODE_QUOTA
  return {
    probe,
    quota: draft.check_mode !== CHECK_MODE_PROBE,
    protocol: probe && draft.provider === PROVIDER_OPENAI,
    streaming: probe && streamingProviders.includes(draft.provider),
    maxJitter: Math.max(0, draft.interval_seconds - minInterval),
  }
}

export function normalizeApiMode(mode?: APIMode): APIMode {
  return mode === API_MODE_RESPONSES ? mode : API_MODE_CHAT_COMPLETIONS
}

function requestSnapshot(source?: ChannelMonitor | ChannelMonitorTemplate | null) {
  return {
    extra_headers: { ...source?.extra_headers },
    body_override_mode: source?.body_override_mode || 'off',
    body_override: source?.body_override ? { ...source.body_override } : null,
  }
}

export function monitorDraft(monitor: ChannelMonitor | null, configuredInterval?: number): MonitorDraft {
  const defaultInterval = configuredInterval && configuredInterval > 0 ? configuredInterval : DEFAULT_INTERVAL_SECONDS
  const checkMode = monitor?.check_mode || CHECK_MODE_PROBE
  const model = monitor?.primary_model ?? ''
  return {
    name: monitor?.name ?? '',
    provider: monitor?.provider ?? PROVIDER_ANTHROPIC,
    api_mode: normalizeApiMode(monitor?.api_mode),
    stream: monitor?.stream === true,
    check_mode: checkMode,
    account_id: monitor?.account_id ?? null,
    endpoint: monitor?.endpoint ?? '',
    api_key: '',
    // The API stores a placeholder for quota-only monitors. Never offer it as a probe target.
    primary_model: checkMode === CHECK_MODE_QUOTA && model.trim() === quotaModel ? '' : model,
    extra_models: [...(monitor?.extra_models ?? [])],
    group_name: monitor?.group_name ?? '',
    interval_seconds: monitor?.interval_seconds || defaultInterval,
    jitter_seconds: monitor?.jitter_seconds || 0,
    enabled: monitor?.enabled ?? true,
    template_id: monitor?.template_id ?? null,
    ...requestSnapshot(monitor),
  }
}

export function canCheck(provider: Provider, mode: CheckMode) {
  return mode === CHECK_MODE_QUOTA || !QUOTA_ONLY_PROVIDERS.includes(provider)
}

export function changeCheckMode(draft: MonitorDraft, mode: CheckMode) {
  if (!canCheck(draft.provider, mode)) return
  draft.check_mode = mode
  if (mode === CHECK_MODE_PROBE) draft.account_id = null
}

function resetRequest(draft: MonitorDraft, mode: APIMode) {
  Object.assign(draft, { api_mode: mode, template_id: null, ...requestSnapshot() })
}

export function changeApiMode(draft: MonitorDraft, mode: APIMode) {
  if (mode !== draft.api_mode) resetRequest(draft, mode)
}

export function changeProvider(draft: MonitorDraft, provider: Provider) {
  const previous = draft.provider
  if (provider === previous) return
  draft.provider = provider
  draft.account_id = null
  draft.api_key = ''
  resetRequest(draft, API_MODE_CHAT_COMPLETIONS)

  if (!canCheck(provider, draft.check_mode)) changeCheckMode(draft, CHECK_MODE_QUOTA)
  else if (QUOTA_ONLY_PROVIDERS.includes(previous)) changeCheckMode(draft, CHECK_MODE_PROBE)

  // Grok fills only blank inputs. Leaving a provider removes its own defaults, never custom values.
  if (provider === PROVIDER_GROK) {
    if (!draft.primary_model.trim()) draft.primary_model = DEFAULT_GROK_MODEL
  } else {
    if (draft.endpoint === defaultEndpoints[previous]) draft.endpoint = ''
    if (previous === PROVIDER_GROK && draft.primary_model === DEFAULT_GROK_MODEL) draft.primary_model = ''
  }
  if (!draft.endpoint.trim()) draft.endpoint = defaultEndpoints[provider] ?? ''
}

export function matchesTemplate(draft: MonitorDraft, template: ChannelMonitorTemplate) {
  return draft.provider === template.provider &&
    (draft.provider !== PROVIDER_OPENAI || draft.api_mode === normalizeApiMode(template.api_mode))
}

export function applyTemplate(draft: MonitorDraft, template: ChannelMonitorTemplate | null) {
  // Unlinking keeps the copied headers and body editable.
  if (!template) draft.template_id = null
  else if (matchesTemplate(draft, template)) {
    Object.assign(draft, { template_id: template.id, ...requestSnapshot(template) })
  }
}

type MonitorSave =
  | { kind: 'invalid'; field: 'name' | 'account_id' | 'primary_model'; message: string }
  | { kind: 'create'; payload: CreateParams }
  | { kind: 'update'; id: number; payload: UpdateParams }

export function prepareMonitorSave(draft: MonitorDraft, id?: number): MonitorSave {
  const { probe, quota, streaming } = monitorFields(draft)
  const name = draft.name.trim()
  const model = probe ? draft.primary_model.trim() : quotaModel
  if (!name) return { kind: 'invalid', field: 'name', message: 'admin.channelMonitor.nameRequired' }
  if (quota && draft.account_id == null) {
    return { kind: 'invalid', field: 'account_id', message: 'admin.channelMonitor.linkedAccountRequired' }
  }
  if (!model) return { kind: 'invalid', field: 'primary_model', message: 'admin.channelMonitor.primaryModelRequired' }

  const payload: CreateParams = {
    ...draft,
    name,
    api_mode: draft.provider === PROVIDER_OPENAI ? draft.api_mode : API_MODE_CHAT_COMPLETIONS,
    stream: streaming && draft.stream,
    account_id: quota ? draft.account_id : null,
    endpoint: probe ? draft.endpoint.trim() : '',
    api_key: probe ? draft.api_key.trim() : '',
    primary_model: model,
    extra_models: probe ? draft.extra_models : [],
    group_name: draft.group_name.trim(),
    jitter_seconds: draft.jitter_seconds || 0,
    template_id: probe ? draft.template_id : null,
  }
  if (id == null) return { kind: 'create', payload }

  // On update only, null means unchanged. Use the API's explicit unlink markers.
  const update: UpdateParams = payload
  if (!update.api_key) delete update.api_key
  if (!quota) update.account_id = 0
  if (probe && update.template_id == null) {
    delete update.template_id
    update.clear_template = true
  }
  return { kind: 'update', id, payload: update }
}
