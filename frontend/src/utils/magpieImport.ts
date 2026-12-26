import type { GroupPlatform } from '@/types'
import type { CcsImportApp } from '@/types/ccswitch'
import { ccSwitchModelFamily, ccSwitchModelOptions, selectCcSwitchModel, type CcSwitchImportContext } from './ccsModelSelection'

// Magpie requires HTTPS for the balance URL even for a local provider.
function normalizeRoot(baseUrl: string, key: string): string | undefined {
  const value = baseUrl.trim()
  // Check the raw separators too: URL.search/hash are empty for a lone ? or #.
  if (!/^https:\/\/[^/]/i.test(value) || /[?#\\\s\p{Cc}]/u.test(value)) return

  try {
    // Go rejects malformed escapes that the browser URL parser preserves.
    if (value.includes(key) || decodeURIComponent(value).includes(key)) return
    const url = new URL(value)
    if (!url.hostname || url.username || url.password) return
    const path = url.pathname.replace(/\/+$/, '').replace(/\/v1(?:beta)?$/, '')
    return `${url.origin}${path}`
  } catch {
    return
  }
}

// Protocols belong to the provider. Replacing it after changing the selected
// model must keep the endpoints needed by the rest of its catalog.
function providerEndpoints(platform: GroupPlatform, root: string, models: string[]) {
  const endpoints: Record<string, string> = {}
  for (const id of models) {
    const family = ccSwitchModelFamily(id)
    if (platform === 'anthropic' || (platform === 'antigravity' && family !== 'gemini') ||
      (platform === 'composite' && family === 'anthropic')) endpoints.anthropic = root
    else if (family === 'gemini' && platform !== 'openai') endpoints.gemini = `${root}/v1beta`
    else if (family === 'openai') endpoints.responses = `${root}/v1`
    else endpoints.chat = `${root}/v1`
  }
  return endpoints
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
  // Check the full label before truncation could expose a prefix of the key.
  if (input.keyName.includes(key)) throw new Error('Invalid provider metadata')
  const normalizedRoot = normalizeRoot(input.baseUrl, key)
  if (!normalizedRoot) throw new Error('Import requires an HTTPS API base URL')
  const base = new URL(normalizedRoot)
  const { model } = selectCcSwitchModel(platform, input.app, context)
  if (!model) throw new Error('No authorized compatible models')
  const models = [model, ...ccSwitchModelOptions(platform, context).filter(id => id !== model)]
  if (models.length > 200 || models.some(id => /[,\s\p{Cc}]/u.test(id))) {
    throw new Error('Model list cannot be represented by Magpie')
  }
  const usageRoot = platform === 'antigravity' ? normalizedRoot.replace(/\/antigravity$/, '') : normalizedRoot
  const root = platform === 'antigravity' ? `${usageRoot}/antigravity` : normalizedRoot
  // The receiver permits 80 UTF-8 bytes. A stable per-key ID avoids replacing
  // another key; reimporting this key is confirmed by Magpie's own dialog.
  let name = ''
  for (const character of `Ritel.SI API · ${input.keyName.replace(/\p{Cc}/gu, ' ').trim()}`) {
    if (new TextEncoder().encode(name + character).length > 80) break
    name += character
  }
  const query = new URLSearchParams({
    name, id: `sub2api-${instanceId(input.dashboardOrigin || base.origin, normalizedRoot)}-${input.keyId}`,
    ...providerEndpoints(platform, root, models), models: models.join(','), website: base.origin,
    balance: `${usageRoot}/v1/usage`
  })
  // The receiver recognizes exactly /v1/usage and can read limits without
  // a top-level remaining field. A prefixed deployment needs an explicit path.
  if (usageRoot !== base.origin) query.set('balance_path', 'remaining')
  // A user-supplied label or endpoint may itself contain a pasted credential.
  if (Array.from(query.values()).some(value => value.includes(key))) throw new Error('Invalid provider metadata')
  return `https://usemagpie.ai/import#${query.toString()}`
}
