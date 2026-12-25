import type { ApiKey, GroupPlatform } from '@/types'
import { connectionStatus } from '@/features/user-keys/keyAccess'

// These public IDs are also accepted by the key editor's return route.
export const APPLICATIONS = {
  codex: 'Codex', claude: 'Claude Code', 'claude-desktop': 'Claude Desktop',
  opencode: 'OpenCode', openclaw: 'OpenClaw', gemini: 'Gemini CLI', agy: 'Antigravity',
  grok: 'Grok Build', hermes: 'Hermes', pi: 'Pi', mcode: 'MiniMax Code',
  kimi: 'Kimi Code', dsh: 'DeepSeek Harness', omp: 'Oh My Pi',
}
export type Application = keyof typeof APPLICATIONS
export type ConnectClient = Application | 'ccswitch'
export const APPLICATION_IDS = Object.keys(APPLICATIONS) as Application[]
export const CONNECT_CLIENTS: ConnectClient[] = [...APPLICATION_IDS, 'ccswitch']
export const MAIN_CLIENTS: ConnectClient[] = ['codex', 'claude', 'gemini', 'ccswitch']
export const clientName = (id: ConnectClient) => id === 'ccswitch' ? 'CC Switch' : APPLICATIONS[id]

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
export function readGroupHint(raw: unknown): number | undefined {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) return
  const id = Number(raw)
  return Number.isSafeInteger(id) ? id : undefined
}

export function readModelHint(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.+:/@-]{0,255}$/.test(raw)) return
  return raw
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

export function supportsConnectClient(key: Pick<ApiKey, 'group'>, client: ConnectClient): boolean {
  const platform = key.group?.platform
  if (!platform || platform === 'typesafe') return false
  if (key.group?.claude_code_only && client !== 'claude' && client !== 'ccswitch') return false
  if (client === 'ccswitch') return ['anthropic', 'openai', 'gemini', 'antigravity', 'grok'].includes(platform)
  if (client === 'agy') return ['gemini', 'antigravity', 'composite'].includes(platform)
  if (client === 'claude' || client === 'gemini') return manualClients(platform, key.group?.allow_messages_dispatch).includes(client)
  return true
}

export const nativePlatform: Partial<Record<ConnectClient, GroupPlatform>> = {
  codex: 'openai', claude: 'anthropic', 'claude-desktop': 'anthropic', gemini: 'gemini',
  agy: 'antigravity', grok: 'grok', dsh: 'deepseek', mcode: 'minimax', kimi: 'kimi',
}

export function suggestedKey(keys: ApiKey[], client: ConnectClient) {
  const compatible = keys.filter(key => isConnectKeyUsable(key) && supportsConnectClient(key, client))
  return compatible.find(key => key.group?.platform === nativePlatform[client]) ?? compatible[0]
}
