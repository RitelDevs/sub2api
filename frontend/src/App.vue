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
import { useConsoleDirection } from '@/design/console/appearance'
import { defineOptionalEffect } from '@/design/console/prism/optionalEffect'
import { usePrismPreferences } from '@/design/console/prism/preferences'
import { prismBackdropKey } from '@/design/console/prism/workspace/navigation'
import Toast from '@/components/common/Toast.vue'
import NavigationProgress from '@/components/common/NavigationProgress.vue'
import AdminComplianceDialog from '@/components/admin/AdminComplianceDialog.vue'
import { resolveRouteDocumentTitle } from '@/router/title'
import AnnouncementPopup from '@/components/common/AnnouncementPopup.vue'
import { useAppStore, useAuthStore, useSubscriptionStore, useAnnouncementStore, useAdminComplianceStore, useAdminSettingsStore, useSupportTicketStore } from '@/stores'
import { getSetupStatus } from '@/api/setup'
import { updateFavicon, BRAND_NAME, BRAND_FAVICON } from '@/utils/branding'
import { ConfirmationSessionKey } from '@/composables/useConfirmation'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { resolveSiteBillingMode } from '@/utils/siteBillingMode'
import { lotteryAPI } from '@/api/lottery'
import { useLotteryStore } from '@/stores/lottery'
import { applySiteTheme, normalizeSiteTheme, restoreSiteTheme, useSiteTheme } from '@/composables/useSiteTheme'

const { locale } = useI18n()
const CompanionWorld = defineOptionalEffect(() => import('@/design/console/prism/workspace/CompanionWorld.vue'))
const PrismSkyline = defineOptionalEffect(() => import('@/design/console/prism/workspace/PrismSkyline.vue'))
provide(prismBackdropKey, true)
const { palette, scene, night } = usePrismPreferences()
const router = useRouter()
const route = useRoute()
const { prefetchDestination } = useRoutePrefetch(router)
useEventListener(document, ['pointerover', 'focusin'], prefetchDestination)
const preferredConsole = useConsoleDirection(route)
const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const desktopCompanions = useMediaQuery('(min-width: 900px)')
const spectrum = computed(() => route.meta.requiresAuth === true && preferredConsole.value === 'prism')
const showCompanions = computed(() => spectrum.value && authStore.isAuthenticated && scene.value === 'full' && !reducedMotion.value && desktopCompanions.value)
const companionPageKey = computed(() => `${route.path}?view=${String(route.query.view ?? '')}&tab=${String(route.query.tab ?? '')}`)

