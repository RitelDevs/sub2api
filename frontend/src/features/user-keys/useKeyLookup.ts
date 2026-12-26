import { onScopeDispose } from 'vue'
import { keysAPI } from '@/api'
import { redactManagedKey } from './keyAccess'

/** Only the latest authenticated lookup may resolve a detail or connection link. */
export function useKeyLookup() {
  let pending: AbortController | undefined
  function cancel() {
    pending?.abort()
    pending = undefined
  }
  onScopeDispose(cancel)

  async function resolve(id: number) {
    cancel()
    const request = new AbortController()
    pending = request
    try {
      const record = await keysAPI.getById(id, { signal: request.signal })
      if (request.signal.aborted) return
      if (record.id !== id) throw new Error()
      return redactManagedKey(record)
    } catch (cause) {
      if (!request.signal.aborted) throw cause
    } finally {
      if (pending === request) pending = undefined
    }
  }
  return { resolve, cancel }
}
