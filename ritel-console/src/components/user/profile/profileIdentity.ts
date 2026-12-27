import type { User, UserAuthProvider } from '@/types'

export interface ProfileIdentityProps {
  user: User | null
  linuxdoEnabled?: boolean
  dingtalkEnabled?: boolean
  oidcEnabled?: boolean
  oidcProviderName?: string
  wechatEnabled?: boolean
  wechatOpenEnabled?: boolean
  wechatMpEnabled?: boolean
}

// Missing channel flags still use the legacy WeChat setting. Explicit false does not.
export const identityDefaults = {
  oidcProviderName: 'OIDC', wechatOpenEnabled: undefined, wechatMpEnabled: undefined
}

// A direct flag (including false) takes precedence over legacy nested records.
export function identityBinding(user: User | null, provider: UserAuthProvider) {
  const flag = user?.[`${provider}_bound` as keyof User]
  const value = user?.auth_bindings?.[provider] ?? user?.identity_bindings?.[provider]
  const details = typeof value === 'object' ? value : null
  const bound = typeof flag === 'boolean' ? flag : typeof value === 'boolean' ? value
    : details?.bound ?? Boolean(details?.provider_subject || details?.issuer || details?.provider_key)
  return { bound, details }
}

export function profileEmail(user: User | null) {
  const email = user?.email?.trim() || ''
  return email.endsWith('.invalid') && !identityBinding(user, 'email').bound ? '' : email
}
