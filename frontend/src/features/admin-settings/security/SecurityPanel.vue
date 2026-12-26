<script setup lang="ts">
import SettingsGroup from '../SettingsGroup.vue'
import AdminAccessKeysSettings from '@/components/admin/settings/AdminAccessKeysSettings.vue'
import type { SettingsForm } from '../settingsForm'
import type { SecurityFilters } from './useSecurityFilters'
import LegacyAdminKey from './LegacyAdminKey.vue'
import RegistrationSettings from './RegistrationSettings.vue'
import NetworkSettings from './NetworkSettings.vue'
import { useAuthStore } from '@/stores'
import EmailCodeProtectionSettings from './EmailCodeProtectionSettings.vue'
import CaptchaSettings from './CaptchaSettings.vue'
import LinuxDoSettings from './LinuxDoSettings.vue'
import EmailOAuthSettings from './EmailOAuthSettings.vue'
import WeChatSettings from './WeChatSettings.vue'
import DingTalkSettings from './DingTalkSettings.vue'
import QQConnectSettings from './QQConnectSettings.vue'
import OidcSettings from './OidcSettings.vue'

import { usePanelRateLimit } from './usePanelRateLimit'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ form: SettingsForm; active: boolean; filters: SecurityFilters }>()
const form = props.form
const auth = useAuthStore()
const { t } = useI18n()
const { panelRateLimit, dirty, save, discard } = usePanelRateLimit()
defineExpose({ dirty, save, discard })
</script>

<template>
  <SettingsGroup task="identity">
    <RegistrationSettings :form="form" :email="filters.email" />
    <EmailCodeProtectionSettings v-model="form.email_code_protection" :user-id="auth.user?.id" />
  </SettingsGroup>
  <SettingsGroup task="network" :failed="!panelRateLimit.loading && !panelRateLimit.ready">
    <div v-if="!panelRateLimit.loading && !panelRateLimit.ready" role="alert" class="open-section flex flex-wrap items-center justify-between gap-3">
      <span>{{ t('admin.settings.panelRateLimit.title') }} · {{ t('admin.settings.failedToLoad') }}</span>
      <button type="button" class="btn btn-secondary" @click="panelRateLimit.load">{{ t('common.retry') }}</button>
    </div>
    <NetworkSettings :form="form" :headers="filters.headers" :panel-rate-limit="panelRateLimit" />
    <CaptchaSettings :form="form" :user-id="auth.user?.id" />
  </SettingsGroup>
  <SettingsGroup task="signin">
    <LinuxDoSettings :form="form" />
    <EmailOAuthSettings :form="form" />
    <WeChatSettings :form="form" />
    <DingTalkSettings :form="form" />
    <QQConnectSettings :form="form" />
    <OidcSettings :form="form" />
  </SettingsGroup>
  <SettingsGroup task="admin" data-settings-start>
    <AdminAccessKeysSettings />
    <LegacyAdminKey :active="active" />
  </SettingsGroup>
</template>
