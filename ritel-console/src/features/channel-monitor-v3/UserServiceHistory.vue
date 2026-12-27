<template>
  <div class="flex flex-wrap items-baseline gap-x-6 gap-y-1 tabular-nums">
    <span>{{ t(`channelMonitorV3.page.availabilityRange.r${status.availability_range}`) }} <strong>{{ formatMonitorV3Availability(service.availability) }}</strong></span>
    <span v-if="latest">{{ latencyLabel(latest) }} <strong>{{ latency(latest) }}</strong></span>
    <span v-else class="text-ink-muted">{{ t('channelMonitorV3.user.noRecent') }}</span>
  </div>
  <p v-if="service.description" class="text-sm text-ink-muted [overflow-wrap:anywhere]">{{ service.description }}</p>
  <div class="flex flex-wrap items-center gap-2 text-sm tabular-nums">
    <button v-if="canPage" type="button" class="btn btn-secondary btn-icon btn-sm" :disabled="loading || !page.window.has_older" :aria-label="t('channelMonitorV3.page.older')" data-testid="monitor-v3-older" @click="load(older)"><Icon name="chevronLeft" size="sm" /></button>
    <span>{{ range.from }} – {{ range.to }}</span>
    <button v-if="history" type="button" class="btn btn-secondary btn-icon btn-sm" :disabled="loading" :aria-label="t('channelMonitorV3.page.newer')" data-testid="monitor-v3-newer" @click="load(newer)"><Icon name="chevronRight" size="sm" /></button>
    <button v-if="history" type="button" class="btn btn-ghost btn-sm" data-testid="monitor-v3-latest" @click="backToLatest">{{ t('channelMonitorV3.page.backToLatest') }}</button>
    <LoadingSpinner v-if="loading" size="sm" />
  </div>
  <p v-if="failedEnd != null" role="alert" class="flex flex-wrap items-center gap-2">
    {{ t('channelMonitorV3.user.historyFailed') }}
    <button type="button" class="btn btn-ghost btn-sm" @click="load(failedEnd)">{{ t('common.retry') }}</button>
  </p>
  <StatusBar :cells="cells" :interval-minutes="page.interval_minutes" :label="t('channelMonitorV3.page.historyOf', { name: service.name })"
    :live="!history" :active="active" @inspect="(_event, _cell, index) => active = index" />
  <p v-if="selected" class="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums" aria-live="polite" data-testid="monitor-v3-sample">
    <span class="text-ink-muted">{{ formatMonitorV3Slot(selected.start, page.interval_minutes) }}</span>
    <strong>{{ t(`channelMonitorV3.status.${selected.status}`) }}</strong>
    <template v-if="selected.status !== 'insufficient'">
      <span v-if="selected.probed">{{ t('channelMonitorV3.tooltip.probe') }}</span>
      <span v-else>{{ t('channelMonitorV3.tooltip.successRate', { value: formatMonitorV3Rate(selected.success_rate) }) }}</span>
      <span>{{ latencyLabel(selected) }} {{ latency(selected) }}</span>
      <span v-if="selected.top_error">{{ errorLabel(selected.top_error) }}</span>
    </template>
  </p>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { getStatus, type MonitorV3Cell, type MonitorV3ComponentStatus, type MonitorV3StatusPage } from '@/api/channelMonitorV3'
import StatusBar from './StatusBar.vue'
import { formatMonitorV3Availability, formatMonitorV3Bucket, formatMonitorV3Rate, formatMonitorV3Seconds, formatMonitorV3Slot, monitorV3WindowRange } from './monitorV3'

const props = defineProps<{ status: MonitorV3StatusPage; service: MonitorV3ComponentStatus; latest: MonitorV3Cell | null; canPage: boolean }>()
const { t, te } = useI18n()
const history = shallowRef<{ page: MonitorV3StatusPage; service: MonitorV3ComponentStatus } | null>(null)
const page = computed(() => history.value?.page ?? props.status)
const cells = computed(() => (history.value?.service ?? props.service).cells)
const range = computed(() => monitorV3WindowRange(page.value.window.start, page.value.window.end, page.value.generated_at))
const intervalSeconds = computed(() => page.value.interval_minutes * 60)
const older = computed(() => Date.parse(page.value.window.start) / 1000 - intervalSeconds.value)
const newer = computed(() => Date.parse(page.value.window.end) / 1000 + (page.value.cells - 1) * intervalSeconds.value)
const active = ref<number | null>(null)
const selected = computed(() => active.value == null ? null : cells.value[active.value])
watch(cells, () => { active.value = null })
function latencyLabel(cell: MonitorV3Cell) {
  return t(cell.probed ? 'channelMonitorV3.tooltip.probeLatency' : 'channelMonitorV3.tooltip.ttft')
}
function latency(cell: MonitorV3Cell) {
  if (!cell.probed) return formatMonitorV3Bucket(cell.ttft_p50_ms)
  return cell.probe_latency_ms == null ? '—' : t('channelMonitorV3.tooltip.seconds', { value: formatMonitorV3Seconds(cell.probe_latency_ms) })
}
function errorLabel(category: string) {
  const key = `channelMonitorV3.errors.${category}`
  return te(key) ? t(key) : t('channelMonitorV3.errors.other')
}

// Historical windows only replace the open row's chart. Featured is always live.
let request: AbortController | undefined
const loading = ref(false)
const failedEnd = ref<number | null>(null)
function backToLatest() {
  request?.abort()
  failedEnd.value = null
  loading.value = false
  history.value = null
}
async function load(end: number) {
  request?.abort()
  const current = new AbortController()
  request = current
  loading.value = true
  failedEnd.value = null
  try {
    const result = await getStatus(end, false, current.signal)
    if (current.signal.aborted) return
    if (result.window.latest) return backToLatest()
    const service = result.categories.flatMap(category => category.components).find(row => row.id === props.service.id)
    if (service) history.value = { page: result, service }
    else failedEnd.value = end
  } catch {
    if (!current.signal.aborted) failedEnd.value = end
  } finally {
    if (request === current) loading.value = false
  }
}
onBeforeUnmount(() => request?.abort())
</script>
