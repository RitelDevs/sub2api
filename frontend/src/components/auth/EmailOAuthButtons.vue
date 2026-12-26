<template>
  <OAuthButton
    v-for="provider in providers"
    :key="provider"
    :provider="provider"
    :name="provider === 'github' ? 'GitHub' : 'Google'"
    :disabled="disabled"
    :compact="compact || providers.length > 1"
    @click="startLogin(provider)"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import OAuthButton from './OAuthButton.vue'
import { useOAuthStart, type OAuthSectionEmits, type OAuthSectionProps } from './oauthStart'

type EmailOAuthProvider = 'github' | 'google'
const EMAIL_OAUTH_PENDING_PROVIDER_KEY = 'email_oauth_pending_provider'

const props = defineProps<OAuthSectionProps & { githubEnabled?: boolean; googleEnabled?: boolean }>()
const emit = defineEmits<OAuthSectionEmits>()
const begin = useOAuthStart(props)
const providers = computed(() => ([
  props.githubEnabled && 'github',
  props.googleEnabled && 'google',
] as const).filter((provider): provider is EmailOAuthProvider => Boolean(provider)))

function startLogin(provider: EmailOAuthProvider): void {
  const { params, affiliateCode, promoCode } = begin()
  window.sessionStorage.setItem(EMAIL_OAUTH_PENDING_PROVIDER_KEY, provider)
  if (affiliateCode) params.aff_code = affiliateCode
  if (promoCode) params.promo_code = promoCode
  emit('start', { provider, params })
}
</script>
