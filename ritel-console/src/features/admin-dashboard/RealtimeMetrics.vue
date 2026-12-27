<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { adminAPI } from '@/api/admin'
import { readRealtimeMetric, type DashboardRealtimeMetrics } from '@/api/admin/dashboard'
import AppHeading from '@/components/common/AppHeading.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import { useAuthStore } from '@/stores/auth'
import { formatTimestamp } from '@/utils/consoleDisplay'

const props = defineProps<{ revision: number }>()
const { t, locale } = useI18n()
const auth = useAuthStore()
const { data: sample, loading, load } = useDashboardRequest<DashboardRealtimeMetrics>(
  () => adminAPI.dashboard.getRealtimeMetrics()
)
const metrics = ['active_requests', 'requests_per_minute', 'average_response_time', 'error_rate'] as const
const readings = computed(() => metrics.map(key => {
  const reading = readRealtimeMetric(sample.value, key)
  if (reading.status !== 'available') return { key, text: t(reading.status === 'no_data' ? 'common.noData' : 'admin.dashboard.live.unavailable') }
  const value = reading.value.toLocaleString(locale.value, key === 'error_rate'
    ? { style: 'percent', maximumFractionDigits: 2 } : { maximumFractionDigits: 2 })
  return { key, text: key === 'average_response_time' ? `${value} ms` : value }
}))

// This minute is independent of the date-filtered dashboard snapshot.
watch([() => props.revision, () => auth.sessionIdentity], () => load(true), { immediate: true })
</script>

<template>
  <section class="open-section live" data-testid="dashboard-realtime" :aria-busy="loading" aria-labelledby="live-title">
    <header class="flex min-w-0 flex-wrap items-center gap-2">
      <AppHeading id="live-title" as="h2" variant="subsection">{{ t('admin.dashboard.live.title') }}</AppHeading>
      <time v-if="sample?.window_end && sample.enabled" class="text-sm text-ink-muted" :datetime="sample.window_end">{{ formatTimestamp(sample.window_end) }}</time>
      <RefreshButton class="ml-auto" data-testid="refresh-realtime" :label="t('admin.dashboard.live.refresh')" :spinning="loading" :disabled="loading" @click="load(true)" />
    </header>
    <p v-if="loading && !sample" role="status">{{ t('common.loading') }}</p>
    <p v-else-if="sample?.enabled === false" role="status">{{ t('admin.dashboard.live.disabled') }}</p>
    <dl v-else class="grid grid-cols-2 gap-3 md:grid-cols-4" aria-live="polite">
      <div v-for="{ key, text } in readings" :key="key" class="min-w-0">
        <dt class="text-sm text-ink-muted">{{ t(`admin.dashboard.live.${key}`) }}</dt>
        <dd class="font-semibold tabular-nums" :data-metric="key">{{ text }}</dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.live { display: grid; gap: 12px; overflow-wrap: anywhere; }
.live dd { margin-top: 4px; font-size: 1.125rem; }
</style>
