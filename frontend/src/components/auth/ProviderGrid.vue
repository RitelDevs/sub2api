<template>
  <div class="provider-grid">
    <EmailOAuthButtons
      v-if="providers.includes('github') || providers.includes('google')"
      v-bind="common"
      :github-enabled="providers.includes('github')"
      :google-enabled="providers.includes('google')"
      :promo-code="promoCode"
      @start="emit('start', $event)"
    />
    <LinuxDoOAuthSection v-if="providers.includes('linuxdo')" v-bind="common" :promo-code="promoCode" @start="emit('start', $event)" />
    <DingTalkOAuthSection v-if="providers.includes('dingtalk')" v-bind="common" @start="emit('start', $event)" />
    <QQOAuthSection v-if="providers.includes('qq')" v-bind="common" @start="emit('start', $event)" />
    <WechatOAuthSection v-if="providers.includes('wechat')" v-bind="common" @start="emit('start', $event)" />
    <OidcOAuthSection v-if="providers.includes('oidc')" v-bind="common" :provider-name="providerName" @start="emit('start', $event)" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { OAuthLoginProvider } from '@/api/auth'
import type { OAuthSectionEmits, OAuthSectionProps } from './oauthStart'
import EmailOAuthButtons from './EmailOAuthButtons.vue'
import LinuxDoOAuthSection from './LinuxDoOAuthSection.vue'
import DingTalkOAuthSection from './DingTalkOAuthSection.vue'
import QQOAuthSection from './QQOAuthSection.vue'
import WechatOAuthSection from './WechatOAuthSection.vue'
import OidcOAuthSection from './OidcOAuthSection.vue'

const props = defineProps<OAuthSectionProps & { providers: OAuthLoginProvider[]; providerName: string }>()
const emit = defineEmits<OAuthSectionEmits>()
const common = computed(() => ({ disabled: props.disabled, compact: props.compact, affCode: props.affCode }))
</script>

<style scoped>
.provider-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.provider-grid > :deep(button:last-child:nth-child(odd)) { grid-column: 1 / -1; }
.provider-grid > :deep(button) { padding-inline: 12px; }
</style>
