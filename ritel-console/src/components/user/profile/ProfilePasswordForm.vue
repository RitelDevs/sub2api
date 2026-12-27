<template>
  <form class="grid gap-5" @submit.prevent="handleChangePassword">
    <AuthField id="old_password" autofocus v-model="form.old_password" type="password" :label="t('profile.currentPassword')" :disabled="loading" required autocomplete="current-password" />
    <AuthField id="new_password" v-model="form.new_password" type="password" :label="t('profile.newPassword')" :hint="t('profile.passwordHint')" :disabled="loading" required autocomplete="new-password" />
    <AuthField id="confirm_password" v-model="form.confirm_password" type="password" :label="t('profile.confirmNewPassword')" :disabled="loading" required autocomplete="new-password" />
    <button type="submit" :disabled="loading" class="btn btn-primary btn-lg w-full">
      {{ loading ? t('profile.changingPassword') : t('profile.changePasswordButton') }}
    </button>
  </form>
</template>

<script setup lang="ts">
import AuthField from '@/components/auth/AuthField.vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { userAPI } from '@/api'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t } = useI18n()
const appStore = useAppStore()
const emit = defineEmits<{ success: []; pending: [boolean] }>()

const loading = ref(false)
const form = ref({
  old_password: '',
  new_password: '',
  confirm_password: ''
})

const handleChangePassword = async () => {
  if (loading.value) return
  if (form.value.new_password !== form.value.confirm_password) {
    appStore.showError(t('profile.passwordsNotMatch'))
    return
  }

  if (form.value.new_password.length < 8) {
    appStore.showError(t('profile.passwordTooShort'))
    return
  }

  loading.value = true
  emit('pending', true)
  try {
    await userAPI.changePassword(form.value.old_password, form.value.new_password)
    form.value = { old_password: '', new_password: '', confirm_password: '' }
    appStore.showSuccess(t('profile.passwordChangeSuccess'))
    emit('success')
  } catch (error: unknown) {
    appStore.showError(extractApiErrorMessage(error, t('profile.passwordChangeFailed')))
  } finally {
    loading.value = false
    emit('pending', false)
  }
}
</script>
