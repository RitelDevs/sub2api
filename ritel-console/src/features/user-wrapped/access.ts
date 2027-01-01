import { computed, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { getStoredUserID } from '@/api/tokenRefresh'
import type { useAuthStore } from '@/stores/auth'
import type { PublicSettings } from '@/types'
import { centralIdentityChanged } from '@/utils/centralAccount'

type Session = Pick<ReturnType<typeof useAuthStore>, 'user' | 'sessionIdentity' | 'isSessionPending'>
type Site = { cachedPublicSettings: PublicSettings | null }

// The host and the account are independent. A cached profile cannot establish eligibility.
function eligible(auth: Session, site: Site) {
  const settings = site.cachedPublicSettings
  return !!settings && settings.subsite_id == null && auth.user?.usage_wrapped_enabled === true &&
    !!auth.user.id && !!auth.sessionIdentity && !auth.isSessionPending && !centralIdentityChanged.value
}

function ownsSession(auth: Session) {
  return !auth.sessionIdentity?.startsWith('native:') ||
    (getStoredUserID() === auth.user?.id && !!localStorage.getItem('auth_token'))
}

export function canViewWrapped(auth: Session, site: Site) {
  return eligible(auth, site) && ownsSession(auth)
}

export function useWrappedAccess(auth: Session, site: Site) {
  const current = ref(ownsSession(auth))
  // In-tab login updates the store and local storage in the same tick. Check after both settle.
  const sync = () => { current.value = ownsSession(auth) }
  watch([() => auth.user?.id, () => auth.sessionIdentity], sync)
  useEventListener(window, 'storage', event => {
    if (!event.key || event.key === 'auth_user' || event.key === 'auth_token') sync()
  })
  return computed(() => current.value && eligible(auth, site))
}
