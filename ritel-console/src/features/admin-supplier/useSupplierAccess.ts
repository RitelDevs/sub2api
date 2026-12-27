import { computed, ref, watch } from 'vue'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import { useAuthStore } from '@/stores/auth'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { useConsoleResume } from '@/composables/useConsoleResume'
import { centralChecking, centralIdentityChanged, centralSessionError, refreshCentralAccount } from '@/utils/centralAccount'
import { supplierOpsEnabled } from '@/api/admin/suppliers'
import type { User } from '@/types'

function isAdministrator(user: User | null) {
  return user?.role === 'admin' && user.status === 'active' && user.id > 0 && !user.supplier_id
}

export function useSupplierAccess() {
  const auth = useAuthStore()
  const menu = useAdminSettingsStore()
  const identity = computed(() => {
    if (!auth.isAuthenticated || !auth.sessionIdentity || centralIdentityChanged.value ||
      !auth.isAdmin || !isAdministrator(auth.user)) return null
    return `${auth.user?.id}/${auth.sessionIdentity}`
  })
  const paused = ref(false)
  const denied = ref(false)
  const owner = computed(() => denied.value ? null : identity.value)
  function deny() { denied.value = true }

  // A missing endpoint only disables that feature. An authorization failure
  // invalidates the whole session's view, including sibling invitation data.
  async function read<T>(signal: AbortSignal, load: (signal: AbortSignal) => Promise<T>, missing?: () => void) {
    try { return await load(signal) } catch (error) {
      if (!signal.aborted) {
        const status = (error as { status?: number })?.status
        if (status === 401 || status === 403) deny()
        if (status === 404) missing?.()
      }
      throw error
    }
  }
  const ops = useDashboardRequest(signal => read(signal, supplierOpsEnabled))
  // Keep the last confirmed value on a transient failure. Lock the editor below
  // without changing its owner or unmounting the draft.
  const enabled = computed(() => !!owner.value && menu.paofuOpsEnabled !== false &&
    (ops.data.value ?? menu.paofuOpsEnabled) === true)
  watch(() => menu.paofuOpsEnabled, ops.reset, { flush: 'sync' })
  async function ensureMenu(signal: AbortSignal) {
    if (menu.loading) await menu.fetch()
    if (!signal.aborted && !menu.loaded && ops.data.value === null && !ops.loading.value) await ops.load()
  }

  const check = useDashboardRequest(signal => read(signal, async () => {
    const id = auth.user?.id
    const profile = id && await auth.refreshUserIfCurrent(id)
    if (signal.aborted) return
    if (!profile || profile.id !== id || !isAdministrator(profile)) return deny()
    await ops.load()
    if (!signal.aborted && !ops.error.value) denied.value = false
  }))
  const checking = computed(() => paused.value || auth.isSessionPending || centralChecking.value || check.loading.value)
  const interrupted = computed(() => !!centralSessionError.value || check.error.value || (enabled.value && ops.error.value))
  const frozen = computed(() => checking.value || interrupted.value)
  watch(identity, () => {
    check.reset()
    denied.value = false
    ops.reset()
  }, { flush: 'sync' })
  function resume() {
    if (identity.value && !centralSessionError.value && !check.loading.value) void check.load(true)
    paused.value = false
  }
  function retry() {
    if (centralSessionError.value) {
      // useConsoleResume rechecks the administrator once the central session recovers.
      void refreshCentralAccount().catch(() => { /* The retry action remains available. */ })
    } else resume()
  }
  useConsoleResume(resume, () => { paused.value = true })
  return { owner, frozen, checking, denied, interrupted, retry, ops, enabled, ensureMenu, read, deny }
}

export type SupplierRead = ReturnType<typeof useSupplierAccess>['read']
