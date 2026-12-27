<template>
  <div v-if="status.mode === 'pre_block'" data-test="pre-block-runtime-cards"
    class="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,520px)_minmax(0,1fr)]">
    <section data-test="pre-block-sync-card" class="open-section space-y-3">
      <AppHeading variant="section" as="h2">{{ t('admin.riskControl.preBlockSyncStatus') }}</AppHeading>
      <p class="text-sm text-ink-muted">{{ t('admin.riskControl.preBlockSyncHint') }}</p>
      <dl data-test="pre-block-metric-grid" class="grid grid-cols-2 gap-2 md:grid-cols-3">
        <div v-for="metric in metrics" :key="metric.key" class="rounded-[18px] bg-surface-2 p-3 [overflow-wrap:anywhere]">
          <dt class="text-sm text-ink-muted">{{ t(`admin.riskControl.${metric.key}`) }}</dt>
          <dd class="ritel-number-display text-xl">{{ formatNumber(metric.value) }}{{ metric.unit }}</dd>
          <dd class="text-xs text-ink-muted">{{ t(`admin.riskControl.${metric.key}Hint`) }}</dd>
        </div>
      </dl>
    </section>
    <section data-test="pre-block-api-key-load-card" class="open-section space-y-3">
      <AppHeading variant="section" as="h2">{{ t('admin.riskControl.preBlockAPIKeyLoad') }}</AppHeading>
      <p class="text-sm text-ink-muted">{{ t('admin.riskControl.preBlockAPIKeyLoadHint') }}</p>
      <p class="text-sm">{{ loadSummary }}</p>
      <div v-if="loads.length" data-test="pre-block-api-key-load-list" class="max-h-[280px] space-y-3 overflow-y-auto">
        <div v-for="item in loads" :key="item.key_hash || item.index" class="space-y-2 rounded-[18px] bg-surface-2 p-3 text-sm">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-mono [overflow-wrap:anywhere]">#{{ item.index + 1 }} {{ item.masked || '-' }}</span>
            <StatusBadge :status="item.status" :label="t(`admin.riskControl.${keyStates[item.status].label}`)" :tone="keyStates[item.status].tone" />
          </div>
          <p>{{ t('admin.riskControl.preBlockAPIKeyTotals', { total: formatNumber(item.total), success: formatNumber(item.success), errors: formatNumber(item.errors) }) }}</p>
          <QuotaBar :value="item.total / maxTotal * 100" :label="item.masked || `#${item.index + 1}`" tone="blue" />
          <div class="flex flex-wrap gap-x-4 text-xs text-ink-muted">
            <span>{{ t('admin.riskControl.preBlockKeyActiveShort') }} {{ formatNumber(item.active) }}</span>
            <span>{{ t('admin.riskControl.preBlockKeyTotalShort') }} {{ formatNumber(item.total) }}</span>
            <span>{{ t('admin.riskControl.preBlockKeyAvgShort') }} {{ formatNumber(item.avg_latency_ms) }} ms</span>
            <span>{{ t('admin.riskControl.preBlockKeyLastShort') }} {{ formatNumber(item.last_latency_ms) }} ms</span>
          </div>
        </div>
      </div>
      <p v-else class="text-sm text-ink-muted">{{ t('admin.riskControl.preBlockAPIKeyLoadEmpty') }}</p>
    </section>
  </div>
  <section v-else-if="status.mode === 'observe'" class="open-section mt-3 space-y-3">
    <AppHeading variant="section" as="h2">{{ t('admin.riskControl.workerStatus') }}</AppHeading>
    <p class="text-sm text-ink-muted">{{ t('admin.riskControl.workerStatusHint') }}</p>
    <div class="flex flex-wrap gap-x-4">
      <span>{{ t('admin.riskControl.queueUsage') }} {{ usage.toFixed(1) }}%</span>
      <span>{{ t('admin.riskControl.processed') }} {{ formatNumber(status.processed) }}</span>
      <span v-if="status.last_cleanup_at">{{ t('admin.riskControl.lastCleanup', { time: formatDateTime(status.last_cleanup_at) }) }}</span>
    </div>
    <QuotaBar :value="usage" :label="t('admin.riskControl.queueUsage')" />
    <p class="text-sm">{{ t('admin.riskControl.workerPool') }} · {{ t('admin.riskControl.workerPoolMeta', {
      active: status.active_workers, idle: status.idle_workers, total: status.worker_count,
    }) }}</p>
    <div class="flex flex-wrap gap-2">
      <StatusBadge v-for="worker in workers" :key="worker.id" :status="worker.state" :label="`#${worker.id}`"
        :title="worker.label" :aria-label="`#${worker.id} ${worker.label}`" :tone="worker.tone" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ContentModerationRuntimeStatus } from '@/api/admin/riskControl'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { formatDateTime } from '@/utils/format'
import { formatNumber, keyStates } from './riskControlPresentation'
import { clampPercent } from './riskControlRules'

const props = defineProps<{ status: ContentModerationRuntimeStatus; running: boolean }>()
const { t } = useI18n()
const metrics = computed(() => [
  { key: 'preBlockActive', value: props.status.pre_block_active },
  { key: 'preBlockChecked', value: props.status.pre_block_checked },
  { key: 'preBlockAllowed', value: props.status.pre_block_allowed },
  { key: 'preBlockBlocked', value: props.status.pre_block_blocked },
  { key: 'preBlockErrors', value: props.status.pre_block_errors },
  { key: 'preBlockAvgLatency', value: props.status.pre_block_avg_latency_ms, unit: ' ms' },
])
const loads = computed(() => [...(props.status.pre_block_api_key_loads ?? [])].sort((a, b) => a.index - b.index))
const maxTotal = computed(() => Math.max(1, ...loads.value.map(item => item.total || 0)))
const loadSummary = computed(() => t('admin.riskControl.preBlockAPIKeyLoadSummary', {
  active: formatNumber(props.status.pre_block_api_key_active), available: formatNumber(props.status.pre_block_api_key_available_count),
  total: formatNumber(props.status.pre_block_api_key_total_calls), workerActive: formatNumber(props.status.active_workers),
  workerTotal: formatNumber(props.status.worker_count),
}))
const usage = computed(() => clampPercent(props.status.queue_usage_percent))
const workerStates = {
  disabled: { key: 'workerDisabled', tone: 'neutral' }, active: { key: 'workerActive', tone: 'info' }, idle: { key: 'workerIdle', tone: 'success' },
} as const
const workers = computed(() => {
  const status = props.status
  return Array.from({ length: status.worker_count }, (_, index) => {
    const state = !props.running ? 'disabled' : index < status.active_workers ? 'active' : 'idle'
    const { key, tone } = workerStates[state]
    return { id: index + 1, state, label: t(`admin.riskControl.${key}`), tone }
  })
})
</script>
