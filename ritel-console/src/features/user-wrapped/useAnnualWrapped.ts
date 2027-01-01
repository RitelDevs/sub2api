import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { useAppStore } from '@/stores/app'
import { canViewWrapped, useWrappedAccess } from './access'
import { getUserAnnualWrapped, type UserAnnualWrapped } from '@/api/usage'
import { useAuthStore } from '@/stores/auth'
import { browserTimezone } from '@/utils/consoleDisplay'

export function useAnnualWrapped(year: Ref<number>) {
  const auth = useAuthStore()
  const site = useAppStore()
  const allowed = useWrappedAccess(auth, site)
  const wrapped = shallowRef<UserAnnualWrapped | null>(null)
  const loading = ref(false)
  const error = ref(false)
  let controller: AbortController | undefined

  function clear() {
    controller?.abort()
    wrapped.value = null
    loading.value = false
    error.value = false
  }

  async function load(nocache = false) {
    controller?.abort()
    if (!allowed.value || !canViewWrapped(auth, site)) return clear()
    controller = new AbortController()
    const { signal } = controller
    const timezone = browserTimezone()
    loading.value = true
    error.value = false
    try {
      const data = await getUserAnnualWrapped({ year: year.value, timezone, ...(nocache ? { nocache: 1 } : {}) }, { signal })
      if (signal.aborted) return
      if (!canViewWrapped(auth, site) || data?.scope !== 'site_only' || data.year !== year.value ||
        !Number.isSafeInteger(data.summary?.requests) || !Number.isSafeInteger(data.summary.total_tokens) ||
        !Number.isFinite(data.summary.cache_hit_rate) || !Array.isArray(data.monthly) || data.monthly.length !== 12 ||
        !data.monthly.every((m, i) => m?.month === i + 1 && Number.isSafeInteger(m.tokens)) ||
        !Array.isArray(data.top_models) || !data.top_models.every(m => typeof m?.model === 'string' && Number.isFinite(m.share))) {
        throw new Error('Unexpected annual summary')
      }
      wrapped.value = data
    } catch {
      if (signal.aborted) return
      wrapped.value = null
      error.value = true
    } finally {
      if (!signal.aborted) loading.value = false
    }
  }

  // Invalidate synchronously, then issue a single read after a session update settles.
  const scope = () => [year.value, auth.user?.id, auth.sessionIdentity, allowed.value]
  watch(scope, clear, { flush: 'sync' })
  watch(scope, () => { void load() }, { immediate: true })
  onScopeDispose(clear)
  return { allowed, wrapped, loading, error, load }
}
