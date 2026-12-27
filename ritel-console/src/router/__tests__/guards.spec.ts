import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NavigationGuard, RouteLocationNormalized } from 'vue-router'

const state = vi.hoisted(() => ({
  guard: null as NavigationGuard | null,
  auth: {
    checkAuth: vi.fn(),
    user: null as { supplier_id?: number } | null,
    isAuthenticated: false,
    isAdmin: false,
    isObserver: false,
    canManageAccounts: false,
    isSimpleMode: false,
    hasPendingAuthSession: false,
  },
  app: {
    siteName: 'Sub2API',
    backendModeEnabled: false,
    publicSettingsLoaded: true,
    cachedPublicSettings: {},
  },
  getSetupStatus: vi.fn(),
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
vi.mock('@/api/setup', () => ({ getSetupStatus: state.getSetupStatus }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => state.auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => state.app }))
vi.mock('@/stores/adminSettings', () => ({ useAdminSettingsStore: () => ({ customMenuItems: [] }) }))
vi.mock('@/stores/adminCompliance', () => ({ useAdminComplianceStore: () => ({ initialized: true }) }))
vi.mock('@/composables/useNavigationLoading', () => ({
  useNavigationLoadingState: () => ({ startNavigation: vi.fn(), endNavigation: vi.fn() }),
}))
vi.mock('@/composables/useRoutePrefetch', () => ({ useRoutePrefetch: vi.fn() }))

const anonymous = { isAuthenticated: false, isAdmin: false }
const user = { isAuthenticated: true, isAdmin: false }
const admin = { isAuthenticated: true, isAdmin: true }
const supplier = { ...user, user: { supplier_id: 7 } }
const simpleUser = { ...user, isSimpleMode: true }
const simpleAdmin = { ...admin, isSimpleMode: true }
const loginFor = (redirect: string) => ({ path: '/login', query: { redirect } })

type Case = [string, Partial<typeof state.auth>, string, unknown]

let router: typeof import('@/router')['default']
beforeAll(async () => { router = (await import('@/router')).default })
beforeEach(() => {
  Object.assign(state.auth, anonymous, { user: null, isObserver: false, canManageAccounts: false, isSimpleMode: false, hasPendingAuthSession: false })
  state.app.backendModeEnabled = false
  state.getSetupStatus.mockReset().mockResolvedValue({ needs_setup: true })
})

async function visit(auth: Partial<typeof state.auth>, path: string, redirectedFrom?: string) {
  Object.assign(state.auth, auth)
  const to = {
    ...router.resolve(path),
    redirectedFrom: redirectedFrom ? router.resolve(redirectedFrom) : undefined,
  }
  const next = vi.fn()
  await state.guard!(to as RouteLocationNormalized, router.resolve('/'), next)
  expect(next).toHaveBeenCalledOnce()
  return next.mock.calls[0]
}

describe('route guard', () => {
  it.each<Case>([
    ['anonymous', anonymous, '/supplier/accounts', loginFor('/supplier/accounts')],
    ['user', user, '/supplier', '/dashboard'],
    ['admin', admin, '/SUPPLIER/billing/', '/dashboard'],
    ['observer', { ...user, isObserver: true, canManageAccounts: true }, '/admin/suppliers', '/dashboard'],
    ['user', user, '/admin/profit-operations', '/dashboard'],
    ['admin', admin, '/admin/suppliers', undefined],
    ['admin', admin, '/admin/profit-operations', undefined],
    ['supplier', supplier, '/login', '/supplier'],
    ['supplier', supplier, '/login?redirect=/supplier/accounts', '/supplier/accounts'],
    ['supplier', supplier, '/register', '/supplier'],
    ['supplier', supplier, '/admin/suppliers', '/supplier'],
    ['supplier', supplier, '/keys', '/supplier'],
    ['supplier', supplier, '/supplier', undefined],
    ['supplier', supplier, '/supplier/usage', undefined],
    ['supplier', supplier, '/supplier/unknown', '/supplier'],
    ['anonymous', anonymous, '/dashboard', loginFor('/dashboard')],
    ['anonymous', anonymous, '/admin/dashboard', loginFor('/admin/dashboard')],
    ['anonymous', anonymous, '/login', undefined],
    ['anonymous', anonymous, '/home', undefined],
    ['user', user, '/login', '/dashboard'],
    ['user', user, '/register', '/dashboard'],
    ['user', user, '/dashboard', undefined],
    ['user', user, '/admin/dashboard', '/dashboard'],
    ['user', user, '/admin/users', '/dashboard'],
    ['admin', admin, '/login', '/admin/dashboard'],
    ['admin', admin, '/admin/dashboard', undefined],
    ['admin', admin, '/dashboard', undefined],
    ['simple-mode user', simpleUser, '/subscriptions', '/dashboard'],
    ['simple-mode user', simpleUser, '/dashboard', undefined],
    ['simple-mode user', simpleUser, '/keys', undefined],
    ['simple-mode admin', simpleAdmin, '/admin/groups', undefined],
    ['simple-mode admin', simpleAdmin, '/admin/subscriptions', '/admin/dashboard'],
  ])('%s visiting %s', async (_role, auth, path, target) => {
    expect(await visit(auth, path)).toEqual(target === undefined ? [] : [target])
  })

  it('keeps the simple-mode restriction on the billing page reached through the old /redeem link', async () => {
    expect(await visit(simpleUser, '/billing', '/redeem')).toEqual(['/dashboard'])
  })

  it.each<Case>([
    ['supplier', supplier, '/login', undefined],
    ['supplier', supplier, '/supplier', '/login'],
    ['anonymous', anonymous, '/home', '/login'],
    ['anonymous', anonymous, '/login', undefined],
    ['anonymous', anonymous, '/key-usage', undefined],
    ['anonymous', anonymous, '/setup', undefined],
    ['anonymous', anonymous, '/auth/wechat/callback', undefined],
    ['anonymous', anonymous, '/auth/wechat/payment/callback', undefined],
    ['anonymous', anonymous, '/payment/result', undefined],
    ['anonymous', anonymous, '/email-verify', '/login'],
    ['pending-session', { ...anonymous, hasPendingAuthSession: true }, '/register', undefined],
    ['admin', admin, '/admin/dashboard', undefined],
    ['admin', admin, '/login', '/admin/dashboard'],
    ['user', user, '/dashboard', '/login'],
    ['user', user, '/login', undefined],
    ['user', user, '/key-usage', undefined],
  ])('in backend mode, %s visiting %s', async (_role, auth, path, target) => {
    state.app.backendModeEnabled = true
    expect(await visit(auth, path)).toEqual(target === undefined ? [] : [target])
  })

  it.each([
    ['anonymous', anonymous, '/login'],
    ['admin', admin, '/admin/dashboard'],
  ])('sends %s away from a completed setup', async (_role, auth, target) => {
    state.app.backendModeEnabled = true
    state.getSetupStatus.mockResolvedValue({ needs_setup: false })
    expect(await visit(auth, '/setup')).toEqual([target])
  })
})
