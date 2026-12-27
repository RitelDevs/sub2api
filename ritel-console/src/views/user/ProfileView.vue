<template>
  <AppLayout>
    <template #actions><ProfileLinks actions /></template>
    <div ref="shell" data-testid="profile-shell" class="open-page">
      <div v-if="refreshFailed" role="alert" class="card-tone-orange flex flex-wrap items-center gap-3 rounded-[28px] py-3 pl-6 pr-3 font-semibold">
        <span class="flex-1">{{ hasBalance ? copy.refreshFailed : copy.dashboard.loadFailed }}</span>
        <button type="button" class="btn btn-secondary" @click="refreshProfile(true)">{{ copy.retry }}</button>
      </div>
      <ProfileInfoCard
        :key="authStore.user?.id"
        :user="authStore.user"
        :linuxdo-enabled="settings?.linuxdo_oauth_enabled"
        :dingtalk-enabled="settings?.dingtalk_oauth_enabled"
        :oidc-enabled="settings?.oidc_oauth_enabled"
        :oidc-provider-name="settings?.oidc_oauth_provider_name || 'OIDC'"
        :wechat-enabled="isWeChatWebOAuthEnabled(settings)"
        :wechat-open-enabled="settings?.wechat_oauth_open_enabled"
        :wechat-mp-enabled="settings?.wechat_oauth_mp_enabled"
      >
        <template v-if="!centralAccountEnabled" #security>
          <ProfileSecurityCard :passkey-enabled="settings?.passkey_enabled === true" />
        </template>
        <ProfileQQBotCard />
      </ProfileInfoCard>
      <ProfileLinks :contact="appStore.contactInfo" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { centralAccountEnabled } from '@/utils/accountConfig'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import { useI18n } from 'vue-i18n'
import { useProfileBalance } from '@/composables/useProfileBalance'
import ProfileLinks from '@/components/user/profile/ProfileLinks.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import ProfileInfoCard from '@/components/user/profile/ProfileInfoCard.vue'
import ProfileQQBotCard from '@/components/user/profile/ProfileQQBotCard.vue'
import ProfileSecurityCard from '@/components/user/profile/ProfileSecurityCard.vue'
import { isWeChatWebOAuthEnabled } from '@/api/auth'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const { locale } = useI18n()
const copy = computed(() => consoleUiMessages(locale.value))
const { failed: refreshFailed, hasBalance, refresh: refreshProfile } = useProfileBalance()
const appStore = useAppStore()
const authStore = useAuthStore()
const settings = computed(() => appStore.cachedPublicSettings)

const shell = ref<HTMLElement>()
const route = useRoute()
// The account center owns legacy identity anchors in central mode. Locally,
// wait for capability flags before looking for an optional sign-in method.
const anchorReady = computed(() => !['#passkey', '#bindings'].includes(route.hash) || !!settings.value)
watch([shell, () => route.hash, anchorReady] as const, ([root, hash, ready], _, onCleanup) => {
  if (centralAccountEnabled || !root || !ready || !['#password', '#totp', '#passkey', '#security', '#email', '#bindings'].includes(hash)) return
  const frame = requestAnimationFrame(() => {
    const target = root.querySelector<HTMLElement>(hash)
    if (!target) return
    if (target instanceof HTMLDetailsElement) target.open = true
    const focus = target.querySelector<HTMLElement>(':scope > summary') ?? target
    focus.focus({ preventScroll: true })
    focus.scrollIntoView({ block: 'nearest' })
    if (hash === '#password') target.click()
  })
  onCleanup(() => cancelAnimationFrame(frame))
}, { flush: 'post' })

onMounted(() => {
  void refreshProfile()
  if (!settings.value) void appStore.fetchPublicSettings()
})
</script>
