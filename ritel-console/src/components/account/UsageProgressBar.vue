<template>
  <div>
    <!-- Window stats row (above progress bar) -->
    <div
      v-if="showWindowDetails && windowStats && (windowStats.requests > 0 || windowStats.tokens > 0)"
      class="mb-0.5 flex items-center"
    >
      <div class="flex items-center gap-1.5 text-xs text-ink-muted" :class="{ 'flex-wrap': showReferenceCost }">
        <span class="rounded-full bg-surface-3 px-1.5 py-0.5">
          {{ formatRequests }} req
        </span>
        <span class="rounded-full bg-surface-3 px-1.5 py-0.5">
          {{ formatTokens }}
        </span>
        <ApiEquivalentCost
          class="rounded-full bg-surface-3 px-1.5 py-0.5"
          :cost="windowStats.api_equivalent_cost"
          :unpriced-requests="windowStats.api_equivalent_unpriced_requests"
          :internal-priced-requests="windowStats.api_equivalent_internal_priced_requests"
        />
        <span
          v-if="windowStats?.user_cost != null"
          class="rounded-full bg-surface-3 px-1.5 py-0.5"
          :title="t('usage.userBilled')"
        >
          U ${{ formatUserCost }}
        </span>
        <span
          v-if="estimatedTotalCost != null"
          data-test="estimated-total-cost"
          class="rounded-full bg-surface-3 px-1.5 py-0.5"
          :title="t('admin.accounts.usageWindow.estimatedTotalCostTooltip')"
        >
          {{ t('admin.accounts.usageWindow.estimatedTotalCost', { cost: formatDisplayAmount(estimatedTotalCost, 2) }) }}
        </span>
      </div>
    </div>

    <!-- Progress bar row -->
    <div class="flex items-center" :class="showReferenceCost ? 'flex-wrap gap-x-[3px] gap-y-1' : 'gap-1.5'">
      <span :class="[labelSizeClass, 'text-ink-muted']">
        {{ label }}
      </span>

      <!-- Progress bar container -->
      <div
        class="h-1.5 overflow-hidden rounded-full bg-surface-4"
        :class="showReferenceCost ? 'max-w-8 grow basis-3' : 'min-w-8 max-w-40 flex-1'"
      >
        <div
          :role="utilizationUnknown ? undefined : 'meter'"
          :aria-label="utilizationUnknown ? undefined : label"
          :aria-valuenow="meterValue" :aria-valuemin="utilizationUnknown ? undefined : 0" :aria-valuemax="utilizationUnknown ? undefined : 100"
          :aria-valuetext="meterText"
          :class="['h-full transition-[width] duration-300 motion-reduce:transition-none', grade.bar]"
          :style="{ width: `${meterValue ?? 0}%` }"
        ></div>
      </div>

      <!-- Percentage -->
      <span :aria-hidden="!utilizationUnknown" :class="['w-[32px] shrink-0 text-right text-xs font-medium', grade.text]">
        {{ displayPercent }}
      </span>

      <span
        v-if="(showStandardCost || showReferenceCost) && (useReferenceCost || !compactStandardCost || formattedWindowCost !== '—')"
        class="usage-window-standard text-xs tabular-nums"
        :class="{ 'is-compact': compactStandardCost }"
        :data-test="useReferenceCost ? 'reference-window-cost' : 'standard-window-cost'"
        :title="windowCostTooltip"
        :aria-label="`${windowCostLabel.full} ${formattedWindowCost}`"
      >
        {{ windowCostLabel.display }} {{ formattedWindowCost }}
      </span>

      <!-- Reset time -->
      <span v-if="shouldShowResetTime" class="min-w-12 shrink-0 text-right text-xs tabular-nums text-ink-muted" :class="{ 'ml-auto': showReferenceCost }">
        {{ formatResetTime }}
      </span>
    </div>
    <div v-if="referenceNote" class="text-right text-xs text-ink-muted">{{ referenceNote }}</div>
  </div>
</template>

<script setup lang="ts">
import { formatAmount as formatDisplayAmount, formatTimestamp as formatDisplayTimestamp } from '@/utils/consoleDisplay'

import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import type { WindowStats } from '@/types'
import { formatCompactNumber } from '@/utils/format'
import ApiEquivalentCost from './ApiEquivalentCost.vue'

