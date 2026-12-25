<template>
  <AuthField
    id="password"
    v-model="password"
    type="password"
    :label="label"
    :hint="t('auth.passwordHint')"
    inline-hint
    :error="passwordError"
    required
    :autofocus="autofocus"
    autocomplete="new-password"
    :disabled="disabled"
    @input="passwordError = ''; confirmationError = ''"
  />
  <AuthField
    id="confirmPassword"
    v-model="confirmation"
    type="password"
    :label="t('auth.confirmPassword')"
    :error="confirmationError"
    required
    autocomplete="new-password"
    :disabled="disabled"
    @input="confirmationError = ''"
  />
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AuthField from './AuthField.vue'

const { t } = useI18n()
defineProps<{ label: string; disabled: boolean; autofocus?: boolean }>()
const password = defineModel<string>('password', { required: true })
const confirmation = defineModel<string>('confirmation', { required: true })
const passwordError = defineModel<string>('passwordError', { required: true })
const confirmationError = defineModel<string>('confirmationError', { required: true })
</script>
