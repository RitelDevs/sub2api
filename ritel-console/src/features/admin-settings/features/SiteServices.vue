<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import SupportTicketSettings from './SupportTicketSettings.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import {
  SITE_BILLING_MODES,
  SITE_BILLING_MODE_I18N_KEYS,
  billingModeToSettings,
  resolveSiteBillingMode,
  type SiteBillingMode,
} from '@/utils/siteBillingMode'
import type { SettingsForm } from '../settingsForm'
import { useFeatureCopy } from './featureCopy'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const copy = useFeatureCopy()
const auth = useAuthStore()
const fieldLabelScope = useId()
const billing = 'admin.settings.features.siteBillingMode'
const siteBillingMode = computed<SiteBillingMode>({
  get: () => resolveSiteBillingMode(form),
  set: mode => { Object.assign(form, billingModeToSettings(mode)) },
})
const billingOptions = computed(() => SITE_BILLING_MODES.map(value => ({
  value, label: t(`${billing}.options.${SITE_BILLING_MODE_I18N_KEYS[value]}`),
})))
</script>

<template>
  <SettingsSection :title="copy('services')">
    <section aria-labelledby="settings-section-features-plugin-management">
      <AppHeading id="settings-section-features-plugin-management" as="h3" variant="subsection" tabindex="-1">
        {{ t('admin.settings.features.pluginManagement.title') }}
      </AppHeading>
      <SwitchField
        v-model="form.plugin_management_enabled" class="mt-2"
        :label="t('admin.settings.features.pluginManagement.enabled')"
        :hint="t('admin.settings.features.pluginManagement.enabledHint')"
      />
    </section>
    <SwitchField
      v-if="typeof form.paofu_ops_enabled === 'boolean'" id="supplier-ops-enabled" v-model="form.paofu_ops_enabled"
      :label="t('admin.settings.features.supplierMenu.label')" :hint="t('admin.settings.features.supplierMenu.hint')"
    >
      <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.supplierOperations" :user-id="auth.user?.id" />
    </SwitchField>
    <SupportTicketSettings v-model:enabled="form.support_ticket_enabled" v-model:config="form.support_ticket_config" />
  </SettingsSection>

  <SettingsSection anchor="settings-section-features-site-billing-mode" :title="t(`${billing}.title`)" :description="t(`${billing}.description`)">
    <fieldset>
      <legend :id="`field-${fieldLabelScope}-caption-1`" class="input-label">{{ t(`${billing}.label`) }}</legend>
      <SegmentedControl
        v-model="siteBillingMode" :aria-labelledby="`field-${fieldLabelScope}-caption-1`"
        :options="billingOptions" :label="t(`${billing}.label`)" test-id-prefix="settings-billing-mode"
      />
      <p class="input-hint">{{ t(`${billing}.hints.${SITE_BILLING_MODE_I18N_KEYS[siteBillingMode]}`) }}</p>
    </fieldset>
  </SettingsSection>
</template>
