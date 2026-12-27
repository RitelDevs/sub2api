<script setup lang="ts">
import SettingsGroup from '../SettingsGroup.vue'
import { useI18n } from 'vue-i18n'
import GroupQualityRoutingSettings from '@/components/admin/GroupQualityRoutingSettings.vue'
import GroupFailoverSettings from '@/components/admin/GroupFailoverSettings.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import ErrorRequestSettings from '@/components/settings/ErrorRequestSettings.vue'
import SmartOpsSidebarSettings from '@/components/settings/SmartOpsSidebarSettings.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import type { SettingsForm } from '../settingsForm'
import AffiliateSettings from './AffiliateSettings.vue'
import AffiliateUsersPanel from './AffiliateUsersPanel.vue'
import ChannelSettings from './ChannelSettings.vue'
import ExcelImageFields from './ExcelImageFields.vue'
import SettingsSection from '../SettingsSection.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import RequestSettings from './RequestSettings.vue'
import SiteServices from './SiteServices.vue'

const props = defineProps<{ form: SettingsForm; active: boolean }>()
const form = props.form
const { t } = useI18n()
const authStore = useAuthStore()
</script>

<template>
  <SettingsGroup task="keys">
    <SettingsSection
      anchor="settings-section-api-key-multi-group" data-testid="api-key-multi-group-settings"
      :title="t('admin.settings.features.apiKeyMultiGroup.title')"
    >
      <template #badge>
        <NewFeatureBadge
          data-notice="api-key-multi-group" :notice-id="NEW_FEATURE_NOTICES.apiKeyMultiGroupPolicy"
          :user-id="authStore.user?.id"
        />
      </template>
      <SwitchField
        id="api-key-multi-group-enabled" v-model="form.api_key_multi_group_enabled"
        :label="t('admin.settings.features.apiKeyMultiGroup.enabled')"
        :hint="t('admin.settings.features.apiKeyMultiGroup.description')"
      />
    </SettingsSection>
    <GroupQualityRoutingSettings
      v-model="form.api_key_group_quality_routing_enabled"
      :multi-group-enabled="form.api_key_multi_group_enabled" :user-id="authStore.user?.id"
    />
    <GroupFailoverSettings
      v-model="form.api_key_group_failover_enabled"
      :multi-group-enabled="form.api_key_multi_group_enabled" :user-id="authStore.user?.id"
    />
  </SettingsGroup>
  <SettingsGroup task="protocols">
    <SettingsSection
      :title="t('consoleInline.protocolFeatures_782e70')"
      :description="t('consoleInline.disablingAProtocolStopsItsUseImmediately_260f07')"
    >
      <template #badge>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.protocolFeatureSwitches" :user-id="authStore.user?.id" />
      </template>
      <div class="segmented" data-testid="protocol-feature-switches">
        <SwitchField v-model="form.excel_bps_enabled" class="segmented-row" :label="t('consoleInline.excelBPSProtocol_cb85e8')" />
        <SwitchField v-model="form.prism_browser_enabled" class="segmented-row" :label="t('consoleInline.prismBrowserBridge_a5d904')" />
      </div>
      <ExcelImageFields :form="form" />
    </SettingsSection>
  </SettingsGroup>
  <SettingsGroup task="records">
    <RequestSettings :form="form" />
    <ErrorRequestSettings v-model="form.error_requests_balance_mode" :user-id="authStore.user?.id" />
  </SettingsGroup>
  <SettingsGroup task="visibility">
    <ChannelSettings :form="form" />
  </SettingsGroup>
  <SettingsGroup task="services">
    <SmartOpsSidebarSettings
      v-model="form.smart_ops_hidden_menu_items" v-model:hidden="form.sidebar_hidden_menu_items" :settings="form"
    />
    <SiteServices :form="form" />
  </SettingsGroup>
  <SettingsGroup task="rewards">
    <AffiliateSettings :form="form" />
    <AffiliateUsersPanel :enabled="form.affiliate_enabled" :active="active" />
  </SettingsGroup>
</template>
