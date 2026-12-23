<template>
  <AuthSettingsError v-if="settingsFailed" @retry="loadSettings" />
  <form v-else class="grid gap-5" @submit.prevent="handleSubmit">
    <AuthField :id="`${testIdPrefix}-create-email`" v-model="email" type="email" autocomplete="email" :label="t('auth.emailLabel')" :data-testid="`${testIdPrefix}-create-account-email`" :disabled="isSubmitting || isSendingCode" />
    <AuthField :id="`${testIdPrefix}-create-password`" v-model="password" type="password" autocomplete="new-password" :label="t('auth.passwordLabel')" :hint="t('auth.passwordHint')" :data-testid="`${testIdPrefix}-create-account-password`" :disabled="isSubmitting" />
    <TurnstileWidget
      v-if="captchaEnabled"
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
    <!--
      第三方首登建号时后端无条件校验本地邮箱验证码（VerifyOAuthEmailCode 有意独立于
      全局 email_verify_enabled 开关，防止把他人邮箱绑进新账号），发码端点同样不看该开关。
      因此这里不能按全局开关隐藏发码入口，否则关闭邮箱验证后用户无法完成建号。
    -->
    <div class="flex items-start gap-2">
      <AuthField
        :id="`${testIdPrefix}-create-code`"
        v-model="verifyCode"
        class="min-w-0"
        inputmode="numeric"
        maxlength="6"
        autocomplete="one-time-code"
        :label="t('auth.verificationCode')"
        :hint="sendCodeSuccess ? t('auth.codeSentSuccess') : t('auth.verificationCodeHint')"
        :good="sendCodeSuccess"
        :data-testid="`${testIdPrefix}-create-account-verify-code`"
        :disabled="isSubmitting"
      />
      <button
        :data-testid="`${testIdPrefix}-create-account-send-code`"
        type="button"
        class="btn btn-tonal mt-[30px] shrink-0"
        :disabled="!settingsLoaded || isSubmitting || isSendingCode || countdown > 0 || !email.trim() || (turnstileEnabled && !turnstileToken)"
        @click="handleSendCode"
      >
        {{ isSendingCode ? t('auth.sendingCode') : countdown > 0 ? `${countdown}s` : t('auth.sendCode') }}
      </button>
    </div>
    <AuthField v-if="invitationCodeEnabled" :id="`${testIdPrefix}-create-invitation`" v-model="invitationCode" autocomplete="off" :label="t('auth.invitationCodeLabel')" :data-testid="`${testIdPrefix}-create-account-invitation-code`" :disabled="isSubmitting" />
    <button
      :data-testid="`${testIdPrefix}-create-account-submit`"
      type="button"
      class="btn btn-primary btn-lg w-full"
      :disabled="!settingsLoaded || isSendingCode || isSubmitting || !email.trim() || password.length < 6 || (invitationCodeEnabled && !invitationCode.trim()) || (turnstileEnabled && !turnstileToken)"
      @click="handleSubmit"
    >
      {{ isSubmitting ? t('common.processing') : t('auth.createAccount') }}
    </button>
    <button type="button" class="btn btn-ghost w-full" :disabled="isSubmitting" @click="emitSwitchToBind">{{ t('auth.oauthFlow.bindExistingAccount') }}</button>
  </form>
</template>

<script setup lang="ts">
import AuthSettingsError from '@/components/auth/AuthSettingsError.vue'
import { useAuthSettings } from '@/components/auth/useAuthSettings'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AuthField from './AuthField.vue'
import TurnstileWidget from '@/components/CaptchaChallenge.vue'
import { sendPendingOAuthVerifyCode } from '@/api/auth'
import { useAppStore } from '@/stores'

export type PendingOAuthCreateAccountPayload = {
  email: string
  password: string
  verifyCode: string
  turnstileToken?: string
  tencentCaptchaTicket?: string
  tencentCaptchaRandstr?: string
  invitationCode?: string
}

const props = defineProps<{
  initialEmail: string
  testIdPrefix: string
  isSubmitting: boolean
  errorMessage?: string
}>()

const emit = defineEmits<{
  submit: [payload: PendingOAuthCreateAccountPayload]
  switchToBind: [email: string]
}>()

const { t } = useI18n()
const appStore = useAppStore()

const email = ref('')
const password = ref('')
const verifyCode = ref('')
const invitationCode = ref('')
const isSendingCode = ref(false)
const sendCodeError = ref('')
const sendCodeSuccess = ref(false)
const countdown = ref(0)
const invitationCodeEnabled = ref(false)
const turnstileEnabled = ref(false)
const turnstileSiteKey = ref('')
const tencentCaptchaEnabled = ref(false)
const tencentCaptchaAppId = ref('')
const tencentCaptchaRegion = ref('cn')
const aliyunCaptchaEnabled = ref(false)
const aliyunCaptchaSceneId = ref('')
const aliyunCaptchaPrefix = ref('')
const aliyunCaptchaRegion = ref('cn')
const turnstileToken = ref('')
const tencentCaptchaRandstr = ref('')
const turnstileRef = ref<InstanceType<typeof TurnstileWidget> | null>(null)
const aliyunCaptchaReady = computed(
  () =>
    aliyunCaptchaEnabled.value &&
    Boolean(aliyunCaptchaSceneId.value) &&
    Boolean(aliyunCaptchaPrefix.value)
)
// 动作触发式验证码（腾讯/阿里云）：发送验证码、提交时弹窗验证
const actionCaptchaEnabled = computed(
  () =>
    (tencentCaptchaEnabled.value && Boolean(tencentCaptchaAppId.value)) ||
    aliyunCaptchaReady.value
)
const captchaEnabled = computed(
  () =>
    (turnstileEnabled.value && Boolean(turnstileSiteKey.value)) || actionCaptchaEnabled.value
)

