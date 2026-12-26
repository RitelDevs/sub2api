<template>
  <AppLayout :title="t('ipAudit.title')">
    <div class="w-full min-w-0">
      <SegmentedControl v-slot="{ option }" class="mb-4" :model-value="activeTab" :options="tabs" :label="t('ipAudit.title')" test-id-prefix="ip-tab" @update:model-value="selectTab">{{ option.label }}<NewFeatureBadge v-if="notices[option.value]" :notice-id="notices[option.value]!" :user-id="auth.user?.id" /></SegmentedControl>
      <KeepAlive>
        <IPRiskSettings v-if="activeTab === 'config' || activeTab === 'records'" expanded :view="activeTab" :admin-id="auth.user?.id" />
        <KeyRiskPanel v-else-if="activeTab === 'keys'" :admin-id="auth.user?.id" @configure="selectTab('config')" />
        <IPAuditPanel v-else :initial-source="typeof route.query.source === 'string' ? route.query.source : undefined" @configure="selectTab('config')" />
      </KeepAlive>
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import IPRiskSettings from '@/features/ip-risk/IPRiskSettings.vue'
import IPAuditPanel from './IPAuditPanel.vue'
import KeyRiskPanel from './KeyRiskPanel.vue'

const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute(), router = useRouter()
type IPAuditTab = 'sources' | 'config' | 'keys' | 'records'
const notices: Partial<Record<IPAuditTab, string>> = {
  keys: NEW_FEATURE_NOTICES.keyRisk,
  config: NEW_FEATURE_NOTICES.ipRiskManagedWhitelist,
  records: NEW_FEATURE_NOTICES.ipRiskAccessRecords,
}
const activeTab = computed<IPAuditTab>(() => route.query.tab === 'records' ? 'records' : route.query.tab === 'keys' ? 'keys' : route.query.tab === 'config' || route.hash === '#ip-risk-settings' ? 'config' : 'sources')
const tabs = computed(() => [
  { value: 'keys' as const, label: t('ipAudit.keyRisk.title') },
  { value: 'sources' as const, label: t('ipAudit.tabs.sources') },
  { value: 'config' as const, label: t('ipAudit.tabs.config') },
  { value: 'records' as const, label: t('ipAudit.tabs.records') },
])
function selectTab(tab: IPAuditTab) {
  void router.push({ query: { ...route.query, tab }, hash: tab === 'config' ? '#ip-risk-settings' : '' })
}
</script>
