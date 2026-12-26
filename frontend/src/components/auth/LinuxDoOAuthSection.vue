<template>
  <OAuthButton provider="linuxdo" :name="'Linux.do'" :disabled="disabled" :compact="compact" @click="startLogin" />
</template>

<script setup lang="ts">
import OAuthButton from './OAuthButton.vue'
import { useOAuthStart, type OAuthSectionEmits, type OAuthSectionProps } from './oauthStart'

const props = defineProps<OAuthSectionProps>()
const emit = defineEmits<OAuthSectionEmits>()
const begin = useOAuthStart(props)

function startLogin(): void {
  const { params, promoCode } = begin()
  if (promoCode) params.promo_code = promoCode
  emit('start', { provider: 'linuxdo', params })
}
</script>
