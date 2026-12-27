<template>
  <AuthLayout>
    <AuthOutcome v-if="!hasRegisterData" shape="burst" tone="orange" icon="clock" :title="t('auth.sessionExpired')" :text="t('auth.sessionExpiredDesc')">
      <button type="button" class="btn btn-primary btn-lg" @click="handleBack">{{ t('auth.backToRegistration') }}</button>
    </AuthOutcome>

    <AuthSettingsError v-else-if="settingsFailed" @retry="prepareVerification" />
    <AuthOutcome v-else-if="settingsChanged" live="alert" shape="burst" tone="orange" icon="exclamationTriangle"
      :title="local('settingsChanged')" :text="local('reviewRegistration')">
      <button type="button" class="btn btn-primary btn-lg" @click="handleBack">{{ t('auth.backToRegistration') }}</button>
    </AuthOutcome>
    <AuthOutcome v-else-if="!settingsLoaded" busy :title="t('common.loading')" />
    <template v-else>
      <AuthHead :title="t('auth.verifyYourEmail')">{{ codeSent ? t('auth.codeSentTo') : t('auth.sendCodeDesc') }} <strong><bdi>{{ email }}</bdi></strong></AuthHead>
      <form class="grid gap-5" @submit.prevent="handleVerify">
        <AuthField
          id="code"
          v-model="verifyCode"
          class="verify-code"
          :label="t('auth.verificationCode')"
          :error="errors.code"
          :hint="t('auth.verificationCodeHint')"
          required
          autocomplete="one-time-code"
          inputmode="numeric"
          maxlength="6"
          :disabled="isLoading"
          @input="errors.code = ''"
        >
          <template #aside>
            <span v-if="countdown > 0" class="tabular-nums text-ink-muted">{{ t('auth.resendCountdown', { countdown }) }}</span>
            <button v-else type="button" class="verify-resend" :disabled="isLoading || isSendingCode || (turnstileEnabled && showResendTurnstile && !resendTurnstileToken)" @click="handleResendCode">
              {{ isSendingCode ? t('auth.sendingCode') : t('auth.clickToResend') }}
            </button>
          </template>
        </AuthField>

        <TurnstileWidget
          v-if="actionCaptchaEnabled || (turnstileEnabled && showResendTurnstile)"
          ref="turnstileRef"
          :site-key="turnstileSiteKey"
          :turnstile-enabled="turnstileEnabled"
          :turnstile-site-key="turnstileSiteKey"
          :tencent-enabled="tencentCaptchaEnabled"
          :tencent-app-id="tencentCaptchaAppId"
          :tencent-region="tencentCaptchaRegion"
          :aliyun-enabled="aliyunCaptchaEnabled"
          :aliyun-scene-id="aliyunCaptchaSceneId"
          :aliyun-prefix="aliyunCaptchaPrefix"
          :aliyun-region="aliyunCaptchaRegion"
          @verify="onTurnstileVerify"
          @expire="onTurnstileExpire"
          @error="onTurnstileError"
        />
        <TurnstileWidget
          v-if="createAccountCaptchaEnabled"
          ref="createAccountTurnstileRef"
          :site-key="turnstileSiteKey"
          :turnstile-enabled="turnstileEnabled"
          :turnstile-site-key="turnstileSiteKey"
          :tencent-enabled="tencentCaptchaEnabled"
          :tencent-app-id="tencentCaptchaAppId"
          :tencent-region="tencentCaptchaRegion"
          :aliyun-enabled="aliyunCaptchaEnabled"
          :aliyun-scene-id="aliyunCaptchaSceneId"
          :aliyun-prefix="aliyunCaptchaPrefix"
          :aliyun-region="aliyunCaptchaRegion"
          @verify="onCreateAccountTurnstileVerify"
          @expire="onCreateAccountTurnstileExpire"
          @error="onCreateAccountTurnstileError"
        />

        <button type="submit" class="btn btn-primary btn-lg w-full" :disabled="isLoading || isSendingCode || !verifyCode || (createAccountTurnstileRequired && !createAccountTurnstileToken)">
          <span v-if="isLoading" class="spinner" aria-hidden="true" />
          {{ isLoading ? t('auth.verifying') : t('auth.verifyAndCreate') }}
        </button>
        <button type="button" class="btn btn-ghost" :disabled="isLoading" @click="handleBack">{{ t('auth.backToRegistration') }}</button>
      </form>
    </template>
  </AuthLayout>
