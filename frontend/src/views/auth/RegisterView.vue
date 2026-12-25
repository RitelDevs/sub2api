<template>
  <AuthLayout entry>
    <AuthHead :title="t('auth.signUp')">
      <template #action>
        <router-link class="btn btn-tonal btn-md" :to="appRedirect ? { path: '/login', query: { redirect: appRedirect } } : '/login'">
          {{ t('auth.signIn') }}
        </router-link>
      </template>
    </AuthHead>

    <div v-if="lotteryInviteNotice" role="status" class="card-tone-violet mb-6 rounded-[24px] px-5 py-4">
      <p v-if="lotteryInviteName" class="font-semibold">{{ lotteryInviteName }}</p>
      <p>{{ lotteryInviteNotice }}</p>
    </div>

    <AuthSettingsError v-if="settingsFailed" @retry="loadSettings" />
    <p v-else-if="!registrationEnabled && settingsLoaded" role="status" class="rounded-[24px] bg-surface-2 px-5 py-4">{{ t('auth.registrationDisabled') }}</p>

    <form v-else class="grid gap-4" @submit.prevent="handleRegister">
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
      <NewPasswordFields
        v-model:password="formData.password"
        v-model:confirmation="confirmPassword"
        v-model:password-error="errors.password"
        v-model:confirmation-error="errors.confirmPassword"
        :label="t('auth.passwordLabel')"
        :disabled="registrationActionDisabled"
      />

      <AuthField
        v-if="invitationCodeEnabled"
        id="invitation_code"
        v-model="formData.invitation_code"
        required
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
      <p v-if="invitationCodeEnabled && showBonus" data-testid="affiliate-signup-bonus" class="input-hint -mt-2">
        {{ t('auth.affiliateSignupBonusHint', { amount: affiliateSignupBonus }) }}
      </p>

      <details v-if="optionalInvitation || promoCodeEnabled" ref="optionalCodes" class="registration-codes group" :open="prefilledCodes">
        <summary class="flex-wrap gap-x-2 font-semibold">
          {{ codesLabel }}
          <span class="text-sm font-normal text-ink-muted group-open:sr-only">{{ t('common.optional') }}</span>
        </summary>
        <div class="mt-2 grid gap-4">
          <div v-if="optionalInvitation" data-testid="affiliate-invitation-field">
            <AuthField id="affiliate_code" v-model="formData.aff_code" :label="t('auth.invitationCodeLabel')" optional autocomplete="off" :disabled="registrationActionDisabled" />
            <p v-if="showBonus" data-testid="affiliate-signup-bonus" class="input-hint">
              {{ t('auth.affiliateSignupBonusHint', { amount: affiliateSignupBonus }) }}
            </p>
          </div>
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
        </div>
      </details>

      <div v-if="captcha.enabled" v-show="!agreement.prompt.visible" data-testid="registration-turnstile">
        <TurnstileWidget ref="widget" v-bind="captcha.options" v-on="captcha.events" />
      </div>
      <LoginAgreementPrompt
        v-if="agreement.prompt.documents.length"
        v-bind="agreement.prompt"
        @accept="agreement.accept"
        @reject="agreement.reject"
        @open="agreement.prompt.visible = true"
      />

      <button type="submit" class="btn btn-primary btn-lg w-full" :disabled="registrationActionDisabled || promoValidating || invitationValidating || captcha.pending">
        <span v-if="isLoading" class="spinner" aria-hidden="true" />
        {{ isLoading ? t('auth.processing') : emailVerifyEnabled ? t('auth.continue') : t('auth.createAccount') }}
      </button>
    </form>

    <AuthProviders
      v-if="settings && registrationEnabled"
      mode="register"
      :settings="settings"
      :disabled="registrationActionDisabled"
      :aff-code="formData.aff_code"
      :promo-code="formData.promo_code"
      @start="!registrationActionDisabled && startProviderLogin($event)"
    />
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
import NewPasswordFields from '@/components/auth/NewPasswordFields.vue'
import AuthProviders from '@/components/auth/AuthProviders.vue'
import { useAuthCaptcha } from '@/components/auth/useAuthCaptcha'
import { useLoginAgreement } from '@/components/auth/useLoginAgreement'
import { useProviderLogin } from '@/components/auth/useProviderLogin'
import { confirmationError, emailError, passwordError } from '@/components/auth/credentialErrors'
import LoginAgreementPrompt from '@/components/auth/LoginAgreementPrompt.vue'
import Icon from '@/components/icons/Icon.vue'
import TurnstileWidget from '@/components/CaptchaChallenge.vue'
import { useAuthStore, useAppStore } from '@/stores'
import { lotteryAPI, lotteryRuleKey, lotteryRuleParams } from '@/api/lottery'
import { validatePromoCode, validateInvitationCode } from '@/api/auth'
import { buildAuthErrorMessage } from '@/utils/authError'
import { extractApiErrorCode } from '@/utils/apiError'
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

