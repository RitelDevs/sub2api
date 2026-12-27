<template>
  <AuthLayout entry>
    <AuthHead :title="t('auth.signIn')">
      <template v-if="settings?.registration_enabled === true && !settings.backend_mode_enabled" #action>
        <router-link class="btn btn-tonal btn-md" :to="appRedirect ? { path: '/register', query: { redirect: appRedirect } } : '/register'">
          {{ t('auth.signUp') }}
        </router-link>
      </template>
    </AuthHead>

    <AuthSettingsError v-if="settingsFailed" @retry="loadSettings" />
    <form v-else class="grid gap-4" @submit.prevent="handleLogin">
      <AuthField
        id="email"
        v-model="formData.email"
        type="email"
        :label="t('auth.emailLabel')"
        :error="errors.email"
        required
        autofocus
        autocomplete="email"
        :disabled="authActionDisabled"
        @input="errors.email = ''"
      />
      <AuthField
        id="password"
        v-model="formData.password"
        type="password"
        :label="t('auth.passwordLabel')"
        :error="errors.password"
        required
        autocomplete="current-password"
        :disabled="authActionDisabled"
        @input="errors.password = ''"
      >
        <template v-if="settings?.password_reset_enabled && !settings.backend_mode_enabled" #aside>
          <router-link to="/forgot-password">{{ t('auth.forgotPassword') }}</router-link>
        </template>
      </AuthField>

      <div v-if="captcha.enabled" v-show="!agreement.prompt.visible">
        <TurnstileWidget ref="widget" v-bind="captcha.options" v-on="captcha.events" />
      </div>
      <LoginAgreementPrompt
        v-if="agreement.prompt.documents.length"
        v-bind="agreement.prompt"
        @accept="agreement.accept"
        @reject="agreement.reject"
        @open="agreement.prompt.visible = true"
      />

      <button type="submit" class="btn btn-primary btn-lg w-full" :disabled="authActionDisabled">
        <span v-if="isLoading" class="spinner" aria-hidden="true" />
        {{ isLoading ? t('auth.signingIn') : t('auth.signIn') }}
      </button>
    </form>

    <button v-if="showPasskeyLogin" type="button" class="btn btn-secondary mt-3 w-full" :disabled="authActionDisabled" @click="handlePasskeyLogin">
      <span v-if="passkeyLoading" class="spinner" aria-hidden="true" />
      <Icon v-else name="key" size="md" />
      {{ passkeyLoading ? t('auth.passkeySigningIn') : t('auth.passkeySignIn') }}
    </button>
    <AuthProviders
      v-if="settings && !settings.backend_mode_enabled"
      mode="login"
      :settings="settings"
      :disabled="authActionDisabled"
      @start="!authActionDisabled && startProviderLogin($event)"
    />
  </AuthLayout>

  <TotpLoginModal
    v-if="show2FAModal"
    ref="totpModalRef"
    :temp-token="totpTempToken"
    :user-email-masked="totpUserEmailMasked"
    @verify="handle2FAVerify"
    @cancel="handle2FACancel"
  />
</template>

