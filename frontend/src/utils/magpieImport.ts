import type { GroupPlatform } from '@/types'
import type { CcsImportApp } from '@/types/ccswitch'
import { selectCcSwitchModel, type CcSwitchImportContext } from './ccsModelSelection'

// Match the desktop importer's HTTP exception for loopback and private hosts.
// URL.hostname has already normalized IP literals and lowercased any DNS name.
function isLocalHost(hostname: string): boolean {
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname === '[::1]' || /^\[f[cd][0-9a-f]{2}:/.test(hostname)) {
    return true
  }
  const mapped = /^\[::ffff:([0-9a-f]+):([0-9a-f]+)\]$/.exec(hostname)
  if (!mapped && !/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) return false
  const firstWord = mapped ? parseInt(mapped[1], 16) : 0
  const [a, b] = mapped ? [firstWord >> 8, firstWord & 255] : hostname.split('.').map(Number)
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

function normalizeRoot(baseUrl: string): string | undefined {
  const value = baseUrl.trim()
  // Check the raw separators too: URL.search/hash are empty for a lone ? or #.
  if (!/^https?:\/\/[^/]/i.test(value) || /[?#\\\s]/.test(value)) return

  try {
    const url = new URL(value)
    if (!url.hostname || url.username || url.password || (url.protocol === 'http:' && !isLocalHost(url.hostname))) {
      return
    }
    const path = url.pathname.replace(/\/+$/, '').replace(/\/v1(?:beta)?$/, '')
    return `${url.origin}${path}`
  } catch {
    return
  }
}

function instanceId(dashboardOrigin: string, root: string): string {
  // A synchronous fingerprint of public addresses keeps dispatch in the click
  // event. Never derive the provider ID from the credential or display name.
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(JSON.stringify([dashboardOrigin, root]))) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n)
  }
  return hash.toString(16).padStart(16, '0')
}

interface MagpieImportInput {
  baseUrl: string
  apiKey: string
  dashboardOrigin?: string
  keyId: number
  keyName: string
  platform: GroupPlatform
  app: CcsImportApp
  context: CcSwitchImportContext
}

/** The bridge supports entering the key in the native dialog. Keep it out of browser history.
 * Roles, reasoning, context and service tier are not Magpie import parameters.
 */
export function buildMagpieImportUrl(input: MagpieImportInput): string {
  const { platform, context } = input
  if (platform === 'typesafe') throw new Error('No conversation provider for this group')
  if (!Number.isSafeInteger(input.keyId) || input.keyId <= 0) throw new Error('Missing key identity')
  const key = input.apiKey.trim()
  if (!key || new TextEncoder().encode(key).length > 4096 || [...key].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
    throw new Error('Invalid API key')
  }
  const normalizedRoot = normalizeRoot(input.baseUrl)
  if (!normalizedRoot?.startsWith('https://')) throw new Error('Import requires an HTTPS API base URL')
  const base = new URL(normalizedRoot)
  const { model, options, family } = selectCcSwitchModel(platform, input.app, context)
  if (!model || !options.length) throw new Error('No authorized compatible models')
  const models = [model, ...options.filter(id => id !== model)]
  if (models.length > 200 || models.some(id => [...id].some(char => char === ',' || char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127))) {
    throw new Error('Model list cannot be represented by Magpie')
  }
  let root = normalizedRoot
  const instanceRoot = root
  if (platform === 'antigravity' && !root.endsWith('/antigravity')) root += '/antigravity'
  let protocol: 'chat' | 'responses' | 'anthropic' | 'gemini'
  if (platform === 'anthropic' || platform === 'antigravity' && family === 'anthropic') protocol = 'anthropic'
  else if (family === 'gemini') protocol = platform === 'openai' ? 'chat' : 'gemini'
  else if (family === 'anthropic' && platform === 'composite') protocol = 'anthropic'
  else protocol = family === 'openai' ? 'responses' : 'chat'
  const endpoint = protocol === 'anthropic' ? root : `${root}/${protocol === 'gemini' ? 'v1beta' : 'v1'}`
  // The receiver permits 80 UTF-8 bytes. A stable per-key ID avoids replacing
  // another key; reimporting this key is confirmed by Magpie's own dialog.
  let name = ''
  for (const character of `Ritel.SI API · ${input.keyName.trim()}`) {
    if (new TextEncoder().encode(name + character).length > 80) break
    name += character
  }
  const query = new URLSearchParams({
    name, id: `sub2api-${instanceId(input.dashboardOrigin || base.origin, instanceRoot)}-${input.keyId}`,
    [protocol]: endpoint, models: models.join(','), website: base.origin,
    balance: `${root.replace(/\/antigravity$/, '')}/v1/usage`, balance_path: 'remaining'
  })
  // A user-supplied label or endpoint may itself contain a pasted credential.
  if (Array.from(query.values()).some(value => value.includes(key))) throw new Error('Invalid provider metadata')
  return `https://usemagpie.ai/import#${query.toString()}`
}
