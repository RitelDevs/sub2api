import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { useTeamWorkspaceResource } from '../useTeamWorkspaceResource'

function createResource(fetch: (teamId: number) => Promise<string>, teamId = 7) {
  const scope = effectScope()
  const identity = { value: teamId }
  const state = scope.run(() => useTeamWorkspaceResource({
    getTeamId: () => identity.value,
    empty: () => '',
    fetch,
    formatError: (error) => error instanceof Error ? error.message : 'failed',
  }))!
  return { scope, state, identity }
}

describe('useTeamWorkspaceResource', () => {
  it('keeps only the newest response for the active team', async () => {
    let resolveFirst!: (value: string) => void
    let resolveSecond!: (value: string) => void
    const fetch = vi.fn()
      .mockReturnValueOnce(new Promise<string>(resolve => { resolveFirst = resolve }))
      .mockReturnValueOnce(new Promise<string>(resolve => { resolveSecond = resolve }))
    const { scope, state } = createResource(fetch)

    const first = state.load()
    const second = state.load()
    resolveFirst('old')
    await first
    expect(state.data.value).toBe('')
    resolveSecond('current')
    await second
    expect(state.data.value).toBe('current')
    expect(state.loaded.value).toBe(true)
    scope.stop()
  })

  it('drops a response after the team identity changes', async () => {
    let resolve!: (value: string) => void
    const teamId = 7
    const { scope, state, identity } = createResource(() => new Promise<string>(done => { resolve = done }), teamId)
    const pending = state.load()
    identity.value = 8
    resolve('wrong-team')
    await pending
    expect(state.data.value).toBe('')
    expect(state.loaded.value).toBe(false)
    scope.stop()
  })

  it('exposes a retryable error and clears it on a successful retry', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce('ok')
    const { scope, state } = createResource(fetch)
    await state.load()
    expect(state.error.value).toBe('network')
    expect(state.loading.value).toBe(false)
    await state.load()
    await nextTick()
    expect(state.error.value).toBe('')
    expect(state.data.value).toBe('ok')
    scope.stop()
  })
})
