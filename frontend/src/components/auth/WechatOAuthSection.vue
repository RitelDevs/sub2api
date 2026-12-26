<template>
  <OAuthButton provider="wechat" :name="t('auth.wechatProviderName')" :disabled="buttonDisabled" :compact="compact" @click="startLogin" />
  <p v-if="disabledHint" data-testid="wechat-oauth-hint" class="input-hint col-span-full">{{ disabledHint }}</p>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { resolveWeChatOAuthStart } from '@/api/auth'
import { useAppStore } from '@/stores'
import OAuthButton from './OAuthButton.vue'
import { useOAuthStart, type OAuthSectionEmits, type OAuthSectionProps } from './oauthStart'

const props = defineProps<OAuthSectionProps>()
const emit = defineEmits<OAuthSectionEmits>()

const appStore = useAppStore()
const begin = useOAuthStart(props)
const { t } = useI18n()

const resolvedStart = computed(() => resolveWeChatOAuthStart(appStore.cachedPublicSettings))
const buttonDisabled = computed(() => props.disabled || resolvedStart.value.mode === null)
const disabledHint = computed(() => {
  if (props.disabled) {
    return ''
  }
  switch (resolvedStart.value.unavailableReason) {
    case 'external_browser_required':
      return t('auth.oauthFlow.wechatSystemBrowserOnly')
    case 'wechat_browser_required':
      return t('auth.oauthFlow.wechatBrowserOnly')
    case 'native_app_required':
      return t('consoleInline.thisSiteOnlyHasWeChatMobileApp_5ffee2')
    case 'not_configured':
      return t('auth.oauthFlow.wechatNotConfigured')
    default:
      return ''
  }
})

onMounted(() => {
  if (!appStore.cachedPublicSettings && !appStore.publicSettingsLoaded) {
    appStore.fetchPublicSettings()
  }
})

function startLogin(): void {
  if (buttonDisabled.value || !resolvedStart.value.mode) {
    return
  }
  emit('start', { provider: 'wechat', params: { mode: resolvedStart.value.mode, ...begin().params } })
}
</script>