const props = withDefaults(
  defineProps<{
    label: string
    utilization: number // Percentage (0-100+)
    utilizationUnknown?: boolean
    resetsAt?: string | null
    /** 标签不再上色，只为仍在传值的 MonitorQuotaView 保留。 */
    color?: string
    windowStats?: WindowStats | null
    showWindowDetails?: boolean
    showStandardCost?: boolean
    showReferenceCost?: boolean
    compactStandardCost?: boolean
    windowStartsAt?: string | null
    windowStatsUntil?: string | null
    estimatedTotalCost?: number | null
    showNowWhenIdle?: boolean
    remainingCapacity?: boolean
    /** fixed: 最小宽度居中徽章；auto: 限宽截断左对齐（监控页组合标签） */
    labelWidth?: 'fixed' | 'auto'
    precisePercent?: boolean
  }>(),
  { labelWidth: 'fixed', showWindowDetails: true, showStandardCost: false, compactStandardCost: false }
)

const { t } = useI18n()

// Reactive clock for countdown — only runs when a reset time is shown,
// to avoid creating many idle timers across large account lists.
const now = ref(new Date())
const { pause: pauseClock, resume: resumeClock } = useIntervalFn(
  () => {
    now.value = new Date()
  },
  60_000,
  { immediate: false },
)
if (props.resetsAt) resumeClock()
const refreshClockWhenVisible = () => {
  if (!document.hidden && props.resetsAt) now.value = new Date()
}
onMounted(() => document.addEventListener('visibilitychange', refreshClockWhenVisible))
onUnmounted(() => document.removeEventListener('visibilitychange', refreshClockWhenVisible))
watch(
  () => props.resetsAt,
  (val) => {
    if (val) {
      now.value = new Date()
      resumeClock()
    } else {
      pauseClock()
    }
  },
)

// Keep short labels aligned, but let longer labels reserve space before the bar.
const labelSizeClass = computed(() =>
  props.labelWidth === 'auto'
    ? 'max-w-[72px] shrink-0 truncate text-left text-xs font-medium'
    : 'min-w-[32px] shrink-0 whitespace-nowrap text-center text-xs font-medium'
)

const grades = {
  normal: { bar: 'bg-[var(--ritel-leaf-deep)]', text: 'text-ink-muted', label: '' },
  warning: { bar: 'bg-[var(--ritel-gold-deep)]', text: 'text-[var(--ritel-gold-deep)]', label: 'common.warning' },
  critical: { bar: 'bg-[var(--ritel-danger)]', text: 'text-[var(--ritel-danger)]', label: 'common.critical' },
}
const grade = computed(() => {
  if (props.utilizationUnknown) return grades.normal
  const value = props.utilization
  if (props.remainingCapacity) return value <= 20 ? grades.critical : value <= 50 ? grades.warning : grades.normal
  return value >= 90 ? grades.critical : value >= 75 ? grades.warning : grades.normal
})
const meterValue = computed(() => props.utilizationUnknown ? undefined : Math.min(Math.max(props.utilization, 0), 100))
const meterText = computed(() => {
  if (props.utilizationUnknown) return undefined
  return grade.value.label ? `${displayPercent.value} · ${t(grade.value.label)}` : displayPercent.value
})

// Display percentage (cap at 999% for readability)
const displayPercent = computed(() => {
  if (props.utilizationUnknown) return '—'
  if (props.precisePercent && props.utilization > 0 && props.utilization < 100) {
    return props.utilization < 0.01 ? '<0.01%' : `${props.utilization.toFixed(2)}%`
  }
  const percent = Math.round(
    props.remainingCapacity
      ? Math.min(Math.max(props.utilization, 0), 100)
      : props.utilization
  )
  return percent > 999 ? '>999%' : `${percent}%`
})

const shouldShowResetTime = computed(() => {
  if (props.utilizationUnknown) return false
  if (props.resetsAt) return true
  return Boolean(props.showNowWhenIdle && props.utilization <= 0)
})

// Format reset time
const formatResetTime = computed(() => {
  if (!props.resetsAt) {
    // Idle rolling window without a known reset time: treat as immediately available.
    return props.showNowWhenIdle && props.utilization <= 0 ? t('usage.resetNow') : '-'
  }

  const date = new Date(props.resetsAt)
  const diffMs = date.getTime() - now.value.getTime()

  // resetsAt 已过期：utilization>0 说明后端窗口数据还没刷新（active poll 没回写），
  // 显示「待刷新」以区别于真正可用的「现在」。
  if (diffMs <= 0) {
    return props.utilization > 0 ? t('usage.resetPending') : t('usage.resetNow')
  }

  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))

  if (diffHours >= 24) {
    const days = Math.floor(diffHours / 24)
    return `${days}d ${diffHours % 24}h`
  } else if (diffHours > 0) {
    return `${diffHours}h ${diffMins}m`
  } else {
    return `${diffMins}m`
  }
})

