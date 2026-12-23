import { effectScope, nextTick, reactive } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { adminAPI } from '@/api/admin'
import { useModelCandidates } from '../useGroupOptions'
import { createGroupDraft } from '../groupFormModel'

vi.mock('@/api/admin', () => ({ adminAPI: { groups: { getModelAllowlistCandidates: vi.fn() } } }))

describe('useModelCandidates', () => {
  it('ignores a late answer for a platform that is no longer selected', async () => {
    const answers: Array<(models: string[]) => void> = []
    vi.mocked(adminAPI.groups.getModelAllowlistCandidates).mockImplementation(() => new Promise(resolve => answers.push(resolve)))
    const draft = reactive(createGroupDraft())
    const scope = effectScope()
    scope.run(() => useModelCandidates(draft, () => false))
    draft.platform = 'openai'
    await nextTick()
    answers[1](['gpt-current'])
    answers[0](['claude-stale'])
    await flushPromises()
    expect(JSON.stringify(draft.allowlist)).toContain('gpt-current')
    expect(JSON.stringify(draft.allowlist)).not.toContain('claude-stale')
    scope.stop()
  })
})
