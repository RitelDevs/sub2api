<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SwitchField from '@/components/common/SwitchField.vue'
import SettingsSection from '../SettingsSection.vue'
import type { SettingsForm } from '../settingsForm'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const options = [
  { field: 'allow_user_view_error_requests', key: 'admin.settings.user_error_view', testId: undefined },
  { field: 'usage_show_long_context_badge', key: 'admin.settings.long_context_badge', testId: undefined },
  { field: 'usage_show_cache_rate', key: 'admin.settings.cache_rate', testId: 'usage-show-cache-rate' },
  { field: 'usage_show_cache_rate_to_users', key: 'admin.settings.cache_rate_to_users', testId: 'usage-show-cache-rate-to-users' },
  { field: 'usage_show_upstream_response_model_to_users', key: 'admin.settings.upstream_response_model_to_users', testId: 'usage-show-upstream-response-model-to-users' },
] as const

function setOption(field: typeof options[number]['field'], enabled: boolean) {
  form[field] = enabled
  if (field === 'usage_show_cache_rate' && !enabled) form.usage_show_cache_rate_to_users = false
}
</script>

<template>
  <SettingsSection
    anchor="settings-section-usage-records"
    :title="t('admin.settings.usageRecords.title')" :description="t('admin.settings.usageRecords.description')"
  >
    <SwitchField
      v-for="{ field, key, testId } in options" :key="field" :data-testid="testId"
      :disabled="field === 'usage_show_cache_rate_to_users' && !form.usage_show_cache_rate"
      :label="t(`${key}.label`)" :hint="t(`${key}.description`)" :model-value="!!form[field]"
      @update:model-value="setOption(field, $event)"
    />
  </SettingsSection>
</template>
