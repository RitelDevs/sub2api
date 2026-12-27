import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { GrokTokenInfo } from '@/api/admin/grok'
import { useAccountOAuth, type AddMethod, type AuthInputMethod } from '@/composables/useAccountOAuth'
import { useAntigravityOAuth } from '@/composables/useAntigravityOAuth'
import { useGeminiOAuth } from '@/composables/useGeminiOAuth'
import { useGrokOAuth } from '@/composables/useGrokOAuth'
import { useOpenAIOAuth, type OpenAITokenInfo } from '@/composables/useOpenAIOAuth'
import { useAppStore } from '@/stores/app'
import type { Account } from '@/types'

type Credentials = Parameters<typeof adminAPI.accounts.applyOAuthCredentials>[1]
type Method = 'manual' | 'cookie' | 'refresh_token' | 'sso_cookie'

const claudeEndpoints = {
  manual: {
    oauth: '/admin/accounts/exchange-code',
    'setup-token': '/admin/accounts/exchange-setup-token-code'
  },
  cookie: {
    oauth: '/admin/accounts/cookie-auth',
    'setup-token': '/admin/accounts/setup-token-cookie-auth'
  }
}

// Reauthorization always targets one account, even when the shared input accepts a list.
function firstLine(input: string) {
  return input.split('\n').map(line => line.trim()).find(Boolean)
}

