import { effectScope, nextTick, reactive } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { adminAPI } from '@/api/admin'
import type { AdminGroup } from '@/types'
import { useModelCandidates } from '../useGroupOptions'
import { changePlatform, createGroupDraft } from '../groupFormModel'

vi.mock('@/api/admin', () => ({ adminAPI: { groups: { getModelAllowlistCandidates: vi.fn() } } }))

describe('useModelCandidates', () => {
  it('ignores a late answer for a platform that is no longer selected', async () => {
    const answers: Array<(models: string[]) => void> = []
    vi.mocked(adminAPI.groups.getModelAllowlistCandidates).mockImplementation(() => new Promise(resolve => answers.push(resolve)))
    const draft = reactive(createGroupDraft())
    const scope = effectScope()
    scope.run(() => useModelCandidates(draft, () => false))
    changePlatform(draft, 'openai')
    await nextTick()
    answers[1](['gpt-current'])
    answers[0](['claude-stale'])
    await flushPromises()
    expect(draft.allowlist.candidates).toEqual(['gpt-current'])
    expect(draft.allowlist.items).toEqual([{ id: 'gpt-current', selected: true }])
    scope.stop()
  })

  it('drops a closed editor’s response without invalidating another editor on the same platform', async () => {
    const answers: Array<(models: string[]) => void> = []
    vi.mocked(adminAPI.groups.getModelAllowlistCandidates).mockImplementation(() => new Promise(resolve => answers.push(resolve)))
    const creating = reactive(createGroupDraft(undefined, true))
    const editing = reactive(createGroupDraft({ id: 42, platform: 'openai' } as AdminGroup))
    const createScope = effectScope()
    const editScope = effectScope()
    createScope.run(() => useModelCandidates(creating, () => false))
    editScope.run(() => useModelCandidates(editing, () => false))
    editScope.stop()
    answers[1](['stale'])
    answers[0](['current'])
    await flushPromises()
    expect(editing.allowlist.items).toEqual([])
    expect(editing.allowlist.candidates).toEqual([])
    expect(creating.allowlist.candidates).toEqual(['current'])
    createScope.stop()
  })

  it('refreshes a reset draft even if the platform changes back in the same tick', async () => {
    const load = vi.mocked(adminAPI.groups.getModelAllowlistCandidates)
    let rejectOld!: (error: Error) => void
    load.mockImplementationOnce(() => new Promise((_, reject) => { rejectOld = reject }))
      .mockResolvedValueOnce(['new'])
    const draft = reactive(createGroupDraft())
    const scope = effectScope()
    const request = scope.run(() => useModelCandidates(draft, () => false))!
    changePlatform(draft, 'openai')
    changePlatform(draft, 'anthropic')
    await nextTick()
    rejectOld(new Error('stale failure'))
    await flushPromises()
    expect(request.failed.value).toBe(false)
    expect(request.loading.value).toBe(false)
    expect(draft.allowlist.candidates).toEqual(['new'])
    scope.stop()
  })
})
