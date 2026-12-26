<template>
  <div class="segmented">
    <section v-for="model in models" :key="model.model" class="space-y-3 p-5">
      <header class="flex flex-wrap items-center justify-between gap-2">
        <strong class="min-w-0 [overflow-wrap:anywhere]">{{ formatMonitorModel(model.model) }}</strong>
        <span class="badge" :class="statusBadgeClass(model.latest_status)">{{ statusLabel(model.latest_status) }}</span>
      </header>
      <dl class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div v-for="[key, value] in metrics(model)" :key="key">
          <dt class="text-sm text-ink-muted">{{ t(`channelStatus.detailColumns.${key}`) }}</dt>
          <dd class="font-semibold tabular-nums">{{ value }}</dd>
        </div>
      </dl>
    </section>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { UserMonitorModelDetail } from '@/api/channelMonitor'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'

defineProps<{ models: UserMonitorModelDetail[] }>()
const { t } = useI18n()
const { statusLabel, statusBadgeClass, formatLatency, formatPercent, formatMonitorModel } = useChannelMonitorFormat()
const metrics = (model: UserMonitorModelDetail) => [
  ['latestLatency', formatLatency(model.latest_latency_ms)],
  ['availability7d', formatPercent(model.availability_7d)],
  ['availability15d', formatPercent(model.availability_15d)],
  ['availability30d', formatPercent(model.availability_30d)],
  ['avgLatency7d', formatLatency(model.avg_latency_7d_ms)],
] as const
</script>
