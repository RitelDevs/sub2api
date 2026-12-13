import { computed, onScopeDispose, ref, shallowRef, type MaybeRefOrGetter, toValue } from 'vue'

export interface SwrResourceOptions<T> {
  /** Maximum age in ms before a cached value is treated as stale and revalidated on mount. Defaults to 15_000. */
  staleTimeMs?: number
  /** Maximum age in ms to retain a cached value across route switches. Defaults to 300_000 (5 min). */
  cacheTimeMs?: number
  /** Optional validator to guard against malformed responses before committing to cache. */
  validate?: (data: T) => boolean
}

interface CacheEntry<T> {
  data: T
  updatedAt: number
}

interface InflightEntry<T> {
  promise: Promise<T>
  controller: AbortController
  subscribers: number
}

const memoryCache = new Map<string, CacheEntry<unknown>>()
const inflightMap = new Map<string, InflightEntry<unknown>>()

export function clearSwrCache(prefix?: string): void {
  if (!prefix) {
    memoryCache.clear()
    return
  }
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) memoryCache.delete(key)
  }
}

/**
 * Deep SWR resource module:
 * - Instant synchronous hydration from identity-scoped memory cache across route navigations
 * - Single-flight deduplication for identical concurrent keys
 * - Automatic AbortController lifecycle cleanup when all active callers unmount
 * - Stale-on-error retention so transient failures never wipe already-displayed readings
 */
export function useSwrResource<T>(
  keySource: MaybeRefOrGetter<string | null>,
  fetcher: (signal: AbortSignal) => Promise<T>,
  options: SwrResourceOptions<T> = {}
) {
  const staleTimeMs = options.staleTimeMs ?? 15_000
  const cacheTimeMs = options.cacheTimeMs ?? 300_000

  const data = shallowRef<T | null>(null)
  const loading = ref(false)
  const refreshing = ref(false)
  const error = ref<unknown>(null)
  let activeKey: string | null = null
  let localGeneration = 0

  function readCached(key: string | null): CacheEntry<T> | null {
    if (!key) return null
    const hit = memoryCache.get(key) as CacheEntry<T> | undefined
    if (!hit) return null
    if (Date.now() - hit.updatedAt > cacheTimeMs) {
      memoryCache.delete(key)
      return null
    }
    return hit
  }

  function releaseInflight(key: string | null): void {
    if (!key) return
    const current = inflightMap.get(key)
    if (!current) return
    current.subscribers = Math.max(0, current.subscribers - 1)
    if (current.subscribers === 0) {
      current.controller.abort()
      inflightMap.delete(key)
    }
  }

  async function load(force = false): Promise<T | null> {
    const key = toValue(keySource)
    if (!key) {
      releaseInflight(activeKey)
      activeKey = null
      data.value = null
      loading.value = false
      refreshing.value = false
      error.value = null
      return null
    }

    if (activeKey && activeKey !== key) {
      releaseInflight(activeKey)
    }
    activeKey = key
    const gen = ++localGeneration

    const cached = readCached(key)
    if (cached) {
      data.value = cached.data
      if (!force && Date.now() - cached.updatedAt <= staleTimeMs) {
        loading.value = false
        refreshing.value = false
        error.value = null
        return cached.data
      }
    } else {
      data.value = null
    }

    const hasExisting = data.value !== null
    loading.value = !hasExisting
    refreshing.value = hasExisting
    error.value = null

    let shared = inflightMap.get(key) as InflightEntry<T> | undefined
    if (!shared || force) {
      if (shared && force) {
        shared.controller.abort()
        inflightMap.delete(key)
      }
      const controller = new AbortController()
      const promise = fetcher(controller.signal)
      shared = { promise, controller, subscribers: 0 }
      inflightMap.set(key, shared as InflightEntry<unknown>)
    }
    shared.subscribers++

    try {
      const result = await shared.promise
      if (options.validate && !options.validate(result)) {
        throw new Error('Invalid resource payload')
      }
      memoryCache.set(key, { data: result, updatedAt: Date.now() })
      if (gen === localGeneration && toValue(keySource) === key) {
        data.value = result
        error.value = null
      }
      return result
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError' || (err as { code?: string })?.code === 'ERR_CANCELED') {
        return data.value
      }
      if (gen === localGeneration && toValue(keySource) === key) {
        error.value = err
      }
      return data.value
    } finally {
      if (inflightMap.get(key) === (shared as unknown)) {
        shared.subscribers = Math.max(0, shared.subscribers - 1)
        inflightMap.delete(key)
      }
      if (gen === localGeneration) {
        loading.value = false
        refreshing.value = false
      }
    }
  }

  function cancel(): void {
    localGeneration++
    releaseInflight(activeKey)
    activeKey = null
    loading.value = false
    refreshing.value = false
  }

  onScopeDispose(cancel)

  const isStaleError = computed(() => error.value !== null && data.value !== null)

  return {
    data,
    loading,
    refreshing,
    error,
    isStaleError,
    load,
    cancel,
  }
}
