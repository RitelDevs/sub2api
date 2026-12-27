import { onScopeDispose, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useAuthStore } from '@/stores/auth'
import { centralAccountEnabled } from '@/utils/accountConfig'
import { centralIdentityChanged, centralSessionUID, centralSessionVersion } from '@/utils/centralAccount'

// A mounted portal never transfers its drafts or late responses to a different session.
export function useSupplierSession() {
  const auth = useAuthStore()
  const user = auth.user?.id
  const supplier = auth.user?.supplier_id
  const session = auth.sessionIdentity
  const version = centralSessionVersion()
  const expired = ref(false)

  function matchesUser(raw: string | null) {
    try {
      const stored = JSON.parse(raw ?? 'null')
      return stored?.id === user && stored?.supplier_id === supplier
    } catch { return false }
  }

  function matchesSession() {
    if (!user || !supplier || !session || !auth.isAuthenticated || auth.user?.id !== user ||
      auth.user?.supplier_id !== supplier || auth.sessionIdentity !== session) return false
    if (centralAccountEnabled) {
      return !centralIdentityChanged.value && centralSessionVersion() === version && centralSessionUID() === `sub2api:${user}`
    }
    try {
      // The native interceptor reads storage, which can change before a storage event is delivered.
      return !!auth.token && localStorage.getItem('auth_token') === auth.token && matchesUser(localStorage.getItem('auth_user'))
    } catch { return false }
  }

  function current() {
    if (!expired.value && !matchesSession()) expired.value = true
    return !expired.value
  }
  function canSend(authorization: unknown) {
    if (!centralAccountEnabled && authorization !== `Bearer ${auth.token}`) expired.value = true
    return current()
  }

  watch(matchesSession, matches => { if (!matches) expired.value = true }, { immediate: true, flush: 'sync' })
  if (!centralAccountEnabled) {
    useEventListener(window, 'storage', event => {
      if (event.storageArea && event.storageArea !== localStorage) return
      if (event.key === null || (event.key === 'auth_user' && !matchesUser(event.newValue)) ||
        (event.key === 'auth_token' && event.newValue !== auth.token)) expired.value = true
      current()
    })
    useEventListener(window, ['focus', 'pageshow'], current)
    useEventListener(document, 'visibilitychange', current)
  }
  onScopeDispose(() => { expired.value = true })
  return { expired, guard: { current, canSend } }
}
