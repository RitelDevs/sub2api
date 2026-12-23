type Credentials = Record<string, unknown>

export function readBedrockCredentials(saved?: Credentials) {
  const mode: 'sigv4' | 'apikey' = saved?.auth_mode === 'apikey' ? 'apikey' : 'sigv4'
  return {
    mode,
    region: saved ? String(saved.aws_region || '') : 'us-east-1',
    forceGlobal: saved?.aws_force_global === 'true',
    accessKeyId: mode === 'sigv4' ? String(saved?.aws_access_key_id || '') : '',
    // 永不回填密钥或临时令牌。编辑时留空代表保留已有凭据。
    secret: '',
    session: '',
    apiKey: ''
  }
}

export type BedrockDraft = ReturnType<typeof readBedrockCredentials>

export function bedrockCreationError(draft: BedrockDraft) {
  if (draft.mode === 'apikey') return draft.apiKey.trim() ? null : 'admin.accounts.bedrockApiKeyRequired'
  if (!draft.accessKeyId.trim()) return 'admin.accounts.bedrockAccessKeyIdRequired'
  if (!draft.secret.trim()) return 'admin.accounts.bedrockSecretAccessKeyRequired'
  return null
}

export function applyBedrockCredentials(credentials: Credentials, draft: BedrockDraft, mode: 'create' | 'edit') {
  if (mode === 'create') credentials.auth_mode = draft.mode
  credentials.aws_region = draft.region.trim() || (mode === 'create' ? 'us-east-1' : '')
  if (draft.forceGlobal) credentials.aws_force_global = 'true'
  else delete credentials.aws_force_global

  if (draft.mode === 'apikey') {
    if (draft.apiKey.trim()) credentials.api_key = draft.apiKey.trim()
    return
  }
  credentials.aws_access_key_id = draft.accessKeyId.trim()
  if (draft.secret.trim()) credentials.aws_secret_access_key = draft.secret.trim()
  if (draft.session.trim()) credentials.aws_session_token = draft.session.trim()
}
