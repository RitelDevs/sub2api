<template>
  <BaseDialog :show="startTab !== null" :title="t('admin.riskControl.settingsTitle')" width="extra-wide"
    :show-close-button="!saving" :close-on-escape="!saving" @close="close">
    <fieldset :disabled="saving" class="min-w-0 space-y-5">
      <div class="flex min-w-0 items-center gap-2">
        <div class="hidden min-w-0 md:block">
          <SegmentedControl v-model="tab" :options="options" :label="t('admin.riskControl.settingsTitle')"
            :disabled="busy || selecting" test-id-prefix="risk-tab" />
        </div>
        <select v-model="tab" class="input min-w-0 md:hidden" :aria-label="t('admin.riskControl.settingsTitle')" :disabled="busy || selecting">
          <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.moderationUpstreamAccountScope" :user-id="auth.user?.id" />
      </div>
      <div v-show="tab === 'basic'" class="space-y-5">
        <div class="grid items-start gap-4 md:grid-cols-2">
          <PolicyToggle v-model="draft.enabled" field="enabled" />
          <div>
            <label class="block">
              <span class="input-label">{{ t('admin.riskControl.mode') }}</span>
              <select v-model="draft.mode" class="input">
                <option v-for="(label, value) in modeKeys" :key="value" :value="value">{{ t(`admin.riskControl.${label}`) }}</option>
              </select>
            </label>
            <p class="input-hint">{{ t(`admin.riskControl.${modeKeys[draft.mode]}Desc`) }}</p>
          </div>
        </div>
        <RiskEngineSettings @switch-engine="draft.engine = $event" v-model:sample-rate="draft.sample_rate" v-model:testing="testing"
          :profile="profile" :proxies="proxies" :busy="busy" :persist-url="saveKeyURL" @refresh="refreshStatus()" />
      </div>
      <RiskScopeSettings v-if="tab === 'scope'" v-model="draft.scope" :groups="groups" :disabled="saving" @busy="selecting = $event" />
      <RiskThresholds v-else-if="tab === 'riskThresholds'" v-model:thresholds="profile.thresholds"
        v-model:settings="profile.category_settings" :engine="draft.engine" />
      <RiskKeywords v-else-if="tab === 'keywords'" v-model="draft.keywords" v-model:strategy="draft.strategy" :mode="draft.mode" />
      <RiskResponse v-else-if="tab === 'response'" v-model="draft.response" />
      <div v-else-if="tab === 'runtime'" class="space-y-4">
        <div class="grid gap-4 sm:grid-cols-2">
          <label><span class="input-label">{{ t('admin.riskControl.workerCount') }}</span>
            <input v-model.number="draft.runtime.worker_count" type="number" min="1" max="32" class="input" />
          </label>
          <label><span class="input-label">{{ t('admin.riskControl.queueSize') }}</span>
            <input v-model.number="draft.runtime.queue_size" type="number" min="100" max="100000" class="input" />
          </label>
        </div>
        <PolicyToggle v-model="draft.runtime.pre_hash_check_enabled" field="preHashCheck" />
        <FlaggedHashes :count="status.flagged_hash_count" :refresh-status="refreshStatus" />
      </div>
      <div v-else-if="tab === 'retention'" class="space-y-4">
        <PolicyToggle v-model="draft.retention.record_non_hits" field="recordNonHits" />
        <div class="grid gap-4 sm:grid-cols-2">
          <label><span class="input-label">{{ t('admin.riskControl.hitRetentionDays') }}</span>
            <input v-model.number="draft.retention.hit_retention_days" type="number" min="1" max="3650" class="input" />
          </label>
          <label><span class="input-label">{{ t('admin.riskControl.nonHitRetentionDays') }}</span>
            <input v-model.number="draft.retention.non_hit_retention_days" type="number" min="1" max="3" class="input" />
          </label>
        </div>
        <p class="input-hint">{{ t('admin.riskControl.cleanupStats', {
          hit: status.last_cleanup_deleted_hit ?? 0, nonHit: status.last_cleanup_deleted_non_hit ?? 0,
        }) }}</p>
        <CyberEvidenceSettings />
      </div>
    </fieldset>
    <template #footer>
      <div class="flex flex-wrap justify-end gap-2">
        <button type="button" class="btn btn-secondary" :disabled="saving" @click="close">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="busy || selecting" @click="submit">
          {{ saving ? t('common.saving') : t('admin.riskControl.saveConfig') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ContentModerationConfig, ContentModerationRuntimeStatus } from '@/api/admin/riskControl'
import type { AdminGroup, Proxy } from '@/types'
import CyberEvidenceSettings from '@/components/admin/CyberEvidenceSettings.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import { settingsTabs, type RefreshStatus, type SettingsTab } from './types'
import { modeKeys } from './riskControlPresentation'
import { useRiskSettings } from './useRiskSettings'
import FlaggedHashes from './FlaggedHashes.vue'
import PolicyToggle from './PolicyToggle.vue'
import RiskEngineSettings from './RiskEngineSettings.vue'
import RiskKeywords from './RiskKeywords.vue'
import RiskResponse from './RiskResponse.vue'
import RiskScopeSettings from './RiskScopeSettings.vue'
import RiskThresholds from './RiskThresholds.vue'

const props = defineProps<{
  startTab: SettingsTab | null
  config: ContentModerationConfig
  status: ContentModerationRuntimeStatus
  groups: AdminGroup[]
  proxies: Proxy[]
  refreshStatus: RefreshStatus
}>()
const emit = defineEmits<{ saved: [config: ContentModerationConfig]; close: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const { tab, draft, profile, busy, saving, selecting, testing, save, saveKeyURL } = useRiskSettings(props)
const options = computed(() => settingsTabs.map(value => ({ value, label: t(`admin.riskControl.tabs.${value}`) })))
function close() {
  if (!saving.value) emit('close')
}
async function submit() {
  const updated = await save()
  if (updated) emit('saved', updated)
}
</script>