export function useAccountReauthorization(props: { account: Account | null }, onSuccess: (account: Account) => void) {
  const { t } = useI18n()
  const app = useAppStore()
  const clients = {
    anthropic: useAccountOAuth(),
    openai: useOpenAIOAuth(),
    gemini: useGeminiOAuth(),
    antigravity: useAntigravityOAuth(),
    grok: useGrokOAuth()
  }
  const { anthropic, openai, gemini, antigravity, grok } = clients
  const platform = computed<keyof typeof clients>(() => {
    switch (props.account?.platform) {
      case 'openai': return 'openai'
      case 'gemini': return 'gemini'
      case 'antigravity': return 'antigravity'
      case 'grok': return 'grok'
      default: return 'anthropic'
    }
  })
  const session = computed(() => {
    const client = clients[platform.value]
    return {
      authUrl: client.authUrl.value,
      sessionId: client.sessionId.value,
      loading: client.loading.value,
      error: client.error.value
    }
  })
  const addMethod = ref<AddMethod>('oauth')
  const geminiOAuthType = computed(() => {
    const type = props.account?.credentials?.oauth_type
    return type === 'google_one' || type === 'ai_studio' ? type : 'code_assist'
  })
  const tierId = computed(() => {
    const tier = props.account?.credentials?.tier_id
    return typeof tier === 'string' ? tier : undefined
  })
  const initialInputMethod = computed<AuthInputMethod>(() => {
    if (platform.value !== 'grok') return 'manual'
    const credentials = props.account?.credentials
    const token = credentials?.refresh_token
    const hasRefreshToken = (typeof token === 'string' && token.trim() !== '') || credentials?.has_refresh_token === true
    return hasRefreshToken ? 'refresh_token' : 'sso_cookie'
  })

  function reset() {
    addMethod.value = 'oauth'
    for (const client of Object.values(clients)) client.resetState()
  }

  async function generateUrl(projectId?: string) {
    if (!props.account) return
    const proxyId = props.account.proxy_id
    if (platform.value === 'anthropic') {
      await anthropic.generateAuthUrl(addMethod.value, proxyId)
    } else if (platform.value === 'gemini') {
      const type = geminiOAuthType.value
      await gemini.generateAuthUrl(proxyId, type === 'code_assist' ? projectId : undefined, type, tierId.value)
    } else {
      await clients[platform.value].generateAuthUrl(proxyId)
    }
  }

  function failureMessage(error: unknown, method: Method, provider: keyof typeof clients) {
    const err = error as { message?: string; response?: { data?: { detail?: string; message?: string } } } | null
    const data = err?.response?.data
    if (data?.detail) return data.detail
    if (method === 'cookie') return t('admin.accounts.oauth.cookieAuthFailed')
    if (method === 'sso_cookie') {
      return err?.message || t('admin.accounts.oauth.grok.failedToValidateSSO', 'Failed to validate Grok SSO')
    }
    if (method === 'refresh_token') {
      if (provider === 'grok') return err?.message || t('admin.accounts.oauth.grok.failedToValidateRT')
      return data?.message || err?.message || t('admin.accounts.oauth.authFailed')
    }
    return t('admin.accounts.oauth.authFailed')
  }

  async function authorize(method: Method, obtain: (account: Account) => Promise<Credentials | null>) {
    const account = props.account
    if (!account) return
    const provider = platform.value
    const client = clients[provider]
    // The other providers manage loading and validation errors inside exchangeAuthCode.
    const manageLoading = provider === 'anthropic' || method !== 'manual'
    if (manageLoading) {
      client.loading.value = true
      client.error.value = ''
    }
    try {
      const payload = await obtain(account)
      if (!payload || props.account?.id !== account.id) return

      let updated: Account
      // Only these two code exchanges use the legacy update followed by clearError.
      if (method === 'manual' && (provider === 'gemini' || provider === 'antigravity')) {
        await adminAPI.accounts.update(account.id, payload)
        updated = await adminAPI.accounts.clearError(account.id)
      } else {
        updated = await adminAPI.accounts.applyOAuthCredentials(account.id, payload)
      }
      app.showSuccess(t('admin.accounts.reAuthorizedSuccess'))
      onSuccess(updated)
    } catch (error) {
      client.error.value = failureMessage(error, method, provider)
      if (method !== 'cookie') app.showError(client.error.value)
    } finally {
      if (manageLoading) client.loading.value = false
    }
  }

  function openAICredentials(tokens: OpenAITokenInfo | null): Credentials | null {
    if (!tokens) return null
    return { type: 'oauth', credentials: openai.buildCredentials(tokens), extra: openai.buildExtraInfo(tokens) }
  }

  // Only persist fields allowed by the Grok builders, never raw SSO or password input.
  function grokCredentials(tokens: GrokTokenInfo | null): Credentials | null {
    if (!tokens) return null
    return { type: 'oauth', credentials: grok.buildCredentials(tokens), extra: grok.buildExtraInfo(tokens) }
  }

  async function claudeCredentials(account: Account, code: string, sessionId?: string): Promise<Credentials> {
    const type = addMethod.value
    const endpoint = sessionId === undefined ? claudeEndpoints.cookie[type] : claudeEndpoints.manual[type]
    const credentials = await adminAPI.accounts.exchangeCode(endpoint, {
      session_id: sessionId ?? '', code, ...(account.proxy_id ? { proxy_id: account.proxy_id } : {})
    })
    return { type, credentials, extra: anthropic.buildExtraInfo(credentials) }
  }

  function exchangeCode(input: { authCode: string; oauthState: string } | null) {
    const code = input?.authCode.trim()
    const { sessionId } = session.value
    if (!code || !sessionId) return
    const pastedState = input?.oauthState
    return authorize('manual', async account => {
      const proxyId = account.proxy_id
      const provider = platform.value
      if (provider === 'anthropic') return claudeCredentials(account, code, sessionId)
      if (provider === 'openai') {
        const state = (pastedState || openai.oauthState.value || '').trim()
        if (!state) {
          openai.error.value = t('admin.accounts.oauth.authFailed')
          app.showError(openai.error.value)
          return null
        }
        return openAICredentials(await openai.exchangeAuthCode(code, sessionId, state, proxyId))
      }

      const state = pastedState || clients[provider].state.value
      if (!state) return null
      const params = { code, sessionId, state, proxyId }
      if (provider === 'grok') return grokCredentials(await grok.exchangeAuthCode(params))
      if (provider === 'gemini') {
        const tokens = await gemini.exchangeAuthCode({ ...params, oauthType: geminiOAuthType.value, tierId: tierId.value })
        return tokens && { type: 'oauth', credentials: gemini.buildCredentials(tokens) }
      }
      const tokens = await antigravity.exchangeAuthCode(params)
      return tokens && { type: 'oauth', credentials: antigravity.buildCredentials(tokens) }
    })
  }

  function cookieAuth(input: string) {
    if (props.account?.platform !== 'anthropic') return
    return authorize('cookie', account => claudeCredentials(account, input.trim()))
  }

  function validateRefreshToken(input: string) {
    const token = firstLine(input)
    const provider = platform.value
    if (!token) {
      if (provider === 'grok') grok.error.value = t('admin.accounts.oauth.grok.pleaseEnterRefreshToken')
      return
    }
    if (provider !== 'openai' && provider !== 'antigravity' && provider !== 'grok') return
    return authorize('refresh_token', async account => {
      if (provider === 'openai') return openAICredentials(await openai.validateRefreshToken(token, account.proxy_id))
      if (provider === 'grok') return grokCredentials(await grok.validateRefreshToken(token, account.proxy_id))
      const tokens = await antigravity.validateRefreshToken(token, account.proxy_id)
      return tokens && { type: 'oauth', credentials: antigravity.buildCredentials(tokens, token) }
    })
  }

  function importSSO(input: string) {
    if (platform.value !== 'grok') return
    const token = firstLine(input)
    if (!token) return
    return authorize('sso_cookie', async account => grokCredentials(await grok.validateSSOToken(token, account.proxy_id)))
  }

  return {
    platform, session, addMethod, geminiOAuthType, initialInputMethod,
    generateUrl, exchangeCode, cookieAuth, validateRefreshToken, importSSO, reset
  }
}
