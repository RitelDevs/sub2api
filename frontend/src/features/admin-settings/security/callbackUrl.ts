export type CallbackProvider = 'linuxdo' | 'github' | 'google' | 'wechat' | 'oidc' | 'qq'

export function callbackUrl(apiBase: string, provider: CallbackProvider) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const base = (apiBase || origin).replace(/\/+$/, '')
  const root = base.endsWith('/api/v1') ? base : `${base}/api/v1`
  return `${root}/auth/oauth/${provider}/callback`
}
