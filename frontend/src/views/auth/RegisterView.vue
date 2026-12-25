<template>
  <AuthLayout>
    <AuthHead :title="t('auth.createAccount')">
      {{ t('auth.alreadyHaveAccount') }}
      <router-link :to="appRedirect ? { path: '/login', query: { redirect: appRedirect } } : '/login'">{{ t('auth.signIn') }}</router-link>
    </AuthHead>

    <div v-if="lotteryInviteNotice" role="status" class="card-tone-violet mb-6 rounded-[24px] px-5 py-4">
      <p v-if="lotteryInviteName" class="font-semibold">{{ lotteryInviteName }}</p>
      <p>{{ lotteryInviteNotice }}</p>
    </div>

    <AuthSettingsError v-if="settingsFailed" @retry="loadSettings" />
    <p v-else-if="!registrationEnabled && settingsLoaded" role="status" class="rounded-[24px] bg-surface-2 px-5 py-4">{{ t('auth.registrationDisabled') }}</p>

    <form v-else class="grid gap-5" @submit.prevent="handleRegister">
      <AuthField
        id="email"
        v-model="formData.email"
        type="email"
        :label="t('auth.emailLabel')"
        :error="errors.email"
        required
        autofocus
        autocomplete="email"
        :disabled="registrationActionDisabled"
        @input="errors.email = ''"
      />
      <AuthField
        id="password"
        v-model="formData.password"
        type="password"
        :label="t('auth.passwordLabel')"
        :hint="t('auth.passwordHint')"
        :error="errors.password"
        required
        autocomplete="new-password"
        :disabled="registrationActionDisabled"
        @input="errors.password = ''; errors.confirmPassword = ''"
      />
      <AuthField
        id="confirmPassword"
        v-model="confirmPassword"
        type="password"
        :label="t('auth.confirmPassword')"
        :error="errors.confirmPassword"
        required
        autocomplete="new-password"
        :disabled="registrationActionDisabled"
        @input="errors.confirmPassword = ''"
      />

      <AuthField
        v-if="invitationCodeEnabled"
        id="invitation_code"
        v-model="formData.invitation_code"
        :label="t('auth.invitationCodeLabel')"
        :error="errors.invitation_code || (invitationValidation.invalid ? invitationValidation.message : '')"
        :hint="invitationValidation.valid ? t('auth.invitationCodeValid') : ''"
        :good="invitationValidation.valid"
        autocomplete="off"
        :disabled="registrationActionDisabled"
        @input="handleInvitationCodeInput"
      >
        <template v-if="invitationValidating || invitationValidation.valid" #trailing>
          <span v-if="invitationValidating" class="spinner" role="status" :aria-label="t('common.loading')" />
          <Icon v-else name="check" size="md" />
        </template>
      </AuthField>
      <div v-else-if="affiliateEnabled" data-testid="affiliate-invitation-field">
        <AuthField id="affiliate_code" v-model="formData.aff_code" :label="t('auth.invitationCodeLabel')" optional autocomplete="off" :disabled="registrationActionDisabled" />
      </div>
      <p v-if="affiliateEnabled && affiliateSignupBonus > 0" data-testid="affiliate-signup-bonus" class="input-hint -mt-3">
        {{ t('auth.affiliateSignupBonusHint', { amount: affiliateSignupBonus }) }}
      </p>

      <AuthField
        v-if="promoCodeEnabled"
        id="promo_code"
        v-model="formData.promo_code"
        :label="t('auth.promoCodeLabel')"
        optional
        :error="promoValidation.invalid ? promoValidation.message : ''"
        :hint="promoValidation.valid ? t('auth.promoCodeValid', { amount: formatDisplayAmount(promoValidation.bonusAmount, 2) }) : ''"
        :good="promoValidation.valid"
        autocomplete="off"
        :disabled="registrationActionDisabled"
        @input="handlePromoCodeInput"
      >
        <template v-if="promoValidating || promoValidation.valid" #trailing>
          <span v-if="promoValidating" class="spinner" role="status" :aria-label="t('common.loading')" />
          <Icon v-else name="check" size="md" />
        </template>
      </AuthField>

      <div v-if="captchaEnabled" v-show="!showAgreementModal" data-testid="registration-turnstile">
        <TurnstileWidget
          ref="turnstileRef"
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
      </div>

      <LoginAgreementPrompt
        v-if="loginAgreementEnabled"
        :accepted="agreementAccepted"
        :documents="loginAgreementDocuments"
        :mode="loginAgreementMode"
        :updated-at="loginAgreementUpdatedAt"
        :visible="showAgreementModal"
        @accept="acceptLoginAgreement"
        @reject="rejectLoginAgreement"
        @open="showAgreementModal = true"
      />

      <button type="submit" class="btn btn-primary btn-lg w-full" :disabled="registrationActionDisabled || promoValidating || invitationValidating || (turnstileEnabled && !turnstileToken)">
        <span v-if="isLoading" class="spinner" aria-hidden="true" />
        {{ isLoading ? t('auth.processing') : emailVerifyEnabled ? t('auth.continue') : t('auth.createAccount') }}
      </button>
    </form>

    <ProviderGrid v-if="showOAuthLogin" class="mt-8">
      <EmailOAuthButtons :disabled="registrationActionDisabled" :compact="severalProviders" :aff-code="formData.aff_code" :promo-code="formData.promo_code" :github-enabled="githubOAuthEnabled" :google-enabled="googleOAuthEnabled" @start="handleOAuthStart" />
      <LinuxDoOAuthSection v-if="linuxdoOAuthEnabled" :disabled="registrationActionDisabled" :compact="severalProviders" :aff-code="formData.aff_code" :promo-code="formData.promo_code" @start="handleOAuthStart" />
      <WechatOAuthSection v-if="wechatOAuthEnabled" :disabled="registrationActionDisabled" :compact="severalProviders" :aff-code="formData.aff_code" @start="handleOAuthStart" />
      <OidcOAuthSection v-if="oidcOAuthEnabled" :disabled="registrationActionDisabled" :compact="severalProviders" :provider-name="oidcOAuthProviderName" :aff-code="formData.aff_code" @start="handleOAuthStart" />
    </ProviderGrid>
  </AuthLayout>
