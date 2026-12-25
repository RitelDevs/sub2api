<template>
  <form class="grid gap-3" @submit.prevent="handleUpdateProfile">
    <label for="username" class="input-label !mb-0">{{ t('profile.username') }}</label>
    <div class="flex flex-wrap gap-2">
      <input id="username" v-model="username" type="text" autofocus class="input min-w-0 flex-1 basis-full sm:basis-48" autocomplete="nickname" />
      <button type="submit" :disabled="loading" class="btn btn-primary">{{ loading ? t('common.saving') : t('common.save') }}</button>
      <button type="button" class="btn btn-ghost" :disabled="loading" @click="emit('close')">{{ t('common.cancel') }}</button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { userAPI } from '@/api'
import { extractApiErrorMessage } from '@/utils/apiError'

const props = defineProps<{ initialUsername: string }>()
const emit = defineEmits<{ close: []; pending: [boolean] }>()

const { t } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()

const username = ref(props.initialUsername)
let savedUsername = props.initialUsername
const loading = ref(false)

watch(() => props.initialUsername, (val) => {
  if (username.value === savedUsername) username.value = val
  savedUsername = val
})

const handleUpdateProfile = async () => {
  if (loading.value) return
  if (!username.value.trim()) {
    appStore.showError(t('profile.usernameRequired'))
    return
  }

  loading.value = true
  emit('pending', true)
  const owner = authStore.user?.id
  const submittedUsername = username.value
  try {
    const updatedUser = await userAPI.updateProfile({
      username: submittedUsername
    })
    if (authStore.user?.id !== owner) return
    const untouched = username.value === submittedUsername
    if (untouched) username.value = updatedUser.username
    savedUsername = updatedUser.username
    authStore.user = updatedUser
    appStore.showSuccess(t('profile.updateSuccess'))
    if (untouched) emit('close')
  } catch (error: unknown) {
    if (authStore.user?.id === owner) appStore.showError(extractApiErrorMessage(error, t('profile.updateFailed')))
  } finally {
    loading.value = false
    emit('pending', false)
  }
}
</script>
