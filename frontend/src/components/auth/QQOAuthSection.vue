<template>
  <OAuthButton provider="qq" :name="'QQ'" :disabled="disabled" :compact="compact" @click="startLogin" />
</template>

<script setup lang="ts">
import OAuthButton from './OAuthButton.vue'
import { useOAuthStart, type OAuthSectionEmits, type OAuthSectionProps } from './oauthStart'

const props = defineProps<OAuthSectionProps>()
const emit = defineEmits<OAuthSectionEmits>()
const begin = useOAuthStart(props)

function startLogin(): void {
  emit('start', { provider: 'qq', params: begin().params })
}
</script>
