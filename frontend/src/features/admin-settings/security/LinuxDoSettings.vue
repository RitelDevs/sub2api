<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { SettingsForm } from '../settingsForm'
import CallbackField from './CallbackField.vue'
import ClientCredentials from './ClientCredentials.vue'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
</script>

<template>
  <SettingsSection
    anchor="settings-section-linuxdo"
    :title="t('admin.settings.linuxdo.title')" :description="t('admin.settings.linuxdo.description')"
  >
    <SwitchField
      v-model="form.linuxdo_connect_enabled"
      :label="t('admin.settings.linuxdo.enable')" :hint="t('admin.settings.linuxdo.enableHint')"
    />
    <template v-if="form.linuxdo_connect_enabled">
      <ClientCredentials :form="form" provider="linuxdo" />
      <CallbackField v-model="form.linuxdo_connect_redirect_url" provider="linuxdo" :api-base="form.api_base_url" :field="34" />
    </template>
  </SettingsSection>
</template>
