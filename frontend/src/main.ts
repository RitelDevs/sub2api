import { redirectConsoleAlias, centralAccountEnabled } from '@/utils/accountConfig'
import { centralLogin } from '@/utils/centralAccount'
import { useAuthStore } from '@/stores/auth'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import i18n, { getLocale, initI18n } from './i18n'
import { resolveRouteLocaleScopes } from './i18n/scopes'
import { useAppStore } from '@/stores/app'
import { applySiteTheme } from '@/composables/useSiteTheme'
import { updateFavicon, BRAND_NAME, BRAND_FAVICON } from '@/utils/branding'
import { isIOSDevice } from '@/utils/device'
import { initializeTheme } from '@/composables/useTheme'
import './style.css'
import './styles/open-workspace.css'
import './styles/startup.css'
import { createStartupRecovery } from '@/utils/startupRecovery'
import { isChunkLoadFailure, reportRouteLoadFailure, routeLoadFailure } from '@/utils/routeLoadRecovery'

function initIOSViewportZoomFix() {
  // iOS Safari 在输入框字号小于 16px 时聚焦会自动放大页面，且失焦后不会恢复。
  // 限制 maximum-scale 可阻止该行为；iOS 10+ 用户仍可双指手动缩放，不影响可访问性。
  // 仅在 iOS 设备上注入，避免影响 Android Chrome 的手动缩放能力。
  if (!isIOSDevice()) return

  const viewport = document.querySelector('meta[name="viewport"]')
  if (!viewport) return

  const content = viewport.getAttribute('content') || ''
  if (/maximum-scale/i.test(content)) return
  viewport.setAttribute('content', `${content}, maximum-scale=1.0`)
}

function initVitePreloadErrorRecovery() {
  const failedImports = new WeakSet<Error>()
  window.addEventListener('vite:preloadError', event => {
    const error = (event as Event & { payload?: unknown }).payload
    if (!(error instanceof Error) || !isChunkLoadFailure(error)) return

    // Let the router keep the intended URL and the current page's drafts.
    // Background prefetch failures are caught by the prefetcher.
    if (document.querySelector('#app[data-v-app]')) {
      failedImports.add(error)
      return
    }

    // Before mount, recover a stale entry only for a confirmed missing asset.
    // Transient failures and corrupt modules still belong to startup recovery.
    const asset = /^Unable to preload (?:CSS|module) for (\/assets\/\S+)$/.exec(error.message)?.[1]
    if (!asset || navigator.onLine === false || document.visibilityState === 'hidden') return
    const entries = performance.getEntriesByName?.(new URL(asset, location.origin).href, 'resource')
    const last = entries?.[entries.length - 1]
    if (!last || !('responseStatus' in last) || last.responseStatus !== 404) return
    try {
      const reloadKey = 'chunk_reload_attempted'
      const now = Date.now()
      if (now - Number(sessionStorage.getItem(reloadKey)) <= 10000) return
      sessionStorage.setItem(reloadKey, String(now))
    } catch {
      return
    }
    window.location.reload()
  })

  // Lazy imports outside a navigation can fail without reaching router.onError.
  window.addEventListener('unhandledrejection', event => {
    if (failedImports.has(event.reason) && !routeLoadFailure.value) {
      void reportRouteLoadFailure(event.reason, router.currentRoute.value.fullPath)
    }
  })
}