</template>

<script setup lang="ts">
import { BRAND_NAME } from '@/utils/branding'
import { computed, ref, onMounted, onUnmounted, nextTick } from 'vue'
import { focusInvalidField, useValidationToast } from './formFeedback'
import { retryEmailCodeAfter, useEmailCodeCooldown } from '@/composables/useEmailCodeCooldown'
import { useRouter } from 'vue-router'
import { registrationRedirect } from '@/utils/embedded-url'
import { centralAccountEnabled } from '@/utils/accountConfig'
import type { RegistrationCodes } from '@/types'
import { useI18n } from 'vue-i18n'
import { AuthLayout } from '@/components/layout'
import AuthField from '@/components/auth/AuthField.vue'
import AuthHead from '@/components/auth/AuthHead.vue'
import AuthOutcome from '@/components/auth/AuthOutcome.vue'
import AuthSettingsError from '@/components/auth/AuthSettingsError.vue'
import { useAuthSettings } from '@/components/auth/useAuthSettings'
import { registrationCodes } from '@/components/auth/nativeRegistration'
import { useRegistrationCopy } from '@/components/auth/registrationCopy'
import TurnstileWidget from '@/components/CaptchaChallenge.vue'
import { useAuthStore, useAppStore } from '@/stores'
import {
  persistOAuthTokenContext,
  isOAuthLoginCompletion,
  type PendingOAuthSendVerifyCodeResponse,
  sendPendingOAuthVerifyCode,
  sendVerifyCode,
} from '@/api/auth'
import { apiClient } from '@/api/client'
import { buildAuthErrorMessage } from '@/utils/authError'
import { extractApiErrorCode } from '@/utils/apiError'
import { isCaptchaVerificationError } from '@/utils/captchaFailure'
import {
  formatRegistrationEmailSuffixWhitelistForMessage,
  isRegistrationEmailSuffixAllowed,
  normalizeRegistrationEmailSuffixWhitelist
} from '@/utils/registrationEmailPolicy'
import {
  clearAllAffiliateReferralCodes,
  loadAffiliateReferralCode,
  oauthAffiliatePayload
} from '@/utils/oauthAffiliate'

const { t, locale } = useI18n()
const local = useRegistrationCopy()

// ==================== Router & Stores ====================

const router = useRouter()
const authStore = useAuthStore()
const appStore = useAppStore()

// ==================== State ====================

const isLoading = ref<boolean>(false)
const isSendingCode = ref<boolean>(false)
const errorMessage = ref<string>('')
const codeSent = ref<boolean>(false)
const verifyCode = ref<string>('')
const { seconds: countdown, start: startCountdown } = useEmailCodeCooldown()

// Registration data from sessionStorage
type PendingAuthTokenField = 'pending_auth_token' | 'pending_oauth_token'
type PendingAuthSessionSummary = {
  token: string
  token_field: PendingAuthTokenField
  provider: string
  redirect?: string
}
type PendingOAuthCreateAccountResponse = {
  auth_result?: string
  access_token: string
  refresh_token?: string
  expires_in?: number
  token_type?: string
  provider?: string
  redirect?: string
}

const email = ref<string>('')
const password = ref<string>('')
const initialTurnstileToken = ref<string>('')
const initialTencentCaptchaRandstr = ref<string>('')
const codes = ref<RegistrationCodes>({})
const pendingAuthToken = ref<string>('')
const pendingAuthTokenField = ref<PendingAuthTokenField>('pending_auth_token')
const pendingProvider = ref<string>('')
const pendingRedirect = ref<string>('')
const pendingAdoptionDecision = ref<{
  adoptDisplayName?: boolean
  adoptAvatar?: boolean
} | null>(null)
const hasRegisterData = ref<boolean>(false)
const settingsChanged = ref(false)
let disposed = false

