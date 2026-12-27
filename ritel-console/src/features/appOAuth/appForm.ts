export function blank() {
  return {
    client_id: '', name: '', icon: '', description: '', launch_url: '', default_model: '',
    group_id: 0, quota: 0, display_mode: 'window', consent_mode: 'confirm', status: 'disabled',
    allowed_scopes: ['profile'], required_scopes: ['profile'], auto_create_key: false,
    allowed_models: [] as string[], redirect_uris: [] as string[], allowed_parent_origins: [] as string[]
  }
}
export type OAuthApp = ReturnType<typeof blank>
export const appLists = ['redirect_uris', 'allowed_parent_origins', 'allowed_models'] as const

export function appAccess(scopes: string[]) {
  const channel = scopes.includes('channel:read')
  const invoke = scopes.includes('inference:invoke') || channel
  const models = invoke || scopes.includes('models:read')
  const group = models || scopes.includes('balance:read') || scopes.includes('usage:read')
  return { channel, invoke, models, group }
}

// Keep the editor draft intact when switching permissions or cancelling verification.
export function appPayload(form: OAuthApp, savedQuota: number) {
  const access = appAccess(form.allowed_scopes)
  const data = { ...form }
  if (!access.group) data.group_id = 0
  if (!access.models) data.default_model = ''
  if (!access.models || access.channel) data.allowed_models = []
  if (!access.invoke) {
    data.auto_create_key = false
    data.quota = savedQuota
  }
  data.required_scopes = data.required_scopes.filter(s => data.allowed_scopes.includes(s))
  for (const key of appLists) data[key] = data[key].map(value => value.trim()).filter(Boolean)
  return data
}
