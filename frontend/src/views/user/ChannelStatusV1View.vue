<template>
  <AppLayout>
    <div class="open-page">
      <p v-if="failed" role="alert" class="card-tone-orange flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4">
        {{ t('channelStatus.loadError') }}
        <button type="button" class="btn btn-secondary" :disabled="loading" @click="refresh()">{{ t('common.retry') }}</button>
      </p>
      <UserStatusList v-if="!failed || rows.length" :items="rows" :loading="loading" @refresh="refresh()" @expanded="loadExpanded">
        <template #default="{ row }">
          <dl class="grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-3 xl:grid-cols-6">
            <div v-for="[label, value] in metrics(row)" :key="label">
              <dt class="text-sm text-ink-muted">{{ label }}</dt>
              <dd class="font-semibold">{{ value }}</dd>
            </div>
          </dl>
          <template v-if="row.primary">
            <MonitorQuotaView v-if="quotaVisible && row.item.latest_quota" :snapshot="row.item.latest_quota" />
            <template v-if="row.item.timeline?.length">
              <MonitorTimeline :buckets="row.item.timeline" />
              <p class="flex flex-wrap justify-between gap-1 text-sm tabular-nums text-ink-muted">
                <span>{{ t('monitorCommon.history60pts', { n: row.item.timeline.length }) }}</span>
                <span>{{ formatTimestamp(row.item.timeline[0].checked_at) }}</span>
              </p>
            </template>
          </template>
          <p v-if="details.get(row.item.id) === 'failed'" role="alert" class="flex flex-wrap items-center gap-2">
            {{ t('channelStatus.detailLoadError') }}
            <button type="button" class="btn btn-ghost btn-sm" @click="loadDetail(row.item.id)">{{ t('common.retry') }}</button>
          </p>
          <LoadingSpinner v-else-if="details.get(row.item.id) === 'loading'" size="sm" />
        </template>
        <template #footer>
          <div class="flex justify-end">
            <AutoRefreshButton
              :enabled="autoRefresh.enabled.value" :interval-seconds="autoRefresh.intervalSeconds.value"
              :countdown="autoRefresh.countdown.value" :intervals="autoRefresh.intervals"
              @update:enabled="autoRefresh.setEnabled" @update:interval="autoRefresh.setInterval"
            />
          </div>
        </template>
      </UserStatusList>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { list, status, type UserMonitorView, type UserMonitorDetail } from '@/api/channelMonitor'
import AppLayout from '@/components/layout/AppLayout.vue'
import AutoRefreshButton from '@/components/common/AutoRefreshButton.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import MonitorQuotaView from '@/components/common/MonitorQuotaView.vue'
import MonitorTimeline from '@/components/user/monitor/MonitorTimeline.vue'
import UserStatusList, { type UserStatusItem } from '@/features/channel-monitor-v2/UserStatusList.vue'
import { DEFAULT_INTERVAL_SECONDS } from '@/constants/channelMonitor'
import { useAutoRefresh } from '@/composables/useAutoRefresh'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'
import { isChannelMonitorQuotaVisible } from '@/utils/featureFlags'
import { formatTimestamp } from '@/utils/consoleDisplay'

const { t } = useI18n()
const { formatMonitorModel, formatPercent, formatLatency } = useChannelMonitorFormat()
const appStore = useAppStore()
const quotaVisible = computed(isChannelMonitorQuotaVisible)
const items = ref<UserMonitorView[]>([])
const loading = ref(false)
const failed = ref(false)
let controller: AbortController | undefined
const autoRefresh = useAutoRefresh({
  storageKey: 'channel-status-auto-refresh',
  intervals: [30, 60, 120],
  defaultInterval: DEFAULT_INTERVAL_SECONDS,
  defaultEnabled: true,
  onRefresh: () => refresh(true),
  shouldPause: () => document.hidden || loading.value,
})

interface ModelRow extends UserStatusItem {
  item: UserMonitorView
  model: string
  primary: boolean
  latency: number | null
}
const rows = computed<ModelRow[]>(() => items.value.flatMap(item => {
  const primary = { model: item.primary_model, status: item.primary_status, latency_ms: item.primary_latency_ms }
  return [primary, ...(item.extra_models || [])].map(({ model, status, latency_ms }, index): ModelRow => ({
    key: `${item.id}:${model}`, title: formatMonitorModel(model), channel: item.name, provider: item.provider,
    state: status === 'degraded' && model !== 'quota' ? 'slow' : status || 'unknown',
    item, model, primary: index === 0, latency: latency_ms,
  }))
}))

// The list has one timeline per channel, but a separate latest check for each model.
const details = ref(new Map<number, UserMonitorDetail | 'loading' | 'failed'>())
function metrics(row: ModelRow) {
  const record = details.value.get(row.item.id)
  const model = typeof record === 'object' && record.models.find(entry => entry.model === row.model)
  const values: [string, string][] = []
  if (row.model !== 'quota') {
    values.push([t('channelStatus.detailColumns.latestLatency'), formatLatency(row.latency)])
    if (row.primary && row.item.primary_ping_latency_ms != null) {
      values.push([t('monitorCommon.endpointPing'), `${formatLatency(row.item.primary_ping_latency_ms)} ms`])
    }
    if (model) values.push([t('channelStatus.detailColumns.avgLatency7d'), formatLatency(model.avg_latency_7d_ms)])
  }
  if (row.state === 'unknown') return values
  if (row.primary || model) values.push([t('channelStatus.detailColumns.availability7d'), formatPercent(model ? model.availability_7d : row.item.availability_7d)])
  if (model) {
    values.push([t('channelStatus.detailColumns.availability15d'), formatPercent(model.availability_15d)])
    values.push([t('channelStatus.detailColumns.availability30d'), formatPercent(model.availability_30d)])
  }
  return values
}

function loadExpanded(open: ModelRow[]) {
  for (const { item } of open) if (!details.value.has(item.id)) void loadDetail(item.id)
}
async function loadDetail(id: number) {
  const cache = details.value
  cache.set(id, 'loading')
  try {
    const result = await status(id)
    cache.set(id, result)
  } catch {
    cache.set(id, 'failed')
  }
}
async function refresh(silent = false) {
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = !silent
  try {
    const response = await list({ signal: request.signal })
    if (request.signal.aborted) return
    failed.value = false
    details.value = new Map()
    items.value = [...(response.items || [])]
  } catch {
    if (!request.signal.aborted) failed.value = true
  } finally {
    if (!request.signal.aborted) {
      loading.value = false
      autoRefresh.resetCountdown()
    }
  }
}
watch(() => appStore.cachedPublicSettings?.channel_monitor_enabled, enabled => {
  if (enabled === false) autoRefresh.stop()
  else if (autoRefresh.enabled.value) autoRefresh.start()
})
onMounted(() => {
  void refresh()
  if (appStore.cachedPublicSettings?.channel_monitor_enabled !== false) autoRefresh.setEnabled(autoRefresh.enabled.value)
})
onBeforeUnmount(() => controller?.abort())
</script>
