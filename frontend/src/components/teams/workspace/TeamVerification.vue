<template>
  <KeyFactorVerification v-if="verify" ref="factor" :factors="factors" :disabled="busy" />
  <UFormField v-else-if="!keyAction" :label="t('teams.security.passwordOptional')">
    <UInput v-model="password" type="password" autocomplete="current-password" :disabled="busy" />
  </UFormField>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { needsKeyVerification, type ApiKeyVerificationFactors, type ApiKeyVerificationPayload } from '@/api/teamKeyVerification'
import KeyFactorVerification from '../KeyFactorVerification.vue'
import UFormField from '../FormField.vue'
import UInput from '../Input.vue'

const props = defineProps<{ factors: ApiKeyVerificationFactors | null; busy: boolean; keyAction?: boolean }>()
const { t } = useI18n()
const password = ref('')
const factor = ref<InstanceType<typeof KeyFactorVerification>>()
const verify = computed(() => props.keyAction ? needsKeyVerification(props.factors) : !!props.factors?.available_methods?.length)

function read(): { verification?: ApiKeyVerificationPayload; password?: string } | null {
  if (!verify.value) return props.keyAction ? {} : { password: password.value || undefined }
  const verification = factor.value?.buildVerification()
  return verification ? { verification } : null
}
function reset() {
  factor.value?.reset()
  password.value = ''
}
defineExpose({ read, reset })
</script>
