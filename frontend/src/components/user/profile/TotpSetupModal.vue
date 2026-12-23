<template>
  <BaseDialog
    :show="true"
    :title="t('profile.totp.setupTitle')"
    width="narrow"
    :show-close-button="!busy"
    :close-on-escape="!busy"
    :close-on-click-outside="!busy"
    @close="requestClose"
  >
    <p class="mb-6 text-ink-muted">{{ stepDescription }}</p>
    <template v-if="step === 0">
      <div v-if="methodLoading" class="flex justify-center py-8 text-primary-600"><span class="spinner" role="status" :aria-label="t('common.loading')" /></div>
      <div v-else-if="verificationMethod === 'email'" class="flex items-end gap-2">
        <AuthField :id="fieldId" v-model="verifyForm.emailCode" class="min-w-0 flex-1" :label="t('profile.totp.emailCode')" :disabled="busy" maxlength="6" inputmode="numeric" autocomplete="one-time-code" />
        <button type="button" class="btn btn-secondary" :disabled="busy || codeCooldown > 0" @click="handleSendCode">
          {{ codeCooldown > 0 ? `${codeCooldown}s` : (sendingCode ? t('common.sending') : t('profile.totp.sendCode')) }}
        </button>
      </div>
      <AuthField v-else :id="fieldId" v-model="verifyForm.password" type="password" autocomplete="current-password" :label="t('profile.currentPassword')" :disabled="busy" @keyup.enter="handleVerifyAndSetup" />
    </template>

    <template v-else-if="step === 1 && setupData">
      <!-- 二维码要留白底，深色主题里也一样。 -->
      <img :src="qrCodeDataUrl" alt="QR Code" class="mx-auto h-52 w-52 rounded-[26px] bg-white p-2" />
      <p class="mb-2 mt-6 text-sm text-ink-muted">{{ t('profile.totp.manualEntry') }}</p>
      <div class="flex items-center gap-2 rounded-[18px] bg-surface-3 py-1 pl-5 pr-1">
        <code class="min-w-0 flex-1 select-all break-all text-sm">{{ setupData.secret }}</code>
        <button type="button" class="btn btn-ghost btn-icon btn-sm !px-0" :aria-label="t('consoleFields.copy')" @click="copySecret"><Icon name="copy" size="md" aria-hidden="true" /></button>
      </div>
    </template>

    <form v-else-if="step === 2" :id="verifyFormId" @submit.prevent="handleVerify">
      <OtpCode ref="otp" v-model="code" :label="t('profile.totp.enterCode')" :disabled="verifying" />
    </form>

    <template #footer>
      <template v-if="step === 0 && !methodLoading">
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="requestClose">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="!canProceedFromVerify || busy" @click="handleVerifyAndSetup">
          {{ setupLoading ? t('common.loading') : t('common.next') }}
        </button>
      </template>
      <template v-else-if="step === 1">
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="requestClose">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="!setupData" @click="step = 2">{{ t('common.next') }}</button>
      </template>
      <template v-else-if="step === 2">
        <button type="button" class="btn btn-secondary" :disabled="busy" @click="step = 1">{{ t('common.back') }}</button>
        <button type="submit" :form="verifyFormId" class="btn btn-primary" :disabled="verifying || code.length !== 6">
          {{ verifying ? t('common.verifying') : t('profile.totp.verify') }}
        </button>
      </template>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick, watch, computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import AuthField from '@/components/auth/AuthField.vue'
import OtpCode from '@/components/auth/OtpCode.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores/app'
import { totpAPI } from '@/api'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { TotpSetupResponse } from '@/types'
import QRCode from 'qrcode'

const emit = defineEmits<{
  close: []
  success: []
}>()

const { t } = useI18n()
const appStore = useAppStore()
const verifyFormId = useId()
const fieldId = useId()

// Step: 0 = verify identity, 1 = QR code, 2 = verify TOTP code
const step = ref(0)
const methodLoading = ref(true)
const verificationMethod = ref<'email' | 'password'>('password')
const verifyForm = ref({ emailCode: '', password: '' })
const sendingCode = ref(false)
let disposed = false
const codeCooldown = ref(0)
const cooldownTimer = ref<ReturnType<typeof setInterval> | null>(null)

