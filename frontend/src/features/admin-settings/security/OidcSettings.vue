<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SettingsForm } from '../settingsForm'
import CallbackField from './CallbackField.vue'
import ClientCredentials from './ClientCredentials.vue'
import SecurityField from './SecurityField.vue'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const scope = useId()
const endpoints = [
  { key: 'oidc_connect_discovery_url', label: 'discoveryUrl', field: 64 },
  { key: 'oidc_connect_authorize_url', label: 'authorizeUrl', field: 65 },
  { key: 'oidc_connect_token_url', label: 'tokenUrl', field: 66 },
  { key: 'oidc_connect_userinfo_url', label: 'userinfoUrl', field: 67 },
  { key: 'oidc_connect_jwks_url', label: 'jwksUrl', field: 68 },
] as const
const paths = [
  { key: 'oidc_connect_userinfo_email_path', label: 'userinfoEmailPath', field: 75 },
  { key: 'oidc_connect_userinfo_id_path', label: 'userinfoIdPath', field: 76 },
  { key: 'oidc_connect_userinfo_username_path', label: 'userinfoUsernamePath', field: 77 },
] as const
</script>

<template>
  <SettingsSection
    anchor="settings-section-oidc"
    :title="t('admin.settings.oidc.title')" :description="t('admin.settings.oidc.description')"
  >
    <SwitchField
      v-model="form.oidc_connect_enabled"
      :label="t('admin.settings.oidc.enable')" :hint="t('admin.settings.oidc.enableHint')"
    />
    <template v-if="form.oidc_connect_enabled">
      <SecurityField
        v-model="form.oidc_connect_provider_name" :field="60"
        :label="t('admin.settings.oidc.providerName')" :placeholder="t('admin.settings.oidc.providerNamePlaceholder')"
      />
      <ClientCredentials :form="form" provider="oidc" />
      <SecurityField
        v-model="form.oidc_connect_issuer_url" :field="63" type="url"
        :label="t('admin.settings.oidc.issuerUrl')" :placeholder="t('admin.settings.oidc.issuerUrlPlaceholder')"
      />
      <details>
        <summary class="font-medium text-ink">{{ t('admin.settings.oidc.discoveryUrl') }} · {{ t('admin.settings.oidc.jwksUrl') }}</summary>
        <div class="mt-3 grid gap-4 md:grid-cols-2">
          <SecurityField
            v-for="{ key, label, field } in endpoints" :key="key" v-model="form[key]" :field="field" type="url"
            :label="t(`admin.settings.oidc.${label}`)" :placeholder="t(`admin.settings.oidc.${label}Placeholder`)"
          />
        </div>
      </details>
      <SecurityField
        v-model="form.oidc_connect_scopes" :field="69" :label="t('admin.settings.oidc.scopes')"
        :placeholder="t('admin.settings.oidc.scopesPlaceholder')" :hint="t('admin.settings.oidc.scopesHint')"
      />
      <CallbackField v-model="form.oidc_connect_redirect_url" provider="oidc" :api-base="form.api_base_url" :field="70" />
      <SecurityField
        v-model="form.oidc_connect_frontend_redirect_url" :field="71"
        :label="t('admin.settings.oidc.frontendRedirectUrl')" :placeholder="t('admin.settings.oidc.frontendRedirectUrlPlaceholder')"
        :hint="t('admin.settings.oidc.frontendRedirectUrlHint')"
      />
      <div class="grid gap-4 md:grid-cols-2">
        <div>
          <label :id="`field-${scope}-72`" :for="`oidc-method-${scope}`" class="input-label mb-2 block">
            {{ t('admin.settings.oidc.tokenAuthMethod') }}
          </label>
          <select :id="`oidc-method-${scope}`" v-model="form.oidc_connect_token_auth_method" :aria-labelledby="`field-${scope}-72`" class="input">
            <option value="client_secret_post">client_secret_post</option>
            <option value="client_secret_basic">client_secret_basic</option>
            <option value="none">none</option>
          </select>
        </div>
        <div>
          <label :id="`field-${scope}-73`" :for="`oidc-clock-${scope}`" class="input-label mb-2 block">
            {{ t('admin.settings.oidc.clockSkewSeconds') }}
          </label>
          <input
            :id="`oidc-clock-${scope}`" v-model.number="form.oidc_connect_clock_skew_seconds" :aria-labelledby="`field-${scope}-73`"
            type="number" min="0" max="600" class="input"
          />
        </div>
      </div>
      <SecurityField
        v-model="form.oidc_connect_allowed_signing_algs" :field="74"
        :label="t('admin.settings.oidc.allowedSigningAlgs')" :placeholder="t('admin.settings.oidc.allowedSigningAlgsPlaceholder')"
      />
      <SwitchField v-model="form.oidc_connect_use_pkce" data-testid="oidc-connect-use-pkce" :label="t('admin.settings.oidc.usePkce')" />
      <SwitchField
        v-model="form.oidc_connect_validate_id_token" data-testid="oidc-connect-validate-id-token"
        :label="t('admin.settings.oidc.validateIdToken')"
      />
      <SwitchField v-model="form.oidc_connect_require_email_verified" :label="t('admin.settings.oidc.requireEmailVerified')" />
      <details>
        <summary class="font-medium text-ink">UserInfo</summary>
        <div class="mt-3 grid gap-4 md:grid-cols-2">
          <SecurityField
            v-for="{ key, label, field } in paths" :key="key" v-model="form[key]" :field="field"
            :label="t(`admin.settings.oidc.${label}`)" :placeholder="t(`admin.settings.oidc.${label}Placeholder`)"
          />
        </div>
      </details>
    </template>
  </SettingsSection>
</template>
