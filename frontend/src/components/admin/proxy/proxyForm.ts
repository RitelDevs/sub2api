import type { CreateProxyRequest, Proxy, UpdateProxyRequest } from '@/types'
import { formatLocalDate, parseDateBoundary } from '@/utils/dateRange'
import { validPort, type ProxyBatchEntry } from './proxyUrl'

export const editableStatuses = ['active', 'inactive'] as const
export const expiryPresets = [7, 30, 90, 180] as const

export type ProxySubmission =
  | { kind: 'create'; data: CreateProxyRequest }
  | { kind: 'update'; id: number; data: UpdateProxyRequest }
  | { kind: 'batch'; data: ProxyBatchEntry[] }

export function createProxyDraft(proxy?: Proxy) {
  return {
    name: proxy?.name ?? '',
    protocol: proxy?.protocol ?? 'http',
    host: proxy?.host ?? '',
    port: proxy?.port ?? 8080,
    username: proxy?.username ?? '',
    password: proxy?.password ?? '',
    passwordDirty: false,
    status: proxy?.status === 'expired' ? 'inactive' as const : proxy?.status ?? 'active',
    expires_at: proxy?.expires_at ? formatLocalDate(new Date(proxy.expires_at)) : '',
    fallback_mode: proxy?.fallback_mode ?? 'none',
    backup_proxy_id: proxy?.backup_proxy_id ?? null,
    expiry_warn_days: proxy?.expiry_warn_days ?? 7,
  }
}

type Draft = ReturnType<typeof createProxyDraft>

export function validateProxyDraft(form: Draft, proxy?: Proxy) {
  if (!form.name.trim()) return { field: 'name', message: 'admin.proxies.nameRequired' }
  if (proxy?.protocol === 'ipv6') return
  if (!form.host.trim()) return { field: 'host', message: 'admin.proxies.hostRequired' }
  if (!validPort(form.port)) return { field: 'port', message: 'admin.proxies.portInvalid' }
  if (form.fallback_mode === 'proxy' && !form.backup_proxy_id) {
    return { field: 'backup', message: 'common.selectOption' }
  }
}

export function proxySubmission(form: Draft, proxy?: Proxy): ProxySubmission {
  if (proxy?.protocol === 'ipv6') {
    return { kind: 'update', id: proxy.id, data: { name: form.name.trim(), status: form.status } }
  }
  const settings = {
    name: form.name.trim(),
    expires_at: form.expires_at ? Math.floor(Date.parse(form.expires_at) / 1000) : null,
    fallback_mode: form.fallback_mode,
    backup_proxy_id: form.fallback_mode === 'proxy' ? form.backup_proxy_id : null,
    expiry_warn_days: form.expiry_warn_days,
  }
  const endpoint = { protocol: form.protocol, host: form.host.trim(), port: form.port }
  const username = form.username.trim()
  if (!proxy) {
    return { kind: 'create', data: {
      ...settings, ...endpoint, username: username || null, password: form.password.trim() || null,
    } }
  }
  // Omission preserves a managed endpoint or an untouched password. Empty strings clear credentials.
  const data: UpdateProxyRequest = { ...settings, status: form.status }
  if (!proxy.mihomo_node_id) {
    Object.assign(data, endpoint, { username })
    if (form.passwordDirty) data.password = form.password.trim()
  }
  return { kind: 'update', id: proxy.id, data }
}

// Count local calendar days across DST changes. The API still takes Unix seconds for the date string.
export function addDaysToBase(base: string, days: number | null) {
  if (!days || days <= 0) return ''
  const date = parseDateBoundary(base)
  date.setDate(date.getDate() + days)
  return formatLocalDate(date)
}

export function daysFromBase(base: string, target: string) {
  if (!target) return null
  return Math.round((parseDateBoundary(target).getTime() - parseDateBoundary(base).getTime()) / 86_400_000)
}
