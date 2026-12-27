import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { getProviderUsage, type MatureProvider, type ProviderUsage } from '@/api/admin/matureProviders'
import { hasConcurrencyField } from './providerConcurrency'

export type UsageIssue = 'usageFailed' | 'usageForbidden' | 'usageUnavailable'

// Each catalog page has at most 20 entries. Only the local counters are polled.
export function useProviderUsage(providers: Ref<MatureProvider[]>, adminId: Ref<number | undefined>) {
  const ids = computed(() => adminId.value == null ? [] : providers.value.filter(hasConcurrencyField).map(p => p.id))
  const sharingConfirmed = ref(false)
  const usage = shallowRef(new Map<number, ProviderUsage>())
  const issue = ref<UsageIssue>()
  const reading = ref(false)
  let request: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  function stop() {
    clearTimeout(timer)
    request?.abort()
    reading.value = false
  }
  async function readUsage(reset = false) {
    stop()
    if (reset) {
      issue.value = undefined
      usage.value = new Map()
    }
    if (disposed || document.hidden || !ids.value.length) return
    request = new AbortController()
    const { signal } = request
    reading.value = true
    try {
      const items = await getProviderUsage(ids.value, signal)
      if (signal.aborted) return
      const next = new Map<number, ProviderUsage>()
      for (const row of items) {
        if (!ids.value.includes(row?.provider_id) || !Array.isArray(row.accounts)) continue
        if (row.in_use === null || (Number.isSafeInteger(row.in_use) && row.in_use >= 0)) next.set(row.provider_id, row)
      }
      usage.value = next
      if (next.size) sharingConfirmed.value = true
      issue.value = next.size === ids.value.length ? undefined : 'usageFailed'
    } catch (cause) {
      if (signal.aborted) return
      const status = (cause as { status?: number })?.status
      usage.value = new Map()
      if (status === 404 || status === 405 || status === 501) issue.value = 'usageUnavailable'
      else issue.value = status === 403 ? 'usageForbidden' : 'usageFailed'
      if (issue.value !== 'usageFailed') sharingConfirmed.value = false
    } finally {
      if (!signal.aborted) {
        reading.value = false
        if (!issue.value || issue.value === 'usageFailed') timer = setTimeout(() => readUsage(), 5000)
      }
    }
  }
  function visibilityChanged() {
    if (document.hidden) stop()
    else if (!issue.value || issue.value === 'usageFailed') void readUsage()
  }
  // Empty searches and transient read failures say nothing about server support.
  watch(adminId, () => { sharingConfirmed.value = false }, { flush: 'sync' })
  watch(ids, current => {
    if (providers.value.length && !current.length) sharingConfirmed.value = false
    void readUsage(true)
  }, { immediate: true, flush: 'sync' })
  document.addEventListener('visibilitychange', visibilityChanged)
  onScopeDispose(() => {
    disposed = true
    stop()
    document.removeEventListener('visibilitychange', visibilityChanged)
  })
  return { usage, issue, reading, readUsage, sharingConfirmed }
}