// Public settings
const turnstileEnabled = ref<boolean>(false)
const turnstileSiteKey = ref<string>('')
const tencentCaptchaEnabled = ref<boolean>(false)
const tencentCaptchaAppId = ref<string>('')
const tencentCaptchaRegion = ref<string>('cn')
const aliyunCaptchaEnabled = ref<boolean>(false)
const aliyunCaptchaSceneId = ref<string>('')
const aliyunCaptchaPrefix = ref<string>('')
const aliyunCaptchaRegion = ref<string>('cn')
const siteName = ref(BRAND_NAME)
const registrationEmailSuffixWhitelist = ref<string[]>([])
// 域名限量注册开关：开启时非白名单域名可注册 1 个账户（由后端判定），前端不做白名单预检。
const emailDomainQuotaEnabled = ref<boolean>(false)

// Turnstile for resend
const turnstileRef = ref<InstanceType<typeof TurnstileWidget> | null>(null)
const createAccountTurnstileRef = ref<InstanceType<typeof TurnstileWidget> | null>(null)
const resendTurnstileToken = ref<string>('')
const resendTencentCaptchaRandstr = ref<string>('')
const createAccountTurnstileToken = ref<string>('')
const createAccountTencentCaptchaRandstr = ref<string>('')
const showResendTurnstile = ref<boolean>(false)
const aliyunCaptchaReady = computed(
  () =>
    aliyunCaptchaEnabled.value &&
    Boolean(aliyunCaptchaSceneId.value) &&
    Boolean(aliyunCaptchaPrefix.value)
)
// 动作触发式验证码（腾讯/阿里云）：重发验证码、创建账号时弹窗验证
const actionCaptchaEnabled = computed(
  () =>
    (tencentCaptchaEnabled.value && Boolean(tencentCaptchaAppId.value)) ||
    aliyunCaptchaReady.value
)
const captchaEnabled = computed(
  () =>
    (turnstileEnabled.value && Boolean(turnstileSiteKey.value)) || actionCaptchaEnabled.value
)

const errors = ref({
  code: '',
  turnstile: ''
})

const validationToastMessage = computed(
  () => errors.value.code || errors.value.turnstile || ''
)
const createAccountTurnstileRequired = computed(() => turnstileEnabled.value)
const createAccountCaptchaEnabled = computed(
  () => turnstileEnabled.value || (isPendingOAuthFlow() && captchaEnabled.value)
)

useValidationToast(validationToastMessage)

// ==================== Lifecycle ====================

onUnmounted(() => { disposed = true })

onMounted(async () => {
  if (centralAccountEnabled) return
  const activePendingSession = authStore.pendingAuthSession as PendingAuthSessionSummary | null

  // Load registration data from sessionStorage
  const registerDataStr = sessionStorage.getItem('register_data')
  if (registerDataStr) {
    try {
      const registerData = JSON.parse(registerDataStr)
      if (typeof registerData.email !== 'string' || typeof registerData.password !== 'string') return
      email.value = registerData.email
      password.value = registerData.password
      initialTurnstileToken.value =
        registerData.tencent_captcha_ticket || registerData.turnstile_token || ''
      initialTencentCaptchaRandstr.value = registerData.tencent_captcha_randstr || ''
      codes.value = registrationCodes(registerData)
      // A new native draft owns its referral and redirect, even if an older OAuth session is still pending.
      if (registerData.flow !== 'native' || registerData.pending_provider) {
        const referral = codes.value.aff_code || loadAffiliateReferralCode()
        if (referral) codes.value.aff_code = referral
        pendingAuthToken.value = registerData.pending_auth_token || activePendingSession?.token || ''
        const field = registerData.pending_auth_token_field || activePendingSession?.token_field
        pendingAuthTokenField.value = field === 'pending_oauth_token' ? field : 'pending_auth_token'
        pendingProvider.value = registerData.pending_provider || activePendingSession?.provider || ''
        if (registerData.pending_adoption_decision) {
          pendingAdoptionDecision.value = {
            adoptDisplayName: registerData.pending_adoption_decision.adopt_display_name === true,
            adoptAvatar: registerData.pending_adoption_decision.adopt_avatar === true,
          }
        }
      }
      pendingRedirect.value = isPendingOAuthFlow()
        ? registerData.pending_redirect || activePendingSession?.redirect || ''
        : registrationRedirect(registerData.pending_redirect) || ''
      hasRegisterData.value = !!(email.value && password.value)
    } catch {
      hasRegisterData.value = false
    }
  } else if (activePendingSession) {
    pendingAuthToken.value = activePendingSession.token
    pendingAuthTokenField.value = activePendingSession.token_field
    pendingProvider.value = activePendingSession.provider
    pendingRedirect.value = activePendingSession.redirect || ''
  }

  if (hasRegisterData.value) await prepareVerification()
})

