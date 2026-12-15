import { ref } from 'vue'
import type { ApiKey } from '@/types'
import type { keysAPI } from './keys'

// Cache only the access decision across pages. A successful key mutation
// invalidates it, including a previously empty result.
export const keyAccessRevision = ref(0)

export async function listBatchImageKeys(
  list: typeof keysAPI.list,
  signal: AbortSignal,
  firstMatchOnly = false,
): Promise<ApiKey[]> {
  const revision = keyAccessRevision.value
  const eligible = new Map<number, ApiKey>()
  for (let page = 1; !signal.aborted; page++) {
    const response = await list(page, 100, {
      status: 'active', sort_by: 'created_at', sort_order: 'desc',
    }, { signal })
    if (signal.aborted) return []
    if (revision !== keyAccessRevision.value) throw new Error('Key directory changed during pagination')
    if (!Array.isArray(response.items)) throw new Error('Invalid key directory response')
    if (!response.items.length) break
    for (const key of response.items) {
      if (!key.key || key.status !== 'active' || key.group?.platform !== 'gemini' || key.group.allow_batch_image_generation !== true) continue
      if (firstMatchOnly) return [key]
      eligible.set(key.id, key)
    }
    if (page >= (response.pages ?? 1)) break
  }
  return [...eligible.values()]
}
