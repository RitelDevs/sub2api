import { containsApiKey } from '@/utils/maskApiKey'
import type { ApiKey, GroupPlatform, PublicSettings } from '@/types'
import { connectionStatus } from '@/features/user-keys/keyAccess'
import { getCcSwitchApplicationProfiles } from '@/utils/ccswitchImport'
import { setupTools, type SetupTool } from './setupTools'

// These public IDs are also accepted by the key editor's return route.
export const APPLICATIONS = {
  codex: 'Codex', claude: 'Claude Code', 'claude-desktop': 'Claude Desktop',
  opencode: 'OpenCode', openclaw: 'OpenClaw', gemini: 'Gemini CLI', agy: 'Antigravity',
  grok: 'Grok Build', hermes: 'Hermes', pi: 'Pi', mcode: 'MiniMax Code',
  kimi: 'Kimi Code', dsh: 'DeepSeek Harness', omp: 'Oh My Pi',
}
export type Application = keyof typeof APPLICATIONS
export type ConnectClient = Application | SetupTool
export type SetupMode = SetupTool | 'manual'
export const APPLICATION_IDS = Object.keys(APPLICATIONS) as Application[]
export const MAIN_CLIENTS = Object.keys(setupTools) as SetupTool[]
export const CONNECT_CLIENTS: ConnectClient[] = [...MAIN_CLIENTS, ...APPLICATION_IDS]
export const isSetupTool = (id: ConnectClient): id is SetupTool => id in setupTools
export const clientName = (id: ConnectClient) => isSetupTool(id) ? setupTools[id].name : APPLICATIONS[id]

// Missing profiles use built-in defaults. An explicitly empty list disables import.
export function offersCcSwitch(settings?: PublicSettings | null) {
  return !!settings && !settings.hide_ccs_import_button && settings.ccs_import_config?.profiles?.length !== 0
}

// Only name an application when this group has a direct setup flow for it.
export function quickClient(platform?: string) {
  switch (platform) {
    case 'openai': return 'codex'
    case 'anthropic': return 'claude'
    case 'gemini': return 'gemini'
    case 'grok': return 'grok'
  }
}

// Navigation hints never grant access. Resolve them against account data before use.
export function readSetupId(raw: unknown): number | undefined {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) return
  const id = Number(raw)
  return Number.isSafeInteger(id) ? id : undefined
}

export function readModelHint(raw: unknown, secret?: string): string | undefined {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.+:/@-]{0,255}$/.test(raw)) return
  if (!raw.includes('://') && !containsApiKey(raw, secret)) return raw
}

export function isConnectKeyUsable(key: ApiKey, now = Date.now()): boolean {
  return !connectionStatus(key, now) && key.group?.status === 'active'
}

// Native file/command support is narrower than the set of import targets.
export function manualClients(platform: GroupPlatform | null, allowMessagesDispatch?: boolean): string[] {
  switch (platform) {
    case null: return []
    case 'openai': return allowMessagesDispatch ? ['codex', 'claude', 'opencode'] : ['codex', 'opencode']
    case 'gemini': return ['gemini', 'codex', 'opencode']
    case 'antigravity': return ['claude', 'gemini', 'codex', 'opencode']
    case 'grok': return ['grok', 'claude', 'codex', 'opencode']
    case 'typesafe': return ['systemone']
    default: return ['claude', 'codex', 'opencode']
  }
}

export function firstManualClient(group: ApiKey['group']): Application | undefined {
  return manualClients(group?.platform ?? null, group?.allow_messages_dispatch)
    .find((id): id is Application => id in APPLICATIONS && (!group?.claude_code_only || id === 'claude'))
}

export function supportsConnectClient(key: Pick<ApiKey, 'group'>, client: ConnectClient, tool?: SetupMode, settings?: PublicSettings | null): boolean {
  const platform = key.group?.platform
  if (!platform || platform === 'typesafe') return false
  if (client === 'ccswitch') {
    // Direct import must not resolve to a non-Claude profile for a Claude-only group.
    if (key.group?.claude_code_only) return platform === 'anthropic' || platform === 'antigravity'
    return ['anthropic', 'openai', 'gemini', 'antigravity', 'grok'].includes(platform)
  }
  if (key.group?.claude_code_only && client !== 'claude') return false
  if (client === 'magpie') return !!firstManualClient(key.group)
  // A linked import can use a different protocol from the native commands.
  // The panel still verifies the model against the selected key's live catalog.
  if (tool === 'manual') return client === 'dsh' || manualClients(platform, key.group?.allow_messages_dispatch).includes(client)
  if (tool === 'magpie' && key.group?.claude_code_only) return false
  if ((tool === 'magpie' || (tool === 'ccswitch' && offersCcSwitch(settings))) && !key.group?.claude_code_only) {
    const app = client === 'grok' ? 'grokbuild' : client
    return getCcSwitchApplicationProfiles(platform, tool === 'ccswitch' ? settings?.ccs_import_config : undefined)
      .some(profile => profile.app === app && !profile.unavailableReason)
  }
  if (client === 'agy') return ['gemini', 'antigravity', 'composite'].includes(platform)
  if (client === 'claude' || client === 'gemini') return manualClients(platform, key.group?.allow_messages_dispatch).includes(client)
  return true
}

export const nativePlatform: Partial<Record<ConnectClient, GroupPlatform>> = {
  codex: 'openai', claude: 'anthropic', 'claude-desktop': 'anthropic', gemini: 'gemini',
  agy: 'antigravity', grok: 'grok', dsh: 'deepseek', mcode: 'minimax', kimi: 'kimi',
}

export function suggestedKey(eligibleKeys: ApiKey[], client: ConnectClient) {
  return eligibleKeys.find(key => key.group?.platform === nativePlatform[client]) ?? eligibleKeys[0]
}
