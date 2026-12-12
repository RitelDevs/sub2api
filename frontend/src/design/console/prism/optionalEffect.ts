import { defineAsyncComponent, type Component } from 'vue'
import { isChunkLoadFailure } from '@/utils/routeLoadRecovery'

// A missing decorative chunk must not interrupt the current page or its forms.
export function skipUnavailableEffect(error: unknown): undefined {
  if (!isChunkLoadFailure(error)) throw error
  return undefined
}

export function defineOptionalEffect<T extends Component>(load: () => Promise<{ default: T }>) {
  return defineAsyncComponent<T | (() => null)>(async () => {
    const effect = await load().catch(skipUnavailableEffect)
    return effect?.default ?? (() => null)
  })
}
