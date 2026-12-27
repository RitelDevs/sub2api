import type { Proxy } from '@/types'

export function isSharedProxy(proxy: Proxy): boolean {
  return proxy.protocol !== 'ipv6'
}

export function isProxyAvailable(proxy: Proxy): boolean {
  return proxy.status === 'active' && (!proxy.expires_at || Date.parse(proxy.expires_at) > Date.now())
}

export function eligibleOAuthProxy(proxy: Proxy): boolean {
  return isSharedProxy(proxy) && isProxyAvailable(proxy) && proxy.initial_static_eligible === true &&
    !proxy.mihomo_node_id && (!proxy.fallback_mode || proxy.fallback_mode === 'none') &&
    !proxy.backup_proxy_id
}

export function changeOAuthPool(current: readonly number[], candidates: readonly Proxy[], action: 'add' | 'remove'): number[] {
  const ids = new Set(current)
  for (const proxy of candidates) {
    if (action === 'remove') ids.delete(proxy.id)
    else if (eligibleOAuthProxy(proxy)) ids.add(proxy.id)
  }
  return [...ids].sort((a, b) => a - b)
}
