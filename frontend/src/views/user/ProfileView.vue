<template>
  <AppLayout>
    <div data-testid="profile-shell" class="open-page profile-page">
      <div v-if="refreshFailed" role="alert" class="card-tone-orange flex flex-wrap items-center gap-3 rounded-[28px] py-3 pl-6 pr-3 font-semibold">
        <span class="flex-1">{{ hasBalance ? copy.refreshFailed : copy.dashboard.loadFailed }}</span>
        <button type="button" class="btn btn-secondary" @click="refreshProfile(true)">{{ copy.retry }}</button>
      </div>
      <ProfileInfoCard
        :user="authStore.user"
        :linuxdo-enabled="settings?.linuxdo_oauth_enabled"
        :dingtalk-enabled="settings?.dingtalk_oauth_enabled"
        :oidc-enabled="settings?.oidc_oauth_enabled"
        :oidc-provider-name="settings?.oidc_oauth_provider_name || 'OIDC'"
        :wechat-enabled="isWeChatWebOAuthEnabled(settings)"
        :wechat-open-enabled="settings?.wechat_oauth_open_enabled"
        :wechat-mp-enabled="settings?.wechat_oauth_mp_enabled"
      >
        <template #main><ProfileQQBotCard /></template>
        <ProfileSecurityCard v-if="!centralAccountEnabled" :passkey-enabled="settings?.passkey_enabled === true" />
        <div class="segmented">
          <router-link to="/security-records" class="segmented-row is-interactive font-semibold"><Icon name="shield" size="md" aria-hidden="true" /><span class="flex-1">{{ t('securityRecords.title') }}</span><Icon name="chevronRight" size="md" aria-hidden="true" /></router-link>
          <router-link to="/coupons" class="segmented-row is-interactive font-semibold"><Icon name="gift" size="md" aria-hidden="true" /><span class="flex-1">{{ t('coupon.title') }}</span><Icon name="chevronRight" size="md" aria-hidden="true" /></router-link>
          <div v-if="appStore.contactInfo" class="segmented-row flex-wrap gap-y-0"><Icon name="chat" size="md" aria-hidden="true" /><strong>{{ t('common.contactSupport') }}</strong><span class="ml-auto select-all [overflow-wrap:anywhere]">{{ appStore.contactInfo }}</span></div>
        </div>
      </ProfileInfoCard>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { centralAccountEnabled } from '@/utils/accountConfig'
import { computed, onMounted } from 'vue'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import { useI18n } from 'vue-i18n'
import { useProfileBalance } from '@/composables/useProfileBalance'
import { Icon } from '@/components/icons'
import AppLayout from '@/components/layout/AppLayout.vue'
import ProfileInfoCard from '@/components/user/profile/ProfileInfoCard.vue'
import ProfileQQBotCard from '@/components/user/profile/ProfileQQBotCard.vue'
import ProfileSecurityCard from '@/components/user/profile/ProfileSecurityCard.vue'
import { isWeChatWebOAuthEnabled } from '@/api/auth'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const { t, locale } = useI18n()
const copy = computed(() => consoleUiMessages(locale.value))
const { failed: refreshFailed, hasBalance, refresh: refreshProfile } = useProfileBalance()
const appStore = useAppStore()
const authStore = useAuthStore()
const settings = computed(() => appStore.cachedPublicSettings)

onMounted(() => {
  void refreshProfile()
  if (!settings.value) void appStore.fetchPublicSettings()
})
</script>

<style scoped>
@media (max-width: 767px) {
  .profile-page :deep(.btn-sm) { min-height: 44px; }
  .profile-page :deep(.btn-icon) { min-width: 44px; }
}
</style>