const PALETTE_THEME_COLORS: Record<string, string> = {
  obsidian: '#0e0e11',
  charcoal: '#141413',
  crystal: '#f4f7fb',
  alabaster: '#f6f4ee',
}
watch([spectrum, palette, night], ([isSpectrum, activePalette, isNight]) => {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (isSpectrum) {
    root.dataset.prismRoot = activePalette
    root.classList.toggle('dark', isNight)
    root.style.colorScheme = isNight ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', PALETTE_THEME_COLORS[activePalette] ?? (isNight ? '#0e0e11' : '#f6f4ee'))
  } else if (root.dataset.prismRoot) {
    delete root.dataset.prismRoot
    restoreSiteTheme({ colorMode: true })
  }
}, { immediate: true })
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
      reducedMotion.value || scene.value !== 'full' || document.hidden) return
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
      (to.path === from.path && to.query.view === from.query.view) || reducedMotion.value || scene.value !== 'full') return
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
let claimingLotteryInvitation = false
async function claimLotteryInvitation() {
  if (claimingLotteryInvitation || !authStore.isAuthenticated) return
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

// main.ts applies the site theme before mounting. Apply it again when the public
// settings bring a different one (first fetch without injected config, or a save).
// An unchanged theme is left alone so an admin's live preview is not overwritten;
// the light/dark class is only reset when the site default mode itself changed.
const { theme: appliedSiteTheme } = useSiteTheme()
watch(
  () => JSON.stringify(normalizeSiteTheme(appStore.cachedPublicSettings)),
  (next) => {
    if (next === JSON.stringify(appliedSiteTheme.value)) return
    const theme = normalizeSiteTheme(appStore.cachedPublicSettings)
    applySiteTheme(theme, { colorMode: theme.theme_default_mode !== appliedSiteTheme.value.theme_default_mode })
  }
)

// Watch for site settings changes and update favicon/title
watch(
  () => appStore.siteLogo,
  (newLogo) => {
    if (newLogo) {
      updateFavicon(BRAND_FAVICON)
    }
  },
  { immediate: true }
)

watch(
  [
    () => route.fullPath,
    () => locale.value,
    () => route.meta.title,
    () => route.meta.titleKey,
    () => appStore.siteName,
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
  if (document.visibilityState === 'visible' && authStore.isAuthenticated) {
    void claimLotteryInvitation()
    announcementStore.fetchAnnouncements(false, 60_000)
    supportTicketStore.refresh()
  }
}

// Public settings may arrive after login; fetch the ticket badge once they say the feature is on.
watch(
  () => appStore.cachedPublicSettings?.support_ticket_enabled,
  (enabled) => {
    if (enabled && authStore.isAuthenticated) supportTicketStore.refresh(true)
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
  [() => authStore.isAuthenticated, () => authStore.sessionIdentity, () => authStore.user?.id, subscriptionFeatureEnabled],
  ([authenticated, identity, userId, enabled]) => {
    if (authenticated && identity && userId && enabled) startSubscriptionSync()
    else subscriptionStore.clear()
  },
  { immediate: true }
)

watch(
  () => authStore.isAuthenticated,
  (isAuthenticated, oldValue) => {
    if (isAuthenticated) {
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
        setTimeout(() => announcementStore.fetchAnnouncements(true), 3000)
      } else {
        // Page refresh restore (oldValue was undefined)
        announcementStore.fetchAnnouncements()
      }

      // Support ticket badge (skips itself while the feature is off)
      supportTicketStore.refresh(true)

      // Register visibility change listener
      document.addEventListener('visibilitychange', onVisibilityChange)
    } else {
      // User logged out: clear data and stop polling
      announcementStore.reset()
      adminComplianceStore.reset()
      supportTicketStore.reset()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  },
  { immediate: true }
)

// Route change trigger (throttled by store; skip initial navigation which is already handled by auth watcher)
router.afterEach((_to, from) => {
  if (from.matched.length > 0 && authStore.isAuthenticated) {
    announcementStore.fetchAnnouncements()
    supportTicketStore.refresh()
  }
})

onBeforeUnmount(() => {
  removeBeforeResolve()
  removeAfterEach()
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
  <div v-if="!centralIdentityChanged" class="app-viewport" data-prism-pointer-surface>
    <NavigationProgress />
    <div v-if="spectrum && scene !== 'eco'" class="app-sky" :data-overview="route.path === '/dashboard'" aria-hidden="true">
      <PrismSkyline :palette="palette" :scene="scene" />
    </div>
    <RouterView />
    <CompanionWorld v-if="showCompanions" :page="companionPageKey" :palette="palette" />
    <Toast />
    <AnnouncementPopup />
    <AdminComplianceDialog />
  </div>
  <section v-if="centralAccountEnabled && (centralSessionError || centralIdentityChanged)" class="fixed bottom-4 right-4 z-[100] flex max-w-[calc(100%-2rem)] items-center gap-4 rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-900 shadow-sm dark:border-dark-700 dark:bg-dark-900 dark:text-white" role="status" aria-live="polite" :aria-busy="centralChecking">
    <p>{{ centralSessionError || '账号身份已变化，正在重新加载…' }}</p>
    <button v-if="centralSessionError && !centralChecking && !centralIdentityChanged" type="button" class="btn btn-primary" @click="retryAccountCheck">重试连接</button>
  </section>
  <section v-else-if="routeLoadFailure" class="fixed bottom-4 right-4 z-[100] flex max-w-[calc(100%-2rem)] items-center gap-4 rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-900 shadow-sm dark:border-dark-700 dark:bg-dark-900 dark:text-white" role="status" aria-live="polite" :aria-busy="routeLoadRetrying">
    <p v-if="routeLoadFailure.invalidModule">{{ routeRecoveryCopy.invalid }}</p>
    <p v-else>{{ routeLoadFailure.updateAvailable ? routeRecoveryCopy.updated : routeRecoveryCopy.failed }}</p>
    <button type="button" class="btn btn-primary shrink-0" :disabled="routeLoadRetrying" @click="retryRouteLoad(router)">{{ routeLoadFailure.updateAvailable || routeLoadFailure.invalidModule ? routeRecoveryCopy.reload : routeRecoveryCopy.retry }}</button>
  </section>
</template>

<style>
html[data-prism-root='obsidian'], html[data-prism-root='obsidian'] body { background-color: #0e0e11; color: #efeff6; }
html[data-prism-root='charcoal'], html[data-prism-root='charcoal'] body { background-color: #141413; color: #f0eae0; }
html[data-prism-root='crystal'], html[data-prism-root='crystal'] body { background-color: #f4f7fb; color: #232936; }
html[data-prism-root='alabaster'], html[data-prism-root='alabaster'] body { background-color: #f6f4ee; color: #27251f; }
.app-viewport { isolation: isolate; min-height: 100svh; }
.app-viewport:has(.empty-state[role="alert"]) > .companion-world { display: none; }
.app-sky { display: none; position: fixed; inset: 0; z-index: -1; pointer-events: none; overflow: hidden; }
.app-viewport:has(.spectrum-shell) > .app-sky { display: block; }
.app-viewport:has(.app-sky .prism-skyline) .spectrum-shell.prism-shell.console-frame { background: transparent; }
.app-sky .prism-skyline.ag-v2-stage { background: var(--background); }
.app-sky .prism-skyline .ag-v2-ripple-backdrop { opacity: .42; }
.app-sky[data-overview='true'] .prism-skyline .ag-v2-ripple-backdrop { opacity: .88; }
.app-sky .ag-cs-ripple-canvas { mask-image: linear-gradient(to bottom, #000 18%, #000b 46%, #0004 76%, transparent 100%); }
.app-sky .ag-v2-brand-glow { mask-image: linear-gradient(to bottom, #000 30%, #0006 68%, transparent 100%); }
.app-sky .ag-v2-brand-glow { opacity: .72; }
@media (prefers-reduced-transparency: reduce), (forced-colors: active) {
  .app-viewport .app-sky .ag-v2-ripple-backdrop { display: none; }
}
@media (prefers-reduced-motion: no-preference) {
  ::view-transition-group(root) { animation-duration: 190ms; }
  ::view-transition-old(root) { animation: console-depart 150ms cubic-bezier(.4,0,.2,1) both; mix-blend-mode: normal; }
  ::view-transition-new(root) { animation: console-arrive 190ms cubic-bezier(.2,.75,.25,1) both; mix-blend-mode: normal; }
}
@keyframes console-depart { from { opacity: 1; } to { opacity: 0; } }
@keyframes console-arrive { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
</style>
