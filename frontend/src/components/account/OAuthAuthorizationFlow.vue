<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import Icon from '@/components/icons/Icon.vue'
import type { AddMethod, AuthInputMethod } from '@/composables/useAccountOAuth'
import OAuthCredentialForm from '@/features/admin-accounts/oauth/OAuthCredentialForm.vue'
import OAuthManualSteps from '@/features/admin-accounts/oauth/OAuthManualSteps.vue'
import type { AccountPlatform } from '@/types'

interface Props {
  addMethod: AddMethod
  authUrl?: string
  sessionId?: string
  loading?: boolean
  error?: string
  showHelp?: boolean
  showProxyWarning?: boolean
  allowMultiple?: boolean
  methodLabel?: string
  showCookieOption?: boolean // Whether to show cookie auto-auth option
  showRefreshTokenOption?: boolean
  showMobileRefreshTokenOption?: boolean // Whether to show mobile refresh token option (OpenAI only)
  showSessionTokenOption?: boolean
  showAccessTokenOption?: boolean
  showCodexSessionImportOption?: boolean
  showAgentIdentityOption?: boolean
  showCodexPatOption?: boolean
  showSsoOption?: boolean
  /** Grok email----password login (admin; password never persisted). */
  showEmailPasswordOption?: boolean
  showManualOption?: boolean
  excelOauth?: boolean
  initialInputMethod?: AuthInputMethod
  /**
   * Prefill for Grok email----password reauth. Password is never stored;
   * pass only the email (or "email----") so the operator types the password.
   */
  initialEmailPassword?: string
  platform?: AccountPlatform // Platform type for different UI/text
  showProjectId?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  authUrl: '',
  sessionId: '',
  loading: false,
  error: '',
  showHelp: true,
  showProxyWarning: true,
  allowMultiple: false,
  methodLabel: 'Authorization Method',
  showCookieOption: true,
  showRefreshTokenOption: false,
  showMobileRefreshTokenOption: false,
  showSessionTokenOption: false,
  showAccessTokenOption: false,
  showCodexSessionImportOption: false,
  showAgentIdentityOption: false,
  showCodexPatOption: false,
  showSsoOption: false,
  showEmailPasswordOption: false,
  showManualOption: true,
  excelOauth: false,
  initialInputMethod: 'manual',
  initialEmailPassword: '',
  platform: 'anthropic',
  showProjectId: true
})

const emit = defineEmits<{
  'generate-url': []
  'exchange-code': [code: string]
  'cookie-auth': [sessionKey: string]
  'validate-refresh-token': [refreshToken: string]
  'validate-mobile-refresh-token': [refreshToken: string]
  'validate-session-token': [sessionToken: string]
  'import-access-token': [accessToken: string]
  'import-codex-session': [content: string]
  'import-codex-pat': [accessToken: string]
  'import-sso': [content: string]
  'authorize-password': [emailPasswordInput: string]
  'update:inputMethod': [method: AuthInputMethod]
}>()

const { t } = useI18n()
const excel = computed(() => props.platform === 'openai' && props.excelOauth)
const usesCallback = computed(() => ['openai', 'gemini', 'antigravity', 'grok'].includes(props.platform))
const prefix = computed(() => usesCallback.value ? `admin.accounts.oauth.${props.platform}` : 'admin.accounts.oauth')

// Drafts live for the entire flow, including while another method is selected.
const inputMethod = ref<AuthInputMethod>(props.initialInputMethod)
const authCode = ref('')
const oauthState = ref('')
const projectId = ref('')
const sessionKey = ref('')
const refreshToken = ref('')
const sessionToken = ref('')
const codexSession = ref('')
const codexPAT = ref('')
const ssoCookie = ref('')
const emailPassword = ref(props.initialEmailPassword || '')
const helpOpen = ref(false)

watch(() => props.initialInputMethod, method => { inputMethod.value = method })
watch(inputMethod, method => emit('update:inputMethod', method))
watch(() => props.initialEmailPassword, value => {
  if (value && !emailPassword.value.trim()) emailPassword.value = value
})

const passwordAuthEnabled = ref(false)
const showPassword = computed(() =>
  props.platform === 'grok' && props.showEmailPasswordOption && passwordAuthEnabled.value
)
watch(
  () => [props.platform, props.showEmailPasswordOption] as const,
  async ([platform, requested], _, onCleanup) => {
    passwordAuthEnabled.value = false
    if (platform !== 'grok' || !requested) return
    let stale = false
    onCleanup(() => { stale = true })
    try {
      const capabilities = await adminAPI.grok.getCapabilities()
      if (!stale) passwordAuthEnabled.value = capabilities.password_auth_enabled
    } catch {
      // Keep the option unavailable when capabilities cannot be confirmed.
    }
  },
  { immediate: true }
)
watch(showPassword, enabled => {
  if (!enabled && inputMethod.value === 'email_password') inputMethod.value = 'manual'
})

