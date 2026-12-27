<script setup lang="ts">
import { centralAccountEnabled } from '@/utils/accountConfig'
import { centralChecking, centralSessionError, centralIdentityChanged, refreshCentralAccount } from '@/utils/centralAccount'
import { routeLoadFailure, routeLoadRetrying, retryRouteLoad } from '@/utils/routeLoadRecovery'
function retryAccountCheck() { void refreshCentralAccount().catch(() => { /* Keep the error and drafts visible. */ }) }

import { RouterView, useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { computed, nextTick, onMounted, onBeforeUnmount, watch, provide } from 'vue'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import { useRoutePrefetch } from '@/composables/useRoutePrefetch'
import Toast from '@/components/common/Toast.vue'
import NavigationProgress from '@/components/common/NavigationProgress.vue'
import AdminComplianceDialog from '@/components/admin/AdminComplianceDialog.vue'
import { resolveRouteDocumentTitle } from '@/router/title'
import AnnouncementPopup from '@/components/common/AnnouncementPopup.vue'
import { useAppStore, useAuthStore, useSubscriptionStore, useAnnouncementStore, useAdminComplianceStore, useAdminSettingsStore, useSupportTicketStore } from '@/stores'
import { getSetupStatus } from '@/api/setup'
import { BRAND_NAME } from '@/utils/branding'
import { ConfirmationSessionKey } from '@/composables/useConfirmation'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { resolveSiteBillingMode } from '@/utils/siteBillingMode'
import { lotteryAPI } from '@/api/lottery'
import { useLotteryStore } from '@/stores/lottery'

const { locale } = useI18n()
const router = useRouter()
const route = useRoute()
const { prefetchDestination } = useRoutePrefetch(router)
useEventListener(document, ['pointerover', 'focusin'], prefetchDestination)
const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const routeRecoveryCopy = computed(() => {
  if (locale.value === 'zh') return {
    failed: '页面暂时未能加载，当前内容已保留。', retry: '重试打开',
    invalid: '页面文件不完整。请先保存编辑，再重新加载。',
    updated: '页面已有更新，当前内容已保留。请先保存编辑，再重新加载。', reload: '重新加载'
  }
  if (locale.value === 'zh-Hant-HK') return {
    failed: '頁面暫時未能載入，目前內容已保留。', retry: '重試開啟',
    invalid: '頁面檔案不完整。請先儲存編輯，再重新載入。',
    updated: '頁面已有更新，目前內容已保留。請先儲存編輯，再重新載入。', reload: '重新載入'
  }
  return {
    failed: 'This page could not load. Your current content is still here.', retry: 'Try opening again',
    invalid: 'Some page files are incomplete. Save your edits before reloading.',
    updated: 'An update is available. Your current content is still here. Save your edits before reloading.', reload: 'Reload page'
  }
})
const appStore = useAppStore()
const authStore = useAuthStore()
const canTransition = typeof document.startViewTransition === 'function'
// Keep the current document visible while Vue Router resolves the next route's chunks.
let pendingView: { to: object; release: () => void } | undefined
let transition: ReturnType<typeof document.startViewTransition> | undefined
const removeBeforeResolve = router.beforeResolve((to, from) => {
  if (!authStore.isAuthenticated || !to.meta.requiresAuth || !from.meta.requiresAuth ||
      (to.path === from.path && to.query.view === from.query.view) ||
      reducedMotion.value || document.hidden) return
  transition?.skipTransition()
  if (!canTransition) return
  pendingView?.release()
  return new Promise<void>(resume => {
    const rendered = new Promise<void>(release => { pendingView = { to, release } })
    const current = document.startViewTransition(async () => {
      resume()
      await rendered
      await nextTick()
    })
    transition = current
    void current.ready.catch(() => { /* Interrupted by a subsequent navigation. */ })
    void current.finished.finally(() => {
      if (transition === current) transition = undefined
    })
  })
})
const removeAfterEach = router.afterEach((to, from, failure) => {
  if (pendingView?.to === to) {
    pendingView.release()
    pendingView = undefined
    if (failure) transition?.skipTransition()
  }
  if (failure || canTransition || !from.meta.requiresAuth || !to.meta.requiresAuth ||
      (to.path === from.path && to.query.view === from.query.view) || reducedMotion.value) return
  void nextTick(() => document.getElementById('console-main')?.animate?.(
    [{ opacity: .7, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
    { duration: 180, easing: 'cubic-bezier(.2,.75,.25,1)' }
  ))
})
watch(() => authStore.sessionIdentity, () => transition?.skipTransition(), { flush: 'sync' })
const subscriptionStore = useSubscriptionStore()
const announcementStore = useAnnouncementStore()
// The store's session watcher lives for the whole app. Creating it in a
// route's notification bell would retain the first page after navigation.
const lotteryStore = useLotteryStore()
const adminComplianceStore = useAdminComplianceStore()
const supportTicketStore = useSupportTicketStore()
const adminSettingsStore = useAdminSettingsStore()
// Supplier sessions only have access to supplier APIs and their own identity.
const hasConsoleAccess = computed(() => authStore.isAuthenticated && !authStore.user?.supplier_id)
let claimingLotteryInvitation = false
async function claimLotteryInvitation() {
  if (claimingLotteryInvitation || !hasConsoleAccess.value) return
  try {
    if (!localStorage.getItem('lottery_invitation_pending')) return
    claimingLotteryInvitation = true
    await lotteryAPI.claimInvitation()
    localStorage.removeItem('lottery_invitation_pending')
    await lotteryStore.refresh(true)
  } catch {
    // Keep the receipt marker for the next login or foreground retry.
  } finally { claimingLotteryInvitation = false }
}

// A confirmation belongs to one authenticated identity and one route context.
provide(ConfirmationSessionKey, () => ({
  active: authStore.isAuthenticated,
  identity: [authStore.user?.id, route.fullPath]
}))

function updateDocumentTitle() {
  const customMenuItems = [
    ...(appStore.cachedPublicSettings?.custom_menu_items ?? []),
    ...(authStore.isAdmin ? adminSettingsStore.customMenuItems : []),
  ]
  document.title = resolveRouteDocumentTitle(route, BRAND_NAME, customMenuItems, {
    billingMode: resolveSiteBillingMode(appStore.cachedPublicSettings),
    observer: authStore.isObserver,
  })
}

watch(
  [
    () => route.fullPath,
    () => locale.value,
    () => route.meta.title,
    () => route.meta.titleKey,
    () => appStore.cachedPublicSettings?.custom_menu_items,
    () => appStore.cachedPublicSettings?.subscription_enabled,
    () => appStore.cachedPublicSettings?.payment_balance_disabled,
    () => authStore.isAdmin,
    () => adminSettingsStore.customMenuItems,
  ],
  updateDocumentTitle,
  { deep: true }
)

// Watch for authentication state and manage subscription data + announcements
function onVisibilityChange() {
  if (document.visibilityState === 'visible' && hasConsoleAccess.value) {
    void claimLotteryInvitation()
    announcementStore.fetchAnnouncements(false, 60_000)
    supportTicketStore.refresh()
  }
}

// Public settings may arrive after login; fetch the ticket badge once they say the feature is on.
watch(
  () => appStore.cachedPublicSettings?.support_ticket_enabled,
  (enabled) => {
    if (enabled && hasConsoleAccess.value) supportTicketStore.refresh(true)
  }
)

function onAdminComplianceRequired(event: Event) {
  const detail = (event as CustomEvent<Record<string, string>>).detail || {}
  adminComplianceStore.requireAcknowledgement(detail)
}

// 订阅功能开关（opt-out）。关闭后不再预加载/轮询订阅接口；开关在登录后才到达时补启动，反向则清空。
const subscriptionFeatureEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription))

function startSubscriptionSync() {
  if (document.visibilityState === 'visible' && navigator.onLine) {
    subscriptionStore.fetchActiveSubscriptions().catch((error) => {
      console.error('Failed to preload subscriptions:', error)
    })
  }
  subscriptionStore.startPolling()
}

// Store identity invalidation runs synchronously; restart only the subscription
// sync on the next Vue flush, even when isAuthenticated stays true.
watch(
  [hasConsoleAccess, () => authStore.sessionIdentity, () => authStore.user?.id, subscriptionFeatureEnabled],
  ([authenticated, identity, userId, enabled]) => {
    if (authenticated && identity && userId && enabled) startSubscriptionSync()
    else subscriptionStore.clear()
  },
  { immediate: true }
)

watch(
  hasConsoleAccess,
  (allowed, oldValue, onCleanup) => {
    if (allowed) {
      void claimLotteryInvitation()
      // A direct admin route may have already loaded this status before mount.
      if (authStore.isAdmin && (oldValue === false || !adminComplianceStore.initialized)) {
        adminComplianceStore.fetchStatus().catch((error) => {
          console.error('Failed to fetch admin compliance status:', error)
        })
      }

      // Announcements: new login vs page refresh restore
      if (oldValue === false) {
        // New login: delay 3s then force fetch
        const timer = setTimeout(() => announcementStore.fetchAnnouncements(true), 3000)
        onCleanup(() => clearTimeout(timer))
      } else {
        // Page refresh restore (oldValue was undefined)
        announcementStore.fetchAnnouncements()
      }

      // Support ticket badge (skips itself while the feature is off)
      supportTicketStore.refresh(true)

      // Register visibility change listener
      document.addEventListener('visibilitychange', onVisibilityChange)
    } else {
      // Clear normal console data on sign-out or a switch to a supplier.
      announcementStore.reset()
      adminComplianceStore.reset()
      supportTicketStore.reset()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  },
  { immediate: true }
)

// Route change trigger (throttled by store; skip initial navigation which is already handled by auth watcher)
const removeConsoleRefresh = router.afterEach((_to, from) => {
  if (from.matched.length > 0 && hasConsoleAccess.value) {
    announcementStore.fetchAnnouncements()
    supportTicketStore.refresh()
  }
})

onBeforeUnmount(() => {
  removeBeforeResolve()
  removeAfterEach()
  removeConsoleRefresh()
  pendingView?.release()
  transition?.skipTransition()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('admin-compliance-required', onAdminComplianceRequired)
})

onMounted(async () => {
  window.addEventListener('admin-compliance-required', onAdminComplianceRequired)

  // Skip setup status probe when public config was already injected by the server or central auth is active.
  if (!centralAccountEnabled && !appStore.publicSettingsLoaded) {
    try {
      const status = await getSetupStatus()
      if (status.needs_setup && route.path !== '/setup') {
        router.replace('/setup')
        return
      }
    } catch {
      // If setup endpoint fails, assume normal mode and continue
    }
  }

  // Only fetch public settings over the network if not already injected into window.__APP_CONFIG__
  if (!appStore.publicSettingsLoaded) {
    await appStore.fetchPublicSettings()
  }

  // Re-resolve document title now that site settings are available
  updateDocumentTitle()
})
</script>

<template>
  <div v-if="!centralIdentityChanged" class="app-viewport">
    <NavigationProgress />
    <RouterView />
    <Toast />
    <AnnouncementPopup v-if="hasConsoleAccess" />
    <AdminComplianceDialog />
  </div>
  <section v-if="centralAccountEnabled && (centralSessionError || centralIdentityChanged)" class="app-notice" role="status" aria-live="polite" :aria-busy="centralChecking">
    <p>{{ centralSessionError || '账号身份已变化，正在重新加载…' }}</p>
    <button v-if="centralSessionError && !centralChecking && !centralIdentityChanged" type="button" class="btn btn-primary" @click="retryAccountCheck">重试连接</button>
  </section>
  <section v-else-if="routeLoadFailure" class="app-notice" role="status" aria-live="polite" :aria-busy="routeLoadRetrying">
    <p v-if="routeLoadFailure.invalidModule">{{ routeRecoveryCopy.invalid }}</p>
    <p v-else>{{ routeLoadFailure.updateAvailable ? routeRecoveryCopy.updated : routeRecoveryCopy.failed }}</p>
    <button type="button" class="btn btn-primary shrink-0" :disabled="routeLoadRetrying" @click="retryRouteLoad(router)">{{ routeLoadFailure.updateAvailable || routeLoadFailure.invalidModule ? routeRecoveryCopy.reload : routeRecoveryCopy.retry }}</button>
  </section>
</template>

<style>
.app-viewport { isolation: isolate; min-height: 100svh; }
.app-notice { position: fixed; z-index: 100; right: 16px; bottom: 16px; display: flex; max-width: calc(100% - 32px); align-items: center; gap: 20px; padding: 16px 16px 16px 26px; border-radius: 40px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); box-shadow: var(--ritel-lift); }
@media (max-width: 960px) { .app-notice { bottom: calc(100px + env(safe-area-inset-bottom)); } }
@media (prefers-reduced-motion: no-preference) {
  ::view-transition-group(root) { animation-duration: 210ms; }
  ::view-transition-old(root) { animation: console-depart 120ms ease-in both; mix-blend-mode: normal; }
  ::view-transition-new(root) { animation: console-arrive 210ms ease-out both; mix-blend-mode: normal; }
}
@keyframes console-depart { to { opacity: 0; } }
@keyframes console-arrive { from { opacity: 0; } }
</style>