let countdownTimer: ReturnType<typeof setInterval> | null = null
let disposed = false

watch(
  () => props.initialEmail,
  value => {
    email.value = value || ''
  },
  { immediate: true }
)

watch(sendCodeError, value => {
  if (value) {
    appStore.showError(value)
  }
})

watch(
  () => props.errorMessage,
  value => {
    if (value) {
      appStore.showError(value)
      if (captchaEnabled.value) {
        resetTurnstile()
      }
    }
  }
)

watch(
  () => [props.errorMessage, turnstileRef.value] as const,
  ([value, challenge]) => {
    if (value) challenge?.reportFailure(value)
  },
  { immediate: true, flush: 'post' }
)

function clearCountdown() {
  if (countdownTimer) {
    clearInterval(countdownTimer)
    countdownTimer = null
  }
}

function startCountdown(seconds: number) {
  clearCountdown()
  countdown.value = Math.max(0, seconds)

  if (countdown.value <= 0) {
    return
  }

  countdownTimer = setInterval(() => {
    if (countdown.value <= 1) {
      countdown.value = 0
      clearCountdown()
      return
    }

    countdown.value -= 1
  }, 1000)
}

function getRequestErrorMessage(error: unknown, fallback: string): string {
  const err = error as { message?: string; response?: { data?: { detail?: string; message?: string } } }
  return err.response?.data?.detail || err.response?.data?.message || err.message || fallback
}

function resetTurnstile() {
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  turnstileRef.value?.reset()
}

function onTurnstileVerify(token: string, randstr = '') {
  turnstileToken.value = token
  tencentCaptchaRandstr.value = randstr
  sendCodeError.value = ''
}

function onTurnstileExpire() {
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  sendCodeError.value = t('auth.turnstileExpired')
}

function onTurnstileError() {
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  sendCodeError.value = t('auth.turnstileFailed')
}

async function acquireActionProof(): Promise<boolean> {
  if (!actionCaptchaEnabled.value) return true

  const proof = await turnstileRef.value?.verifyAction()
  if (!proof) return false

  turnstileToken.value = proof.token
  tencentCaptchaRandstr.value = proof.randstr
  return true
}

async function handleSendCode() {
  if (!settingsLoaded.value || props.isSubmitting || isSendingCode.value || countdown.value > 0) return
  const trimmedEmail = email.value.trim()
  if (!trimmedEmail) {
    return
  }

  if (turnstileEnabled.value && !turnstileToken.value) {
    sendCodeError.value = t('auth.completeVerification')
    return
  }

  if (!(await acquireActionProof())) {
    return
  }

  isSendingCode.value = true
  sendCodeError.value = ''
  sendCodeSuccess.value = false

  try {
    const response = await sendPendingOAuthVerifyCode({
      email: trimmedEmail,
      turnstile_token:
        turnstileEnabled.value || aliyunCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_ticket: tencentCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_randstr: tencentCaptchaEnabled.value ? tencentCaptchaRandstr.value : undefined
    })
    if (disposed) return
    sendCodeSuccess.value = true
    startCountdown(response.countdown)
  } catch (error: unknown) {
    turnstileRef.value?.reportFailure(error)
    sendCodeError.value = getRequestErrorMessage(error, t('auth.sendCodeFailed'))
  } finally {
    if (captchaEnabled.value) {
      resetTurnstile()
    }
    isSendingCode.value = false
  }
}

async function handleSubmit() {
  if (!settingsLoaded.value || props.isSubmitting || isSendingCode.value || (invitationCodeEnabled.value && !invitationCode.value.trim())) return
  const trimmedEmail = email.value.trim()
  if (!trimmedEmail || password.value.length < 6) {
    return
  }

  // Turnstile 票据一次性：发送验证码已消耗上一枚，reset 后要等新票据回调。
  // 缺票时不能提交——create-account 端点会校验验证码，空 token 直接被判失败。
  // 表单的隐式提交（输入框回车）绕得过按钮的 disabled，所以这里必须再挡一次。
  if (turnstileEnabled.value && !turnstileToken.value) {
    sendCodeError.value = t('auth.completeVerification')
    return
  }

  if (!(await acquireActionProof())) {
    return
  }

  emit('submit', {
    email: trimmedEmail,
    password: password.value,
    verifyCode: verifyCode.value.trim(),
    ...((turnstileEnabled.value || aliyunCaptchaEnabled.value) && turnstileToken.value
      ? { turnstileToken: turnstileToken.value }
      : {}),
    ...(tencentCaptchaEnabled.value && turnstileToken.value
      ? {
          tencentCaptchaTicket: turnstileToken.value,
          tencentCaptchaRandstr: tencentCaptchaRandstr.value
        }
      : {}),
    invitationCode: invitationCode.value.trim() || undefined
  })

  if (actionCaptchaEnabled.value) {
    resetTurnstile()
  }
}

function emitSwitchToBind() {
  emit('switchToBind', email.value.trim())
}

const { ready: settingsLoaded, failed: settingsFailed, load: loadSettings } = useAuthSettings(settings => {
  invitationCodeEnabled.value = settings.invitation_code_enabled === true
  turnstileEnabled.value = settings.turnstile_enabled === true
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

onUnmounted(() => {
  disposed = true
  clearCountdown()
})
</script>