const methods = computed(() => {
  const options: { value: AuthInputMethod; label: string }[] = []
  function add(value: AuthInputMethod, key: string) {
    options.push({ value, label: t(key) })
  }
  if (props.showManualOption) add('manual', 'admin.accounts.oauth.manualAuth')
  if (props.showCookieOption) add('cookie', 'admin.accounts.oauth.cookieAutoAuth')
  if (props.showRefreshTokenOption) add('refresh_token', `${prefix.value}.refreshTokenAuth`)
  if (props.showSsoOption) add('sso_cookie', `${prefix.value}.ssoCookieAuth`)
  if (showPassword.value) add('email_password', `${prefix.value}.emailPasswordAuth`)
  if (props.showMobileRefreshTokenOption) add('mobile_refresh_token', 'admin.accounts.oauth.openai.mobileRefreshTokenAuth')
  if (props.showSessionTokenOption) add('session_token', `${prefix.value}.sessionTokenAuth`)
  if (props.showAccessTokenOption) add('access_token', 'admin.accounts.oauth.openai.accessTokenAuth')
  if (props.showCodexSessionImportOption) add('codex_session', 'admin.accounts.oauth.openai.codexSessionAuth')
  if (props.showAgentIdentityOption) add('agent_identity', 'admin.accounts.oauth.openai.agentIdentityAuth')
  if (props.showCodexPatOption) add('codex_pat', 'admin.accounts.oauth.openai.codexPatAuth')
  return options
})

// Cookie and password events preserve the operator's raw input. Other imports trim only the ends.
const credential = computed(() => {
  const method = inputMethod.value
  switch (method) {
    case 'cookie':
      return { method, input: sessionKey, submit: () => emit('cookie-auth', sessionKey.value) }
    case 'email_password':
      return { method, input: emailPassword, submit: () => emit('authorize-password', emailPassword.value) }
    case 'refresh_token':
      return { method, input: refreshToken, submit: () => emit('validate-refresh-token', refreshToken.value.trim()) }
    case 'mobile_refresh_token':
      return { method, input: refreshToken, submit: () => emit('validate-mobile-refresh-token', refreshToken.value.trim()) }
    case 'sso_cookie':
      return { method, input: ssoCookie, submit: () => emit('import-sso', ssoCookie.value.trim()) }
    case 'codex_session':
    case 'agent_identity':
      return { method, input: codexSession, submit: () => emit('import-codex-session', codexSession.value.trim()) }
    case 'codex_pat':
      return { method, input: codexPAT, submit: () => emit('import-codex-pat', codexPAT.value.trim()) }
    default:
      return null
  }
})

function submitCredential() {
  const current = credential.value
  if (!props.loading && current?.input.value.trim()) current.submit()
}

watch(authCode, value => {
  const trimmed = value.trim()
  if (!usesCallback.value || !trimmed.includes('code=')) return
  let code: string | null | undefined
  let state: string | null | undefined
  try {
    const url = new URL(trimmed.includes('?') ? trimmed : `http://localhost/callback?${trimmed}`)
    code = url.searchParams.get('code')
    state = url.searchParams.get('state')
  } catch {
    // Preserve the original fallback for pasted partial callback URLs.
    code = trimmed.match(/[?&]code=([^&]+)/)?.[1]
    state = trimmed.match(/[?&]state=([^&]+)/)?.[1]
  }
  if (state) oauthState.value = state
  if (code && code !== trimmed) authCode.value = code
})

function clearCallback() {
  authCode.value = ''
  oauthState.value = ''
}

function regenerate() {
  clearCallback()
  emit('generate-url')
}

function reset() {
  clearCallback()
  projectId.value = ''
  sessionKey.value = ''
  refreshToken.value = ''
  sessionToken.value = ''
  codexSession.value = ''
  codexPAT.value = ''
  ssoCookie.value = ''
  emailPassword.value = ''
  inputMethod.value = props.initialInputMethod
  helpOpen.value = false
}

defineExpose({
  authCode, oauthState, projectId, sessionKey, refreshToken, sessionToken,
  codexSession, codexPAT, ssoCookie, emailPassword, inputMethod, reset
})
</script>

<template>
  <div class="theme-info-panel rounded-[18px] bg-surface-2 p-4 [overflow-wrap:anywhere]">
    <div class="flex items-start gap-4">
      <div class="hidden h-10 w-10 shrink-0 items-center justify-center rounded-[14px] sm:flex bg-[var(--ritel-primary)]">
        <Icon name="link" size="md" class="text-[var(--ritel-on-primary)]" />
      </div>
      <div class="min-w-0 flex-1">
        <AppHeading as="h4" variant="minor" class="mb-3 text-[var(--ritel-primary)]">
          {{ t(`${prefix}.${excel ? 'excelTitle' : 'title'}`) }}
        </AppHeading>
        <div v-if="methods.length > 1" class="mb-4">
          <p class="mb-2 text-sm font-medium text-[var(--ritel-primary)]">{{ methodLabel }}</p>
          <SegmentedControl
            v-model="inputMethod"
            class="flex-wrap [&>button]:max-w-full [&>button]:whitespace-normal"
            :label="methodLabel"
            :options="methods"
          />
        </div>

        <OAuthManualSteps
          v-if="inputMethod === 'manual'"
          v-model:auth-code="authCode"
          v-model:project-id="projectId"
          :platform="platform"
          :prefix="prefix"
          :excel="excel"
          :auth-url="authUrl"
          :loading="loading"
          :error="error"
          :show-project-id="showProjectId"
          :show-proxy-warning="showProxyWarning"
          @generate="emit('generate-url')"
          @regenerate="regenerate"
        />
        <OAuthCredentialForm
          v-else-if="credential"
          :key="credential.method"
          v-model="credential.input.value"
          v-model:help-open="helpOpen"
          :method="credential.method"
          :prefix="prefix"
          :excel="excel"
          :loading="loading"
          :error="error"
          :allow-multiple="allowMultiple"
          :show-help="showHelp"
          @submit="submitCredential"
        />
      </div>
    </div>
  </div>
</template>
