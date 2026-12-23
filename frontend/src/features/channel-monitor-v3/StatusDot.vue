<template>
  <span class="inline-block shrink-0" :style="{ clipPath: `var(--ritel-shape-${shape})` }" role="img" :aria-label="label" :class="[MONITOR_V3_COLORS[status], size === 'md' ? 'h-5 w-5' : 'h-4 w-4']" data-testid="monitor-v3-status-dot" :data-status="status" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { MonitorV3CellStatus, MonitorV3Status } from '@/api/channelMonitorV3'
import { MONITOR_V3_COLORS } from './monitorV3'

// 形状和颜色一起变，分不清颜色也能看出状态。
const props = withDefaults(defineProps<{ status: MonitorV3Status | MonitorV3CellStatus; label?: string; size?: 'sm' | 'md' }>(), { label: '', size: 'sm' })
const shape = computed(() => ({ operational: 'cookie9', degraded: 'tri', down: 'burst', unknown: 'circle', insufficient: 'circle' } as const)[props.status])
</script>
