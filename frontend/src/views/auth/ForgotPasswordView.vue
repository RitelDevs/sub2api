<template>
  <AuthLayout>
    <AuthOutcome v-if="isSubmitted" shape="cookie9" tone="blue" icon="mail" :title="t('auth.resetEmailSent')" :text="t('auth.resetEmailSentHint')">
      <router-link to="/login" class="btn btn-secondary btn-lg">{{ t('auth.backToLogin') }}</router-link>
    </AuthOutcome>

    <template v-else>
      <AuthHead :title="t('auth.forgotPasswordTitle')">
        {{ t('auth.rememberedPassword') }}
        <router-link to="/login">{{ t('auth.signIn') }}</router-link>
      </AuthHead>
      <AuthSettingsError v-if="settingsFailed" @retry="loadSettings" />
      <form v-else class="grid gap-5" @submit.prevent="handleSubmit">
        <AuthField
          id="email"
          v-model="formData.email"
          type="email"
          :label="t('auth.emailLabel')"
          :error="errors.email"
          required
          autofocus
          autocomplete="email"
          :disabled="isLoading"
          @input="errors.email = ''"
        />
        <TurnstileWidget
          v-if="captchaEnabled"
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
        <button type="submit" class="btn btn-primary btn-lg w-full" :disabled="!settingsLoaded || isLoading || (turnstileEnabled && !turnstileToken)">
          <span v-if="isLoading" class="spinner" aria-hidden="true" />
          {{ isLoading ? t('auth.sendingResetLink') : t('auth.sendResetLink') }}
        </button>
      </form>
    </template>
  </AuthLayout>
</template>

<script setup lang="ts">
import AuthSettingsError from '@/components/auth/AuthSettingsError.vue'
import { useAuthSettings } from '@/components/auth/useAuthSettings'
import { computed, ref, reactive, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { focusInvalidField, useValidationToast } from './formFeedback'
import { AuthLayout } from '@/components/layout'
import AuthField from '@/components/auth/AuthField.vue'
import AuthHead from '@/components/auth/AuthHead.vue'
import AuthOutcome from '@/components/auth/AuthOutcome.vue'
import TurnstileWidget from '@/components/CaptchaChallenge.vue'
import { useAppStore } from '@/stores'
import { forgotPassword } from '@/api/auth'

const { t } = useI18n()

// ==================== Stores ====================

const appStore = useAppStore()

// ==================== State ====================

const isLoading = ref<boolean>(false)
const isSubmitted = ref<boolean>(false)
const errorMessage = ref<string>('')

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
// 动作触发式验证码（腾讯/阿里云）：提交时弹窗验证
const actionCaptchaEnabled = computed(
  () =>
    (tencentCaptchaEnabled.value && Boolean(tencentCaptchaAppId.value)) ||
    aliyunCaptchaReady.value
)
const captchaEnabled = computed(
  () =>
    (turnstileEnabled.value && Boolean(turnstileSiteKey.value)) || actionCaptchaEnabled.value
)

const formData = reactive({
  email: ''
})

const errors = reactive({
  email: '',
  turnstile: ''
})

const validationToastMessage = computed(() => errors.email || errors.turnstile || '')

useValidationToast(validationToastMessage)

// ==================== Lifecycle ====================

const { ready: settingsLoaded, failed: settingsFailed, load: loadSettings } = useAuthSettings(settings => {
  turnstileEnabled.value = settings.turnstile_enabled
  turnstileSiteKey.value = settings.turnstile_site_key || ''
  tencentCaptchaEnabled.value = settings.tencent_captcha_enabled === true
  tencentCaptchaAppId.value = settings.tencent_captcha_app_id || ''
  tencentCaptchaRegion.value = settings.tencent_captcha_region || 'cn'
  aliyunCaptchaEnabled.value = settings.aliyun_captcha_enabled === true
  aliyunCaptchaSceneId.value = settings.aliyun_captcha_scene_id || ''
  aliyunCaptchaPrefix.value = settings.aliyun_captcha_prefix || ''
  aliyunCaptchaRegion.value = settings.aliyun_captcha_region || 'cn'
})

onMounted(loadSettings)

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

// ==================== Validation ====================

function validateForm(): boolean {
  errors.email = ''
  errors.turnstile = ''

  let isValid = true

  // Email validation
  if (!formData.email.trim()) {
    errors.email = t('auth.emailRequired')
    isValid = false
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
    errors.email = t('auth.invalidEmail')
    isValid = false
  }

  // Turnstile validation
  if (turnstileEnabled.value && !turnstileToken.value) {
    errors.turnstile = t('auth.completeVerification')
    isValid = false
  }

  return isValid
}

// ==================== Form Handlers ====================

async function handleSubmit(event?: Event): Promise<void> {
  if (!settingsLoaded.value || isLoading.value) return
  errorMessage.value = ''

  if (!validateForm()) {
    await focusInvalidField(event)
    return
  }

  isLoading.value = true
  try {
    if (!(await acquireActionProof())) return
    await forgotPassword({
      email: formData.email,
      turnstile_token:
        turnstileEnabled.value || aliyunCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_ticket: tencentCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_randstr: tencentCaptchaEnabled.value ? tencentCaptchaRandstr.value : undefined
    })

    isSubmitted.value = true
    appStore.showSuccess(t('auth.resetEmailSent'))
  } catch (error: unknown) {
    turnstileRef.value?.reportFailure(error)
    const err = error as { message?: string; response?: { data?: { detail?: string } } }

    if (err.response?.data?.detail) {
      errorMessage.value = err.response.data.detail
    } else if (err.message) {
      errorMessage.value = err.message
    } else {
      errorMessage.value = t('auth.sendResetLinkFailed')
    }

    appStore.showError(errorMessage.value)
  } finally {
    if (captchaEnabled.value) {
      resetCaptchaProof()
    }
    isLoading.value = false
  }
}
</script>
