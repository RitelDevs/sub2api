import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { clearSwrCache, useSwrResource } from '../useSwrResource'

describe('useSwrResource', () => {
  afterEach(() => {
    clearSwrCache()
    vi.useRealTimers()
  })

  it('coalesces concurrent loads for the same key and serves warm cache within staleTimeMs', async () => {
    let calls = 0
    const fetcher = vi.fn(async () => ({ count: ++calls }))
    const scope = effectScope()
    const a = scope.run(() => useSwrResource('user:1:summary', fetcher, { staleTimeMs: 10_000 }))!
    const b = scope.run(() => useSwrResource('user:1:summary', fetcher, { staleTimeMs: 10_000 }))!

    const [first, second] = await Promise.all([a.load(), b.load()])
    expect(first).toEqual({ count: 1 })
    expect(second).toEqual({ count: 1 })
    expect(fetcher).toHaveBeenCalledTimes(1)

    const c = scope.run(() => useSwrResource('user:1:summary', fetcher, { staleTimeMs: 10_000 }))!
    expect(await c.load()).toEqual({ count: 1 })
    expect(fetcher).toHaveBeenCalledTimes(1)
    scope.stop()
  })

  it('retains the previous valid value and exposes isStaleError when a background refresh fails', async () => {
    const key = ref('user:1:trend')
    let shouldFail = false
    const fetcher = vi.fn(async () => {
      if (shouldFail) throw new Error('upstream timeout')
      return [10, 20]
    })
    const scope = effectScope()
    const resource = scope.run(() => useSwrResource(key, fetcher, { staleTimeMs: 0 }))!

    await resource.load()
    expect(resource.data.value).toEqual([10, 20])
    expect(resource.isStaleError.value).toBe(false)

    shouldFail = true
    await resource.load(true)
    expect(resource.data.value).toEqual([10, 20])
    expect(resource.isStaleError.value).toBe(true)
    scope.stop()
  })
})