<script setup lang="ts">
import { computed, ref, reactive, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { isTotp2FARequired } from '@/api/auth'
import { useAuthStore, useAppStore } from '@/stores'
import { registrationRedirect } from '@/utils/embedded-url'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { clearAllAffiliateReferralCodes } from '@/utils/oauthAffiliate'
import { AuthLayout } from '@/components/layout'
import AuthField from '@/components/auth/AuthField.vue'
import AuthHead from '@/components/auth/AuthHead.vue'
import AuthProviders from '@/components/auth/AuthProviders.vue'
import AuthSettingsError from '@/components/auth/AuthSettingsError.vue'
import LoginAgreementPrompt from '@/components/auth/LoginAgreementPrompt.vue'
import TotpLoginModal from '@/components/auth/TotpLoginModal.vue'
import Icon from '@/components/icons/Icon.vue'
import TurnstileWidget from '@/components/CaptchaChallenge.vue'
import { useAuthSettings } from '@/components/auth/useAuthSettings'
import { useAuthCaptcha } from '@/components/auth/useAuthCaptcha'
import { useLoginAgreement } from '@/components/auth/useLoginAgreement'
import { useProviderLogin } from '@/components/auth/useProviderLogin'
import { emailError, passwordError } from '@/components/auth/credentialErrors'
import { focusInvalidField, useValidationToast } from './formFeedback'

const { t } = useI18n()
const router = useRouter()
const appRedirect = computed(() => registrationRedirect(router.currentRoute?.value?.query?.redirect))
const authStore = useAuthStore()
const appStore = useAppStore()
const isLoading = ref(false)
const passkeyLoading = ref(false)
const formData = reactive({ email: '', password: '' })
const errors = reactive({ email: '', password: '' })
const show2FAModal = ref(false)
const totpTempToken = ref('')
const totpUserEmailMasked = ref('')
const totpModalRef = ref<InstanceType<typeof TotpLoginModal> | null>(null)

const { widget, captcha } = useAuthCaptcha()
const agreement = useLoginAgreement('login')
const { starting, start: startProviderLogin } = useProviderLogin(captcha)
const { settings, failed: settingsFailed, load: loadSettings } = useAuthSettings(value => {
  captcha.configure(value)
  agreement.configure(value)
})
const busy = computed(() => !settings.value || isLoading.value || passkeyLoading.value || starting.value)
const authActionDisabled = computed(() => busy.value || agreement.required)
const showPasskeyLogin = computed(() => settings.value?.passkey_enabled === true && typeof window.PublicKeyCredential !== 'undefined')
useValidationToast(computed(() => errors.email || errors.password || captcha.error))

onMounted(() => {
  if (sessionStorage.getItem('auth_expired')) {
    sessionStorage.removeItem('auth_expired')
    appStore.showWarning(t('auth.reloginRequired'))
  }
  return loadSettings()
})

async function finishLogin() {
  clearAllAffiliateReferralCodes()
  appStore.showSuccess(t('auth.loginSuccess'))
  await router.push((router.currentRoute.value.query.redirect as string) || '/dashboard')
}

async function handleLogin(event: Event) {
  if (busy.value || !agreement.check()) return
  errors.email = emailError(formData.email, t)
  errors.password = passwordError(formData.password, t)
  captcha.error = ''
  if (errors.email || errors.password) return focusInvalidField(event)

  isLoading.value = true
  try {
    const proof = await captcha.formProof()
    if (!proof) return
    const response = await authStore.login({ ...formData, ...proof })
    if (isTotp2FARequired(response)) {
      totpTempToken.value = response.temp_token || ''
      totpUserEmailMasked.value = response.user_email_masked || ''
      show2FAModal.value = true
      return
    }
    await finishLogin()
  } catch (error) {
    captcha.reportFailure(error)
    appStore.showError(extractI18nErrorMessage(error, t, 'auth.errors', t('auth.loginFailed')))
  } finally {
    if (captcha.enabled) captcha.reset()
    isLoading.value = false
  }
}

async function handlePasskeyLogin() {
  if (busy.value || !agreement.check()) return
  passkeyLoading.value = true
  try {
    const proof = captcha.actionEnabled ? await captcha.actionProof() : undefined
    if (proof === null) return
    await authStore.loginWithPasskey(proof)
    await finishLogin()
  } catch (error) {
    captcha.reportFailure(error)
    const fallback = error instanceof DOMException && error.name === 'NotAllowedError'
      ? t('auth.passkeyCancelled')
      : t('auth.passkeyFailed')
    appStore.showError(extractI18nErrorMessage(error, t, 'auth.errors', fallback))
  } finally {
    if (captcha.actionEnabled) captcha.reset()
    passkeyLoading.value = false
  }
}

async function handle2FAVerify(code: string) {
  totpModalRef.value?.setVerifying(true)
  try {
    await authStore.login2FA(totpTempToken.value, code)
    show2FAModal.value = false
    await finishLogin()
  } catch (error) {
    captcha.reportFailure(error)
    const err = error as { message?: string; response?: { data?: { message?: string } } }
    totpModalRef.value?.setError(err.response?.data?.message || err.message || t('auth.totpFailed'))
    totpModalRef.value?.setVerifying(false)
  }
}

function handle2FACancel() {
  show2FAModal.value = false
  totpTempToken.value = ''
  totpUserEmailMasked.value = ''
}
</script>
