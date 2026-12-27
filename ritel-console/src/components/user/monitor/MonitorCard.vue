<template>
  <button type="button" class="monitor-row is-interactive" @click="emit('click')">
    <BrandShape v-bind="markFor(item.name)" :size="48"><ProviderIcon :provider="item.provider" :size="22" /></BrandShape>
    <span class="monitor-name">
      <strong>{{ item.name }}</strong>
      <!-- 纯配额模式主模型是占位符 "quota"，展示层替换为本地化「配额」标签 -->
      <span>{{ formatMonitorModel(item.primary_model) }}{{ item.extra_models?.length ? ` ${t('monitorCommon.extraModelsCount', { n: item.extra_models.length })}` : '' }}</span>
    </span>
    <span class="monitor-state">
      <span class="badge" :class="statusBadgeClass(item.primary_status)">{{ statusLabel(item.primary_status) }}</span>
    </span>
    <span class="monitor-fact"><small>{{ t('monitorCommon.dialogLatency') }}</small>{{ milliseconds(item.primary_latency_ms) }}</span>
    <span class="monitor-fact"><small>{{ t('monitorCommon.endpointPing') }}</small>{{ milliseconds(item.primary_ping_latency_ms) }}</span>
    <span class="monitor-rate"><small>{{ t(`channelStatus.windowTab.${window}`) }}{{ t('monitorCommon.availabilityPrefix') }}</small><strong class="ritel-number-display">{{ availabilityValue === null || Number.isNaN(availabilityValue) ? '—' : `${availabilityValue.toFixed(2)}%` }}</strong></span>
    <!-- 配额模式：最新用量/余额快照（服务端已按系统开关剥离，此处 flag 为纵深防御） -->
    <MonitorQuotaView v-if="quotaVisible" :snapshot="item.latest_quota" class="monitor-wide" />
    <MonitorTimeline class="monitor-wide" :buckets="item.timeline" />
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { markFor } from '@/brand/shapes'
import type { UserMonitorView } from '@/api/channelMonitor'
import BrandShape from '@/components/brand/BrandShape.vue'
import MonitorQuotaView from '@/components/common/MonitorQuotaView.vue'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'
import { isChannelMonitorQuotaVisible } from '@/utils/featureFlags'
import MonitorTimeline from './MonitorTimeline.vue'
import ProviderIcon from './ProviderIcon.vue'

const props = defineProps<{ item: UserMonitorView; window: '7d' | '15d' | '30d'; availabilityValue: number | null }>()
const emit = defineEmits<{ (e: 'click'): void }>()

const { t } = useI18n()
const { statusLabel, statusBadgeClass, formatLatency, formatMonitorModel } = useChannelMonitorFormat()
const quotaVisible = computed(() => isChannelMonitorQuotaVisible() && !!props.item.latest_quota)
const milliseconds = (value: number | null) => value === null ? '—' : `${formatLatency(value)} ms`
</script>

<style scoped>
.monitor-row { display: grid; width: 100%; grid-template-columns: auto minmax(0, 1.6fr) 88px 112px 112px 130px; align-items: center; gap: 14px 18px; padding: 20px 24px; text-align: left; }
.monitor-name { display: grid; min-width: 0; }
.monitor-name > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.monitor-name strong { font-size: 1.125rem; font-weight: 600; }
.monitor-name span { color: var(--ritel-muted); }
.monitor-fact, .monitor-rate { display: grid; font-variant-numeric: tabular-nums; }
.monitor-rate { text-align: right; }
.monitor-rate strong { font-size: 1.625rem; }
small { color: var(--ritel-muted); font-size: .875rem; }
.monitor-wide { grid-column: 1 / -1; }
@media (max-width: 1100px) {
  .monitor-row { grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr) auto; padding: 18px 20px; }
  .monitor-name { grid-column: 2 / 4; }
  .monitor-fact:nth-of-type(4) { grid-column: 1 / 3; }
  .monitor-state { justify-self: end; }
}
</style>
