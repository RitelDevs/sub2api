<template>
  <section class="monitor-hero" :data-status="overallStatus">
    <BrandShape :shape="overallStatus === 'operational' ? 'cookie9' : 'sunny'" :size="56" class="monitor-hero-mark"><Icon :name="overallStatus === 'operational' ? 'check' : 'exclamationCircle'" size="lg" :stroke-width="2.25" /></BrandShape>
    <AppHeading as="h2" variant="section" class="min-w-0 flex-1" role="status">{{ t(`channelStatus.overall.${overallStatus}`) }}</AppHeading>
    <SegmentedControl :model-value="window" :options="windowOptions" :label="t('monitorCommon.availabilityPrefix')" @update:model-value="emit('update:window', $event)" />
    <AutoRefreshButton
      v-if="autoRefresh"
      :enabled="autoRefresh.enabled.value"
      :interval-seconds="autoRefresh.intervalSeconds.value"
      :countdown="autoRefresh.countdown.value"
      :intervals="autoRefresh.intervals"
      @update:enabled="autoRefresh.setEnabled"
      @update:interval="autoRefresh.setInterval"
    />
    <RefreshButton class="monitor-hero-button" :spinning="loading" :disabled="loading" @click="emit('refresh')" />
  </section>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import Icon from '@/components/icons/Icon.vue'
import AutoRefreshButton from '@/components/common/AutoRefreshButton.vue'
export type MonitorWindow = '7d' | '15d' | '30d'
export type OverallStatus = 'operational' | 'degraded'

defineProps<{
  overallStatus: OverallStatus
  intervalSeconds: number
  window: MonitorWindow
  loading: boolean
  autoRefresh?: {
    enabled: { value: boolean }
    intervalSeconds: { value: number }
    countdown: { value: number }
    intervals: readonly number[]
    setEnabled: (v: boolean) => void
    setInterval: (v: number) => void
  }
}>()

const emit = defineEmits<{
  (e: 'update:window', value: MonitorWindow): void
  (e: 'refresh'): void
}>()

const { t } = useI18n()

const windowOptions = computed<{ value: MonitorWindow; label: string }[]>(() => [
  { value: '7d', label: t('channelStatus.windowTab.7d') },
  { value: '15d', label: t('channelStatus.windowTab.15d') },
  { value: '30d', label: t('channelStatus.windowTab.30d') },
])
</script>

<style scoped>
.monitor-hero { --mid: var(--ritel-leaf-mid); display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; padding: 18px 20px 18px 24px; border-radius: 40px; background: var(--ritel-leaf-container); color: var(--ritel-on-leaf-container); }
.monitor-hero[data-status='degraded'] { --mid: var(--ritel-gold-mid); background: var(--ritel-gold-container); color: var(--ritel-on-gold-container); }
.monitor-hero .monitor-hero-mark, .monitor-hero-button { background: var(--mid); color: inherit; }
</style>
