<template>
  <OAuthButton provider="dingtalk" :name="t('auth.dingtalkProviderName')" :disabled="disabled" :compact="compact" @click="startLogin" />
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import OAuthButton from './OAuthButton.vue'
import { useOAuthStart, type OAuthSectionEmits, type OAuthSectionProps } from './oauthStart'

const props = defineProps<OAuthSectionProps>()
const emit = defineEmits<OAuthSectionEmits>()
const { t } = useI18n()
const begin = useOAuthStart(props)

function startLogin(): void {
  emit('start', { provider: 'dingtalk', params: begin().params })
}
</script>