const { ready: settingsLoaded, failed: settingsFailed, load: loadSettings } = useAuthSettings(settings => {
  if (!isPendingOAuthFlow() && (settings.email_verify_enabled === false || settings.registration_enabled === false)) {
    requireRegistrationReview()
    return
  }
  turnstileEnabled.value = settings.turnstile_enabled
  turnstileSiteKey.value = settings.turnstile_site_key || ''
  tencentCaptchaEnabled.value = settings.tencent_captcha_enabled === true
  tencentCaptchaAppId.value = settings.tencent_captcha_app_id || ''
  tencentCaptchaRegion.value = settings.tencent_captcha_region || 'cn'
  aliyunCaptchaEnabled.value = settings.aliyun_captcha_enabled === true
  aliyunCaptchaSceneId.value = settings.aliyun_captcha_scene_id || ''
  aliyunCaptchaPrefix.value = settings.aliyun_captcha_prefix || ''
  aliyunCaptchaRegion.value = settings.aliyun_captcha_region || 'cn'
  registrationEmailSuffixWhitelist.value = normalizeRegistrationEmailSuffixWhitelist(
    settings.registration_email_suffix_whitelist || []
  )
  emailDomainQuotaEnabled.value = settings.registration_email_domain_quota_enabled === true
})

async function prepareVerification() {
  await loadSettings()
  if (settingsLoaded.value && !settingsChanged.value && !disposed) await sendCode()
}

// A changed policy is not authorization to replay the password or skip a fresh captcha.
function requireRegistrationReview() {
  if (disposed) return
  settingsChanged.value = true
  password.value = ''
  initialTurnstileToken.value = ''
  initialTencentCaptchaRandstr.value = ''
  sessionStorage.removeItem('register_data')
}

// ==================== Turnstile Handlers ====================

function onTurnstileVerify(token: string, randstr = ''): void {
  resendTurnstileToken.value = token
  resendTencentCaptchaRandstr.value = randstr
  errors.value.turnstile = ''
}

function onTurnstileExpire(): void {
  resendTurnstileToken.value = ''
  resendTencentCaptchaRandstr.value = ''
  errors.value.turnstile = t('auth.turnstileExpired')
}

function onTurnstileError(): void {
  resendTurnstileToken.value = ''
  resendTencentCaptchaRandstr.value = ''
  errors.value.turnstile = t('auth.turnstileFailed')
}

function onCreateAccountTurnstileVerify(token: string, randstr = ''): void {
  createAccountTurnstileToken.value = token
  createAccountTencentCaptchaRandstr.value = randstr
  errors.value.turnstile = ''
}

function onCreateAccountTurnstileExpire(): void {
  createAccountTurnstileToken.value = ''
  createAccountTencentCaptchaRandstr.value = ''
  errors.value.turnstile = t('auth.turnstileExpired')
}

function onCreateAccountTurnstileError(): void {
  createAccountTurnstileToken.value = ''
  createAccountTencentCaptchaRandstr.value = ''
  errors.value.turnstile = t('auth.turnstileFailed')
}

function resetCreateAccountTurnstile(): void {
  createAccountTurnstileToken.value = ''
  createAccountTencentCaptchaRandstr.value = ''
  createAccountTurnstileRef.value?.reset()
}

async function acquireResendActionProof(): Promise<boolean> {
  if (!actionCaptchaEnabled.value) return true

  const proof = await turnstileRef.value?.verifyAction()
  if (!proof) return false

  resendTurnstileToken.value = proof.token
  resendTencentCaptchaRandstr.value = proof.randstr
  return true
}

async function acquireCreateAccountActionProof(): Promise<boolean> {
  if (!isPendingOAuthFlow() || !actionCaptchaEnabled.value) return true

  const proof = await createAccountTurnstileRef.value?.verifyAction()
  if (!proof) return false

  createAccountTurnstileToken.value = proof.token
  createAccountTencentCaptchaRandstr.value = proof.randstr
  return true
}

function isPendingOAuthFlow(): boolean {
  return Boolean(pendingProvider.value.trim())
}

