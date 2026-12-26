import { onScopeDispose, reactive, watch, type Ref } from 'vue'
import { adminAPI } from '@/api/admin'
import type { Account, AccountListItem, AccountUsageInfo } from '@/types'
import { buildAccountUsageRefreshKey } from '@/utils/accountUsageRefresh'

type Usage = { data: AccountUsageInfo | null; loading: boolean; error: string | null }
const cacheTTL = 5 * 60 * 1000

function supportsBatch({ platform, type }: Account) {
  if (platform === 'gemini') return true
  if (platform === 'anthropic' && type === 'setup-token') return true
  return type === 'oauth' && ['anthropic', 'antigravity', 'openai', 'grok'].includes(platform)
}

export function useAccountUsage(rows: Ref<AccountListItem[]>, desktop: Ref<boolean>) {
  const usage = reactive<Record<number, Usage>>({})
  const cache = new Map<number, { data: AccountUsageInfo; ts: number; key: string }>()
  const queued = new Map<number, { key: string; force: boolean }>()
  let timer: ReturnType<typeof setTimeout> | undefined

  function loaded(id: number, data: AccountUsageInfo) {
    if (usage[id]?.data !== data) usage[id] = { data, error: null, loading: false }
  }

  async function flush() {
    timer = undefined
    if (!queued.size) return
    const batch = Array.from(queued, ([id, request]) => ({ ...request, id, state: usage[id] }))
    queued.clear()
    try {
      const result = await adminAPI.accounts.getBatchUsage(batch.map(item => item.id), batch.some(item => item.force))
      for (const { id, key, state } of batch) {
        // Re-queued or removed rows no longer own this response.
        if (usage[id] !== state) continue
        const data = result.usage?.[id] ?? null
        usage[id] = { data, loading: false, error: result.errors?.[id] ?? null }
        if (data) cache.set(id, { data, ts: Date.now(), key })
        else cache.delete(id)
      }
    } catch (error) {
      for (const { id, state } of batch) {
        if (usage[id] === state) usage[id] = { ...state, error: 'Failed', loading: false }
      }
      console.error('Failed to load account usage batch:', error)
    }
  }

  function queue(account: Account, options?: { force?: boolean }) {
    if (!desktop.value || !supportsBatch(account)) return
    const { id } = account
    const key = buildAccountUsageRefreshKey(account)
    if (options?.force) cache.delete(id)
    const saved = cache.get(id)
    if (saved && saved.key === key && Date.now() - saved.ts < cacheTTL) {
      queued.delete(id)
      usage[id] = { data: saved.data, loading: false, error: null }
      return
    }
    usage[id] = { data: usage[id]?.data ?? null, error: null, loading: true }
    queued.set(id, { key, force: !!(options?.force || queued.get(id)?.force) })
    timer ??= setTimeout(flush, 0)
  }

  function prune(ids: Set<number>) {
    for (const id of Object.keys(usage).map(Number)) {
      if (!ids.has(id)) { delete usage[id]; queued.delete(id) }
    }
  }
  watch(rows, next => prune(new Set(next.map(row => row.id))))
  onScopeDispose(() => { clearTimeout(timer); prune(new Set()) })
  return { usage, queue, loaded }
}
