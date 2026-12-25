<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { OpsJobHealth, OpsJobState, OpsSystemMetricsSnapshot } from '@/api/admin/ops'
import BaseDialog from '@/components/common/BaseDialog.vue'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { formatMemorySizeMB } from '@/views/admin/ops/utils/opsFormatters'
import { colors, level } from './metricColors'
import { useHealthLabels } from './useHealthLabels'

const props = defineProps<{
  metrics?: OpsSystemMetricsSnapshot | null
  jobs?: OpsJobHealth[] | null
  fullscreen?: boolean
}>()
const { t } = useI18n()
const { reasonLabel } = useHealthLabels()
const showJobs = ref(false)
const jobTones: Record<OpsJobState, BadgeTone> = {
  healthy: 'success', failed: 'danger', late: 'warning', disabled: 'neutral', pending: 'neutral', unknown: 'neutral'
}
const labels = computed(() => ({
  ok: t('admin.ops.ok'), unknown: t('admin.ops.noData'), warning: t('common.warning'), critical: t('common.critical')
}))

function finite(value?: number | null) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
function poolStatus(ok: boolean | null | undefined, total: number | null, capacity: number | null) {
  if (ok === false) return { value: 'FAIL', color: colors.critical }
  if (total == null || capacity == null || capacity <= 0) {
    const state = ok === true ? 'ok' : 'unknown'
    return { value: labels.value[state], color: colors[state] }
  }
  const percent = Math.max(0, Math.min(100, total / capacity * 100))
  return { value: `${percent.toFixed(0)}%`, color: colors[level(percent, 70, 90)] }
}

const resources = computed(() => {
  const metrics = props.metrics
  const cpu = finite(metrics?.cpu_usage_percent)
  const memory = finite(metrics?.memory_usage_percent)
  const dbActive = finite(metrics?.db_conn_active)
  const dbIdle = finite(metrics?.db_conn_idle)
  const dbTotal = dbActive == null || dbIdle == null ? null : dbActive + dbIdle
  const dbMax = finite(metrics?.db_max_open_conns)
  const waiting = finite(metrics?.db_conn_waiting)
  const redisTotal = finite(metrics?.redis_conn_total)
  const redisMax = finite(metrics?.redis_pool_size)
  const redisIdle = finite(metrics?.redis_conn_idle)
  const redisActive = redisTotal == null || redisIdle == null ? null : Math.max(0, redisTotal - redisIdle)
  const goroutines = finite(metrics?.goroutine_count)
  const warn = 8_000
  const critical = 15_000
  const goroutineLevel = level(goroutines, warn, critical)
  const connections = t('admin.ops.conns')
  const active = t('admin.ops.active')
  const idle = t('admin.ops.idle')

  return [
    {
      name: 'CPU', color: colors[level(cpu, 80, 95)], value: cpu == null ? '-' : `${cpu.toFixed(1)}%`,
      details: [`${t('common.warning')} 80%`, `${t('common.critical')} 95%`]
    },
    {
      name: t('admin.ops.memory'), color: colors[level(memory, 85, 95)], value: memory == null ? '-' : `${memory.toFixed(1)}%`,
      details: [metrics?.memory_used_mb == null || metrics.memory_total_mb == null ? '-'
        : `${formatMemorySizeMB(metrics.memory_used_mb)} / ${formatMemorySizeMB(metrics.memory_total_mb)}`]
    },
    {
      name: t('admin.ops.db'), ...poolStatus(metrics?.db_ok, dbTotal, dbMax),
      details: [
        `${connections} ${dbTotal ?? '-'} / ${dbMax ?? '-'}`, `${active} ${dbActive ?? '-'}`, `${idle} ${dbIdle ?? '-'}`,
        waiting == null ? null : `${t('admin.ops.waiting')} ${waiting}`
      ]
    },
    {
      name: 'Redis', ...poolStatus(metrics?.redis_ok, redisTotal, redisMax),
      details: [
        `${connections} ${redisTotal ?? '-'} / ${redisMax ?? '-'}`,
        redisActive == null ? null : `${active} ${redisActive}`, redisIdle == null ? null : `${idle} ${redisIdle}`
      ]
    },
    {
      name: t('admin.ops.goroutines'), color: colors[goroutineLevel], value: labels.value[goroutineLevel],
      details: [
        `${t('admin.ops.current')} ${goroutines ?? '-'}`, `${t('common.warning')} ${warn}`, `${t('common.critical')} ${critical}`,
        metrics?.concurrency_queue_depth == null ? null : `${t('admin.ops.queue')} ${metrics.concurrency_queue_depth}`
      ]
    }
  ]
})