// 域名限量注册开启时交由后端按额度判定；pending OAuth / 换绑流程沿用后端策略，前端不预检。
function shouldBypassRegistrationEmailPolicy(): boolean {
  return emailDomainQuotaEnabled.value || isPendingOAuthFlow() || Boolean(pendingAuthToken.value.trim())
}

function resolvePendingOAuthCallbackRoute(provider: string): string {
  switch (provider.trim().toLowerCase()) {
    case 'linuxdo':
      return '/auth/linuxdo/callback'
    case 'oidc':
      return '/auth/oidc/callback'
    case 'wechat':
      return '/auth/wechat/callback'
    case 'qq':
      return '/auth/qq/callback'
    default:
      return '/auth/callback'
  }
}

function isPendingOAuthSessionResponse(data: PendingOAuthCreateAccountResponse): boolean {
  return data.auth_result === 'pending_session'
}

function getPendingOAuthSendCodeSessionResponse(
  data: PendingOAuthSendVerifyCodeResponse,
): PendingOAuthSendVerifyCodeResponse | null {
  return data.auth_result === 'pending_session' ? data : null
}

function persistPendingOAuthSession(provider: string, redirect?: string): void {
  authStore.setPendingAuthSession({
    token: pendingAuthToken.value,
    token_field: pendingAuthTokenField.value,
    provider: provider.trim() || pendingProvider.value.trim(),
    redirect: redirect || pendingRedirect.value || undefined,
  })
}

// ==================== Send Code ====================

async function sendCode(): Promise<void> {
  isSendingCode.value = true
  errorMessage.value = ''
  let requestSucceeded = false
  let captchaProofUsed = false

  try {
    if (!shouldBypassRegistrationEmailPolicy() && !isRegistrationEmailSuffixAllowed(email.value, registrationEmailSuffixWhitelist.value)) {
      errorMessage.value = buildEmailSuffixNotAllowedMessage()
      appStore.showError(errorMessage.value)
      return
    }

    const requestPayload = {
      email: email.value,
      ...(isPendingOAuthFlow() ? { [pendingAuthTokenField.value]: pendingAuthToken.value || undefined } : {}),
      // 优先使用重发时新获取的 token（因为初始 token 可能已被使用）
      turnstile_token:
        turnstileEnabled.value || aliyunCaptchaEnabled.value
          ? resendTurnstileToken.value || initialTurnstileToken.value || undefined
          : undefined,
      tencent_captcha_ticket: tencentCaptchaEnabled.value
        ? resendTurnstileToken.value || initialTurnstileToken.value || undefined
        : undefined,
      tencent_captcha_randstr: tencentCaptchaEnabled.value
        ? resendTencentCaptchaRandstr.value || initialTencentCaptchaRandstr.value || undefined
        : undefined
    }
    captchaProofUsed = Boolean(
      requestPayload.turnstile_token || requestPayload.tencent_captcha_ticket
    )
    // A reload during an in-flight send must not reuse a one-time challenge.
    if (captchaProofUsed) clearStoredCaptchaProof()
    const response = isPendingOAuthFlow()
      ? await sendPendingOAuthVerifyCode(requestPayload)
      : await sendVerifyCode(requestPayload)
    if (disposed) return
    requestSucceeded = true

    const pendingSendCodeSession = isPendingOAuthFlow()
      ? getPendingOAuthSendCodeSessionResponse(response as PendingOAuthSendVerifyCodeResponse)
      : null
    if (pendingSendCodeSession) {
      sessionStorage.removeItem('register_data')
      persistPendingOAuthSession(
        pendingSendCodeSession.provider || pendingProvider.value,
        pendingSendCodeSession.redirect,
      )
      await router.push(
        resolvePendingOAuthCallbackRoute(pendingSendCodeSession.provider || pendingProvider.value),
      )
      return
    }

    codeSent.value = true
    startCountdown(response.countdown)

    showResendTurnstile.value = false
  } catch (error: unknown) {
    if (disposed) return
    if (!isPendingOAuthFlow() && ['EMAIL_VERIFY_NOT_ENABLED', 'REGISTRATION_DISABLED'].includes(extractApiErrorCode(error) || '')) {
      requireRegistrationReview()
      return
    }
    if (isCaptchaVerificationError(error)) {
      // The first request can fail before the resend challenge has mounted.
      if (turnstileEnabled.value) {
        showResendTurnstile.value = true
      }
      await nextTick()
      turnstileRef.value?.reportFailure(error)
    }
    startCountdown(retryEmailCodeAfter(error))
    errorMessage.value = buildRegistrationErrorMessage(error, t('auth.sendCodeFailed'))

    appStore.showError(errorMessage.value)
  } finally {
    if (captchaProofUsed && !disposed) {
      initialTurnstileToken.value = ''
      initialTencentCaptchaRandstr.value = ''
      resendTurnstileToken.value = ''
      resendTencentCaptchaRandstr.value = ''
      turnstileRef.value?.reset()
      if (!requestSucceeded && turnstileEnabled.value) {
        showResendTurnstile.value = true
      }
    }
    isSendingCode.value = false
  }
}

