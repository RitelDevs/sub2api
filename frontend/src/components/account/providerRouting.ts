import {
  applyOpenCodeGoProtocolRules, cloneOpenCodeGoProtocolRules, defaultCNAdaptiveBaseUrls, defaultCNBaseUrl,
  defaultProviderProtocolRules, providerNativeProtocols, providerRoutesByModel,
  type CnApiProtocol, type CnNativeApiProtocol, type OpenCodeGoProtocolRule
} from './credentialsBuilder'

const labelKeys = { chat_completions: 'chatCompletions', anthropic: 'anthropic', responses: 'responses' }
export function nativeEndpoints(platform: string, mode: string) {
  return providerNativeProtocols(platform, mode).map(value => ({ value, labelKey: labelKeys[value] }))
}

export interface ProviderRoute {
  platform: string
  mode: string
  protocol: CnApiProtocol
  baseUrl: string
  endpoints: Record<CnNativeApiProtocol, string>
  rules: OpenCodeGoProtocolRule[]
}

// Replace only values inherited from the previous mode. OpenCode's single-endpoint
// plans use distinct URLs and always switch, including in the edit dialog.
export function switchProviderMode(route: ProviderRoute, previous: string, editing: boolean) {
  const { platform, mode, protocol, rules } = route
  const endpoints = { ...route.endpoints }
  let baseUrl = route.baseUrl
  if (protocol === 'adaptive') {
    const before = defaultCNAdaptiveBaseUrls(platform, previous)
    const after = defaultCNAdaptiveBaseUrls(platform, mode)
    for (const key of providerNativeProtocols(platform, mode)) {
      if (!endpoints[key] || endpoints[key] === before[key]) endpoints[key] = after[key]
    }
    baseUrl = endpoints.chat_completions
  } else if (!editing || platform === 'opencode_go' || !baseUrl.trim() || baseUrl.trim() === defaultCNBaseUrl(platform, previous, protocol)) {
    baseUrl = defaultCNBaseUrl(platform, mode, protocol)
  }
  const useDefaults = (platform === 'opencode_go' || providerRoutesByModel(platform)) &&
    JSON.stringify(rules) === JSON.stringify(defaultProviderProtocolRules(platform, previous))
  return { baseUrl, endpoints, rules: useDefaults ? cloneOpenCodeGoProtocolRules(defaultProviderProtocolRules(platform, mode)) : rules }
}

export function applyProviderRouting(credentials: Record<string, unknown>, route: ProviderRoute, action: 'create' | 'edit') {
  const { platform, mode, protocol, endpoints, rules } = route
  credentials.account_mode = mode
  credentials.api_protocol = protocol
  if (protocol === 'adaptive') {
    const defaults = defaultCNAdaptiveBaseUrls(platform, mode)
    const urls: Record<string, string> = {}
    for (const key of providerNativeProtocols(platform, mode)) urls[key] = (endpoints[key] || defaults[key]).trim()
    credentials.api_base_urls = urls
    credentials.base_url = urls.chat_completions
  } else {
    delete credentials.api_base_urls
    if (action === 'create') {
      const base = route.baseUrl.trim() || defaultCNBaseUrl(platform, mode, protocol).trim()
      if (base) credentials.base_url = base
    }
  }
  if (providerRoutesByModel(platform)) applyOpenCodeGoProtocolRules(credentials, rules, action)
}
