<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PanelRateLimitSettings } from '@/api/admin/settings'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import type { SettingsForm } from '../settingsForm'
import type { FilterEditor } from './useSecurityFilters'
import SecurityFilterEditor from './SecurityFilterEditor.vue'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'

export interface PanelRateLimit {
  form: PanelRateLimitSettings
  loading: boolean
  ready: boolean
}

const props = defineProps<{ form: SettingsForm; headers: FilterEditor; panelRateLimit: PanelRateLimit }>()
const form = props.form
const rateLimit = computed(() => props.panelRateLimit.form)
const { t } = useI18n()
const scope = useId()
const limits = [
  { key: 'user_rpm', label: 'userRpm', id: `field-${scope}-19`, testId: 'panel-rate-limit-user-rpm' },
  { key: 'heavy_rpm', label: 'heavyRpm', id: `field-${scope}-20` },
  { key: 'public_ip_rpm', label: 'publicIpRpm', id: `field-${scope}-21` },
] as const
</script>

<template>
  <SettingsSection
    anchor="settings-section-api-key-acl"
    :title="t('admin.settings.apiKeyAcl.title')"
    :description="t('admin.settings.apiKeyAcl.description')"
  >
    <SwitchField
      v-model="form.api_key_acl_trust_forwarded_ip"
      :label="t('admin.settings.apiKeyAcl.trustForwardedIp')"
      :hint="t('admin.settings.apiKeyAcl.trustForwardedIpHint')"
    />
    <SecurityFilterEditor v-if="form.api_key_acl_trust_forwarded_ip" :editor="headers" kind="headers" />
  </SettingsSection>

  <fieldset class="min-w-0" :disabled="!panelRateLimit.ready" aria-labelledby="settings-section-panel-rate-limit">
    <SettingsSection
      anchor="settings-section-panel-rate-limit"
      :title="t('admin.settings.panelRateLimit.title')"
      :description="t('admin.settings.panelRateLimit.description')"
    >
      <LoadingSpinner v-if="panelRateLimit.loading" size="sm" />
      <template v-else>
        <SwitchField
          v-model="rateLimit.enabled"
          :label="t('admin.settings.panelRateLimit.enabled')" :hint="t('admin.settings.panelRateLimit.enabledHint')"
        />
        <p class="rounded-2xl bg-surface-2 p-4 text-sm text-ink-muted">{{ t('admin.settings.panelRateLimit.proxySafeNote') }}</p>
        <template v-if="rateLimit.enabled">
          <div class="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            <div v-for="limit in limits" :key="limit.key">
              <label :id="limit.id" :for="`${limit.id}-input`" class="input-label mb-2 block">
                {{ t(`admin.settings.panelRateLimit.${limit.label}`) }}
              </label>
              <div class="flex flex-wrap items-center gap-2">
                <input
                  :id="`${limit.id}-input`" v-model.number="rateLimit[limit.key]" type="number" min="0" max="100000"
                  :aria-labelledby="limit.id" :aria-describedby="`${limit.id}-hint`" class="input w-32"
                  :data-testid="'testId' in limit ? limit.testId : undefined"
                />
                <span class="text-sm text-ink-muted">{{ t('admin.settings.panelRateLimit.perMinute') }}</span>
              </div>
              <p :id="`${limit.id}-hint`" class="input-hint">{{ t(`admin.settings.panelRateLimit.${limit.label}Hint`) }}</p>
            </div>
          </div>
          <SwitchField
            v-model="rateLimit.exempt_admin"
            :label="t('admin.settings.panelRateLimit.exemptAdmin')" :hint="t('admin.settings.panelRateLimit.exemptAdminHint')"
          />
        </template>
      </template>
    </SettingsSection>
  </fieldset>
</template>
