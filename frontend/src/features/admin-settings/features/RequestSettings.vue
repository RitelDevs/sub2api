<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import SettingsUserSelector from '../SettingsUserSelector.vue'
import type { SettingsForm } from '../settingsForm'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const fieldLabelScope = useId()
const risk = 'admin.settings.features.riskControl'
const riskControlAllowlistedUserIds = computed<number[]>({
  get: () => Array.from(new Set(form.cyber_policy_user_allowlist.split(/[,\s]+/)
    .map(Number).filter(id => Number.isSafeInteger(id) && id > 0))),
  set: ids => { form.cyber_policy_user_allowlist = ids.join(',') },
})
</script>

<template>
  <SettingsSection
    anchor="settings-section-request-capture" data-testid="request-capture-settings"
    :title="t('admin.requestCapture.title')" :description="t('admin.requestCapture.description')"
  >
    <SwitchField
      id="request-capture-enabled" v-model="form.request_capture_enabled"
      :label="t('admin.requestCapture.enabled')" :hint="t('admin.requestCapture.limitsHint')"
    />
    <div class="grid gap-4 sm:grid-cols-2">
      <label>
        <span class="input-label">{{ t('admin.requestCapture.quota') }}</span>
        <input v-model.number="form.request_capture_quota_mib" class="input" type="number" min="1" step="1" required />
      </label>
      <label>
        <span class="input-label">{{ t('admin.requestCapture.retention') }}</span>
        <input v-model.number="form.request_capture_retention_days" class="input" type="number" min="1" max="30" step="1" required />
      </label>
    </div>
    <p class="rounded-3xl bg-surface-2 p-4 text-sm text-[var(--ritel-orange-deep)]">
      {{ t('admin.requestCapture.privacy') }}
    </p>
  </SettingsSection>

  <SettingsSection
    anchor="settings-section-features-risk-control" :title="t(`${risk}.title`)"
    :description="t(`${risk}.description`)" :link="{ to: '/admin/risk-control', label: t(`${risk}.configureLink`) }"
  >
    <SwitchField v-model="form.risk_control_enabled" :label="t(`${risk}.enabled`)" :hint="t(`${risk}.enabledHint`)" />
    <fieldset>
      <legend class="input-label">{{ t(`${risk}.riskControlUserAllowlist`) }}</legend>
      <SettingsUserSelector v-model="riskControlAllowlistedUserIds" />
      <p class="input-hint">{{ t(`${risk}.riskControlUserAllowlistHint`) }}</p>
    </fieldset>
    <SwitchField
      v-model="form.cyber_session_block_enabled"
      :label="t(`${risk}.cyberSessionBlock`)" :hint="t(`${risk}.cyberSessionBlockHint`)"
    />
    <template v-if="form.cyber_session_block_enabled">
      <label class="block max-w-xs">
        <span :id="`field-${fieldLabelScope}-131`" class="input-label">
          {{ t(`${risk}.cyberSessionBlockTTL`) }} <span class="text-[var(--ritel-danger)]">*</span>
        </span>
        <input
          v-model.number="form.cyber_session_block_ttl_seconds" :aria-labelledby="`field-${fieldLabelScope}-131`"
          type="number" min="1" class="input"
        />
      </label>
      <aside class="rounded-3xl bg-surface-2 p-4">
        <SwitchField
          v-model="form.cyber_session_identity_strict_enabled"
          :label="t(`${risk}.cyberSessionIdentityStrict`)" :hint="t(`${risk}.cyberSessionIdentityStrictHint`)"
        />
      </aside>
    </template>
  </SettingsSection>
</template>
