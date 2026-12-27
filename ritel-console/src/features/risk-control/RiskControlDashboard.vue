<template>
  <section class="open-section card-tone-primary space-y-3 [overflow-wrap:anywhere]">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-3">
        <BrandShape shape="cookie9" class="shrink-0"><Icon name="shield" size="md" /></BrandShape>
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <AppHeading variant="section" as="h2">{{ t(`admin.riskControl.${modeKeys[status.mode]}`) }}</AppHeading>
            <StatusBadge :status="running ? 'active' : 'inactive'" :label="t(stateLabel)" />
          </div>
          <p data-test="active-audit-engine" class="text-sm">{{ t('admin.riskControl.activeEngine', { engine: engineDefaults[engine].label }) }}</p>
        </div>
      </div>
      <div class="flex min-w-0 flex-wrap items-center gap-2 text-sm">
        <Icon name="key" size="sm" />
        <span>{{ profile?.api_key_configured ? t('admin.riskControl.apiKeyCount', { count: profile.api_key_count }) : t('admin.riskControl.notConfigured') }}</span>
        <span v-if="!profile?.api_key_configured">{{ profile?.model }}</span>
        <StatusBadge v-for="item in health" :key="item.state" :status="item.state" :tone="item.tone"
          :label="`${t(`admin.riskControl.${item.label}`)} ${item.count}`" />
      </div>
      <slot />
    </div>
    <p v-if="running && status.pre_block_api_key_available_count === 0" role="status" class="text-sm font-medium text-[var(--ritel-rose-deep)]">
      {{ t('admin.riskControl.engineUnavailable') }}
    </p>
    <div class="flex flex-wrap items-center justify-between gap-x-4 text-sm">
      <details class="min-w-0">
        <summary class="gap-2">
          <span>{{ t('admin.riskControl.overview.groupScope') }} · {{ groupSummary }} · {{ modelSummary(filter, t) }}
            <template v-if="excluded.length"> · {{ t('admin.riskControl.excludedAccounts.summaryCount', { count: excluded.length }) }}</template>
          </span>
        </summary>
        <div class="space-y-2 pb-2">
          <p v-if="filter.models.length">{{ t('admin.riskControl.modelFilter') }} · {{ filter.models.slice(0, 6).join(' · ') }}
            <span v-if="filter.models.length > 6">+{{ filter.models.length - 6 }}</span>
          </p>
          <p v-if="excluded.length" data-test="excluded-accounts-overview">
            {{ t('admin.riskControl.excludedAccounts.title') }}
            <span v-for="account in excluded.slice(0, 6)" :key="account.id"> · #{{ account.id }} {{ account.name }}</span>
            <span v-if="excluded.length > 6"> +{{ excluded.length - 6 }}</span>
          </p>
          <button type="button" class="btn btn-secondary" @click="$emit('edit-scope')">{{ t('common.edit') }}</button>
        </div>
      </details>
      <span v-if="status.mode !== 'off'">{{ t('admin.riskControl.autoRefresh') }}</span>
    </div>
  </section>
  <details v-if="status.mode !== 'off'" data-test="runtime-details" class="min-w-0">
    <summary class="flex-wrap gap-x-4 px-3 text-sm">
      <strong>{{ t('admin.riskControl.overview.status') }}</strong>
      <template v-if="status.mode === 'pre_block'">
        <span>{{ t('admin.riskControl.preBlockChecked') }} {{ formatNumber(status.pre_block_checked) }}</span>
        <span>{{ t('admin.riskControl.preBlockBlocked') }} {{ formatNumber(status.pre_block_blocked) }}</span>
        <span>{{ t('admin.riskControl.preBlockErrors') }} {{ formatNumber(status.pre_block_errors) }}</span>
        <span>{{ t('admin.riskControl.preBlockAvgLatency') }} {{ formatNumber(status.pre_block_avg_latency_ms) }} ms</span>
      </template>
      <template v-else>
        <span>{{ t('admin.riskControl.queueUsage') }} {{ formatNumber(status.queue_length) }} / {{ formatNumber(status.queue_size) }}</span>
        <span>{{ t('admin.riskControl.droppedErrors') }} {{ formatNumber(status.dropped + status.errors) }}</span>
      </template>
    </summary>
    <RiskRuntime :status="status" :running="running" />
  </details>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ContentModerationConfig, ContentModerationRuntimeStatus } from '@/api/admin/riskControl'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { engineDefaults, engineProfile, normalizeModelFilter } from './riskControlRules'
import { formatNumber, keyStates, modeKeys, modelSummary } from './riskControlPresentation'
import RiskRuntime from './RiskRuntime.vue'

const props = defineProps<{ config: ContentModerationConfig; status: ContentModerationRuntimeStatus }>()
defineEmits<{ 'edit-scope': [] }>()
const { t } = useI18n()
const engine = computed(() => props.status.engine ?? props.config.engine ?? 'openai')
const profile = computed(() => engineProfile(props.config, engine.value))
const running = computed(() => props.status.risk_control_enabled && props.status.enabled && props.status.mode !== 'off')
const stateLabel = computed(() => {
  if (!props.status.risk_control_enabled) return 'admin.riskControl.riskSwitchOff'
  return running.value ? 'admin.riskControl.overview.enabled' : 'admin.riskControl.overview.disabled'
})
const health = computed(() => {
  if (!profile.value?.api_key_configured) return []
  const rows = (props.status.engine ?? 'openai') === engine.value
    ? props.status.api_key_statuses ?? [] : profile.value.api_key_statuses ?? []
  const counts = { ok: 0, frozen: 0, error: 0, unknown: 0 }
  for (const row of rows) counts[row.status]++
  if (!rows.length) counts.unknown = profile.value.api_key_count
  return Object.entries(counts).filter(([, count]) => count).map(([state, count]) => ({
    state, count, ...keyStates[state as keyof typeof keyStates],
  }))
})
const groupSummary = computed(() => props.config.all_groups ? t('admin.riskControl.allGroups')
  : `${t('admin.riskControl.selectedGroups')} (${props.config.group_ids?.length ?? 0})`)
const filter = computed(() => normalizeModelFilter(props.config.model_filter))
const excluded = computed(() => props.config.excluded_accounts ?? [])
</script>
