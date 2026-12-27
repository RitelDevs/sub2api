// Adapted from kiss-kedaya/sub2api 672e62f2af972cd9aba3d645be4dd0aa8f72f729.
// This SPA has no Nuxt runtime or subsite scopes.
export type LocaleScope = 'core' | 'personal' | 'console' | 'admin' | 'supplier'
type LocaleCode = 'en' | 'zh' | 'zh-Hant-HK'

const PUBLIC_CORE_PATHS = new Set([
  '/', '/home', '/login', '/register', '/forgot-password', '/reset-password',
  '/setup', '/auth/callback', '/auth/linuxdo/callback', '/auth/oidc/callback',
  '/auth/github/callback', '/auth/google/callback', '/auth/wechat/callback',
  '/terms', '/privacy'
])

const PERSONAL_PATHS = new Set(['/dashboard', '/keys', '/usage'])

export function resolveRouteLocaleScopes(path: string, authenticated: boolean, administrator: boolean): LocaleScope[] {
  if (/^\/supplier(?:\/|$)/i.test(path)) return ['core', 'supplier']
  // The management navigation and feature search also use the supplier title on other pages.
  if ((authenticated && administrator) || /^\/admin\/suppliers(?:\/|$)/i.test(path)) {
    return ['core', 'console', 'admin', 'supplier']
  }
  if (PERSONAL_PATHS.has(path)) return ['core', 'personal']
  // Unknown/new routes default to the console catalogue, preserving future pages.
  if (authenticated || !PUBLIC_CORE_PATHS.has(path)) return ['core', 'console']
  return ['core']
}

export function createLocaleScopeLoader(load: (locale: LocaleCode, scope: LocaleScope) => Promise<void>) {
  const state = {
    loadedScopes: new Map<LocaleCode, Set<LocaleScope>>(),
    inflight: new Map<string, Promise<void>>()
  }
  let active = new Set<LocaleScope>(['core'])
  let pending: Set<LocaleScope> | undefined

  // Port of loadSingleScope from the source commit. The callback replaces
  // Nuxt's request-local composer and module table; caching/retry stays intact.
  async function loadSingleScope(
    locale: LocaleCode,
    scope: LocaleScope
  ): Promise<void> {
    let loadedForLocale = state.loadedScopes.get(locale)
    if (!loadedForLocale) {
      loadedForLocale = new Set()
      state.loadedScopes.set(locale, loadedForLocale)
    }
    if (loadedForLocale.has(scope)) return

    const inflightKey = `scope:${scope}:${locale}`
    const existing = state.inflight.get(inflightKey)
    if (existing) return existing

    const task = (async () => {
      await load(locale, scope)
      loadedForLocale!.add(scope)
    })()

    state.inflight.set(inflightKey, task)
    try {
      await task
    } finally {
      if (state.inflight.get(inflightKey) === task) {
        state.inflight.delete(inflightKey)
      }
    }
  }

  function switchingScopes() {
    return pending ? new Set([...active, ...pending]) : active
  }

  async function ensureActive(locale: LocaleCode): Promise<void> {
    // A locale change can overlap the next route's navigation guard.
    do {
      await Promise.all([...switchingScopes()].map(scope => loadSingleScope(locale, scope)))
    } while ([...switchingScopes()].some(scope => !state.loadedScopes.get(locale)?.has(scope)))
  }

  function finishNavigation(success: boolean) {
    if (success && pending) active = pending
    pending = undefined
  }

  return {
    ensureActive,
    finishNavigation,
    async ensure(locale: LocaleCode, scopes: LocaleScope[], activate: 'loaded' | 'navigation' = 'loaded') {
      const required = new Set<LocaleScope>(['core', ...scopes])
      pending = required
      try {
        await Promise.all([...required].map(scope => loadSingleScope(locale, scope)))
      } catch (error) {
        if (pending === required) finishNavigation(false)
        throw error
      }
      // Route components can still fail or be cancelled after their translations load.
      if (pending === required && activate === 'loaded') finishNavigation(true)
    }
  }
}
