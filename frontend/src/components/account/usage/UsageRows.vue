<template>
  <LoadingRegion v-if="loading" :announce="false" class="space-y-1.5">
    <div v-for="row in skeletonRows" :key="row" class="flex items-center gap-1.5" aria-hidden="true">
      <div class="h-3 w-8 animate-pulse rounded bg-surface-4 motion-reduce:animate-none"></div>
      <div class="h-1.5 min-w-8 max-w-40 flex-1 animate-pulse rounded-full bg-surface-4 motion-reduce:animate-none"></div>
      <div class="h-3 w-8 animate-pulse rounded bg-surface-4 motion-reduce:animate-none"></div>
    </div>
  </LoadingRegion>
  <div v-else-if="error" role="alert" class="flex flex-wrap items-center gap-1 text-xs text-[var(--ritel-danger)]">
    {{ error }}
    <button v-if="retry" type="button" class="theme-action-link min-h-11 md:min-h-6" @click="retry()">
      {{ t('common.retry') }}
    </button>
  </div>
  <div v-else-if="bars.length" :class="compact ? 'space-y-1' : 'space-y-2'" class="usage-windows tabular-nums">
    <!-- A window cost still needs the stats when the detail line is hidden. -->
    <UsageProgressBar
      v-for="{ key, windowStats, ...bar } in bars"
      :key="key ?? bar.label"
      v-bind="bar"
      :window-stats="compact && !bar.showStandardCost && !bar.showReferenceCost ? null : windowStats"
      :show-window-details="!compact"
      :compact-standard-cost="compact && (bar.showStandardCost || bar.showReferenceCost)"
    />
  </div>
  <slot v-else>
    <div v-if="showEmpty" class="text-xs text-ink-muted">-</div>
  </slot>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import UsageProgressBar from '../UsageProgressBar.vue'
import type { UsageBar } from './usageWindows'

withDefaults(defineProps<{
  bars: UsageBar[]
  compact: boolean
  loading?: boolean
  showEmpty?: boolean
  skeletonRows?: number
  error?: string | null
  retry?: () => void
}>(), { skeletonRows: 1, showEmpty: true })
const { t } = useI18n()
</script>

<style scoped>
/* Narrow table columns keep the reset beside the percentage and let billing wrap below. */
.usage-windows :deep(.flex) { flex-wrap: wrap; row-gap: 2px; }
.usage-windows :deep(.usage-window-standard) { order: 1; margin-inline-start: auto; }
</style>
