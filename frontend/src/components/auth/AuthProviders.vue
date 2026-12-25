<template>
  <div v-if="providers.length" class="mt-3 grid gap-2">
    <ProviderGrid :providers="providers.slice(0, 2)" v-bind="options" @start="emit('start', $event)" />
    <details v-if="extra.length" class="group">
      <summary class="flex-wrap justify-between gap-x-2 font-semibold">
        {{ mode === 'login' ? t('authEntry.moreLogin') : t('authEntry.moreRegistration') }}
        <span class="flex gap-0.5 group-open:hidden" aria-hidden="true">
          <ProviderMark v-for="id in extra" :id="id" :key="id" :name="previewName(id)" />
        </span>
      </summary>
      <ProviderGrid class="mt-2" :providers="extra" v-bind="options" @start="emit('start', $event)" />
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { isWeChatWebOAuthEnabled, type OAuthLoginProvider } from '@/api/auth'
import type { PublicSettings } from '@/types'
import type { OAuthSectionEmits, OAuthSectionProps } from './oauthStart'
import ProviderGrid from './ProviderGrid.vue'
import ProviderMark from './ProviderMark.vue'

const props = defineProps<OAuthSectionProps & { settings: PublicSettings; mode: 'login' | 'register' }>()
const emit = defineEmits<OAuthSectionEmits>()
const { t } = useI18n()

// Keep a full row of direct choices even on sites that only enable regional providers.
const providers = computed(() => {
  const s = props.settings
  const enabled: OAuthLoginProvider[] = []
  if (s.github_oauth_enabled) enabled.push('github')
  if (s.google_oauth_enabled) enabled.push('google')
  if (s.linuxdo_oauth_enabled) enabled.push('linuxdo')
  if (props.mode === 'login' && s.dingtalk_oauth_enabled) enabled.push('dingtalk')
  if (props.mode === 'login' && s.qq_oauth_enabled) enabled.push('qq')
  if (isWeChatWebOAuthEnabled(s)) enabled.push('wechat')
  if (s.oidc_oauth_enabled) enabled.push('oidc')
  return enabled
})

function previewName(provider: OAuthLoginProvider) {
  if (provider === 'oidc') return options.value.providerName
  if (provider === 'wechat') return t('auth.wechatProviderName')
  if (provider === 'dingtalk') return t('auth.dingtalkProviderName')
}

const extra = computed(() => providers.value.slice(2))
const options = computed(() => ({
  disabled: props.disabled,
  compact: providers.value.length > 1,
  providerName: props.settings.oidc_oauth_provider_name || 'OIDC',
  affCode: props.affCode,
  promoCode: props.promoCode
}))
</script>