function clearStoredCaptchaProof(): void {
  const registerDataStr = sessionStorage.getItem('register_data')
  if (!registerDataStr) return

  try {
    const registerData = JSON.parse(registerDataStr) as Record<string, unknown>
    delete registerData.turnstile_token
    delete registerData.tencent_captcha_ticket
    delete registerData.tencent_captcha_randstr
    sessionStorage.setItem('register_data', JSON.stringify(registerData))
  } catch {
    // Invalid registration state is handled by the existing onMounted parser.
  }
}

// ==================== Handlers ====================

async function handleResendCode(): Promise<void> {
  if (!settingsLoaded.value || settingsChanged.value || isLoading.value || isSendingCode.value || countdown.value > 0) return
  // Turnstile stays staged; Tencent is acquired from this action.
  if (turnstileEnabled.value && !showResendTurnstile.value) {
    showResendTurnstile.value = true
    return
  }

  if (turnstileEnabled.value && !resendTurnstileToken.value) {
    errors.value.turnstile = t('auth.completeVerification')
    return
  }

  if (!(await acquireResendActionProof())) {
    return
  }

  await sendCode()
}

function validateForm(): boolean {
  errors.value.code = ''

  if (!verifyCode.value.trim()) {
    errors.value.code = t('auth.codeRequired')
    return false
  }

  if (!/^\d{6}$/.test(verifyCode.value.trim())) {
    errors.value.code = t('auth.invalidCode')
    return false
  }

  return true
}

