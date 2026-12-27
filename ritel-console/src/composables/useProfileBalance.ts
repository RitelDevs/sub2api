import { computed, ref, watch } from 'vue'
import { useRoute, type RouteMeta } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

// Central startup has already checked the profile. Native startup checks it in the background.
export async function readProfileBalance(auth: ReturnType<typeof useAuthStore>, initial?: RouteMeta['initialProfile']) {
  if (initial === 'loaded' && Number.isFinite(auth.user?.balance)) return
  let profile
  if (initial && initial !== 'loaded') {
    await initial
    profile = auth.user
  } else {
    if (!auth.user) return
    profile = await auth.refreshUserIfCurrent(auth.user.id)
  }
  if (!Number.isFinite(profile?.balance)) throw new Error('Missing account balance')
}

export function useProfileBalance() {
  const auth = useAuthStore()
  const route = useRoute()
  const refreshing = ref(false)
  const failed = ref(false)
  const hasBalance = computed(() => Number.isFinite(auth.user?.balance))

  // The session can recover independently of a page retry, even at the same balance.
  watch(() => auth.user, profile => { failed.value = !!profile && !hasBalance.value })

  async function refresh(force = false) {
    if (!auth.user || refreshing.value) return
    const owner = auth.user.id
    refreshing.value = true
    failed.value = false
    try {
      await readProfileBalance(auth, force ? undefined : route.meta.initialProfile)
    } catch {
      failed.value = auth.user?.id === owner
    } finally {
      refreshing.value = false
    }
  }

  return { refreshing, failed, hasBalance, refresh }
}
