import { onScopeDispose, ref, shallowReactive } from 'vue'
import { adminAPI } from '@/api/admin'
import type { PlatformQuotaItem } from '@/api/admin/users'

// This endpoint has no batch equivalent. Only mounted quota cells enqueue work.
export function useUserQuotas() {
  const revision = ref(0)
  const results = shallowReactive(new Map<number, PlatformQuotaItem[] | null>())
  const waiting = new Set<number>()
  const pending = new Set<number>()
  let running = 0

  function reset() {
    revision.value++
    results.clear()
    waiting.clear()
    pending.clear()
  }
  onScopeDispose(reset)

  async function load(id: number) {
    const current = revision.value
    running++
    try {
      const data = await adminAPI.users.getPlatformQuotas(id)
      if (current === revision.value) results.set(id, data.platform_quotas ?? [])
    } catch {
      if (current === revision.value) results.set(id, null)
    } finally {
      running--
      if (current === revision.value) pending.delete(id)
      drain()
    }
  }
  function drain() {
    for (const id of waiting) {
      if (running >= 6) return
      waiting.delete(id)
      void load(id)
    }
  }
  function request(id: number, retry = false) {
    if (pending.has(id) || (!retry && results.has(id))) return
    results.delete(id)
    pending.add(id)
    waiting.add(id)
    drain()
  }
  return { revision, results, request, reset }
}