const setupLoading = ref(false)
const setupData = ref<TotpSetupResponse | null>(null)
const verifying = ref(false)
const busy = computed(() => setupLoading.value || verifying.value || sendingCode.value)
const requestClose = () => { if (!busy.value) emit('close') }
const code = ref('')
const otp = ref<InstanceType<typeof OtpCode> | null>(null)
const qrCodeDataUrl = ref('')

const stepDescription = computed(() => {
  switch (step.value) {
    case 0:
      return verificationMethod.value === 'email'
        ? t('profile.totp.verifyEmailFirst')
        : t('profile.totp.verifyPasswordFirst')
    case 1:
      return t('profile.totp.setupStep1')
    case 2:
      return t('profile.totp.setupStep2')
    default:
      return ''
  }
})

const canProceedFromVerify = computed(() => {
  if (verificationMethod.value === 'email') {
    return verifyForm.value.emailCode.length === 6
  }
  return verifyForm.value.password.length > 0
})

// Generate QR code as base64 when setupData changes
watch(
  () => setupData.value?.qr_code_url,
  async (url) => {
    if (url) {
      try {
        qrCodeDataUrl.value = await QRCode.toDataURL(url, {
          width: 200,
          margin: 2,
          color: {
            dark: '#000000',
            light: '#ffffff'
          }
        })
      } catch (err) {
        console.error('Failed to generate QR code:', err)
      }
    }
  },
  { immediate: true }
)

const copySecret = async () => {
  if (setupData.value) {
    try {
      await navigator.clipboard.writeText(setupData.value.secret)
      appStore.showSuccess(t('common.copied'))
    } catch {
      appStore.showError(t('common.copyFailed'))
    }
  }
}

const loadVerificationMethod = async () => {
  methodLoading.value = true
  try {
    const method = await totpAPI.getVerificationMethod()
    verificationMethod.value = method.method
  } catch (err: any) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
    emit('close')
  } finally {
    methodLoading.value = false
  }
}

const handleSendCode = async () => {
  if (busy.value || codeCooldown.value > 0) return
  sendingCode.value = true
  try {
    await totpAPI.sendVerifyCode()
    if (disposed) return
    appStore.showSuccess(t('profile.totp.codeSent'))
    // Start cooldown
    codeCooldown.value = 60
    if (cooldownTimer.value) {
      clearInterval(cooldownTimer.value)
      cooldownTimer.value = null
    }
    cooldownTimer.value = setInterval(() => {
      codeCooldown.value--
      if (codeCooldown.value <= 0) {
        if (cooldownTimer.value) {
          clearInterval(cooldownTimer.value)
          cooldownTimer.value = null
        }
      }
    }, 1000)
  } catch (err: any) {
    appStore.showError(extractApiErrorMessage(err, t('profile.totp.sendCodeFailed')))
  } finally {
    sendingCode.value = false
  }
}

const handleVerifyAndSetup = async () => {
  if (busy.value || !canProceedFromVerify.value) return
  setupLoading.value = true

  try {
    const request = verificationMethod.value === 'email'
      ? { email_code: verifyForm.value.emailCode }
      : { password: verifyForm.value.password }

    setupData.value = await totpAPI.initiateSetup(request)
    step.value = 1
  } catch (err: any) {
    appStore.showError(extractApiErrorMessage(err, t('profile.totp.setupFailed')))
  } finally {
    setupLoading.value = false
  }
}

const handleVerify = async () => {
  const totpCode = code.value
  if (verifying.value || totpCode.length !== 6 || !setupData.value) return

  verifying.value = true

  try {
    await totpAPI.enable({
      totp_code: totpCode,
      setup_token: setupData.value.setup_token
    })
    appStore.showSuccess(t('profile.totp.enableSuccess'))
    emit('success')
  } catch (err: any) {
    appStore.showError(extractApiErrorMessage(err, t('profile.totp.verifyFailed')))
    // 解除禁用之后才能重新得到焦点。
    verifying.value = false
    await nextTick()
    otp.value?.reset()
  } finally {
    verifying.value = false
  }
}

onMounted(() => {
  loadVerificationMethod()
})

onUnmounted(() => {
  disposed = true
  if (cooldownTimer.value) {
    clearInterval(cooldownTimer.value)
    cooldownTimer.value = null
  }
})
</script>