// Older responses have only the persisted billing total. An explicit null
// reference means unpriced, and must never silently fall back to that total.
const useReferenceCost = computed(() => {
  const stats = props.windowStats
  return props.showReferenceCost && (!stats || 'reference_cost' in stats || !('standard_cost' in stats))
})
const windowCostLabel = computed(() => {
  if (useReferenceCost.value) {
    const full = t('admin.accounts.usageWindow.referenceWindowLabel')
    return { full, display: props.compactStandardCost ? t('admin.accounts.usageWindow.referenceWindowShort') : full }
  }
  return {
    full: t('admin.accounts.usageWindow.standardWindowLabel'),
    display: props.compactStandardCost ? t('admin.accounts.usageWindow.standardWindowShort') : t('usage.standardCost')
  }
})
const hasCurrentWindow = computed(() => {
  const start = props.windowStartsAt ? Date.parse(props.windowStartsAt) : NaN
  const until = props.windowStatsUntil ? Date.parse(props.windowStatsUntil) : NaN
  const reset = props.resetsAt ? Date.parse(props.resetsAt) : NaN
  return Number.isFinite(start) && Number.isFinite(until) && Number.isFinite(reset)
    && start <= until && until < reset && start <= now.value.getTime() && now.value.getTime() < reset
})
function windowDollars(value: number | null | undefined, partial = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—'
  return `${partial ? '≥' : ''}$${value.toFixed(2)}`
}
const referenceCounts = computed(() => ({
  unpriced: props.windowStats?.reference_unpriced_requests ?? 0,
  excluded: props.windowStats?.reference_excluded_requests ?? 0
}))
const referenceNote = computed(() => {
  if (!props.compactStandardCost || !useReferenceCost.value || !hasCurrentWindow.value) return ''
  const { unpriced, excluded } = referenceCounts.value
  const notes = []
  if (unpriced > 0) notes.push(t('admin.accounts.usageWindow.referenceUnpriced', { count: unpriced }))
  if (excluded > 0) notes.push(t('admin.accounts.usageWindow.referenceExcluded', { count: excluded }))
  return notes.join(' · ')
})
const formattedWindowCost = computed(() => {
  if (!hasCurrentWindow.value) return '—'
  const stats = props.windowStats
  return useReferenceCost.value
    ? windowDollars(stats?.reference_cost, referenceCounts.value.unpriced > 0)
    : windowDollars(stats?.standard_cost)
})
const windowCostTooltip = computed(() => {
  const stats = props.windowStats
  if (!stats || !hasCurrentWindow.value) {
    return useReferenceCost.value
      ? t('admin.accounts.usageWindow.referenceWindowUnavailable')
      : t('admin.accounts.usageWindow.standardWindowUnavailable')
  }
  const range = {
    start: formatDisplayTimestamp(props.windowStartsAt!),
    until: formatDisplayTimestamp(props.windowStatsUntil!)
  }
  if (useReferenceCost.value) {
    return t('admin.accounts.usageWindow.referenceWindowTooltip', {
      ...range,
      ...referenceCounts.value,
      standard: windowDollars(stats.standard_cost)
    })
  }
  return formattedWindowCost.value === '—'
    ? t('admin.accounts.usageWindow.standardWindowUnavailable')
    : t('admin.accounts.usageWindow.standardWindowCostTooltip', range)
})

// Window stats formatters
const formatRequests = computed(() => {
  if (!props.windowStats) return ''
  return formatCompactNumber(props.windowStats.requests, { allowBillions: false })
})

const formatTokens = computed(() => {
  if (!props.windowStats) return ''
  return formatCompactNumber(props.windowStats.tokens)
})

const formatUserCost = computed(() => {
  if (!props.windowStats || props.windowStats.user_cost == null) return '0.00'
  return formatDisplayAmount(props.windowStats.user_cost, 2)
})

</script>

<style scoped>
.usage-window-standard { display: inline-block; flex-shrink: 0; white-space: nowrap; word-break: normal; overflow-wrap: normal; }
</style>
