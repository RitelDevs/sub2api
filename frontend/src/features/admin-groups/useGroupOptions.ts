import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { adminAPI } from '@/api/admin'
import type { AdminGroup } from '@/types'
import { setModelAllowlistCandidates } from '@/views/admin/groupModelAllowlist'
import { groupChoices } from './groupRules'
import type { GroupDraft } from './groupFormModel'

// The table can be filtered or partially loaded. Keep its inactive copy sources as well.
export function useGroupOptions(draft: GroupDraft, visible: () => AdminGroup[], simple: () => boolean) {
  const catalog = shallowRef<AdminGroup[]>([])
  const loading = ref(false)
  const failed = ref(false)
  const choices = computed(() => {
    const groups = new Map(visible().map(row => [row.id, row]))
    for (const group of catalog.value) groups.set(group.id, group)
    return groupChoices([...groups.values()], draft.platform, draft.id)
  })
  const retry = ref(0)
  watch([simple, retry], async ([skip], _, cleanup) => {
    if (skip) return
    const controller = new AbortController()
    cleanup(() => controller.abort())
    failed.value = false
    loading.value = true
    try {
      const rows = await adminAPI.groups.getAll(undefined, controller.signal)
      if (!controller.signal.aborted) catalog.value = rows ?? []
    } catch {
      if (!controller.signal.aborted) failed.value = true
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  }, { immediate: true })
  return { choices, loading, failed, retry: () => { retry.value++ } }
}

export function useModelCandidates(draft: GroupDraft, simple: () => boolean) {
  const loading = ref(false)
  const failed = ref(false)
  const retry = ref(0)
  watch([() => draft.platform, () => draft.allowlist, simple, retry], async ([platform, state, skip], _, cleanup) => {
    loading.value = !skip
    failed.value = false
    if (skip) return
    let active = true
    cleanup(() => { active = false })
    try {
      const models = await adminAPI.groups.getModelAllowlistCandidates(draft.id ?? 0, platform)
      if (active) setModelAllowlistCandidates(state, models)
    } catch {
      if (!active) return
      state.candidates = []
      failed.value = true
    } finally {
      if (active) loading.value = false
    }
  }, { immediate: true })
  return { loading, failed, retry: () => { retry.value++ } }
}

// IDs are immediately editable. Resolve each distinct account once, without blocking the dialog.
export function useAccountNames(ids: number[]) {
  const names = ref<Record<number, string>>({})
  const pending = [...new Set(ids)]
  let active = true
  onScopeDispose(() => { active = false })
  async function resolveNext() {
    while (active && pending.length) {
      const id = pending.pop()!
      try {
        const account = await adminAPI.accounts.getById(id)
        if (active) names.value[id] ??= account.name
      } catch {
        // Keep the #id fallback so even unavailable accounts can be removed.
      }
    }
  }
  for (let i = 0, count = Math.min(4, pending.length); i < count; i++) void resolveNext()
  return names
}
