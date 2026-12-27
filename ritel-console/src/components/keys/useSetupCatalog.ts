import { computed, watch } from 'vue'
import { fetchCodexModelsManifest } from '@/api/codex'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import type { ApiKey } from '@/types'
import { parseCcSwitchModels, type CcSwitchImportContext } from '@/utils/ccsModelSelection'
import type { KeyConnectionProps } from './keyConnection'

/** Each caller owns a short-lived catalog. Changing credentials invalidates even in-flight results. */
export function useSetupCatalog(
  source: () => Pick<KeyConnectionProps, 'baseUrl' | 'apiKey' | 'platform'> & { id?: number } | undefined,
  groupIds?: () => number[] | undefined,
) {
  const selection = computed<ReturnType<typeof source>>(previous => {
    const next = source()
    // Updating a key's quotas or reasoning limits does not change its catalog identity.
    if (previous && next && previous.id === next.id && previous.platform === next.platform &&
      previous.apiKey === next.apiKey && previous.baseUrl === next.baseUrl) return previous
    return next
  })
  const request = useDashboardRequest(async signal => {
    const { baseUrl, apiKey } = selection.value!
    const manifest = await fetchCodexModelsManifest(baseUrl, apiKey, signal)
    return { manifest, models: parseCcSwitchModels(manifest.content) }
  })
  const reload = () => selection.value ? request.load(true) : request.reset()
  // Extra groups contribute models. Recheck the same key without forgetting the user's explicit pick.
  watch([selection, () => groupIds?.()?.join(',')], reload, { immediate: true })
  const state = computed(() => request.loading.value ? 'loading' : request.error.value ? 'error' : request.data.value ? 'ready' : 'idle')
  const manifest = computed(() => request.data.value?.manifest)
  const models = computed(() => request.data.value?.models ?? [])
  return { selection, state, manifest, models, reload }
}

export function setupModelContext(key: ApiKey | null | undefined, models: CcSwitchImportContext['models']): CcSwitchImportContext {
  return {
    models,
    allowLongContext: key?.allow_long_context,
    contextTokenLimit: key?.context_token_limit,
    maxReasoningEffort: key?.group?.max_reasoning_effort,
  }
}