async function handleVerify(event?: Event): Promise<void> {
  if (!settingsLoaded.value || settingsChanged.value || isLoading.value || isSendingCode.value) return
  errorMessage.value = ''

  if (!validateForm()) {
    await focusInvalidField(event)
    return
  }

  if (!shouldBypassRegistrationEmailPolicy() && !isRegistrationEmailSuffixAllowed(email.value, registrationEmailSuffixWhitelist.value)) {
    errorMessage.value = buildEmailSuffixNotAllowedMessage()
    appStore.showError(errorMessage.value)
    return
  }

  if (createAccountTurnstileRequired.value && !createAccountTurnstileToken.value) {
    errors.value.turnstile = t('auth.completeVerification')
    return
  }

  if (!(await acquireCreateAccountActionProof())) {
    return
  }

  isLoading.value = true

  try {
    let supplierNotGranted = false
    if (isPendingOAuthFlow()) {
      const payload: Record<string, unknown> = {
        email: email.value,
        password: password.value,
        verify_code: verifyCode.value.trim(),
        ...((turnstileEnabled.value || aliyunCaptchaEnabled.value) &&
        createAccountTurnstileToken.value
          ? { turnstile_token: createAccountTurnstileToken.value }
          : {}),
        ...(tencentCaptchaEnabled.value && createAccountTurnstileToken.value
          ? {
              tencent_captcha_ticket: createAccountTurnstileToken.value,
              tencent_captcha_randstr: createAccountTencentCaptchaRandstr.value
          }
          : {}),
        ...oauthAffiliatePayload(codes.value.aff_code || loadAffiliateReferralCode()),
      }
      if (codes.value.invitation_code) {
        payload.invitation_code = codes.value.invitation_code
      }
      if (pendingAdoptionDecision.value?.adoptDisplayName !== undefined) {
        payload.adopt_display_name = pendingAdoptionDecision.value.adoptDisplayName
      }
      if (pendingAdoptionDecision.value?.adoptAvatar !== undefined) {
        payload.adopt_avatar = pendingAdoptionDecision.value.adoptAvatar
      }

      const { data } = await apiClient.post<PendingOAuthCreateAccountResponse>(
        '/auth/oauth/pending/create-account',
        payload
      )
      if (isPendingOAuthSessionResponse(data)) {
        sessionStorage.removeItem('register_data')
        persistPendingOAuthSession(data.provider || pendingProvider.value, data.redirect)
        await router.push(resolvePendingOAuthCallbackRoute(data.provider || pendingProvider.value))
        return
      }
      if (!isOAuthLoginCompletion(data)) {
        throw new Error(t('auth.verifyFailed'))
      }

      persistOAuthTokenContext(data)
      await authStore.setToken(data.access_token)
      authStore.clearPendingAuthSession?.()
    } else {
      // Register with verification code
      const user = await authStore.register({
        email: email.value,
        password: password.value,
        verify_code: verifyCode.value.trim(),
        turnstile_token:
          turnstileEnabled.value
            ? createAccountTurnstileToken.value || undefined
            : aliyunCaptchaEnabled.value ? initialTurnstileToken.value || undefined : undefined,
        tencent_captcha_ticket: tencentCaptchaEnabled.value ? initialTurnstileToken.value || undefined : undefined,
        tencent_captcha_randstr: tencentCaptchaEnabled.value ? initialTencentCaptchaRandstr.value || undefined : undefined,
        ...codes.value,
      })
      supplierNotGranted = Boolean(codes.value.supplier_invite_token && !user.supplier_id)
    }

    // Clear session data
    sessionStorage.removeItem('register_data')
    clearAllAffiliateReferralCodes()

    // Show success toast
    if (supplierNotGranted) appStore.showWarning(local('supplierNotGranted'))
    else appStore.showSuccess(t('auth.accountCreatedSuccess', { siteName: siteName.value }))

    // Redirect to dashboard
    await router.push(pendingRedirect.value || '/dashboard')
  } catch (error: unknown) {
    createAccountTurnstileRef.value?.reportFailure(error)
    errorMessage.value = buildRegistrationErrorMessage(error, t('auth.verifyFailed'))

    appStore.showError(errorMessage.value)
  } finally {
    initialTurnstileToken.value = ''
    initialTencentCaptchaRandstr.value = ''
    if (createAccountCaptchaEnabled.value) {
      resetCreateAccountTurnstile()
    }
    isLoading.value = false
  }
}

function handleBack(): void {
  // Clear session data
  sessionStorage.removeItem('register_data')
  if (hasRegisterData.value && !isPendingOAuthFlow()) authStore.registrationPrefill = codes.value

  // Go back to registration
  const redirect = registrationRedirect(pendingRedirect.value)
  router.push(redirect ? { path: '/register', query: { redirect } } : '/register')
}

function buildEmailSuffixNotAllowedMessage(): string {
  const normalizedWhitelist = normalizeRegistrationEmailSuffixWhitelist(
    registrationEmailSuffixWhitelist.value
  )
  if (normalizedWhitelist.length === 0) {
    return t('auth.emailSuffixNotAllowed')
  }
  const separator = String(locale.value || '').toLowerCase().startsWith('zh') ? '、' : ', '
  return t('auth.emailSuffixNotAllowedWithAllowed', {
    suffixes: formatRegistrationEmailSuffixWhitelistForMessage(normalizedWhitelist, {
      separator,
      more: (count) => t('auth.emailSuffixAllowedMore', { count })
    })
  })
}

function buildRegistrationErrorMessage(error: unknown, fallback: string): string {
  if (extractApiErrorCode(error) === 'EMAIL_ALIAS_NOT_ALLOWED') {
    return t('auth.emailAliasNotAllowed')
  }
  if (extractApiErrorCode(error) === 'EMAIL_DOMAIN_REGISTRATION_LIMIT') {
    return t('auth.emailDomainRegistrationLimit')
  }
  return buildAuthErrorMessage(error, { fallback })
}
</script>

<style scoped>
:deep(.verify-code) { min-height: 72px; font-family: var(--ritel-heading); font-size: 2rem; font-weight: 560; letter-spacing: .4em; font-variant-numeric: tabular-nums; }
.verify-resend { color: var(--ritel-primary); font-size: .9375rem; font-weight: 600; }
.verify-resend:disabled { opacity: .5; }
</style>
