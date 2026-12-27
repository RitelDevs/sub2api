<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { SettingsForm } from '../settingsForm'
import CallbackField from './CallbackField.vue'
import SecurityField from './SecurityField.vue'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const providers = [
  { key: 'github', label: 'GitHub', field: 35, hint: 'consoleInline.gitHubOAuthAppNeedsReadUserUser_044649' },
  { key: 'google', label: 'Google', field: 39, hint: 'consoleInline.googleOAuthClientNeedsOpenidEmailProfile_76e407' },
] as const
</script>

<template>
  <SettingsSection
    anchor="settings-section-email-oauth"
    :title="t('consoleInline.emailOAuthSignIn_47c757')"
    :description="t('consoleInline.afterGitHubOrGoogleEmailOAuthIs_0dec2c')"
  >
    <div v-for="{ key, label, hint, field } in providers" :key="key" class="space-y-4">
      <SwitchField v-model="form[`${key}_oauth_enabled`]" heading :label="label" :hint="t(hint)" />
      <template v-if="form[`${key}_oauth_enabled`]">
        <p v-if="key === 'github'" class="rounded-2xl bg-surface-2 p-4 text-sm">
          {{ t('consoleInline.setupGuideGitHubSettingsDeveloperSettings_259cb1') }}
          <a
            href="https://github.com/settings/developers" data-testid="github-oauth-apps-guide-link"
            target="_blank" rel="noopener noreferrer" class="font-medium text-primary-600 hover:underline"
          >OAuth Apps</a>
          {{ t('consoleInline.newOAuthAppUseYourSiteOrigin_0f15a0') }}
        </p>
        <p v-else class="rounded-2xl bg-surface-2 p-4 text-sm">{{ t('consoleInline.setupGuideGoogleCloudConsoleAPIsServices_0d8b62') }}</p>
        <div class="grid gap-4 md:grid-cols-2">
          <SecurityField
            v-model="form[`${key}_oauth_client_id`]" :field="field" label="Client ID" :placeholder="`${label} OAuth Client ID`"
          />
          <SecurityField
            v-model="form[`${key}_oauth_client_secret`]" :field="field + 1" type="password" label="Client Secret"
            :placeholder="form[`${key}_oauth_client_secret_configured`]
              ? t('consoleInline.secretConfiguredLeaveEmptyToKeepThe_603947') : `${label} OAuth Client Secret`"
          />
        </div>
        <CallbackField v-model="form[`${key}_oauth_redirect_url`]" :provider="key" :api-base="form.api_base_url" :field="field + 2" />
        <SecurityField
          v-model="form[`${key}_oauth_frontend_redirect_url`]" :field="field + 3"
          :label="t('consoleInline.frontendCallbackURL_e11a38')" placeholder="/auth/oauth/callback"
        />
      </template>
    </div>
  </SettingsSection>
</template>
