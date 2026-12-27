import { adminAPI } from '@/api/admin'
import type { Proxy } from '@/types'

export type ProxyQuery = NonNullable<Parameters<typeof adminAPI.proxies.list>[2]>

export function hasProxyFilters(query: ProxyQuery) {
  return !!(query.search || query.protocol || query.status)
}

// Offset pages can change between requests. Reject detectable gaps and never infer deletion from absence.
export async function collectProxies(query: ProxyQuery, signal: AbortSignal, size = 100) {
  const rows = new Map<number, Proxy>()
  let total: number | undefined
  for (let page = 1; ; page++) {
    signal.throwIfAborted()
    const batch = await adminAPI.proxies.list(page, size, query, { signal })
    signal.throwIfAborted()
    if (!Number.isSafeInteger(batch.total) || batch.total < 0 || !Number.isSafeInteger(batch.pages) || batch.pages < 0 ||
        (total !== undefined && batch.total !== total)) throw new Error('Proxy list changed')
    total = batch.total
    for (const row of batch.items) rows.set(row.id, row)
    if (page >= batch.pages) {
      if (rows.size !== total) throw new Error('Incomplete proxy list')
      return [...rows.values()]
    }
    if (!batch.items.length) throw new Error('Incomplete proxy list')
  }
}
