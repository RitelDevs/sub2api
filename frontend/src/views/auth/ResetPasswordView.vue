<template>
  <AuthLayout>
    <AuthOutcome v-if="!email || !token || expired" shape="gem" tone="orange" icon="link" live="alert" :title="t('authEntry.invalidLink')">
      <router-link to="/forgot-password" class="btn btn-primary btn-lg">{{ t('authEntry.requestLink') }}</router-link>
      <router-link to="/login" class="btn btn-ghost">{{ t('auth.backToLogin') }}</router-link>
    </AuthOutcome>

    <AuthOutcome v-else-if="isSuccess" live="status" :title="t('auth.passwordResetSuccess')">
      <router-link to="/login" class="btn btn-primary btn-lg">{{ t('auth.signIn') }}</router-link>
    </AuthOutcome>

    <template v-else>
      <AuthHead :title="t('auth.resetPasswordTitle')"><bdi>{{ email }}</bdi></AuthHead>
      <form class="grid gap-4" @submit.prevent="handleSubmit">
        <!-- 让密码管理器知道改的是哪个账户。 -->
        <input type="email" name="email" :value="email" autocomplete="username" readonly hidden />
        <NewPasswordFields
          v-model:password="password"
          v-model:confirmation="confirmation"
          v-model:password-error="errors.password"
          v-model:confirmation-error="errors.confirmation"
          :label="t('auth.newPassword')"
          autofocus
          :disabled="isLoading"
        />
        <button type="submit" class="btn btn-primary btn-lg w-full" :disabled="isLoading">
          <span v-if="isLoading" class="spinner" aria-hidden="true" />
          {{ isLoading ? t('auth.resettingPassword') : t('auth.resetPassword') }}
        </button>
      </form>
    </template>
  </AuthLayout>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { AuthLayout } from '@/components/layout'
import AuthHead from '@/components/auth/AuthHead.vue'
import AuthOutcome from '@/components/auth/AuthOutcome.vue'
import NewPasswordFields from '@/components/auth/NewPasswordFields.vue'
import { confirmationError, passwordError } from '@/components/auth/credentialErrors'
import { useAppStore } from '@/stores'
import { resetPassword } from '@/api/auth'
import { extractApiErrorCode } from '@/utils/apiError'
import { buildAuthErrorMessage } from '@/utils/authError'
import { focusInvalidField, useValidationToast } from './formFeedback'

const { t } = useI18n()
const route = useRoute()
const appStore = useAppStore()
const email = computed(() => typeof route.query.email === 'string' ? route.query.email.trim() : '')
const token = computed(() => typeof route.query.token === 'string' ? route.query.token.trim() : '')
const isLoading = ref(false)
const isSuccess = ref(false)
const expired = ref(false)
const password = ref('')
const confirmation = ref('')
const errors = reactive({ password: '', confirmation: '' })
useValidationToast(computed(() => errors.password || errors.confirmation))

// A second reset link can reuse this route while a previous request is pending.
let revision = 0
watch([email, token], () => {
  revision++
  isLoading.value = isSuccess.value = expired.value = false
  password.value = confirmation.value = ''
  errors.password = errors.confirmation = ''
})

async function handleSubmit(event: Event) {
  if (isLoading.value || !email.value || !token.value || expired.value || isSuccess.value) return
  errors.password = passwordError(password.value, t)
  errors.confirmation = confirmationError(password.value, confirmation.value, t)
  if (errors.password || errors.confirmation) return focusInvalidField(event)

  const request = revision
  isLoading.value = true
  try {
    await resetPassword({ email: email.value, token: token.value, new_password: password.value })
    if (request === revision) isSuccess.value = true
  } catch (cause) {
    if (request !== revision) return
    if (extractApiErrorCode(cause) === 'INVALID_RESET_TOKEN') {
      expired.value = true
    } else {
      appStore.showError(buildAuthErrorMessage(cause, { fallback: t('auth.resetPasswordFailed') }))
    }
  } finally {
    if (request === revision) isLoading.value = false
  }
}
</script>
