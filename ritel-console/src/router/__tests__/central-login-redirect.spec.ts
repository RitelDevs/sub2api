import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { RouterView, type NavigationGuard, type RouteLocationNormalized, type RouteLocationRaw } from 'vue-router'
import { i18n } from '@/i18n'

const state = vi.hoisted(() => ({
  central: true,
  backendModeEnabled: false,
  guard: null as NavigationGuard | null,
  auth: {
    user: null as { supplier_id: number } | null,
    isAuthenticated: true,
    isAdmin: false,
    isObserver: false,
    checkAuth: vi.fn(),
    initializeCentralAuth: vi.fn().mockResolvedValue(undefined),
  },
  centralLogin: vi.fn(),
}))

vi.mock('vue-router', async importOriginal => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    createRouter: (options: Parameters<typeof actual.createRouter>[0]) => {
      const router = actual.createRouter(options)
      const beforeEach = router.beforeEach.bind(router)
      router.beforeEach = guard => {
        state.guard = guard
        return beforeEach(guard)
      }
      return router
    },
  }
})
vi.mock('@/utils/accountConfig', async importOriginal => ({
  ...await importOriginal<typeof import('@/utils/accountConfig')>(),
  get centralAccountEnabled() { return state.central },
  accountOrigin: 'https://account.example.test',
  accountPageURL: vi.fn(),
}))
// Exercise the existing safety policy; only the external login side effect is mocked.
vi.mock('@/utils/centralAccount', async importOriginal => ({
  ...await importOriginal<typeof import('@/utils/centralAccount')>(),
  centralLogin: state.centralLogin,
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => state.auth }))
vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ siteName: 'Sub2API', cachedPublicSettings: null, backendModeEnabled: state.backendModeEnabled }),
}))
vi.mock('@/stores/adminSettings', () => ({ useAdminSettingsStore: () => ({ customMenuItems: [] }) }))
vi.mock('@/composables/useNavigationLoading', () => ({
  useNavigationLoadingState: () => ({ startNavigation: vi.fn(), endNavigation: vi.fn() }),
}))
vi.mock('@/composables/useRoutePrefetch', () => ({ useRoutePrefetch: () => ({ triggerPrefetch: vi.fn() }) }))

let router: typeof import('@/router')['default']
async function visit(target: RouteLocationRaw) {
  const to = router.resolve(target)
  const from = router.resolve('/usage')
  const next = vi.fn()
  await state.guard!(to as RouteLocationNormalized, from as RouteLocationNormalized, next)
  expect(next).toHaveBeenCalledOnce()
  return next
}

function loginRedirect(redirect?: string | null | string[], path = '/login') {
  return visit({ path, query: redirect === undefined ? {} : { redirect } })
}

beforeAll(async () => { router = (await import('@/router')).default })
beforeEach(() => {
  state.central = true
  state.backendModeEnabled = false
  state.auth.user = null
  state.auth.isAuthenticated = true
  state.auth.isAdmin = false
  state.auth.isObserver = false
  state.centralLogin.mockClear()
  localStorage.clear()
})

describe('supplier invitation at the central account entry', () => {
  it('renders the local notice without exposing the token or handing off other parameters', async () => {
    state.auth.isAuthenticated = false
    i18n.global.locale.value = 'zh'
    await router.push('/ReGiStEr/?supplier_invite=opaque&aff=REF&invite=ONE&redirect=/keys%3Fsupplier_invite%3Dopaque#opaque')
    expect(state.centralLogin).not.toHaveBeenCalled()
    expect(router.currentRoute.value.fullPath).toBe('/register?supplier_invite')
    expect(router.currentRoute.value.redirectedFrom).toBeUndefined()
    expect(router.options.history.location).toBe('/register?supplier_invite')
    expect(localStorage.getItem('affiliate_referral_code')).toBeNull()

    const wrapper = mount(RouterView, { global: {
      plugins: [router, i18n], stubs: { AuthLayout: { template: '<main><slot /></main>' } },
    } })
    try {
      expect(wrapper.get('[role="alert"]').text()).toContain('统一账号暂不支持供应商邀请')
      expect(wrapper.find('form').exists()).toBe(false)
      expect(wrapper.html()).not.toContain('opaque')
      expect(state.centralLogin).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
    }
  })

  it.each([
    { path: '/register?supplier_invite=&redirect=/keys', signedIn: true, supplier: false, backend: false },
    { path: '/REGISTER/?supplier_invite=a&supplier_invite=b&redirect=/supplier/usage', signedIn: true, supplier: true, backend: false },
    { path: '/login?supplier_invite=opaque', signedIn: true, supplier: true, backend: true },
    { path: '/register?supplier_invite=opaque', signedIn: false, supplier: false, backend: true },
    { path: '/LOGIN/?redirect=%2FREGISTER%2F%3Fsupplier_invite%3Dopaque', signedIn: false, supplier: false, backend: false },
  ])('keeps the invitation local for $path', async ({ path, signedIn, supplier, backend }) => {
    state.auth.isAuthenticated = signedIn
    state.auth.user = supplier ? { supplier_id: 7 } : null
    state.backendModeEnabled = backend
    const next = await visit(path)
    const target = next.mock.calls[0][0]
    expect(target).toMatchObject({ replace: true })
    expect(router.resolve(target).fullPath).toBe('/register?supplier_invite')
    expect(await visit(target)).toHaveBeenCalledWith()
    expect(state.centralLogin).not.toHaveBeenCalled()
  })

  it('keeps the native invitation route intact', async () => {
    state.central = false
    state.auth.isAuthenticated = false
    expect(await visit('/register?supplier_invite=native&aff=REF')).toHaveBeenCalledWith()
    expect(state.centralLogin).not.toHaveBeenCalled()
  })
})

