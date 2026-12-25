<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SettingsForm } from '../settingsForm'
import type { FilterEditor } from './useSecurityFilters'
import SecurityField from './SecurityField.vue'
import SecurityFilterEditor from './SecurityFilterEditor.vue'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ form: SettingsForm; email: FilterEditor }>()
const form = props.form
const { t } = useI18n()
const auditLabel = `field-${useId()}-audit-retention`
</script>

<template>
  <SettingsSection
    anchor="settings-section-registration"
    :title="t('admin.settings.registration.title')"
    :description="t('admin.settings.registration.description')"
  >
    <SwitchField
      v-model="form.registration_enabled"
      :label="t('admin.settings.registration.enableRegistration')"
      :hint="t('admin.settings.registration.enableRegistrationHint')"
    />
    <SwitchField
      v-model="form.promo_code_enabled"
      :label="t('admin.settings.registration.promoCode')"
      :hint="t('admin.settings.registration.promoCodeHint')"
    />
    <SwitchField
      v-model="form.invitation_code_enabled"
      :label="t('admin.settings.registration.invitationCode')"
      :hint="t('admin.settings.registration.invitationCodeHint')"
    />
    <SwitchField
      v-model="form.email_verify_enabled"
      :label="t('admin.settings.registration.emailVerification')"
      :hint="t('admin.settings.registration.emailVerificationHint')"
    />
    <div v-if="form.email_verify_enabled" class="space-y-4 rounded-2xl bg-surface-2 p-4">
      <SwitchField
        v-model="form.password_reset_enabled"
        :label="t('admin.settings.registration.passwordReset')"
        :hint="t('admin.settings.registration.passwordResetHint')"
      />
      <SecurityField
        v-if="form.password_reset_enabled" v-model="form.frontend_url" :field="18" type="url"
        :label="t('admin.settings.registration.frontendUrl')"
        :placeholder="t('admin.settings.registration.frontendUrlPlaceholder')"
        :hint="t('admin.settings.registration.frontendUrlHint')"
      />
    </div>

    <SecurityFilterEditor :editor="email" kind="email" />
    <SwitchField
      v-model="form.registration_email_domain_quota_enabled"
      :label="t('admin.settings.registration.emailDomainQuota')"
      :hint="t('admin.settings.registration.emailDomainQuotaHint')"
    />
    <SwitchField
      v-model="form.registration_email_alias_block_enabled"
      id="registration-email-alias-block" hint-id="registration-email-alias-block-hint"
      data-testid="registration-email-alias-block-toggle"
      :label="t('admin.settings.registration.emailAliasBlock')"
      :hint="t('admin.settings.registration.emailAliasBlockHint')"
    />
    <SwitchField
      v-model="form.registration_ip_limit_enabled"
      label-id="registration-ip-limit-label" hint-id="registration-ip-limit-hint"
      data-testid="registration-ip-limit-toggle"
      :label="t('admin.settings.security.registrationIPLimit')"
      :hint="t('admin.settings.security.registrationIPLimitHint')"
    />
    <SwitchField
      v-model="form.login_rate_limit_enabled" data-testid="login-rate-limit-toggle"
      :label="t('admin.settings.security.loginRateLimit')"
      :hint="t('admin.settings.security.loginRateLimitHint')"
    />
    <SwitchField
      v-model="form.totp_enabled" data-testid="totp-toggle" :disabled="!form.totp_encryption_key_configured"
      :label="t('admin.settings.registration.totp')" :hint="t('admin.settings.registration.totpHint')"
      :warning="!form.totp_encryption_key_configured ? t('admin.settings.registration.totpKeyNotConfigured') : undefined"
    />
    <div data-testid="passkey-settings">
      <SwitchField
        v-model="form.passkey_enabled" data-testid="passkey-toggle" :disabled="!form.passkey_configured"
        :label="t('admin.settings.security.passkey')" :hint="t('admin.settings.security.passkeyHint')"
      />
      <details :open="!form.passkey_configured" data-testid="passkey-config-status" class="mt-3 rounded-2xl bg-surface-2 px-4 text-sm">
        <summary class="font-medium">
          {{ form.passkey_configured ? t('admin.settings.security.passkeyConfigured') : t('admin.settings.security.passkeyNotConfigured') }}
        </summary>
        <dl class="grid gap-1 pb-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-4">
          <dt class="text-ink-muted">{{ t('admin.settings.security.passkeyRPID') }}</dt>
          <dd class="break-all">{{ form.passkey_rp_id || t('admin.settings.security.passkeyValueNotConfigured') }}</dd>
          <dt class="text-ink-muted">{{ t('admin.settings.security.passkeyOrigins') }}</dt>
          <dd class="break-all">{{ form.passkey_rp_origins.join(', ') || t('admin.settings.security.passkeyValueNotConfigured') }}</dd>
        </dl>
        <p v-if="!form.passkey_configured" class="pb-4">{{ t('admin.settings.security.passkeyDeploymentHint') }}</p>
      </details>
    </div>
    <details>
      <summary class="font-medium text-ink">{{ t('consoleInline.accountSecurityAdvanced_dfb02c') }}</summary>
      <div class="mt-3 space-y-5">
        <SwitchField
          v-model="form.step_up_enabled" data-testid="step-up-toggle"
          :label="t('admin.settings.security.stepUp')" :hint="t('admin.settings.security.stepUpHint')"
        />
        <SwitchField
          v-model="form.session_binding_enabled" data-testid="session-binding-toggle"
          :label="t('admin.settings.security.sessionBinding')" :hint="t('admin.settings.security.sessionBindingHint')"
        />
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex-1 basis-64">
            <label :id="auditLabel" :for="`${auditLabel}-input`" class="font-medium text-ink">{{ t('admin.settings.security.auditRetention') }}</label>
            <p :id="`${auditLabel}-hint`" class="text-sm text-ink-muted">{{ t('admin.settings.security.auditRetentionHint') }}</p>
          </div>
          <input
            :id="`${auditLabel}-input`" v-model.number="form.audit_log_retention_days" type="number" min="0"
            :aria-labelledby="auditLabel" :aria-describedby="`${auditLabel}-hint`" class="input w-28 text-right"
          />
        </div>
      </div>
    </details>
  </SettingsSection>
</template>