function setupApplication() {
  // Apply theme class globally before app mount to keep all routes consistent.
  initializeTheme()
  initIOSViewportZoomFix()
  initVitePreloadErrorRecovery()

  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)

  // Initialize settings from injected config BEFORE mounting (prevents flash)
  // This must happen after pinia is installed but before router and i18n
  const appStore = useAppStore()
  appStore.initFromInjectedConfig()
  // Site theme (colors, radius, font) and the light/dark class, before the first paint.
  // The visitor's saved choice (localStorage "theme") wins over the site default mode.
  applySiteTheme(appStore.cachedPublicSettings, { colorMode: true })

  // Set document title immediately after config is loaded
  document.title = BRAND_NAME
  updateFavicon(BRAND_FAVICON)

  // Everything above is installed once. Only read-only initialization and the
  // initial navigation below can be resumed after a temporary connection failure.
  let localeReady = false
  let routerInstalled = false
  let routeReady = false
  let mounted = false

  return async (whenActive: () => Promise<void>) => {
    if (mounted) return
    await whenActive()
    const initialRoute = router.resolve(router.options.history.location)
    // Route records contain lazy component imports. Warm only this document's
    // matched modules while checking identity; component setup and business
    // requests still wait for the authenticated navigation and mount below.
    if (!routerInstalled) {
      for (const record of initialRoute.matched) {
        const component = record.components?.default
        if (typeof component === 'function') {
          void (component as () => Promise<unknown>)().catch(() => {
            // The real navigation owns loading errors and recovery.
          })
        }
      }
    }
    // These reads are independent. When a returning Central Account visitor has a recent
    // anonymous shell hint on a primary user console route, mount the neutral UI shell
    // immediately (zero PII/balance) and verify the central session in parallel.
    const authStore = useAuthStore(pinia)
    const canWarmShell = centralAccountEnabled && ['/dashboard', '/usage', '/keys'].includes(initialRoute.path)
    const hasWarmShell = canWarmShell && authStore.restoreCentralShellSnapshot()
    if (hasWarmShell) {
      void authStore.initializeCentralAuth({
        onUnauthenticated: () => {
          if (router.currentRoute.value.meta.requiresAuth !== false) {
            centralLogin(router.currentRoute.value.fullPath)
          }
        }
      }).catch(() => {
        // centralAccount surfaces retry state in App.vue without dropping the mounted neutral shell.
      })
    }
    const initialization = await Promise.allSettled([
      (async () => {
        if (localeReady) return
        // The navigation guard adds role-specific messages after authentication.
        await initI18n(resolveRouteLocaleScopes(initialRoute.path, authStore.isAuthenticated, authStore.isAdmin))
        app.use(i18n)
        localeReady = true
      })(),
      centralAccountEnabled && !hasWarmShell ? authStore.initializeCentralAuth() : Promise.resolve()
    ])
    for (const result of initialization) {
      if (result.status === 'rejected') throw result.reason
    }

    await whenActive()
    if (!routerInstalled) {
      routerInstalled = true
      app.use(router)
      await router.isReady()
      routeReady = true
    } else if (!routeReady) {
      // isReady() alone would wait forever after a rejected first navigation.
      // Retry that navigation on the same URL, keeping the router installation.
      const failure = await router.replace(router.options.history.location)
      if (failure) throw failure
      await router.isReady()
      routeReady = true
    }

    await whenActive()
    app.mount('#app')
    mounted = true
  }
}

function startApplication() {
  // Paint the neutral shell before any async session/locale initialization.
  // Defer setup to the first attempt so synchronous setup failures also reach it.
  let setup: Promise<ReturnType<typeof setupApplication>> | undefined
  const root = document.getElementById('app')
  if (root) {
    const recovery = createStartupRecovery({
      root,
      locale: getLocale(),
      finish: async whenActive => {
        setup ??= Promise.resolve().then(setupApplication)
        const finish = await setup
        await finish(whenActive)
      }
    })
    void recovery.retry()
  }
}

function hasUsableStylesheet(link: HTMLLinkElement): boolean {
  try {
    return Boolean(link.sheet?.cssRules.length)
  } catch {
    return Boolean(link.sheet)
  }
}

if (!redirectConsoleAlias()) {
  // The entry script can run before the stylesheet's load/error event. Keep
  // the standalone recovery view in place until the base styles are usable.
  const style = document.querySelector<HTMLLinkElement>('head link[rel="stylesheet"][href^="/assets/"]')
  if (!style || hasUsableStylesheet(style)) startApplication()
  else style.addEventListener('load', () => {
    if (hasUsableStylesheet(style)) startApplication()
  }, { once: true })
}
