<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { SettingsForm } from '../settingsForm'
import SecurityField from './SecurityField.vue'

const props = defineProps<{ form: SettingsForm; provider: 'linuxdo' | 'dingtalk' | 'oidc' }>()
const form = props.form
const { t } = useI18n()
const firstField = { linuxdo: 32, dingtalk: 51, oidc: 61 }
</script>

<template>
  <div class="grid gap-4 md:grid-cols-2">
    <SecurityField
      v-model="form[`${provider}_connect_client_id`]" :field="firstField[provider]"
      :label="t(`admin.settings.${provider}.clientId`)" :placeholder="t(`admin.settings.${provider}.clientIdPlaceholder`)"
      :hint="provider === 'oidc' ? undefined : t(`admin.settings.${provider}.clientIdHint`)"
    />
    <SecurityField
      v-model="form[`${provider}_connect_client_secret`]" type="password" :field="firstField[provider] + 1"
      :label="t(`admin.settings.${provider}.clientSecret`)"
      :placeholder="form[`${provider}_connect_client_secret_configured`]
        ? t(`admin.settings.${provider}.clientSecretConfiguredPlaceholder`) : t(`admin.settings.${provider}.clientSecretPlaceholder`)"
      :hint="form[`${provider}_connect_client_secret_configured`]
        ? t(`admin.settings.${provider}.clientSecretConfiguredHint`) : t(`admin.settings.${provider}.clientSecretHint`)"
    />
  </div>
</template>