describe('authenticated central login continuation', () => {
  it.each([
    '/keys',
    '/keys?group=2&search=a%2Fb#new-key',
    '/usage?range=week#requests',
    '/app-oauth/authorize?client_id=editor&redirect_uri=https%3A%2F%2Fexample.test%2Fcallback&state=return',
    '/admin/accounts?status=active#table',
  ])('honors the safe explicit business target %s', async target => {
    expect(await loginRedirect(target)).toHaveBeenCalledWith(target)
    expect(state.centralLogin).not.toHaveBeenCalled()
  })

  it.each([
    { admin: false, observer: false, fallback: '/dashboard' },
    { admin: true, observer: false, fallback: '/admin/dashboard' },
    { admin: false, observer: true, fallback: '/admin/accounts' },
  ])('uses the role default for missing or rejected targets: $fallback', async role => {
    state.auth.isAdmin = role.admin
    state.auth.isObserver = role.observer
    for (const target of [
      undefined, null, '', ['/keys', '/usage'],
      'https://evil.example/keys', '//evil.example/keys',
      'javascript:alert(1)', 'keys', '/\\evil.example/keys', '/keys\n',
      '/login', '/login?redirect=/keys#again', '/LOGIN', '/login/',
      '/register?aff=ref', '/REGISTER/', '/auth/oauth/callback?code=fake',
      '/auth/callback?code=fake', '/forgot-password', '/reset-password', '/email-verify',
      '/usage/../login?redirect=/keys',
    ]) {
      expect(await loginRedirect(target), String(target)).toHaveBeenCalledWith(role.fallback)
    }
  })

  it.each([
    { admin: true, observer: false },
    { admin: false, observer: true },
  ])('respects an explicit user target even when a privileged role has a different default: %j', async role => {
    state.auth.isAdmin = role.admin
    state.auth.isObserver = role.observer
    expect(await loginRedirect('/keys?group=2#new-key')).toHaveBeenCalledWith('/keys?group=2#new-key')
  })

  it('keeps register continuations safe and does not re-enter central login', async () => {
    expect(await loginRedirect('/keys?group=2#new-key', '/register')).toHaveBeenCalledWith('/keys?group=2#new-key')
    expect(state.centralLogin).not.toHaveBeenCalled()
  })
})

describe('unchanged login branches', () => {
  it.each(['/register', '/REGISTER/'])('preserves ordinary central registration and return paths at %s', async path => {
    state.auth.isAuthenticated = false
    const redirect = '/keys?group=2#new-key'
    expect(await visit({ path, query: { redirect, promo: 'SAVE', aff_code: 'REF', invitation_code: 'ONE' } })).toHaveBeenCalledWith(false)
    expect(state.centralLogin.mock.calls).toEqual([[redirect, {
      mode: 'register', fields: { promo: 'SAVE', aff: 'REF', invite: 'ONE' },
    }]])
    state.auth.isAuthenticated = true
    expect(await loginRedirect(redirect, path)).toHaveBeenCalledWith(redirect)
    state.auth.user = { supplier_id: 7 }
    expect(await loginRedirect('/supplier/usage', path)).toHaveBeenCalledWith('/supplier/usage')
    expect(state.centralLogin).toHaveBeenCalledOnce()
  })

  it('still delegates an unauthenticated central visitor to central login', async () => {
    state.auth.isAuthenticated = false
    expect(await loginRedirect('/keys?group=2#new-key')).toHaveBeenCalledWith(false)
    expect(state.centralLogin).toHaveBeenCalledWith('/keys?group=2#new-key')
  })

  it.each([
    { admin: false, observer: false, fallback: '/dashboard' },
    { admin: true, observer: false, fallback: '/admin/dashboard' },
    { admin: false, observer: true, fallback: '/admin/accounts' },
  ])('preserves legacy authenticated login behavior: $fallback', async role => {
    state.central = false
    state.auth.isAdmin = role.admin
    state.auth.isObserver = role.observer
    expect(await loginRedirect('/keys?group=2#new-key')).toHaveBeenCalledWith(role.fallback)
    expect(state.centralLogin).not.toHaveBeenCalled()
  })
})
