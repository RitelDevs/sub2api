import { formatProxyAddress } from '@/utils/proxyUrl'
import type { Proxy, ProxyProtocol } from '@/types'

export const protocols = ['http', 'https', 'socks5', 'socks5h'] as const satisfies readonly ProxyProtocol[]

type Endpoint = Pick<Proxy, 'protocol' | 'host' | 'port' | 'username' | 'password'>

export function proxyAddress({ protocol, host, port }: Pick<Endpoint, 'protocol' | 'host' | 'port'>) {
  if (protocol !== 'ipv6' && host.includes(':') && !host.startsWith('[')) host = `[${host}]`
  return formatProxyAddress({ protocol, host, port })
}

export function proxyCopyFormats(row: Endpoint) {
  const host = proxyAddress(row)
  if (row.protocol === 'ipv6') return [{ label: host, value: host }]
  const user = encodeURIComponent(row.username || '')
  const auth = row.password ? `${user}:${encodeURIComponent(row.password)}@` : user ? `${user}@` : ''
  const preview = row.password ? `${user}:••••••@` : auth
  const formats = [{ label: `${row.protocol}://${preview}${host}`, value: `${row.protocol}://${auth}${host}` }]
  if (auth) formats.push({ label: preview + host, value: auth + host })
  formats.push({ label: host, value: host })
  return formats
}

export interface ProxyBatchEntry {
  protocol: ProxyProtocol
  host: string
  port: number
  username: string
  password: string
}

export function validPort(port: number) {
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

export function parseProxyUrl(line: string): ProxyBatchEntry | null {
  // Require brackets for IPv6 on input. The API expects the bare host and an explicit port.
  const match = line.trim().match(
    /^(https?|socks5h?):\/\/(?:([^:@\[\]]+):([^@\[\]]+)@)?(\[[0-9a-f:.]+\]|[^:@\[\]\s/?#]+):(\d+)$/i,
  )
  if (!match) return null
  const [, protocol, username, password, rawHost, rawPort] = match
  const port = Number(rawPort)
  if (!validPort(port)) return null
  return {
    protocol: protocol.toLowerCase() as ProxyProtocol,
    host: rawHost.replace(/^\[|\]$/g, ''),
    port,
    username: username?.trim() || '',
    password: password?.trim() || '',
  }
}

export function parseProxyBatchInput(input: string) {
  const seen = new Set<string>()
  const proxies: ProxyBatchEntry[] = []
  let invalid = 0
  let duplicate = 0
  for (const line of input.split('\n')) {
    if (!line.trim()) continue
    const parsed = parseProxyUrl(line)
    if (!parsed) {
      invalid++
      continue
    }
    // Existing import semantics deduplicate endpoints across protocols.
    const key = JSON.stringify([parsed.host, parsed.port, parsed.username, parsed.password])
    if (seen.has(key)) duplicate++
    else {
      seen.add(key)
      proxies.push(parsed)
    }
  }
  return { valid: proxies.length, invalid, duplicate, proxies }
}
