import { centralAccountEnabled } from '@/utils/accountConfig'
import { waitForCentralRequest, consoleAuthHeaders, centralSessionVersion, centralIdentityChanged, markCentralUnavailable } from '@/utils/centralAccount'
/**
 * Axios HTTP Client Configuration
 * Base client with interceptors for authentication, token refresh, and error handling
 */

import axios, { AxiosInstance, AxiosError, InternalAxiosRequestConfig, AxiosResponse } from 'axios'
import type { ApiResponse } from '@/types'
import { getLocale } from '@/i18n'
import { browserTimezone } from '@/utils/consoleDisplay'
import {
  ADMIN_UI_REQUEST_HEADER,
  USER_UI_REQUEST_HEADER,
  shouldMarkAdminUIRequest,
  shouldMarkUserUIRequest,
} from './adminUIRequest'
import { clearAuthToken, getStoredUserID, refreshAuthTokens } from './tokenRefresh'
import { getAPIBaseURL } from './url'
export { buildApiUrl, buildGatewayUrl } from './url'

// ==================== Axios Instance Configuration ====================

export const apiClient: AxiosInstance = axios.create({
  baseURL: getAPIBaseURL(),
  withCredentials: true,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json'
  }
})

/**
 * Reads a delay-seconds Retry-After header (the panel rate limiter sends one with
 * every 429). HTTP-date values and malformed input yield undefined.
 */
export const parseRetryAfterSeconds = (headers: unknown): number | undefined => {
  if (!headers || typeof headers !== 'object') return undefined
  const getter = (headers as { get?: unknown }).get
  const raw = typeof getter === 'function'
    ? getter.call(headers, 'retry-after')
    : (headers as Record<string, unknown>)['retry-after'] ?? (headers as Record<string, unknown>)['Retry-After']
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : undefined
  if (typeof value !== 'string' || !/^\s*\d+\s*$/.test(value)) return undefined
  return Number(value.trim())
}

// ==================== Request Interceptor ====================

interface ConsoleRequest extends InternalAxiosRequestConfig {
  _centralVersion?: number
  _nativeUserID?: number | null
  _retry?: boolean
  skipAuthReplay?: boolean
}

function sessionChanged() {
  return { code: 'AUTH_SESSION_CHANGED', message: 'Authentication session changed during request.' }
}

function expireSession(showExpiry: boolean) {
  clearAuthToken()
  if (showExpiry) sessionStorage.setItem('auth_expired', '1')
  if (!window.location.pathname.includes('/login')) window.location.href = '/login'
}

