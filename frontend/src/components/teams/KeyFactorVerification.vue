<template>
  <div class="space-y-4">
    <label class="block">
      <span class="input-label">{{ t('common.password') }}</span>
      <input ref="passwordEl" v-model="password" type="password" required :disabled="disabled"
        autocomplete="current-password" class="input w-full" @input="invalid = false" />
      <span v-if="invalid" role="alert" class="input-error-text block">{{ t('teams.validation.passwordRequired') }}</span>
    </label>
    <label v-if="factors?.totp_enabled !== false" class="block">
      <span class="input-label">{{ t('teams.verification.totpCode') }}</span>
      <input v-model="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"
        :disabled="disabled" class="input w-full" />
    </label>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ApiKeyVerificationFactors, ApiKeyVerificationPayload } from '@/api/teamKeyVerification'

defineProps<{ factors?: ApiKeyVerificationFactors | null; disabled?: boolean }>()
const { t } = useI18n()
const password = ref('')
const passwordEl = ref<HTMLInputElement>()
const code = ref('')
const invalid = ref(false)

function buildVerification(): ApiKeyVerificationPayload | null {
  if (!password.value) {
    invalid.value = true
    passwordEl.value?.focus()
    return null
  }
  return { method: 'password', password: password.value, code: code.value || undefined }
}

function reset() {
  password.value = ''
  code.value = ''
  invalid.value = false
}
defineExpose({ buildVerification, reset })
</script>
