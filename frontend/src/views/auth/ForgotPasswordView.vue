<template>
  <AuthLayout>
    <AuthOutcome
      v-if="isSubmitted"
      shape="cookie9"
      tone="blue"
      icon="mail"
      live="status"
      :title="t('authEntry.checkEmail')"
      :text="t('authEntry.resetSent', { email })"
    >
      <router-link to="/login" class="btn btn-primary btn-lg">{{ t('auth.backToLogin') }}</router-link>
      <button type="button" class="btn btn-ghost" @click="editEmail">{{ t('authEntry.editEmail') }}</button>
    </AuthOutcome>

    <template v-else>
      <AuthHead :title="t('auth.forgotPasswordTitle')" />
      <AuthSettingsError v-if="settingsFailed" @retry="loadSettings" />
      <form v-else ref="form" class="grid gap-4" @submit.prevent="handleSubmit">
        <AuthField
          id="email"
          v-model="email"
          type="email"
          :label="t('authEntry.registeredEmail')"
          :error="error"
          required
          autofocus
          autocomplete="email"
          :disabled="isLoading"
          @input="error = ''"
        />
        <TurnstileWidget v-if="captcha.enabled" ref="widget" v-bind="captcha.options" v-on="captcha.events" />
        <button type="submit" class="btn btn-primary btn-lg w-full" :disabled="!settingsLoaded || isLoading || captcha.pending">
          <span v-if="isLoading" class="spinner" aria-hidden="true" />
          {{ isLoading ? t('auth.sendingResetLink') : t('auth.sendResetLink') }}
        </button>
      </form>
      <router-link to="/login" class="btn btn-ghost mt-3">{{ t('auth.backToLogin') }}</router-link>
    </template>
  </AuthLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { AuthLayout } from '@/components/layout'
import AuthField from '@/components/auth/AuthField.vue'
import AuthHead from '@/components/auth/AuthHead.vue'
import AuthOutcome from '@/components/auth/AuthOutcome.vue'
import AuthSettingsError from '@/components/auth/AuthSettingsError.vue'
import TurnstileWidget from '@/components/CaptchaChallenge.vue'
import { useAuthSettings } from '@/components/auth/useAuthSettings'
import { useAuthCaptcha } from '@/components/auth/useAuthCaptcha'
import { emailError } from '@/components/auth/credentialErrors'
import { useAppStore } from '@/stores'
import { forgotPassword } from '@/api/auth'
import { buildAuthErrorMessage } from '@/utils/authError'
import { focusInvalidField, useValidationToast } from './formFeedback'

const { t } = useI18n()
const appStore = useAppStore()
const form = ref<HTMLFormElement | null>(null)
const isLoading = ref(false)
const isSubmitted = ref(false)
const email = ref('')
const error = ref('')
const { widget, captcha } = useAuthCaptcha()
const { ready: settingsLoaded, failed: settingsFailed, load: loadSettings } = useAuthSettings(captcha.configure)
useValidationToast(computed(() => error.value || captcha.error))
onMounted(loadSettings)

async function editEmail() {
  isSubmitted.value = false
  await nextTick()
  form.value?.querySelector('input')?.select()
}

async function handleSubmit(event: Event) {
  if (!settingsLoaded.value || isLoading.value) return
  error.value = emailError(email.value, t)
  captcha.error = captcha.pending ? t('auth.completeVerification') : ''
  if (error.value || captcha.pending) return focusInvalidField(event)

  isLoading.value = true
  try {
    const proof = await captcha.formProof()
    if (!proof) return
    await forgotPassword({ email: email.value, ...proof })
    isSubmitted.value = true
  } catch (cause) {
    captcha.reportFailure(cause)
    appStore.showError(buildAuthErrorMessage(cause, { fallback: t('auth.sendResetLinkFailed') }))
  } finally {
    if (captcha.enabled) captcha.reset()
    isLoading.value = false
  }
}
</script>
