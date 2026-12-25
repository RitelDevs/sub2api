<template>
  <AuthLayout>
    <AuthOutcome v-if="isInvalidLink" shape="gem" tone="orange" icon="link" :title="t('auth.invalidResetLink')" :text="t('auth.invalidResetLinkHint')">
      <router-link to="/forgot-password" class="btn btn-primary btn-lg">{{ t('auth.requestNewResetLink') }}</router-link>
    </AuthOutcome>

    <AuthOutcome v-else-if="isSuccess" :title="t('auth.passwordResetSuccess')">
      <router-link to="/login" class="btn btn-primary btn-lg">{{ t('auth.signIn') }}</router-link>
    </AuthOutcome>

    <template v-else>
      <AuthHead :title="t('auth.resetPasswordTitle')"><bdi>{{ email }}</bdi></AuthHead>
      <form class="grid gap-5" @submit.prevent="handleSubmit">
        <!-- 让密码管理器知道改的是哪个账户。 -->
        <input type="email" name="email" :value="email" autocomplete="username" readonly hidden />
        <AuthField
          id="password"
          v-model="formData.password"
          type="password"
          :label="t('auth.newPassword')"
          :hint="t('auth.passwordHint')"
          :error="errors.password"
          required
          autofocus
          autocomplete="new-password"
          :disabled="isLoading"
          @input="errors.password = ''; errors.confirmPassword = ''"
        />
        <AuthField
          id="confirmPassword"
          v-model="formData.confirmPassword"
          type="password"
          :label="t('auth.confirmPassword')"
          :error="errors.confirmPassword"
          required
          autocomplete="new-password"
          :disabled="isLoading"
          @input="errors.confirmPassword = ''"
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
import { ref, reactive, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { focusInvalidField, useValidationToast } from './formFeedback'
import { useI18n } from 'vue-i18n'
import { AuthLayout } from '@/components/layout'
import AuthField from '@/components/auth/AuthField.vue'
import AuthHead from '@/components/auth/AuthHead.vue'
import AuthOutcome from '@/components/auth/AuthOutcome.vue'
import { useAppStore } from '@/stores'
import { resetPassword } from '@/api/auth'

const { t } = useI18n()

// ==================== Router & Stores ====================

const route = useRoute()
const appStore = useAppStore()

// ==================== State ====================

const isLoading = ref<boolean>(false)
const isSuccess = ref<boolean>(false)
const errorMessage = ref<string>('')

// URL parameters
const email = ref<string>('')
const token = ref<string>('')

const formData = reactive({
  password: '',
  confirmPassword: ''
})

const errors = reactive({
  password: '',
  confirmPassword: ''
})

const validationToastMessage = computed(
  () => errors.password || errors.confirmPassword || ''
)

useValidationToast(validationToastMessage)

// Check if the reset link is valid (has email and token)
const isInvalidLink = computed(() => !email.value || !token.value)

// ==================== Lifecycle ====================

onMounted(() => {
  // Get email and token from URL query parameters
  email.value = (route.query.email as string) || ''
  token.value = (route.query.token as string) || ''

  if (!email.value || !token.value) {
    appStore.showError(t('auth.invalidResetLink'))
  }
})

// ==================== Validation ====================

function validateForm(): boolean {
  errors.password = ''
  errors.confirmPassword = ''

  let isValid = true

  // Password validation
  if (!formData.password) {
    errors.password = t('auth.passwordRequired')
    isValid = false
  } else if (formData.password.length < 6) {
    errors.password = t('auth.passwordMinLength')
    isValid = false
  }

  // Confirm password validation
  if (!formData.confirmPassword) {
    errors.confirmPassword = t('auth.confirmPasswordRequired')
    isValid = false
  } else if (formData.password !== formData.confirmPassword) {
    errors.confirmPassword = t('auth.passwordsDoNotMatch')
    isValid = false
  }

  return isValid
}

// ==================== Form Handlers ====================

async function handleSubmit(event?: Event): Promise<void> {
  errorMessage.value = ''

  if (!validateForm()) {
    await focusInvalidField(event)
    return
  }

  isLoading.value = true

  try {
    await resetPassword({
      email: email.value,
      token: token.value,
      new_password: formData.password
    })

    isSuccess.value = true
    appStore.showSuccess(t('auth.passwordResetSuccess'))
  } catch (error: unknown) {
    const err = error as { message?: string; response?: { data?: { detail?: string; code?: string } } }

    // Check for invalid/expired token error
    if (err.response?.data?.code === 'INVALID_RESET_TOKEN') {
      errorMessage.value = t('auth.invalidOrExpiredToken')
    } else if (err.response?.data?.detail) {
      errorMessage.value = err.response.data.detail
    } else if (err.message) {
      errorMessage.value = err.message
    } else {
      errorMessage.value = t('auth.resetPasswordFailed')
    }

    appStore.showError(errorMessage.value)
  } finally {
    isLoading.value = false
  }
}
</script>