</template>

<script setup lang="ts">
import AuthSettingsError from '@/components/auth/AuthSettingsError.vue'
import { useAuthSettings } from '@/components/auth/useAuthSettings'
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'

import { BRAND_NAME } from '@/utils/branding'
import { computed, ref, reactive, onMounted, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { focusInvalidField, useValidationToast } from './formFeedback'
import { useI18n } from 'vue-i18n'
import { registrationRedirect } from '@/utils/embedded-url'
import { AuthLayout } from '@/components/layout'
import AuthField from '@/components/auth/AuthField.vue'
import AuthHead from '@/components/auth/AuthHead.vue'
import ProviderGrid from '@/components/auth/ProviderGrid.vue'
import LinuxDoOAuthSection from '@/components/auth/LinuxDoOAuthSection.vue'
import OidcOAuthSection from '@/components/auth/OidcOAuthSection.vue'
import WechatOAuthSection from '@/components/auth/WechatOAuthSection.vue'
import EmailOAuthButtons from '@/components/auth/EmailOAuthButtons.vue'
import LoginAgreementPrompt from '@/components/auth/LoginAgreementPrompt.vue'
import Icon from '@/components/icons/Icon.vue'
import TurnstileWidget from '@/components/CaptchaChallenge.vue'
import { useAuthStore, useAppStore } from '@/stores'
import { lotteryAPI, lotteryRuleKey, lotteryRuleParams } from '@/api/lottery'
import {
  buildOAuthLoginStartURL,
  isWeChatWebOAuthEnabled,
  startOAuthLogin,
  type OAuthLoginStart,
  validatePromoCode,
  validateInvitationCode
} from '@/api/auth'
import { buildAuthErrorMessage } from '@/utils/authError'
import { extractApiErrorCode, extractI18nErrorMessage } from '@/utils/apiError'
import {
  formatRegistrationEmailSuffixWhitelistForMessage,
  isRegistrationEmailSuffixAllowed,
  normalizeRegistrationEmailSuffixWhitelist
} from '@/utils/registrationEmailPolicy'
import {
  clearAffiliateReferralCode,
  loadAffiliateReferralCode,
  resolveAffiliateReferralCode
} from '@/utils/oauthAffiliate'
import type { LoginAgreementDocument } from '@/types'

const { t, locale } = useI18n()
const LOGIN_AGREEMENT_STORAGE_KEY = 'sub2api_login_agreement_consent'

// ==================== Router & Stores ====================

const router = useRouter()
const route = useRoute()
const appRedirect = computed(() => registrationRedirect(route.query?.redirect))
const authStore = useAuthStore()
const lotteryVisitLoading = ref(false)
const lotteryInviteNotice = ref(''), lotteryInviteName = ref('')
const appStore = useAppStore()

// ==================== State ====================

const isLoading = ref<boolean>(false)
const errorMessage = ref<string>('')
const confirmPassword = ref('')

// Public settings
const registrationEnabled = ref<boolean>(true)
const emailVerifyEnabled = ref<boolean>(false)
// Public settings are injected into the app store before Vue mounts. Use that
// value for the first render so a disabled promo-code field never flashes
// while the async settings request is still in flight. If injection is
// unavailable, fail closed until the request explicitly enables the field.
const promoCodeEnabled = ref<boolean>(
  appStore.cachedPublicSettings?.promo_code_enabled === true
)
const invitationCodeEnabled = ref<boolean>(false)
const affiliateEnabled = ref<boolean>(false)
const affiliateSignupBonus = ref<number>(0)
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
const linuxdoOAuthEnabled = ref<boolean>(false)
const wechatOAuthEnabled = ref<boolean>(false)
const oidcOAuthEnabled = ref<boolean>(false)
const oidcOAuthProviderName = ref<string>('OIDC')
const githubOAuthEnabled = ref<boolean>(false)
const googleOAuthEnabled = ref<boolean>(false)
const registrationEmailSuffixWhitelist = ref<string[]>([])
// 域名限量注册开关：开启时非白名单域名可注册 1 个账户（由后端判定），前端不做白名单预检。
const emailDomainQuotaEnabled = ref<boolean>(false)
const loginAgreementEnabled = ref<boolean>(false)
const loginAgreementMode = ref<'modal' | 'checkbox' | string>('modal')
const loginAgreementUpdatedAt = ref<string>('')
const loginAgreementRevision = ref<string>('')
const loginAgreementDocuments = ref<LoginAgreementDocument[]>([])
const agreementAccepted = ref<boolean>(false)
const showAgreementModal = ref<boolean>(false)

// Turnstile
const turnstileRef = ref<InstanceType<typeof TurnstileWidget> | null>(null)
const turnstileToken = ref<string>('')
const tencentCaptchaRandstr = ref<string>('')
const aliyunCaptchaReady = computed(
  () =>
    aliyunCaptchaEnabled.value &&
    Boolean(aliyunCaptchaSceneId.value) &&
    Boolean(aliyunCaptchaPrefix.value)
)
// 动作触发式验证码（腾讯/阿里云）：提交、OAuth 启动时弹窗验证
const actionCaptchaEnabled = computed(
  () =>
    (tencentCaptchaEnabled.value && Boolean(tencentCaptchaAppId.value)) ||
    aliyunCaptchaReady.value
)
const captchaEnabled = computed(
  () =>
    (turnstileEnabled.value && Boolean(turnstileSiteKey.value)) || actionCaptchaEnabled.value
)

// Promo code validation
const promoValidating = ref<boolean>(false)
const promoValidation = reactive({
  valid: false,
  invalid: false,
  bonusAmount: null as number | null,
  message: ''
})
let promoRevision = 0
let promoValidateTimeout: ReturnType<typeof setTimeout> | null = null

// Invitation code validation
const invitationValidating = ref<boolean>(false)
const invitationValidation = reactive({
  valid: false,
  invalid: false,
  message: ''
})
let invitationRevision = 0
let invitationValidateTimeout: ReturnType<typeof setTimeout> | null = null

const formData = reactive({
  email: '',
  password: '',
  promo_code: '',
  invitation_code: '',
  aff_code: ''
})

const errors = reactive({
  email: '',
  password: '',
  confirmPassword: '',
  turnstile: '',
  invitation_code: ''
})

const validationToastMessage = computed(() =>
  errors.email ||
  errors.password ||
  errors.confirmPassword ||
  (invitationValidation.invalid ? invitationValidation.message : '') ||
  errors.invitation_code ||
  (promoValidation.invalid ? promoValidation.message : '') ||
  errors.turnstile ||
  ''
)

const oauthProviderCount = computed(() =>
  [linuxdoOAuthEnabled, wechatOAuthEnabled, oidcOAuthEnabled, githubOAuthEnabled, googleOAuthEnabled].filter((enabled) => enabled.value).length
)
const showOAuthLogin = computed(() => settingsLoaded.value && registrationEnabled.value && oauthProviderCount.value > 0)
const severalProviders = computed(() => oauthProviderCount.value > 1)

const agreementGateActive = computed(
  () => loginAgreementEnabled.value && !agreementAccepted.value
)

const registrationActionDisabled = computed(
  () => isLoading.value || !settingsLoaded.value || agreementGateActive.value || lotteryVisitLoading.value
)

useValidationToast(validationToastMessage)

function syncAffiliateReferralCode(): string {
  const code = resolveAffiliateReferralCode(route.query.aff, route.query.aff_code)
  if (code) {
    formData.aff_code = code
  }
  return code
}

// ==================== Lifecycle ====================

const { ready: settingsLoaded, failed: settingsFailed, load: loadSettings } = useAuthSettings(async settings => {
  registrationEnabled.value = settings.registration_enabled
  emailVerifyEnabled.value = settings.email_verify_enabled
  promoCodeEnabled.value = settings.promo_code_enabled
  invitationCodeEnabled.value = settings.invitation_code_enabled
  affiliateEnabled.value = settings.affiliate_enabled || settings.agent_reseller_enabled === true
  affiliateSignupBonus.value = settings.affiliate_signup_bonus || 0
  turnstileEnabled.value = settings.turnstile_enabled
  turnstileSiteKey.value = settings.turnstile_site_key || ''
  tencentCaptchaEnabled.value = settings.tencent_captcha_enabled === true
  tencentCaptchaAppId.value = settings.tencent_captcha_app_id || ''
  tencentCaptchaRegion.value = settings.tencent_captcha_region || 'cn'
  aliyunCaptchaEnabled.value = settings.aliyun_captcha_enabled === true
  aliyunCaptchaSceneId.value = settings.aliyun_captcha_scene_id || ''
  aliyunCaptchaPrefix.value = settings.aliyun_captcha_prefix || ''
  aliyunCaptchaRegion.value = settings.aliyun_captcha_region || 'cn'
  linuxdoOAuthEnabled.value = settings.linuxdo_oauth_enabled
  wechatOAuthEnabled.value = isWeChatWebOAuthEnabled(settings)
  oidcOAuthEnabled.value = settings.oidc_oauth_enabled
  oidcOAuthProviderName.value = settings.oidc_oauth_provider_name || 'OIDC'
  githubOAuthEnabled.value = settings.github_oauth_enabled
  googleOAuthEnabled.value = settings.google_oauth_enabled
  registrationEmailSuffixWhitelist.value = normalizeRegistrationEmailSuffixWhitelist(
    settings.registration_email_suffix_whitelist || []
  )
  emailDomainQuotaEnabled.value = settings.registration_email_domain_quota_enabled === true
  applyLoginAgreementSettings(settings)

  // Read promo code from URL parameter only if promo code is enabled
  if (promoCodeEnabled.value) {
    const promoParam = typeof route.query.promo === 'string' ? route.query.promo.trim() : ''
    if (promoParam) {
      formData.promo_code = promoParam
      // Validate the promo code from URL
      await validatePromoCodeDebounced(promoParam)
    }
  }
  syncAffiliateReferralCode()
})

onMounted(async () => {
  syncAffiliateReferralCode()
  await captureLotteryInvitation()
  await loadSettings()
})

async function captureLotteryInvitation() {
  const code = route.query.lottery_invite
  if (typeof code !== 'string' || !/^[a-f0-9]{64}$/i.test(code) || authStore.isAuthenticated) return
  lotteryVisitLoading.value = true
  try {
    try { localStorage.setItem('lottery_invitation_pending', '1') } catch { /* The HttpOnly receipt still binds during registration. */ }
    const pool = await lotteryAPI.visit(code)
    lotteryInviteName.value = pool.name
    lotteryInviteNotice.value = `${t(lotteryRuleKey(pool), lotteryRuleParams(pool))} ${t(pool.invite_config?.reward_to === 'both' ? 'lottery.rewardBoth' : 'lottery.rewardInviter')}${pool.mode === 'invite_visit' && pool.invite_config?.reward_to === 'both' ? ` ${t('lottery.visitRecipientNote')}` : ''}`
  } catch (e) {
    const reason = (e as { reason?: string }).reason
    lotteryInviteNotice.value = `${t(reason && ['LOTTERY_VISIT_BLOCKED', 'LOTTERY_VISIT_LIMIT', 'LOTTERY_INVITE_BOUND', 'LOTTERY_INVITE_STOPPED'].includes(reason) ? `lottery.errors.${reason}` : 'lottery.inviteUnavailable')} ${t('lottery.registrationUnaffected')}`
  } finally { lotteryVisitLoading.value = false }
}

watch(
  () => [route.query.aff, route.query.aff_code],
  () => {
    syncAffiliateReferralCode()
  }
)

onUnmounted(() => {
  promoRevision++
  invitationRevision++
  if (promoValidateTimeout) {
    clearTimeout(promoValidateTimeout)
  }
  if (invitationValidateTimeout) {
    clearTimeout(invitationValidateTimeout)
  }
})

// ==================== Login Agreement ====================

function applyLoginAgreementSettings(settings: {
  login_agreement_enabled?: boolean
  login_agreement_mode?: string
  login_agreement_updated_at?: string
  login_agreement_revision?: string
  login_agreement_documents?: LoginAgreementDocument[]
}): void {
  const documents = Array.isArray(settings.login_agreement_documents)
    ? settings.login_agreement_documents.filter((doc) => doc.title?.trim())
    : []
  loginAgreementDocuments.value = documents
  loginAgreementEnabled.value = settings.login_agreement_enabled === true && documents.length > 0
  loginAgreementMode.value = settings.login_agreement_mode === 'checkbox' ? 'checkbox' : 'modal'
  loginAgreementUpdatedAt.value = settings.login_agreement_updated_at || ''
  loginAgreementRevision.value =
    settings.login_agreement_revision ||
    `${loginAgreementUpdatedAt.value}:${documents.map((doc) => `${doc.id}:${doc.title}`).join('|')}`

  agreementAccepted.value = !loginAgreementEnabled.value || hasAcceptedLoginAgreement(loginAgreementRevision.value)
  showAgreementModal.value =
    loginAgreementEnabled.value && !agreementAccepted.value && loginAgreementMode.value !== 'checkbox'
}

function hasAcceptedLoginAgreement(revision: string): boolean {
  if (!revision) {
    return false
  }
  try {
    const raw = localStorage.getItem(LOGIN_AGREEMENT_STORAGE_KEY)
    if (!raw) {
      return false
    }
    const parsed = JSON.parse(raw) as { revision?: string }
    return parsed.revision === revision
  } catch {
    return false
  }
}

function acceptLoginAgreement(): void {
  if (loginAgreementRevision.value) {
    localStorage.setItem(
      LOGIN_AGREEMENT_STORAGE_KEY,
      JSON.stringify({
        revision: loginAgreementRevision.value,
        accepted_at: new Date().toISOString()
      })
    )
  }
  agreementAccepted.value = true
  showAgreementModal.value = false
}

function rejectLoginAgreement(): void {
  localStorage.removeItem(LOGIN_AGREEMENT_STORAGE_KEY)
  agreementAccepted.value = false
  showAgreementModal.value = false
  appStore.showWarning(t('legal.loginAgreementPrompt.registerRejectedWarning'))
}

// ==================== Promo Code Validation ====================

function handlePromoCodeInput(): void {
  const code = formData.promo_code.trim()
  promoRevision++
  if (promoValidateTimeout) clearTimeout(promoValidateTimeout)
  promoValidating.value = Boolean(code)

  // Clear previous validation
  promoValidation.valid = false
  promoValidation.invalid = false
  promoValidation.bonusAmount = null
  promoValidation.message = ''

  if (!code) return
  promoValidateTimeout = setTimeout(() => {
    validatePromoCodeDebounced(code)
  }, 500)
}

async function validatePromoCodeDebounced(code: string): Promise<void> {
  if (!code.trim()) return

  const revision = ++promoRevision
  promoValidating.value = true

  try {
    const result = await validatePromoCode(code)
    if (revision !== promoRevision) return

    if (result.valid) {
      promoValidation.valid = true
      promoValidation.invalid = false
      promoValidation.bonusAmount = result.bonus_amount || 0
      promoValidation.message = ''
    } else {
      promoValidation.valid = false
      promoValidation.invalid = true
      promoValidation.bonusAmount = null
      // 根据错误码显示对应的翻译
      promoValidation.message = getPromoErrorMessage(result.error_code)
    }
  } catch {
    if (revision !== promoRevision) return
    promoValidation.valid = false
    promoValidation.invalid = true
    promoValidation.message = t('auth.promoCodeInvalid')
  } finally {
    if (revision === promoRevision) promoValidating.value = false
  }
}

function getPromoErrorMessage(errorCode?: string): string {
  switch (errorCode) {
    case 'PROMO_CODE_NOT_FOUND':
      return t('auth.promoCodeNotFound')
    case 'PROMO_CODE_EXPIRED':
      return t('auth.promoCodeExpired')
    case 'PROMO_CODE_DISABLED':
      return t('auth.promoCodeDisabled')
    case 'PROMO_CODE_MAX_USED':
      return t('auth.promoCodeMaxUsed')
    case 'PROMO_CODE_ALREADY_USED':
      return t('auth.promoCodeAlreadyUsed')
    default:
      return t('auth.promoCodeInvalid')
  }
}

// ==================== Invitation Code Validation ====================

function handleInvitationCodeInput(): void {
  const code = formData.invitation_code.trim()
  invitationRevision++
  if (invitationValidateTimeout) clearTimeout(invitationValidateTimeout)
  invitationValidating.value = Boolean(code)

  // Clear previous validation
  invitationValidation.valid = false
  invitationValidation.invalid = false
  invitationValidation.message = ''
  errors.invitation_code = ''

  if (!code) return
  invitationValidateTimeout = setTimeout(() => {
    validateInvitationCodeDebounced(code)
  }, 500)
}

async function validateInvitationCodeDebounced(code: string): Promise<void> {
  const revision = ++invitationRevision
  invitationValidating.value = true

  try {
    const result = await validateInvitationCode(code)
    if (revision !== invitationRevision) return

    if (result.valid) {
      invitationValidation.valid = true
      invitationValidation.invalid = false
      invitationValidation.message = ''
    } else {
      invitationValidation.valid = false
      invitationValidation.invalid = true
      invitationValidation.message = getInvitationErrorMessage(result.error_code)
    }
  } catch {
    if (revision !== invitationRevision) return
    invitationValidation.valid = false
    invitationValidation.invalid = true
    invitationValidation.message = t('auth.invitationCodeInvalid')
  } finally {
    if (revision === invitationRevision) invitationValidating.value = false
  }
}

function getInvitationErrorMessage(errorCode?: string): string {
  switch (errorCode) {
    case 'INVITATION_CODE_NOT_FOUND':
      return t('auth.invitationCodeInvalid')
    case 'INVITATION_CODE_INVALID':
      return t('auth.invitationCodeInvalid')
    case 'INVITATION_CODE_USED':
      return t('auth.invitationCodeInvalid')
    case 'INVITATION_CODE_DISABLED':
      return t('auth.invitationCodeInvalid')
    default:
      return t('auth.invitationCodeInvalid')
  }
}

// ==================== Turnstile Handlers ====================

function onTurnstileVerify(token: string, randstr = ''): void {
  turnstileToken.value = token
  tencentCaptchaRandstr.value = randstr
  errors.turnstile = ''
}

function onTurnstileExpire(): void {
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  errors.turnstile = t('auth.turnstileExpired')
}

function onTurnstileError(): void {
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  errors.turnstile = t('auth.turnstileFailed')
}

function resetCaptchaProof(): void {
  turnstileRef.value?.reset()
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  errors.turnstile = ''
}

async function acquireActionProof(): Promise<boolean> {
  if (!actionCaptchaEnabled.value) return true

  const proof = await turnstileRef.value?.verifyAction()
  if (!proof) return false

  turnstileToken.value = proof.token
  tencentCaptchaRandstr.value = proof.randstr
  return true
}

async function handleOAuthStart(request: OAuthLoginStart): Promise<void> {
  if (registrationActionDisabled.value) return

  if (!actionCaptchaEnabled.value) {
    window.location.href = buildOAuthLoginStartURL(request)
    return
  }

  isLoading.value = true
  try {
    const proof = await turnstileRef.value?.verifyAction()
    if (!proof) return

    const result = await startOAuthLogin(
      request,
      tencentCaptchaEnabled.value
        ? {
            tencent_captcha_ticket: proof.token,
            tencent_captcha_randstr: proof.randstr
          }
        : { turnstile_token: proof.token }
    )
    window.location.href = result.authorize_url
  } catch (error: unknown) {
    turnstileRef.value?.reportFailure(error)
    errorMessage.value = extractI18nErrorMessage(
      error,
      t,
      'auth.errors',
      t('auth.turnstileFailed')
    )
    appStore.showError(errorMessage.value)
  } finally {
    resetCaptchaProof()
    isLoading.value = false
  }
}

// ==================== Validation ====================

function validateEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  return emailRegex.test(email)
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

function validateForm(): boolean {
  // Reset errors
  errors.email = ''
  errors.password = ''
  errors.confirmPassword = ''
  errors.turnstile = ''
  errors.invitation_code = ''

  let isValid = true

  if (agreementGateActive.value) {
    appStore.showWarning(t('legal.loginAgreementPrompt.registerRequiredWarning'))
    if (loginAgreementMode.value !== 'checkbox') {
      showAgreementModal.value = true
    }
    return false
  }

  // Email validation
  if (!formData.email.trim()) {
    errors.email = t('auth.emailRequired')
    isValid = false
  } else if (!validateEmail(formData.email)) {
    errors.email = t('auth.invalidEmail')
    isValid = false
  } else if (
    !emailDomainQuotaEnabled.value &&
    !isRegistrationEmailSuffixAllowed(formData.email, registrationEmailSuffixWhitelist.value)
  ) {
    // 域名限量注册关闭时保持严格白名单预检；开启时交给后端按域名额度判定
    errors.email = buildEmailSuffixNotAllowedMessage()
    isValid = false
  }

  // Password validation
  if (!formData.password) {
    errors.password = t('auth.passwordRequired')
    isValid = false
  } else if (formData.password.length < 6) {
    errors.password = t('auth.passwordMinLength')
    isValid = false
  }

  // Confirm password validation
  if (!confirmPassword.value) {
    errors.confirmPassword = t('auth.confirmPasswordRequired')
    isValid = false
  } else if (formData.password !== confirmPassword.value) {
    errors.confirmPassword = t('auth.passwordsDoNotMatch')
    isValid = false
  }

  // Invitation code validation (required when enabled)
  if (invitationCodeEnabled.value) {
    if (!formData.invitation_code.trim()) {
      errors.invitation_code = t('auth.invitationCodeRequired')
      isValid = false
    }
  }

  // Turnstile validation
  if (turnstileEnabled.value && !turnstileToken.value) {
    errors.turnstile = t('auth.completeVerification')
    isValid = false
  }

  return isValid
}

// ==================== Form Handlers ====================

async function handleRegister(event?: Event): Promise<void> {
  if (registrationActionDisabled.value || !registrationEnabled.value || promoValidating.value || invitationValidating.value) return
  // Clear previous error
  errorMessage.value = ''

  // Validate form
  if (!validateForm()) {
    await focusInvalidField(event)
    return
  }

  if (promoValidation.invalid || invitationValidation.invalid) {
    await focusInvalidField(event)
    return
  }

  isLoading.value = true
  try {
    if (!(await acquireActionProof())) return
    const affCode = formData.aff_code.trim() || loadAffiliateReferralCode()
    if (affCode) {
      formData.aff_code = affCode
    }

    // If email verification is enabled, redirect to verification page
    if (emailVerifyEnabled.value) {
      // Store registration data in sessionStorage
      sessionStorage.setItem(
        'register_data',
        JSON.stringify({
          email: formData.email,
          pending_redirect: appRedirect.value,
          password: formData.password,
          turnstile_token:
            turnstileEnabled.value || aliyunCaptchaEnabled.value ? turnstileToken.value : undefined,
          tencent_captcha_ticket: tencentCaptchaEnabled.value ? turnstileToken.value : undefined,
          tencent_captcha_randstr: tencentCaptchaEnabled.value ? tencentCaptchaRandstr.value : undefined,
          promo_code: formData.promo_code.trim() || undefined,
          invitation_code: formData.invitation_code.trim() || undefined,
          ...(affCode ? { aff_code: affCode } : {})
        })
      )

      // Navigate to email verification page
      await router.push('/email-verify')
      return
    }

    // Otherwise, directly register
    await authStore.register({
      email: formData.email,
      password: formData.password,
      turnstile_token:
        turnstileEnabled.value || aliyunCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_ticket: tencentCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_randstr: tencentCaptchaEnabled.value ? tencentCaptchaRandstr.value : undefined,
      promo_code: formData.promo_code.trim() || undefined,
      invitation_code: formData.invitation_code.trim() || undefined,
      ...(affCode ? { aff_code: affCode } : {})
    })
    clearAffiliateReferralCode()

    // Show success toast
    appStore.showSuccess(t('auth.accountCreatedSuccess', { siteName: siteName.value }))

    await router.push(appRedirect.value || '/dashboard')
  } catch (error: unknown) {
    turnstileRef.value?.reportFailure(error)
    // Handle registration error
    errorMessage.value = buildRegistrationErrorMessage(error, t('auth.registrationFailed'))

    // Also show error toast
    appStore.showError(errorMessage.value)
  } finally {
    if (captchaEnabled.value) {
      resetCaptchaProof()
    }
    isLoading.value = false
  }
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
