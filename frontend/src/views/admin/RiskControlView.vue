<template>
  <AppLayout :title="t('admin.riskControl.title')">
    <template #actions>
      <RefreshButton :label="t('admin.riskControl.refreshStatus')" :spinning="refreshing" :disabled="!config || refreshing" @click="refreshStatus(false)" />
      <button type="button" class="btn btn-primary" data-test="open-risk-settings" :disabled="!config" @click="settings = 'basic'">
        <Icon name="cog" size="sm" />{{ t('admin.riskControl.openSettings') }}
      </button>
    </template>
    <div class="open-page">
      <div v-if="loading" class="flex justify-center py-16"><LoadingSpinner /></div>
      <div v-else-if="!config || !status" role="alert" class="open-section flex flex-wrap items-center justify-between gap-3">
        {{ t('admin.riskControl.loadFailed') }}
        <button type="button" class="btn btn-secondary" @click="load">{{ t('common.retry') }}</button>
      </div>
      <template v-else>
        <RiskSettingsDialog :start-tab="settings" :config="config" :status="status" :groups="groups" :proxies="proxies"
          :refresh-status="refreshStatus" @saved="onSaved" @close="settings = null" />
        <RiskControlDashboard :config="config" :status="status" @edit-scope="settings = 'scope'">
          <button id="moderation-users-toggle" type="button" class="btn btn-secondary" data-test="moderation-users-toggle"
            :aria-expanded="usersExpanded" aria-controls="moderation-users-region" @click="toggleUsers">
            <Icon name="users" size="sm" />{{ t('admin.moderationUsers.listTitle') }}
          </button>
        </RiskControlDashboard>
        <div id="moderation-users-region" v-show="usersExpanded" role="region" aria-labelledby="moderation-users-toggle">
          <ModerationUsersSummary v-if="usersMounted" />
        </div>
        <RiskControlRecords ref="records" :groups="groups" />
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ContentModerationConfig } from '@/api/admin/riskControl'
import ModerationUsersSummary from '@/components/admin/moderation/ModerationUsersSummary.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import RiskControlDashboard from '@/features/risk-control/RiskControlDashboard.vue'
import RiskControlRecords from '@/features/risk-control/RiskControlRecords.vue'
import RiskSettingsDialog from '@/features/risk-control/RiskSettingsDialog.vue'
import type { SettingsTab } from '@/features/risk-control/types'
import { useRiskControl } from '@/features/risk-control/useRiskControl'

const { t } = useI18n()
const { config, status, loading, refreshing, groups, proxies, load, refreshStatus } = useRiskControl()
const records = ref<InstanceType<typeof RiskControlRecords> | null>(null)
const settings = ref<SettingsTab | null>(null)
const usersMounted = ref(false)
const usersExpanded = ref(false)

function toggleUsers() {
  usersMounted.value = true
  usersExpanded.value = !usersExpanded.value
}

function onSaved(saved: ContentModerationConfig) {
  config.value = saved
  settings.value = null
  void refreshStatus()
  void records.value?.reload()
}
</script>
