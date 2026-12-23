<template>
  <span class="timeline" role="img" :aria-label="t('monitorCommon.history60pts', { n: length })">
    <i v-for="(bar, index) in bars" :key="index" :data-status="bar.status" :title="bar.title" />
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MonitorTimelinePoint } from '@/api/channelMonitor'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'

const props = withDefaults(defineProps<{ buckets?: MonitorTimelinePoint[]; length?: number }>(), { buckets: () => [], length: 60 })
const { t } = useI18n()
const { statusLabel, formatLatency, formatRelativeTime } = useChannelMonitorFormat()

// 接口按新到旧给，这里倒过来，最右边是现在；不够的在左边补空位。
const bars = computed(() => {
  const real = (props.buckets ?? []).slice(0, props.length).reverse()
  return [
    ...Array.from({ length: Math.max(0, props.length - real.length) }, () => ({ status: 'empty', title: '' })),
    ...real.map(point => ({ status: point.status as string, title: `${formatRelativeTime(point.checked_at)} · ${statusLabel(point.status)} · ${formatLatency(point.latency_ms)} ms` })),
  ]
})
</script>

<style scoped>
.timeline { display: flex; height: 28px; align-items: end; gap: 3px; }
i { flex: 1; min-width: 0; height: 15%; border-radius: 999px; background: var(--ritel-surface-4); }
i[data-status='operational'] { height: 100%; background: var(--ritel-leaf); }
i[data-status='degraded'] { height: 68%; background: theme('colors.amber.400'); }
i:is([data-status='failed'], [data-status='error']) { height: 40%; background: theme('colors.red.500'); }
@media (max-width: 767px) { .timeline { gap: 1px; } }
</style>
