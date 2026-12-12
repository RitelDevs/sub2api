<template>
  <AppLayout>
    <div
      data-testid="profile-shell"
      class="open-page profile-workspace"
    >
      <div v-if="refreshFailed" role="alert" class="flex flex-wrap items-center gap-3 py-3 text-sm">
        {{ hasBalance ? copy.refreshFailed : copy.dashboard.loadFailed }}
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
      />

      <div
        v-if="appStore.contactInfo"
        class="open-section flex items-center gap-4 py-5"
      >
        <div class="flex items-center gap-4">
          <div class="rounded-xl bg-primary-100 p-3 text-primary-600 dark:text-primary-600">
            <Icon name="chat" size="lg" />
          </div>
          <div>
            <AppHeading variant="subsection" as="h3" class="text-primary-800 dark:text-primary-200">
              {{ t('common.contactSupport') }}
            </AppHeading>
            <p class="text-sm font-medium">{{ appStore.contactInfo }}</p>
          </div>
        </div>
      </div>

      <ProfileQQBotCard />
      <SecurityRecords />
      <ProfilePasswordForm v-if="!centralAccountEnabled" />


      <ProfileTotpCard v-if="!centralAccountEnabled" />
      <ProfilePasskeyCard v-if="!centralAccountEnabled" :enabled="settings?.passkey_enabled === true" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { centralAccountEnabled } from '@/utils/accountConfig'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, onMounted } from 'vue'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import { useI18n } from 'vue-i18n'
import { useProfileBalance } from '@/composables/useProfileBalance'
import { Icon } from '@/components/icons'
import AppLayout from '@/components/layout/AppLayout.vue'
import ProfileInfoCard from '@/components/user/profile/ProfileInfoCard.vue'
import ProfileQQBotCard from '@/components/user/profile/ProfileQQBotCard.vue'
import SecurityRecords from '@/features/security-penalties/SecurityRecords.vue'
import ProfilePasswordForm from '@/components/user/profile/ProfilePasswordForm.vue'
import ProfileTotpCard from '@/components/user/profile/ProfileTotpCard.vue'
import ProfilePasskeyCard from '@/components/user/profile/ProfilePasskeyCard.vue'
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
.profile-workspace{max-width:82rem;margin-inline:auto}
</style>
