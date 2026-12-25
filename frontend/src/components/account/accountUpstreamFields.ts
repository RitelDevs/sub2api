import {
  applyHeaderOverride, buildHeaderOverridesObject, HEADER_OVERRIDE_ENABLED_CREDENTIAL_KEY,
  HEADER_OVERRIDES_CREDENTIAL_KEY, isCustomGrokBaseUrl, splitHeaderOverridesObject, validateHeaderOverrideRows
} from './credentialsBuilder'

type Credentials = Record<string, unknown>
export type HeaderDraft = ReturnType<typeof readHeaders>
export type GrokEndpoint = ReturnType<typeof readGrokEndpoint>

export function readHeaders(credentials?: Credentials) {
  return {
    enabled: credentials?.[HEADER_OVERRIDE_ENABLED_CREDENTIAL_KEY] === true,
    rows: splitHeaderOverridesObject(credentials?.[HEADER_OVERRIDES_CREDENTIAL_KEY])
  }
}

export function headerError(headers: HeaderDraft, allowVariables: boolean, bulk = false) {
  if (!headers.enabled) return null
  // 批量写入会替换整张表。必须显式关闭开关才能清空已有配置。
  if (bulk && !headers.rows.some(row => row.name.trim())) return 'admin.accounts.headerOverride.bulkEmptyRows'
  const error = validateHeaderOverrideRows(headers.rows, { allowVariables })
  return error ? `admin.accounts.headerOverride.${error}` : null
}

export function writeHeaders(credentials: Credentials, headers: HeaderDraft, mode: 'create' | 'edit' | 'bulk') {
  if (mode === 'bulk') {
    credentials[HEADER_OVERRIDE_ENABLED_CREDENTIAL_KEY] = headers.enabled
    credentials[HEADER_OVERRIDES_CREDENTIAL_KEY] = headers.enabled ? buildHeaderOverridesObject(headers.rows) : {}
  } else {
    applyHeaderOverride(credentials, headers.enabled, headers.rows, mode)
  }
}

export function readGrokEndpoint(raw?: unknown) {
  const enabled = typeof raw === 'string' && isCustomGrokBaseUrl(raw)
  return { enabled, url: enabled ? raw.trim() : '' }
}

// 仅改写转发地址。创建必须在兑换一次性授权码前完成校验，OAuth 上游不允许身份变量。
export function grokUpstreamError(endpoint: GrokEndpoint, headers: HeaderDraft) {
  if (endpoint.enabled) {
    const url = endpoint.url.trim()
    if (!url) return 'admin.accounts.grokCustomBaseUrl.required'
    if (!/^https?:\/\//i.test(url)) return 'admin.accounts.grokCustomBaseUrl.invalid'
  }
  return headerError(headers, false)
}

export function applyGrokUpstream(credentials: Credentials, endpoint: GrokEndpoint, headers: HeaderDraft, mode: 'create' | 'edit') {
  if (endpoint.enabled) credentials.base_url = endpoint.url.trim()
  else if (mode === 'edit') delete credentials.base_url
  writeHeaders(credentials, headers, mode)
}