apiClient.interceptors.request.use(
  async (config: ConsoleRequest) => {
    const requestURL = String(config.url || '')
    // Central builds use BFF cookies; legacy builds retain browser bearer auth.
    if (centralAccountEnabled) {
      await waitForCentralRequest(apiClient.getUri(config), config.method)
      config.withCredentials = true
      config.headers.delete('Authorization')
      Object.assign(config.headers, consoleAuthHeaders(config.method))
      config._centralVersion = centralSessionVersion()
    } else {
      const token = localStorage.getItem('auth_token')
      const userID = token ? getStoredUserID() : null
      if (config._nativeUserID !== undefined && config._nativeUserID !== userID) throw sessionChanged()
      config._nativeUserID = userID
      if (token && config.headers) config.headers.Authorization = `Bearer ${token}`
    }

    // Attach locale for backend translations
    if (config.headers) {
      config.headers['Accept-Language'] = getLocale()
    }

    // AI operations rejects query parameters. Keep viewer-zone support for other APIs.
    if (!/^\/admin\/ops\/ai(?:\/|$)/.test(String(config.url || ''))) {
      if (config.params instanceof URLSearchParams) {
        if (!config.params.has('timezone')) config.params.set('timezone', browserTimezone())
      } else {
        config.params = { ...config.params, timezone: config.params?.timezone || browserTimezone() }
      }
    }

    if (config.headers) {
      if (shouldMarkAdminUIRequest(requestURL)) {
        config.headers[ADMIN_UI_REQUEST_HEADER] = '1'
      }
      if (shouldMarkUserUIRequest(requestURL)) {
        config.headers[USER_UI_REQUEST_HEADER] = '1'
      }
    }

    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// ==================== Response Interceptor ====================

apiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    if (centralAccountEnabled && (centralIdentityChanged.value ||
      (response.config as ConsoleRequest)._centralVersion !== centralSessionVersion())) {
      return Promise.reject(new Error('Account changed during request'))
    }
    // Unwrap standard API response format { code, message, data }
    const apiResponse = response.data as ApiResponse<unknown>
    if (apiResponse && typeof apiResponse === 'object' && 'code' in apiResponse) {
      if (apiResponse.code === 0) {
        // Success - return the data portion
        response.data = apiResponse.data
      } else {
        // API error
        const resp = apiResponse as unknown as Record<string, unknown>
        return Promise.reject({
          status: response.status,
          code: apiResponse.code,
          message: apiResponse.message || 'Unknown error',
          reason: resp.reason,
          metadata: resp.metadata,
        })
      }
    }
    return response
  },
  async (error: AxiosError<ApiResponse<unknown>>) => {
    // Request cancellation: keep the original axios cancellation error so callers can ignore it.
    // Otherwise we'd misclassify it as a generic "network error".
    if (error.code === 'ERR_CANCELED' || axios.isCancel(error)) {
      return Promise.reject(error)
    }

    if (error.code === 'AUTH_SESSION_CHANGED') return Promise.reject(error)
    const originalRequest = error.config as ConsoleRequest

    // Handle common errors
    if (error.response) {
      const { status, data } = error.response
      const url = String(error.config?.url || '')

      // Validate `data` shape to avoid HTML error pages breaking our error handling.
      const apiData = (typeof data === 'object' && data !== null ? data : {}) as Record<string, any>

      // Account imports and OAuth helpers have different local error UIs. Show
      // this actionable pool error consistently before returning it to callers.
      if (status === 409 && apiData.reason === 'OAUTH_INITIAL_PROXY_POOL_EXHAUSTED' &&
          /^\/admin\//.test(url) && originalRequest?.method?.toLowerCase() === 'post') {
        const message = getLocale().startsWith('zh')
          ? '无法自动分配 IP，请补充 IP 代理池后再添加 OAuth 账号'
          : 'Unable to assign an IP. Add proxy IPs to the pool before adding another OAuth account.'
        apiData.message = message
        const { useAppStore } = await import('@/stores/app')
        const app = useAppStore()
        if (!app.toasts.some(toast => toast.type === 'error' && toast.message === message)) {
          app.showError(message, 10000)
        }
      }

      // Ops monitoring disabled: treat as feature-flagged 404, and proactively redirect away
      // from ops pages to avoid broken UI states.
      if (status === 404 && apiData.message === 'Ops monitoring is disabled') {
        try {
          localStorage.setItem('ops_monitoring_enabled_cached', 'false')
        } catch {
          // ignore localStorage failures
        }
        try {
          window.dispatchEvent(new CustomEvent('ops-monitoring-disabled'))
        } catch {
          // ignore event failures
        }

        if (window.location.pathname.startsWith('/admin/ops')) {
          window.location.href = '/admin/settings'
        }

        return Promise.reject({
          status,
          code: 'OPS_DISABLED',
          message: apiData.message || error.message,
          url
        })
      }

      if (status === 423 && apiData.code === 'ADMIN_COMPLIANCE_ACK_REQUIRED') {
        try {
          window.dispatchEvent(new CustomEvent('admin-compliance-required', {
            detail: apiData.metadata || {}
          }))
        } catch {
          // ignore event failures
        }

        return Promise.reject({
          status,
          code: apiData.code,
          message: apiData.message || error.message,
          metadata: apiData.metadata,
        })
      }

      // A quota 401 belongs to the upstream account, even when the admin uses the BFF.
      const quotaAuthFailure = apiData.reason === 'OPENAI_QUOTA_UPSTREAM_ERROR' ||
        apiData.reason === 'OPENAI_QUOTA_RESET_UPSTREAM_ERROR'
      if (status === 401 && !quotaAuthFailure) {
        // The BFF owns native credentials. Never refresh or replay browser mutations.
        if (centralAccountEnabled) {
          markCentralUnavailable()
          return Promise.reject({ status, code: apiData.code, message: apiData.message || 'Account session check required', metadata: apiData.metadata })
        }

        if (originalRequest.skipAuthReplay) return Promise.reject({ status, code: apiData.code })
        const accessToken = localStorage.getItem('auth_token')
        const refreshToken = localStorage.getItem('refresh_token')
        const userID = getStoredUserID()
        const header = originalRequest.headers?.Authorization ?? originalRequest.headers?.authorization
        const failedAccessToken = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : null
        const isAuthEndpoint =
          url.includes('/auth/login') || url.includes('/auth/register') || url.includes('/auth/refresh')

        // Only a refreshable session with the same owner can adopt a rotated bearer.
        const canRefresh = !originalRequest._retry && refreshToken && !isAuthEndpoint
        if ((originalRequest._nativeUserID !== undefined && originalRequest._nativeUserID !== userID) ||
            (failedAccessToken !== accessToken && !(canRefresh && userID))) {
          return Promise.reject(sessionChanged())
        }

        if (canRefresh) {
          originalRequest._retry = true
          originalRequest._nativeUserID = userID
          try {
            await refreshAuthTokens({ failedAccessToken })
            // The request interceptor checks ownership again and attaches the current token.
            return apiClient(originalRequest)
          } catch (refreshError) {
            // A stale request must never destroy a session that was logged out or replaced while
            // its refresh was in flight (for example, when another tab signs in as another user).
            if (localStorage.getItem('refresh_token') !== refreshToken || getStoredUserID() !== userID) {
              return Promise.reject(sessionChanged())
            }

            if (axios.isAxiosError(refreshError)) {
              const refreshStatus = refreshError.response?.status ?? 0
              if (refreshStatus === 0 || refreshStatus === 429 || refreshStatus >= 500) {
                return Promise.reject({
                  status: refreshStatus,
                  code: 'TOKEN_REFRESH_UNAVAILABLE',
                  message: refreshError.response?.data?.message || refreshError.message
                })
              }
            }

            expireSession(true)
            return Promise.reject({
              status: 401,
              code: 'TOKEN_REFRESH_FAILED',
              message: 'Session expired. Please log in again.'
            })
          }
        }

        if (!originalRequest._retry) expireSession(!isAuthEndpoint && !!(accessToken || header))
      }

      // Return structured error
      return Promise.reject({
        status,
        code: apiData.code,
        reason: apiData.reason,
        error: apiData.error,
        message: apiData.message || apiData.detail || error.message,
        metadata: apiData.metadata,
        retry_after_seconds: parseRetryAfterSeconds(error.response.headers),
      })
    }

    // Network error
    return Promise.reject({
      status: 0,
      code: error.code || 'ERR_NETWORK',
      message: 'Network error. Please check your connection.'
    })
  }
)

export default apiClient
