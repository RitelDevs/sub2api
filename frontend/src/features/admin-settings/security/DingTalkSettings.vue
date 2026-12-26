<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import type { SettingsForm } from '../settingsForm'
import ClientCredentials from './ClientCredentials.vue'
import SecurityField from './SecurityField.vue'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'

const props = defineProps<{ form: SettingsForm }>()
const form = props.form
const { t } = useI18n()
const attributes = [
  {
    key: 'display_name', field: 54, label: 'syncDisplayName',
    placeholder: 'dingtalk_name', name: 'consoleInline.dingTalkName_e986a1',
  },
  {
    key: 'corp_email', field: 56, label: 'syncCorpEmail',
    placeholder: 'dingtalk_email', name: 'consoleInline.dingTalkCorporateEmail_074033',
  },
  {
    key: 'dept', field: 58, label: 'syncDept',
    placeholder: 'dingtalk_department', name: 'consoleInline.dingTalkDepartment_51d84c',
  },
] as const
</script>

<template>
  <SettingsSection
    anchor="settings-section-dingtalk"
    :title="t('admin.settings.dingtalk.title')" :description="t('admin.settings.dingtalk.description')"
  >
    <SwitchField
      v-model="form.dingtalk_connect_enabled"
      :label="t('admin.settings.dingtalk.enable')" :hint="t('admin.settings.dingtalk.enableHint')"
    />
    <template v-if="form.dingtalk_connect_enabled">
      <ClientCredentials :form="form" provider="dingtalk" />
      <SecurityField
        v-model="form.dingtalk_connect_redirect_url" :field="53" type="url"
        :label="t('admin.settings.dingtalk.redirectUrl')" :placeholder="t('admin.settings.dingtalk.redirectUrlPlaceholder')"
        :hint="t('admin.settings.dingtalk.redirectUrlHint')"
      />
      <div>
        <p class="input-label">{{ t('admin.settings.dingtalk.corpPolicy.label') }}</p>
        <p class="input-hint mb-3">{{ t('admin.settings.dingtalk.corpPolicy.hint') }}</p>
        <SegmentedControl
          v-model="form.dingtalk_connect_corp_restriction_policy"
          :label="t('admin.settings.dingtalk.corpPolicy.label')"
          :options="[
            { value: 'none', label: t('admin.settings.dingtalk.corpPolicy.none') },
            { value: 'internal_only', label: t('admin.settings.dingtalk.corpPolicy.internalOnly') },
          ]"
        />
      </div>
      <template v-if="form.dingtalk_connect_corp_restriction_policy === 'internal_only'">
        <SwitchField
          v-model="form.dingtalk_connect_bypass_registration"
          :label="t('admin.settings.dingtalk.bypassRegistration')" :hint="t('admin.settings.dingtalk.bypassRegistrationHint')"
        />
        <div v-for="{ key, label, field, placeholder, name } in attributes" :key="key">
          <SwitchField
            v-model="form[`dingtalk_connect_sync_${key}`]"
            :label="t(`admin.settings.dingtalk.${label}`)" :hint="t(`admin.settings.dingtalk.${label}Hint`)"
            :warning="key === 'display_name' ? undefined : t(`admin.settings.dingtalk.${label}PermissionHint`)"
          />
          <div v-if="form[`dingtalk_connect_sync_${key}`]" class="mt-4 space-y-2">
            <div class="grid gap-4 md:grid-cols-2">
              <SecurityField
                v-model="form[`dingtalk_connect_sync_${key}_attr_key`]" :field="field"
                :label="t(`admin.settings.dingtalk.${label}Target`)" :placeholder="placeholder"
              />
              <SecurityField
                v-model="form[`dingtalk_connect_sync_${key}_attr_name`]" :field="field + 1"
                :label="t('admin.settings.dingtalk.syncAttrDisplayName')" :placeholder="t(name)"
              />
            </div>
            <p class="input-hint">{{ t(`admin.settings.dingtalk.${label}TargetHint`) }}</p>
          </div>
        </div>
      </template>
    </template>
  </SettingsSection>
</template>
