<template>
  <OAuthButton provider="oidc" :name="providerName?.trim() || 'OIDC'" :disabled="disabled" :compact="compact" @click="startLogin" />
</template>

<script setup lang="ts">
import OAuthButton from './OAuthButton.vue'
import { useOAuthStart, type OAuthSectionEmits, type OAuthSectionProps } from './oauthStart'

const props = defineProps<OAuthSectionProps & { providerName?: string }>()
const emit = defineEmits<OAuthSectionEmits>()
const begin = useOAuthStart(props)

function startLogin(): void {
  emit('start', { provider: 'oidc', params: begin().params })
}
</script>
