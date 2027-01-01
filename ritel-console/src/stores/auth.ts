/**
 * Authentication Store
 * Manages user authentication state, login/logout, token refresh, and token persistence
 */

import { centralAccountEnabled } from '@/utils/accountConfig'
import { initializeCentralAccount, centralSessionUID, logoutCentralAccount, markCentralUnavailable, type CentralSession } from '@/utils/centralAccount'
import { defineStore } from 'pinia'
import { ref, computed, readonly, watch } from 'vue'
import { setViewCacheScope } from '@/utils/viewCache'
import { keyAccessRevision } from '@/api/batchImageKeys'
import { clearAuthToken, getStoredUserID } from '@/api/tokenRefresh'
import { useTeamsStore } from '@/stores/teams'
import { authAPI, isTotp2FARequired, passkeyAPI, type LoginResponse } from '@/api'
import type {
  User,
  LoginRequest,
  RegistrationCodes,
  RegisterRequest,
  AuthResponse,
  ActionCaptchaRequestProof
} from '@/types'

const AUTH_TOKEN_KEY = 'auth_token'
const AUTH_USER_KEY = 'auth_user'
const LEGACY_CENTRAL_SHELL_USER_KEY = 'ritel_central_shell_user'
const CENTRAL_SHELL_HINT_KEY = 'ritel_central_shell_hint'
const CENTRAL_SHELL_MAX_AGE_MS = 24 * 60 * 60 * 1000
const REFRESH_TOKEN_KEY = 'refresh_token'
const TOKEN_EXPIRES_AT_KEY = 'token_expires_at' // 存储过期时间戳而非有效期
const PENDING_AUTH_SESSION_KEY = 'pending_auth_session'
const AUTO_REFRESH_INTERVAL = 60 * 1000 // 60 seconds for user data refresh
const TOKEN_REFRESH_BUFFER = 120 * 1000 // 120 seconds before expiry to refresh token

type PendingAuthTokenField = 'pending_auth_token' | 'pending_oauth_token'

interface PendingAuthSessionSummary {
  token: string
  token_field: PendingAuthTokenField
  provider: string
  redirect?: string
  adoption_required?: boolean
  suggested_display_name?: string
  suggested_avatar_url?: string
}

function normalizePendingAuthTokenField(value: unknown): PendingAuthTokenField {
  return value === 'pending_oauth_token' ? 'pending_oauth_token' : 'pending_auth_token'
}

function getPersistedPendingAuthSession(): PendingAuthSessionSummary | null {
  const raw = localStorage.getItem(PENDING_AUTH_SESSION_KEY)
  if (!raw) {
    return null
  }

  try {
    const parsed = JSON.parse(raw) as Partial<PendingAuthSessionSummary> | null
    const provider = typeof parsed?.provider === 'string' ? parsed.provider.trim() : ''
    if (!provider) {
      localStorage.removeItem(PENDING_AUTH_SESSION_KEY)
      return null
    }
    return {
      token: typeof parsed?.token === 'string' ? parsed.token : '',
      token_field: normalizePendingAuthTokenField(parsed?.token_field),
      provider,
      redirect: typeof parsed?.redirect === 'string' ? parsed.redirect : undefined,
      adoption_required: typeof parsed?.adoption_required === 'boolean' ? parsed.adoption_required : undefined,
      suggested_display_name: typeof parsed?.suggested_display_name === 'string' ? parsed.suggested_display_name : undefined,
      suggested_avatar_url: typeof parsed?.suggested_avatar_url === 'string' ? parsed.suggested_avatar_url : undefined
    }
  } catch {
    localStorage.removeItem(PENDING_AUTH_SESSION_KEY)
    return null
  }
}

function persistPendingAuthSession(session: PendingAuthSessionSummary): void {
  localStorage.setItem(PENDING_AUTH_SESSION_KEY, JSON.stringify(session))
}

function clearPendingAuthSessionStorage(): void {
  localStorage.removeItem(PENDING_AUTH_SESSION_KEY)
}

