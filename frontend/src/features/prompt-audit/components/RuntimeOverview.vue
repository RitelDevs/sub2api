<template>
  <section aria-labelledby="prompt-runtime-title" class="open-section card-tone-blue">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <AppHeading as="h2" variant="section" id="prompt-runtime-title" class="text-ink">
          {{ t('admin.promptAudit.runtime.title') }}
        </AppHeading>
      </div>
      <button type="button" class="btn btn-secondary btn-md" :disabled="loading" @click="$emit('refresh')">
        {{ t('admin.promptAudit.actions.refresh') }}
      </button>
    </div>

    <div v-if="error" role="alert" class="mt-5 rounded-[18px] bg-[var(--ritel-rose-container)] px-4 py-3 text-sm text-[var(--ritel-rose-deep)]">
      {{ error }}
    </div>
    <LoadingRegion v-else-if="loading && !runtime" class="mt-6 grid grid-cols-2 gap-x-4 gap-y-2 md:grid-cols-3 xl:grid-cols-[1.2fr_1fr_.7fr_.8fr_1fr_1.5fr]">
      <div v-for="index in 6" :key="index" class="h-16 animate-pulse rounded-[22px] bg-surface-2" />
    </LoadingRegion>
    <template v-else-if="runtime">
      <dl class="mt-6 grid grid-cols-2 gap-x-4 gap-y-2 md:grid-cols-3 xl:grid-cols-[1.2fr_1fr_.7fr_.8fr_1fr_1.5fr]">
        <div v-for="item in statusItems" :key="item.label" class="min-w-0 py-3">
          <dt class="text-xs text-ink-muted">{{ item.label }}</dt>
          <dd class="mt-1.5 flex items-center gap-2 text-sm font-semibold text-ink">
            <span v-if="item.dot" class="h-2 w-2 shrink-0 rounded-full" :class="item.dot" />
            <span class="min-w-0 [overflow-wrap:anywhere]">{{ item.value }}</span>
          </dd>
        </div>
      </dl>

      <div class="mt-4 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(220px,1fr)]">
        <div class="min-w-0">
          <AppHeading as="h3" variant="subsection" class="text-ink">{{ t('admin.promptAudit.runtime.guardMetrics') }}</AppHeading>
          <div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div v-for="metric in guardMetricItems" :key="metric.label" class="min-w-0 py-2">
              <p class="text-xs text-ink-muted">{{ metric.label }}</p>
              <p class="ritel-number-display mt-1 text-xl font-semibold tabular-nums text-ink">{{ metric.value }}</p>
            </div>
          </div>
          <p class="mt-3 text-xs leading-5 text-ink-muted">
            {{ t('admin.promptAudit.runtime.queueBreakdown', {
              queued: runtime.queue.queued,
              processing: runtime.queue.processing,
              retry: runtime.queue.retry,
              done: runtime.queue.done,
              failed: runtime.queue.failed,
            }) }}
            <span class="mx-1.5 text-ink-muted">·</span>
            {{ t('admin.promptAudit.runtime.deliveryTotals', { enqueued: runtime.enqueued_total, dropped: runtime.dropped_total, processed: runtime.processed_total, failed: runtime.failed_total }) }}
          </p>
        </div>
        <div class="min-w-0">
          <AppHeading as="h3" variant="subsection" class="text-ink">{{ t('admin.promptAudit.runtime.latest') }}</AppHeading>
          <p class="mt-2 text-sm text-ink-muted">
            {{ runtime.last_processed_at ? formatDate(runtime.last_processed_at) : t('admin.promptAudit.common.never') }}
          </p>
          <p v-if="runtime.last_error_code" class="mt-1 break-words text-sm text-[var(--ritel-rose-deep)]">
            {{ runtime.last_error_code }}<span v-if="runtime.last_error_message"> · {{ runtime.last_error_message }}</span>
          </p>
          <div v-if="Object.keys(runtime.endpoints).length" class="mt-3 flex flex-wrap gap-2">
            <span v-for="(probe, id) in runtime.endpoints" :key="id" class="rounded-md px-2 py-1 text-xs" :class="probe.ok ? 'bg-[var(--ritel-leaf-container)] text-[var(--ritel-leaf-deep)]' : 'bg-[var(--ritel-rose-container)] text-[var(--ritel-rose-deep)]'">
              {{ id }} · {{ probe.status }} · {{ probe.latency_ms }} ms
            </span>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { formatTimestamp as displayTimestamp } from '@/utils/consoleDisplay'

import LoadingRegion from '@/components/common/LoadingRegion.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PromptAuditRuntime } from '../types'

const props = defineProps<{ runtime: PromptAuditRuntime | null; loading: boolean; error: string }>()
defineEmits<{ (event: 'refresh'): void }>()
const { t } = useI18n()

const statusItems = computed(() => {
  const runtime = props.runtime
  if (!runtime) return []
  return [
    { label: t('admin.promptAudit.runtime.process'), value: t(`admin.promptAudit.status.${runtime.process_status}`), dot: statusDot(runtime.process_status) },
    { label: t('admin.promptAudit.runtime.mode'), value: t(`admin.promptAudit.mode.${runtime.effective_mode}`) },
    { label: t('admin.promptAudit.runtime.version'), value: `${runtime.active_config_version} / ${runtime.expected_config_version}` },
    { label: t('admin.promptAudit.runtime.workers'), value: `${runtime.worker_active} / ${runtime.worker_total}` },
    { label: t('admin.promptAudit.runtime.queue'), value: `${runtime.queue.active} / ${runtime.queue_capacity}` },
    { label: t('admin.promptAudit.runtime.dependencies'), value: `DB ${runtime.database_status} · Redis ${runtime.redis_status}` },
  ]
})

const guardMetricItems = computed(() => {
  const metrics = props.runtime?.guard_metrics
  if (!metrics) return []
  return [
    { label: t('admin.promptAudit.metrics.total'), value: metrics.total },
    { label: t('admin.promptAudit.metrics.allowed'), value: metrics.allowed },
    { label: t('admin.promptAudit.metrics.flagged'), value: metrics.flagged },
    { label: t('admin.promptAudit.metrics.blocked'), value: metrics.blocked },
    { label: t('admin.promptAudit.metrics.unavailable'), value: metrics.unavailable },
    { label: t('admin.promptAudit.metrics.timeouts'), value: metrics.timeouts },
    { label: t('admin.promptAudit.metrics.failovers'), value: metrics.failovers },
    { label: 'P95', value: metrics.latency_p95_ms != null ? `${metrics.latency_p95_ms} ms` : '—' },
  ]
})

function formatDate(value: string): string { return displayTimestamp(value) }

function statusDot(status: string): string {
  if (status === 'running') return 'bg-emerald-500'
  if (status === 'disabled') return 'bg-surface-4'
  if (status === 'degraded') return 'bg-amber-500'
  return 'bg-red-500'
}
</script>
