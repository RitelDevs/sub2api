<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import type { SettingsForm } from '../settingsForm'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import { callbackUrl } from './callbackUrl'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const authStore = useAuthStore()
const suggestion = computed(() => callbackUrl(form.api_base_url, 'qq'))
</script>

<template>
  <SettingsSection
    anchor="settings-section-qq-connect"
    :title="t('admin.settings.qqConnect.title')" :description="t('admin.settings.qqConnect.description')"
  >
    <template #badge>
      <NewFeatureBadge class="ml-2 align-middle" :notice-id="NEW_FEATURE_NOTICES.qqConnectLogin" :user-id="authStore.user?.id" />
    </template>
    <SwitchField v-model="form.qq_connect_enabled" :label="t('admin.settings.qqConnect.enable')" />
    <div v-if="form.qq_connect_enabled" class="grid gap-4 md:grid-cols-2">
      <div>
        <label for="qq-connect-app-id" class="input-label">{{ t('admin.settings.qqConnect.appId') }}</label>
        <input id="qq-connect-app-id" v-model.trim="form.qq_connect_app_id" type="text" class="input" />
      </div>
      <div>
        <label for="qq-connect-app-key" class="input-label">{{ t('admin.settings.qqConnect.appKey') }}</label>
        <input
          id="qq-connect-app-key" v-model.trim="form.qq_connect_app_key" type="password" autocomplete="new-password" class="input"
          :placeholder="form.qq_connect_app_key_configured ? t('admin.settings.qqConnect.appKeyConfigured') : ''"
          :aria-describedby="form.qq_connect_app_key_configured ? 'qq-connect-app-key-hint' : undefined"
        />
        <p v-if="form.qq_connect_app_key_configured" id="qq-connect-app-key-hint" class="input-hint">
          {{ t('admin.settings.qqConnect.appKeyHint') }}
        </p>
      </div>
      <div class="md:col-span-2">
        <label for="qq-connect-redirect-url" class="input-label">{{ t('admin.settings.qqConnect.redirectUrl') }}</label>
        <input
          id="qq-connect-redirect-url" v-model.trim="form.qq_connect_redirect_url" type="url" class="input"
          :placeholder="suggestion" aria-describedby="qq-connect-redirect-url-hint"
        />
        <p id="qq-connect-redirect-url-hint" class="input-hint">{{ t('admin.settings.qqConnect.redirectUrlHint', { url: suggestion }) }}</p>
      </div>
    </div>
  </SettingsSection>
</template>