const { t, locale } = useI18n()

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
const optionalInvitation = computed(() => affiliateEnabled.value && !invitationCodeEnabled.value)
const showBonus = computed(() => affiliateEnabled.value && affiliateSignupBonus.value > 0)
const optionalCodes = ref<HTMLDetailsElement | null>(null)
const prefilledCodes = ref(false)
const codesLabel = computed(() => {
  if (optionalInvitation.value && promoCodeEnabled.value) return t('authEntry.optionalCodes')
  return t(optionalInvitation.value ? 'auth.invitationCodeLabel' : 'auth.promoCodeLabel')
})
const registrationEmailSuffixWhitelist = ref<string[]>([])
// 域名限量注册开关：开启时非白名单域名可注册 1 个账户（由后端判定），前端不做白名单预检。
const emailDomainQuotaEnabled = ref<boolean>(false)
const { widget, captcha } = useAuthCaptcha()
const agreement = useLoginAgreement('register')
const { starting, start: startProviderLogin } = useProviderLogin(captcha)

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
  invitation_code: ''
})

const validationToastMessage = computed(() =>
  errors.email ||
  errors.password ||
  errors.confirmPassword ||
  (invitationValidation.invalid ? invitationValidation.message : '') ||
  errors.invitation_code ||
  (promoValidation.invalid ? promoValidation.message : '') ||
  captcha.error
)

const busy = computed(() => isLoading.value || starting.value || !settingsLoaded.value || lotteryVisitLoading.value)
const registrationActionDisabled = computed(() => busy.value || agreement.required)

useValidationToast(validationToastMessage)

function syncAffiliateReferralCode(): string {
  const code = resolveAffiliateReferralCode(route.query.aff, route.query.aff_code)
  if (code) {
    formData.aff_code = code
    if (optionalInvitation.value) prefilledCodes.value = true
  }
  return code
}

// ==================== Lifecycle ====================

const { settings, ready: settingsLoaded, failed: settingsFailed, load: loadSettings } = useAuthSettings(async settings => {
  registrationEnabled.value = settings.registration_enabled
  emailVerifyEnabled.value = settings.email_verify_enabled
  promoCodeEnabled.value = settings.promo_code_enabled
  invitationCodeEnabled.value = settings.invitation_code_enabled
  affiliateEnabled.value = settings.affiliate_enabled || settings.agent_reseller_enabled === true
  affiliateSignupBonus.value = settings.affiliate_signup_bonus || 0
  captcha.configure(settings)
  registrationEmailSuffixWhitelist.value = normalizeRegistrationEmailSuffixWhitelist(
    settings.registration_email_suffix_whitelist || []
  )
  emailDomainQuotaEnabled.value = settings.registration_email_domain_quota_enabled === true
  agreement.configure(settings)

  // Read promo code from URL parameter only if promo code is enabled
  if (promoCodeEnabled.value) {
    const promoParam = typeof route.query.promo === 'string' ? route.query.promo.trim() : ''
    if (promoParam) {
      prefilledCodes.value = true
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
      invitationValidation.message = t('auth.invitationCodeInvalid')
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

function buildEmailSuffixNotAllowedMessage(): string {
  const normalizedWhitelist = registrationEmailSuffixWhitelist.value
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
  errors.email = emailError(formData.email, t)
  // With a domain quota, the backend decides whether this domain has a slot.
  if (!errors.email && !emailDomainQuotaEnabled.value &&
    !isRegistrationEmailSuffixAllowed(formData.email, registrationEmailSuffixWhitelist.value)) {
    errors.email = buildEmailSuffixNotAllowedMessage()
  }
  errors.password = passwordError(formData.password, t)
  errors.confirmPassword = confirmationError(formData.password, confirmPassword.value, t)
  errors.invitation_code = invitationCodeEnabled.value && !formData.invitation_code.trim()
    ? t('auth.invitationCodeRequired') : ''
  captcha.error = captcha.pending ? t('auth.completeVerification') : ''
  if (promoValidation.invalid && optionalCodes.value) optionalCodes.value.open = true
  return !Object.values(errors).some(Boolean) && !captcha.pending && !promoValidation.invalid && !invitationValidation.invalid
}

async function handleRegister(event: Event) {
  if (busy.value || !registrationEnabled.value || !agreement.check() || promoValidating.value || invitationValidating.value) return
  if (!validateForm()) return focusInvalidField(event)

  isLoading.value = true
  try {
    const proof = await captcha.formProof()
    if (!proof) return
    const affCode = formData.aff_code.trim() || loadAffiliateReferralCode()
    if (affCode) formData.aff_code = affCode
    const registration = {
      email: formData.email,
      password: formData.password,
      ...proof,
      promo_code: formData.promo_code.trim() || undefined,
      invitation_code: formData.invitation_code.trim() || undefined,
      ...(affCode ? { aff_code: affCode } : {})
    }
    if (emailVerifyEnabled.value) {
      sessionStorage.setItem('register_data', JSON.stringify({ ...registration, pending_redirect: appRedirect.value }))
      await router.push('/email-verify')
      return
    }
    await authStore.register(registration)
    clearAffiliateReferralCode()
    appStore.showSuccess(t('auth.accountCreatedSuccess', { siteName: BRAND_NAME }))
    await router.push(appRedirect.value || '/dashboard')
  } catch (error) {
    captcha.reportFailure(error)
    appStore.showError(buildRegistrationErrorMessage(error, t('auth.registrationFailed')))
  } finally {
    if (captcha.enabled) captcha.reset()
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