// Trust server evaluation, including scheduled or disabled jobs without heartbeats.
const warnings = computed(() => props.jobs?.filter(job => job.state === 'late' || job.state === 'failed').length ?? 0)
const jobLevel = computed(() => {
  if (warnings.value) return 'warning'
  if (!props.jobs?.length || props.jobs.every(job => job.state === 'disabled')) return 'unknown'
  return props.jobs.some(job => job.state === 'unknown' || job.state === 'pending') ? 'unknown' : 'ok'
})
</script>

<template>
  <section class="open-section" :aria-label="t('admin.ops.systemHealth')">
    <dl class="resources">
      <div v-for="resource in resources" :key="resource.name">
        <dt class="font-semibold">{{ resource.name }}</dt>
        <dd class="mt-1 text-lg font-black" :class="resource.color">{{ resource.value }}</dd>
        <dd v-if="!fullscreen" class="mt-1 text-sm text-ink-muted">{{ resource.details.filter(Boolean).join(' · ') }}</dd>
      </div>
      <div>
        <dt class="font-semibold">{{ t('admin.ops.jobs') }}</dt>
        <dd class="mt-1 text-lg font-black" :class="colors[jobLevel]">{{ labels[jobLevel] }}</dd>
        <dd v-if="!fullscreen" class="mt-1 text-sm text-ink-muted">
          {{ t('common.total') }} {{ jobs?.length ?? 0 }} · {{ t('common.warning') }} {{ warnings }}
          <button
            class="btn btn-ghost btn-sm" type="button" data-testid="job-details-button" aria-haspopup="dialog"
            :aria-label="`${t('admin.ops.jobs')} · ${t('admin.ops.requestDetails.details')}`" @click="showJobs = true"
          >{{ t('admin.ops.requestDetails.details') }}</button>
        </dd>
      </div>
    </dl>
    <BaseDialog :show="showJobs" :title="t('admin.ops.jobs')" width="wide" @close="showJobs = false">
      <p v-if="!jobs?.length" class="text-sm text-ink-muted">{{ t('admin.ops.noData') }}</p>
      <ul v-else class="space-y-3 text-sm">
        <li v-for="job in jobs" :key="job.job_name" class="rounded-xl bg-surface-2 p-4 [overflow-wrap:anywhere]" data-testid="job-health-row">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <strong>{{ job.job_name }}</strong>
            <StatusBadge :status="job.state" :tone="jobTones[job.state]" :label="t(`admin.ops.jobStates.${job.state}`)" />
          </div>
          <p class="mt-2 text-ink-muted" :title="job.reason">{{ reasonLabel(job.reason) }}</p>
          <div class="mt-2 grid gap-2 text-ink-muted sm:grid-cols-2">
            <div>{{ t('admin.ops.metricAccuracy.evaluatedAt') }} · {{ formatTimestamp(job.evaluated_at) || '-' }}</div>
            <div>{{ t('admin.ops.metricAccuracy.deadlineAt') }} · {{ formatTimestamp(job.deadline_at) || '-' }}</div>
          </div>
        </li>
      </ul>
    </BaseDialog>
  </section>
</template>

<style scoped>
.resources { display: grid; gap: 20px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
@media (min-width: 680px) { .resources { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 1280px) { .resources { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
</style>
