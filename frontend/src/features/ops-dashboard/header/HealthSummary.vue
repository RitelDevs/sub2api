<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { OpsDashboardOverview } from '@/api/admin/ops'
import Icon from '@/components/icons/Icon.vue'
import { diagnose, healthScore } from './health'
import { useHealthLabels } from './useHealthLabels'

const props = defineProps<{ overview: OpsDashboardOverview; fullscreen?: boolean }>()
const { t } = useI18n()
const { componentLabel, reasonLabel } = useHealthLabels()
const score = computed(() => healthScore(props.overview))
const scoreColor = computed(() => {
  if (score.value == null) return 'var(--ritel-muted)'
  if (score.value >= 90) return 'var(--ritel-leaf-deep)'
  return score.value >= 60 ? 'var(--ritel-orange-deep)' : 'var(--ritel-danger)'
})
const status = computed(() => {
  if (props.overview.health_status === 'degraded') return t('admin.ops.riskyStatus')
  if (score.value == null) return t('admin.ops.jobStates.unknown')
  return props.overview.health_status === 'healthy' || score.value >= 90
    ? t('admin.ops.healthyStatus') : t('admin.ops.riskyStatus')
})
const progress = computed(() => Math.max(0, Math.min(100, score.value ?? 0)))
const findings = computed(() => diagnose(props.overview))
const severity = {
  critical: { icon: 'exclamationCircle', color: 'text-[var(--ritel-danger)]' },
  warning: { icon: 'exclamationTriangle', color: 'text-[var(--ritel-orange-deep)]' },
  info: { icon: 'infoCircle', color: 'text-ink-muted' }
} as const
</script>

<template>
  <section class="card card-body card-tone-primary health-summary" :aria-label="t('admin.ops.healthCondition')">
    <div class="flex flex-wrap items-center justify-center gap-3">
      <div class="relative grid place-items-center">
        <svg aria-hidden="true" :width="fullscreen ? 140 : 100" viewBox="0 0 100 100" class="-rotate-90" fill="none" stroke-width="8">
          <circle cx="50" cy="50" r="46" stroke="var(--ritel-primary-mid)" />
          <circle cx="50" cy="50" r="46" :stroke="scoreColor" stroke-linecap="round"
            pathLength="100" stroke-dasharray="100" :stroke-dashoffset="100 - progress" />
        </svg>
        <div class="absolute text-center">
          <span data-testid="health-score" class="ritel-number-display block" :class="fullscreen ? 'text-5xl' : 'text-3xl'">
            {{ score ?? '--' }}
          </span>
          <span class="font-semibold text-ink-muted" :class="fullscreen ? 'text-base' : 'text-sm'">{{ t('admin.ops.health') }}</span>
        </div>
      </div>
      <div v-if="!fullscreen" class="text-center">
        <div class="text-sm text-ink-muted">{{ t('admin.ops.healthCondition') }}</div>
        <strong :style="{ color: scoreColor }">{{ status }}</strong>
      </div>
    </div>

    <details :open="fullscreen" class="text-sm">
      <summary class="mx-auto w-fit gap-2 rounded-2xl font-semibold">
        <Icon name="lightbulb" class="shrink-0" size="sm" aria-hidden="true" />{{ t('admin.ops.diagnosis.title') }}
        <span v-if="findings[0].severity !== 'info'" class="shrink-0">({{ findings.length }})</span>
      </summary>
      <ul class="mt-2 space-y-4">
        <li v-for="item in findings" :key="item.key" class="flex items-start gap-2">
          <Icon :name="severity[item.severity].icon" size="sm" class="mt-0.5 shrink-0" :class="severity[item.severity].color" aria-hidden="true" />
          <div>
            <span class="sr-only">{{ t(`common.${item.severity}`) }}</span>
            <strong>{{ t(`admin.ops.diagnosis.${item.key}`, item.params ?? {}) }}</strong>
            <p class="text-ink-muted">{{ t(`admin.ops.diagnosis.${item.key}Impact`) }}</p>
            <p v-if="item.severity !== 'info'" class="mt-1">{{ t(`admin.ops.diagnosis.${item.key}Action`) }}</p>
          </div>
        </li>
      </ul>
      <div class="mt-5 space-y-2" data-testid="health-score-details">
        <div>{{ t('admin.ops.metricAccuracy.scoreVersion') }} · {{ overview.health_score_version || '--' }}</div>
        <p v-if="!fullscreen" class="text-ink-muted">{{ t('admin.ops.healthHelp') }}</p>
        <div v-for="(detail, index) in overview.health_score_details" :key="`${detail.component}-${index}`">
          <strong :title="detail.component">{{ componentLabel(detail.component) }}</strong>
          {{ detail.score }} · {{ t('admin.ops.metricAccuracy.weight') }} {{ detail.weight }}
          <span class="block text-ink-muted" :title="detail.reason">{{ reasonLabel(detail.reason) }}</span>
        </div>
      </div>
    </details>
  </section>
</template>

<style scoped>
.health-summary { display: grid; align-content: center; gap: 12px; min-width: 0; }
</style>