export const useAuthStore = defineStore('auth', () => {
  // ==================== State ====================

  const user = ref<User | null>(null)
  const token = ref<string | null>(null)
  const centralSessionAuthenticated = ref(false)
  const centralShellPending = ref(false)
  const sessionRevision = ref(0)
  let centralAuthInitialized = false
  let centralInitPromise: Promise<void> | null = null
  let centralIdentity: string | null = null
  let unauthenticatedHandler: (() => void) | undefined
  const sessionIdentity = computed(() => centralAccountEnabled
    ? centralSessionAuthenticated.value && user.value ? `central:${user.value.id}:${sessionRevision.value}` : null
    : token.value ? `native:${sessionRevision.value}` : null)
  const refreshTokenValue = ref<string | null>(null)
  const tokenExpiresAt = ref<number | null>(null) // 过期时间戳（毫秒）
  const runMode = ref<'standard' | 'simple'>('standard')
  const pendingAuthSession = ref<PendingAuthSessionSummary | null>(null)
  // One return from email verification. Keep invitation codes out of new URLs and persistent storage.
  const registrationPrefill = ref<RegistrationCodes | null>(null)
  let refreshIntervalId: ReturnType<typeof setInterval> | null = null
  let tokenRefreshTimeoutId: ReturnType<typeof setTimeout> | null = null
  let authSessionGeneration = 0
  let rotatingToken = false
  let profileRequest = 0
  let appliedProfileRequest = 0

  function persistCentralShellHint(uid: string | null, profile: User): void {
    if (!centralAccountEnabled || !uid || uid !== `sub2api:${profile.id}`) return
    try {
      localStorage.removeItem(LEGACY_CENTRAL_SHELL_USER_KEY)
      localStorage.setItem(CENTRAL_SHELL_HINT_KEY, JSON.stringify({
        v: 1,
        savedAt: Date.now()
      }))
    } catch { /* Storage unavailable; session remains functional in memory. */ }
  }

  function clearCentralShellSnapshot(): void {
    try {
      localStorage.removeItem(LEGACY_CENTRAL_SHELL_USER_KEY)
      localStorage.removeItem(CENTRAL_SHELL_HINT_KEY)
    } catch { /* Ignore */ }
  }

  function restoreCentralShellSnapshot(): boolean {
    if (!centralAccountEnabled) return false
    try { localStorage.removeItem(LEGACY_CENTRAL_SHELL_USER_KEY) } catch { /* Ignore */ }
    if (centralAuthInitialized || centralSessionAuthenticated.value || centralShellPending.value) {
      return centralSessionAuthenticated.value || centralShellPending.value
    }
    try {
      const raw = localStorage.getItem(CENTRAL_SHELL_HINT_KEY)
      if (!raw) return false
      const parsed = JSON.parse(raw) as { v?: number; savedAt?: number } | null
      if (
        !parsed ||
        typeof parsed.savedAt !== 'number' ||
        Date.now() - parsed.savedAt > CENTRAL_SHELL_MAX_AGE_MS
      ) {
        clearCentralShellSnapshot()
        return false
      }
      clearAuthToken()
      clearPendingAuthSessionStorage()
      centralShellPending.value = true
      return true
    } catch {
      clearCentralShellSnapshot()
      return false
    }
  }

  // Invalidate outstanding reads even if the same account returns in one tick.
  watch([token, () => user.value?.id], ([access, id], [previousAccess, previousId]) => {
    if (rotatingToken && id === previousId) return
    authSessionGeneration++
    if (access && previousAccess && access !== previousAccess) sessionRevision.value++
    if (id === previousId) return
    keyAccessRevision.value++
    useTeamsStore().clear()
    setViewCacheScope(`${id ?? 'anonymous'}:${typeof location === 'undefined' ? '' : location.origin}`)
  }, { flush: 'sync' })

  // ==================== Computed ====================

  const isAuthenticated = computed(() => {
    return centralAccountEnabled
      ? centralSessionAuthenticated.value && !!user.value
      : !!token.value && !!user.value
  })

  const isAdmin = computed(() => {
    return user.value?.role === 'admin'
  })

  const isObserver = computed(() => user.value?.role === 'observer')
  const canManageAccounts = computed(() => isAdmin.value || isObserver.value)

  const isSimpleMode = computed(() => runMode.value === 'simple')
  const hasPendingAuthSession = computed(() => pendingAuthSession.value !== null)

  // ==================== Actions ====================

  /**
   * Initialize auth state from localStorage
   * Call this on app startup to restore session
   * Also starts auto-refresh and immediately fetches latest user data
   */
  async function initializeCentralAuth(options?: { onUnauthenticated?: () => void }): Promise<void> {
    if (options?.onUnauthenticated) unauthenticatedHandler = options.onUnauthenticated
    if (!centralAccountEnabled || centralAuthInitialized) return
    if (centralInitPromise) return centralInitPromise
    try { localStorage.removeItem(LEGACY_CENTRAL_SHELL_USER_KEY) } catch { /* Ignore */ }
    // A new central build must never inherit a legacy bearer or pending OAuth token.
    if (!centralSessionAuthenticated.value && !centralShellPending.value) clearAuth()
    centralInitPromise = initializeCentralAccount(async (session: CentralSession) => {
      const identity = session.user?.uid ?? null
      const wasPendingShell = centralShellPending.value
      if (centralAuthInitialized && centralIdentity !== null && identity !== centralIdentity) {
        clearAuth()
        if (identity !== null && typeof location !== 'undefined') {
          location.reload()
        }
        return // The coordinator reloads to discard every identity-owned page/store.
      }
      centralIdentity = identity
      if (!session.user) {
        clearAuth()
        centralAuthInitialized = true
        if (wasPendingShell) unauthenticatedHandler?.()
        return
      }
      centralSessionAuthenticated.value = true
      try {
        await refreshUser()
        centralShellPending.value = false
        centralAuthInitialized = true
      } catch (error) {
        if (!centralSessionAuthenticated.value) {
          centralShellPending.value = false
          if (wasPendingShell) unauthenticatedHandler?.()
        }
        throw error
      }
    }).finally(() => {
      centralInitPromise = null
    })
    return centralInitPromise
  }

  function checkAuth() {
    authSessionGeneration += 1
    if (centralAccountEnabled) return
    const savedToken = localStorage.getItem(AUTH_TOKEN_KEY)
    const savedUser = localStorage.getItem(AUTH_USER_KEY)
    const savedRefreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
    const savedExpiresAt = localStorage.getItem(TOKEN_EXPIRES_AT_KEY)
    pendingAuthSession.value = getPersistedPendingAuthSession()

    if (savedToken && savedUser) {
      try {
        token.value = savedToken
        user.value = JSON.parse(savedUser)
        // Wait for the current profile before showing a site-specific annual report.
        if (user.value) delete user.value.usage_wrapped_enabled
        refreshTokenValue.value = savedRefreshToken
        tokenExpiresAt.value = savedExpiresAt ? parseInt(savedExpiresAt, 10) : null

        // The first page can observe this read without delaying navigation or retaining a user in route metadata.
        const initialProfile = refreshUser().then(() => {})
        initialProfile.catch((error) => {
          console.error('Failed to refresh user on init:', error)
        })

        // Start auto-refresh interval for user data
        startAutoRefresh()

        // Start proactive token refresh if we have refresh token and expiry info
        // Note: use !== null to handle case when tokenExpiresAt.value is 0 (expired)
        if (savedRefreshToken && tokenExpiresAt.value !== null) {
          scheduleTokenRefreshAt(tokenExpiresAt.value)
        }
        return { initialProfile }
      } catch (error) {
        console.error('Failed to parse saved user data:', error)
        clearAuth({ preservePendingAuthSession: true })
      }
    }
  }

  /**
   * Start auto-refresh interval for user data
   * Refreshes user data every 60 seconds
   */
  function startAutoRefresh(): void {
    // Clear existing interval if any
    stopAutoRefresh()

    refreshIntervalId = setInterval(() => {
      if (token.value) {
        refreshUser().catch((error) => {
          console.error('Auto-refresh user failed:', error)
        })
      }
    }, AUTO_REFRESH_INTERVAL)
  }

  /**
   * Stop auto-refresh interval
   */
  function stopAutoRefresh(): void {
    if (refreshIntervalId) {
      clearInterval(refreshIntervalId)
      refreshIntervalId = null
    }
  }

  /**
   * Schedule proactive token refresh before expiry (based on expiry timestamp)
   * @param expiresAtMs - Token expiry timestamp in milliseconds
   */
  function scheduleTokenRefreshAt(expiresAtMs: number): void {
    // Clear any existing timeout
    if (tokenRefreshTimeoutId) {
      clearTimeout(tokenRefreshTimeoutId)
      tokenRefreshTimeoutId = null
    }

    // Calculate remaining time until refresh (buffer time before expiry)
    const now = Date.now()
    const refreshInMs = Math.max(0, expiresAtMs - now - TOKEN_REFRESH_BUFFER)

    if (refreshInMs <= 0) {
      // Token is about to expire or already expired, refresh immediately
      performTokenRefresh()
      return
    }

    tokenRefreshTimeoutId = setTimeout(() => {
      performTokenRefresh()
    }, refreshInMs)
  }

  /**
   * Schedule proactive token refresh before expiry (based on expires_in seconds)
   * @param expiresInSeconds - Token expiry time in seconds from now
   */
  function scheduleTokenRefresh(expiresInSeconds: number, persistExpiry = true): void {
    const expiresAtMs = Date.now() + expiresInSeconds * 1000
    tokenExpiresAt.value = expiresAtMs
    if (persistExpiry) {
      localStorage.setItem(TOKEN_EXPIRES_AT_KEY, String(expiresAtMs))
    }
    scheduleTokenRefreshAt(expiresAtMs)
  }

  /**
   * Perform the actual token refresh
   */
  async function performTokenRefresh(): Promise<void> {
    const refreshTokenSnapshot = refreshTokenValue.value
    const userIDSnapshot = user.value?.id
    const sessionGeneration = authSessionGeneration
    if (!refreshTokenSnapshot || userIDSnapshot == null) {
      return
    }

    try {
      const response = await authAPI.refreshToken()

      if (
        authSessionGeneration !== sessionGeneration ||
        refreshTokenValue.value !== refreshTokenSnapshot ||
        user.value?.id !== userIDSnapshot ||
        getStoredUserID() !== userIDSnapshot ||
        localStorage.getItem(AUTH_TOKEN_KEY) !== response.access_token ||
        localStorage.getItem(REFRESH_TOKEN_KEY) !== response.refresh_token
      ) {
        return
      }

      // A verified rotation belongs to the same session as outstanding reads.
      rotatingToken = true
      try {
        token.value = response.access_token
      } finally {
        rotatingToken = false
      }
      refreshTokenValue.value = response.refresh_token

      // The refresh coordinator owns persistence; the store only updates memory and its timer.
      scheduleTokenRefresh(response.expires_in, false)
    } catch (error) {
      console.error('Token refresh failed:', error)
      // Don't clear auth here - the interceptor will handle 401 errors
    }
  }

  /**
   * Stop token refresh timeout
   */
  function stopTokenRefresh(): void {
    if (tokenRefreshTimeoutId) {
      clearTimeout(tokenRefreshTimeoutId)
      tokenRefreshTimeoutId = null
    }
  }

  /**
   * User login
   * @param credentials - Login credentials (email and password)
   * @returns Promise resolving to the login response (may require 2FA)
   * @throws Error if login fails
   */
  async function login(credentials: LoginRequest): Promise<LoginResponse> {
    if (centralAccountEnabled) throw new Error('Sign in and manage credentials at the account center')
    try {
      const response = await authAPI.login(credentials)

      // If 2FA is required, return the response without setting auth state
      if (isTotp2FARequired(response)) {
        return response
      }

      // Set auth state from the response
      setAuthFromResponse(response)

      return response
    } catch (error) {
      // Clear any partial state on error
      clearAuth({ preservePendingAuthSession: pendingAuthSession.value !== null })
      throw error
    }
  }

  /**
   * Complete login with 2FA code
   * @param tempToken - Temporary token from initial login
   * @param totpCode - 6-digit TOTP code
   * @returns Promise resolving to the authenticated user
   * @throws Error if 2FA verification fails
   */
  async function login2FA(tempToken: string, totpCode: string): Promise<User> {
    if (centralAccountEnabled) throw new Error('Sign in and manage credentials at the account center')
    try {
      const response = await authAPI.login2FA({ temp_token: tempToken, totp_code: totpCode })
      setAuthFromResponse(response)
      return user.value!
    } catch (error) {
      clearAuth({ preservePendingAuthSession: pendingAuthSession.value !== null })
      throw error
    }
  }

  async function loginWithPasskey(proof?: ActionCaptchaRequestProof): Promise<User> {
    if (centralAccountEnabled) throw new Error('Sign in and manage credentials at the account center')
    try {
      const response = await passkeyAPI.login(proof)
      setAuthFromResponse(response)
      return user.value!
    } catch (error) {
      clearAuth({ preservePendingAuthSession: pendingAuthSession.value !== null })
      throw error
    }
  }

  /**
   * Set auth state from an AuthResponse
   * Internal helper function
   */
  function setAuthFromResponse(response: AuthResponse): void {
    authSessionGeneration += 1
    if (centralAccountEnabled) throw new Error('Sign in and manage credentials at the account center')
    registrationPrefill.value = null
    // Store token and user
    token.value = response.access_token

    // Store refresh token if present
    if (response.refresh_token) {
      refreshTokenValue.value = response.refresh_token
      localStorage.setItem(REFRESH_TOKEN_KEY, response.refresh_token)
    }

    // Extract run_mode if present
    if (response.user.run_mode) {
      runMode.value = response.user.run_mode
    }
    const { run_mode: _run_mode, ...userData } = response.user
    user.value = userData

    // Persist to localStorage
    localStorage.setItem(AUTH_TOKEN_KEY, response.access_token)
    if (!centralAccountEnabled) localStorage.setItem(AUTH_USER_KEY, JSON.stringify(userData))
    clearPendingAuthSession()

    // Start auto-refresh interval for user data
    startAutoRefresh()

    // Start proactive token refresh if we have refresh token and expiry info
    // scheduleTokenRefresh will also store the expiry timestamp
    if (response.refresh_token && response.expires_in) {
      scheduleTokenRefresh(response.expires_in)
    }
  }

  /**
   * User registration
   * @param userData - Native email registration data
   * @returns Promise resolving to the newly registered and authenticated user
   * @throws Error if registration fails
   */
  async function register(userData: RegisterRequest): Promise<User> {
    if (centralAccountEnabled) throw new Error('Sign in and manage credentials at the account center')
    try {
      const response = await authAPI.register(userData)

      // Use the common helper to set auth state
      setAuthFromResponse(response)

      return user.value!
    } catch (error) {
      // Clear any partial state on error
      clearAuth({ preservePendingAuthSession: pendingAuthSession.value !== null })
      throw error
    }
  }

  /**
   * 直接设置 token（用于 OAuth/SSO 回调），并加载当前用户信息。
   * 会自动读取 localStorage 中已设置的 refresh_token 和 token_expires_in
   * @param newToken - 后端签发的 JWT access token
   */
  async function setToken(newToken: string): Promise<User> {
    authSessionGeneration += 1
    if (centralAccountEnabled) throw new Error('Sign in and manage credentials at the account center')
    // Clear any previous state first (avoid mixing sessions)
    // Note: Don't clear localStorage here as OAuth callback may have set refresh_token
    stopAutoRefresh()
    stopTokenRefresh()
    token.value = null
    user.value = null

    localStorage.removeItem(AUTH_USER_KEY)
    token.value = newToken
    localStorage.setItem(AUTH_TOKEN_KEY, newToken)

    // Read refresh token and expires_at from localStorage if set by OAuth callback
    const savedRefreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
    const savedExpiresAt = localStorage.getItem(TOKEN_EXPIRES_AT_KEY)

    refreshTokenValue.value = savedRefreshToken
    tokenExpiresAt.value = savedExpiresAt ? parseInt(savedExpiresAt, 10) : null

    const generation = authSessionGeneration
    try {
      const userData = await refreshUser()
      startAutoRefresh()

      // Start proactive token refresh if we have refresh token and expiry info
      // Note: use !== null to handle case when tokenExpiresAt.value is 0 (expired)
      if (savedRefreshToken && tokenExpiresAt.value !== null) {
        scheduleTokenRefreshAt(tokenExpiresAt.value)
      }

      clearPendingAuthSession()
      return userData
    } catch (error) {
      if (generation === authSessionGeneration && localStorage.getItem(AUTH_TOKEN_KEY) === newToken) {
        clearAuth({ preservePendingAuthSession: pendingAuthSession.value !== null })
      }
      throw error
    }
  }

  function setPendingAuthSession(session: PendingAuthSessionSummary | null): void {
    if (centralAccountEnabled && session) throw new Error('Sign in and manage credentials at the account center')
    pendingAuthSession.value = session

    if (session) {
      persistPendingAuthSession(session)
      return
    }

    clearPendingAuthSessionStorage()
  }

  function clearPendingAuthSession(): void {
    setPendingAuthSession(null)
  }

  /**
   * User logout
   * Clears all authentication state and persisted data
   */
  async function logout(): Promise<void> {
    authSessionGeneration += 1
    stopAutoRefresh()
    stopTokenRefresh()
    if (centralAccountEnabled) {
      await logoutCentralAccount()
      clearAuth()
      return
    }
    try {
      // Call API logout (revokes refresh token on server)
      await authAPI.logout()
    } catch (err) {
      // 服务端吊销失败（网络/5xx/超时）不应阻止本地登出，否则用户点了退出仍处于登录态。
      console.warn('Logout API call failed, clearing local session anyway', err)
    } finally {
      // Always clear local state (tokens, user data, refresh timers)
      clearAuth()
    }
  }

  /**
   * Refresh current user data
   * Fetches latest user info from the server
   * @returns Promise resolving to the updated user
   * @throws Error if not authenticated or request fails
   */
  async function refreshUser(): Promise<User> {
    if (centralAccountEnabled ? !centralSessionAuthenticated.value : !token.value) {
      throw new Error('Not authenticated')
    }
    const profile = await readProfile()
    if (!profile) throw new Error('Account changed during profile refresh')
    return profile
  }

  async function refreshUserIfCurrent(expectedUserId: number): Promise<User | null> {
    if (!sessionIdentity.value || user.value?.id !== expectedUserId) return null
    return readProfile(expectedUserId)
  }

  // A post-purchase read must be fresh. If it finishes first, an older read
  // must not roll back the profile or invalidate the newly confirmed session.
  async function readProfile(expectedUserId?: number): Promise<User | null> {
    const generation = authSessionGeneration
    const owner = user.value?.id
    const request = ++profileRequest
    try {
      const response = await authAPI.getCurrentUser()
      if (generation !== authSessionGeneration) return null
      if (request < appliedProfileRequest) return user.value
      if (expectedUserId !== undefined && response.data.id !== expectedUserId) return null
      if (!centralAccountEnabled) {
        const current = localStorage.getItem(AUTH_TOKEN_KEY)
        // A verified rotation updates the store, a 401 retry uses the renewed bearer directly.
        if (!current || (current !== token.value && response.config?.headers.Authorization !== `Bearer ${current}`)) return null
        if (owner !== undefined && (owner !== response.data.id || owner !== getStoredUserID())) return null
      }
      if (centralAccountEnabled && centralSessionUID() !== `sub2api:${response.data.id}`) {
        markCentralUnavailable('业务用户与中央会话不一致，请重新检查。')
        throw Object.assign(new Error('Business user does not match the central session'), {retryable: false})
      }
      appliedProfileRequest = request
      if (response.data.run_mode) runMode.value = response.data.run_mode
      const { run_mode: _run_mode, ...userData } = response.data
      user.value = userData
      if (centralAccountEnabled) {
        persistCentralShellHint(centralSessionUID(), userData)
      } else {
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(userData))
      }
      return userData
    } catch (error) {
      if (generation !== authSessionGeneration) throw error
      if (request < appliedProfileRequest) return user.value
      if (request === profileRequest && (error as { status?: number }).status === 401) {
        const current = localStorage.getItem(AUTH_TOKEN_KEY)
        if (centralAccountEnabled || !current || current === token.value) {
          clearAuth({ preservePendingAuthSession: pendingAuthSession.value !== null })
        }
      }
      throw error
    }
  }

  /**
   * Clear all authentication state
   * Internal helper function
   */
  function clearAuth(options?: { preservePendingAuthSession?: boolean }): void {
    authSessionGeneration += 1
    registrationPrefill.value = null
    // Stop auto-refresh
    stopAutoRefresh()
    // Stop token refresh
    stopTokenRefresh()

    centralShellPending.value = false
    centralSessionAuthenticated.value = false
    sessionRevision.value++
    if (centralAccountEnabled) {
      runMode.value = 'standard'
      clearCentralShellSnapshot()
    }
    token.value = null
    refreshTokenValue.value = null
    tokenExpiresAt.value = null
    user.value = null
    clearAuthToken()

    if (options?.preservePendingAuthSession) {
      pendingAuthSession.value = getPersistedPendingAuthSession()
      return
    }

    pendingAuthSession.value = null
    clearPendingAuthSessionStorage()
  }

  // ==================== Return Store API ====================

  return {
    // State
    user,
    token,
    sessionIdentity,
    runMode: readonly(runMode),
    registrationPrefill,
    pendingAuthSession: readonly(pendingAuthSession),

    // Computed
    isAuthenticated,
    isSessionPending: readonly(centralShellPending),
    isAdmin,
    isObserver,
    canManageAccounts,
    isSimpleMode,
    hasPendingAuthSession,

    // Actions
    login,
    loginWithPasskey,
    login2FA,
    register,
    setToken,
    logout,
    checkAuth,
    initializeCentralAuth,
    restoreCentralShellSnapshot,
    refreshUser,
    refreshUserIfCurrent,
    setPendingAuthSession,
    clearPendingAuthSession
  }
})
