<template>
  <div class="service-list" data-testid="monitor-status-cards">
    <LoadingRegion v-if="loading && !items.length" class="contents">
      <div v-for="index in 6" :key="index" class="skeleton h-64 !rounded-[36px]" />
    </LoadingRegion>
    <EmptyState v-else-if="!items.length" class="col-span-full" icon="monitorPulse" :title="t('channelMonitorV2.empty.title')" />
    <section v-for="platform in platforms" :key="platform.name" class="contents" :data-platform="platform.name" :aria-label="providerLabel(platform.name)">
      <article v-for="row in platform.items" :key="`${row.platform}-${row.group_id}`" class="card service" data-testid="monitor-group-card">
        <header>
          <BrandShape v-bind="markFor(rowLabel(row))" :size="52"><ProviderIcon :provider="row.platform" :size="24" /></BrandShape>
          <div class="min-w-0 flex-1">
            <AppHeading as="h2" variant="subsection" class="truncate" :title="rowLabel(row)">{{ rowLabel(row) }}</AppHeading>
            <span v-if="showGroupDetails !== false" class="tabular-nums text-ink-muted">{{ providerLabel(row.platform) }}<template v-if="row.group_rate_multiplier != null"> · {{ t('channelMonitorV2.cards.groupRate', { value: row.group_rate_multiplier.toFixed(2) }) }}</template></span>
          </div>
          <span class="badge" :class="healthBadge[row.health.overall]">{{ t(`channelMonitorV2.cards.health.${row.health.overall}`) }}</span>
        </header>

        <dl>
          <div v-for="metric in metrics(row)" :key="metric.name" class="min-w-0">
            <dt :title="metric.title || metric.name">{{ metric.name }}</dt>
            <dd class="ritel-number-display">{{ metric.value }}</dd>
          </div>
        </dl>

        <div>
          <p v-if="timelineMode === 'samples' && !timelineBars(row).length" class="text-ink-muted" data-testid="card-timeline-empty">{{ t('channelMonitorV2.cards.noSamples') }}</p>
          <div v-else class="service-bars" :aria-label="t('channelMonitorV2.cards.trafficHistory')">
            <button v-for="(bar, index) in timelineBars(row)" :key="`${bar.start}-${index}`" type="button"
              :class="healthBar[bar.state]" :aria-label="trafficLabel(row, bar)" :aria-describedby="isTrafficDetail(row, bar) ? tooltipId : undefined"
              data-testid="traffic-history-bar" @mouseenter="openDetail($event, { kind: 'traffic', row, bar })"
              @focus="openDetail($event, { kind: 'traffic', row, bar })" @click="openDetail($event, { kind: 'traffic', row, bar })"
              @mouseleave="scheduleClose" @blur="scheduleClose" />
          </div>
          <p class="service-caption"><span>{{ timelineCaption(row) }}</span><span>{{ t('channelMonitorV2.cards.refreshIn', { seconds: countdown }) }}</span></p>
        </div>

        <section class="service-candy" data-testid="candy-history">
          <template v-if="candyHistories(row).length">
            <p class="service-caption !mt-0"><AppHeading as="h3" variant="minor">{{ t('channelMonitorV2.candy.title') }}</AppHeading><span>{{ latestCandyTime(row) }}</span></p>
            <div v-for="(history, historyIndex) in candyHistories(row)" :key="`${history.model}-${history.reasoning_effort}-${historyIndex}`" data-testid="candy-model-history">
              <p class="service-caption !mt-0 mb-2" :title="`${t('channelMonitorV2.candy.cadence', { minutes: history.interval_minutes })} · ${t('channelMonitorV2.candy.window', { count: candyHistoryLimit(history) })}`">
                <span class="min-w-0 break-words">{{ history.model }} · {{ history.reasoning_effort }}</span>
                <span class="inline-flex shrink-0 items-center gap-2"><i class="h-2.5 w-2.5 rounded-full" :class="candyColor[candyDisplayState(history, now)]" />{{ t(`channelMonitorV2.candy.states.${candyDisplayState(history, now)}`) }}</span>
              </p>
              <div class="service-bars is-thin" role="group" :aria-label="t('channelMonitorV2.candy.historyCount', { count: Math.min(history.results.length, candyHistoryLimit(history)), limit: candyHistoryLimit(history) })" data-testid="candy-history-slots">
                <template v-for="(result, index) in candyHistorySlots(history)" :key="index">
                  <button v-if="result" type="button"
                    :class="candyColor[result.verdict]" :aria-label="candyTooltip(result, history.model, history.reasoning_effort)" :aria-describedby="isCandyDetail(row, result, history.model, history.reasoning_effort) ? tooltipId : undefined"
                    data-testid="candy-history-bar" @mouseenter="openDetail($event, { kind: 'candy', row, result, model: history.model, effort: history.reasoning_effort })"
                    @focus="openDetail($event, { kind: 'candy', row, result, model: history.model, effort: history.reasoning_effort })" @click="openDetail($event, { kind: 'candy', row, result, model: history.model, effort: history.reasoning_effort })"
                    @mouseleave="scheduleClose" @blur="scheduleClose" />
                  <span v-else class="bg-surface-3" aria-hidden="true" :title="t('channelMonitorV2.candy.notChecked')" data-testid="candy-history-placeholder" />
                </template>
              </div>
              <p v-if="!history.results.length" class="mt-2 text-sm text-ink-muted">{{ t('channelMonitorV2.candy.waiting') }}</p>
            </div>
          </template>
          <p v-else class="service-caption !mt-0" :title="t('channelMonitorV2.candy.disabledHint')" data-testid="candy-not-configured"><span>{{ t('channelMonitorV2.candy.title') }}</span><span>{{ t('channelMonitorV2.candy.disabled') }}</span></p>
        </section>
      </article>
    </section>
    <Teleport to="body">
      <div v-if="detail" :id="tooltipId" ref="tooltipElement" role="tooltip" tabindex="0" class="service-tip"
        :style="{ left: placement.left + 'px', top: placement.top + 'px', visibility: placement.ready ? 'visible' : 'hidden' }"
        @mouseenter="cancelClose" @mouseleave="scheduleClose" @focus="cancelClose" @blur="scheduleClose">
        <div class="max-h-[min(18rem,calc(100vh-48px))] max-w-lg overflow-y-auto overscroll-contain break-words" data-testid="monitor-card-tooltip-content">
          <p class="font-semibold">{{ rowLabel(detail.row) }}</p>
          <template v-if="detail.kind === 'traffic'">
            <p class="text-ink-muted">{{ dateTime(detail.bar.start) }} - {{ dateTime(detail.bar.end) }} · {{ t('channelMonitorV2.cards.health.' + detail.bar.state) }}</p>
            <p v-if="!detail.bar.buckets.length" class="mt-1">{{ t('channelMonitorV2.matrix.noTraffic') }}</p>
            <p v-for="bucket in detail.bar.buckets" v-else :key="bucket.bucket_start" class="mt-1" data-testid="monitor-card-tooltip-sample">{{ trafficSample(bucket) }}</p>
          </template>
          <p v-else class="mt-1 whitespace-pre-wrap">{{ candyTooltip(detail.result, detail.model, detail.effort) }}</p>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { formatTimestamp as formatDisplayTimestamp } from "@/utils/consoleDisplay"

import LoadingRegion from '@/components/common/LoadingRegion.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import { markFor } from '@/brand/shapes'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MonitorCandyResult, MonitorCoverage, MonitorMatrixBucket, MonitorMatrixRow } from '@/api/channelMonitorV2'
import ProviderIcon from '@/components/user/monitor/ProviderIcon.vue'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'
import { formatMonitorMs, formatMonitorPercent } from './monitorFormat'
import { candyDisplayState, candyHistoryLimit, candyHistorySlots, hasMonitorSamples, MONITOR_CARD_SLOT_COUNT, monitorCandyHistories, monitorCardTimeline, monitorCardTimelineMode, type MonitorCardTimelineMode } from './monitorCards'

const props = withDefaults(defineProps<{ items: MonitorMatrixRow[]; coverage?: MonitorCoverage; countdown: number; loading: boolean; now: number; platformOrder?: string[]; timelineMode?: MonitorCardTimelineMode; showGroupDetails?: boolean }>(), { showGroupDetails: true })
function rowLabel(row: MonitorMatrixRow): string {
  return props.showGroupDetails !== false
    ? row.group_name || `#${row.group_id}`
    : `${providerLabel(row.platform)} · ${t('consoleFields.channel', { id: row.group_id })}`
}
const { t } = useI18n()
type TrafficBar = ReturnType<typeof monitorCardTimeline>[number]
type CardDetail = { kind: 'traffic'; row: MonitorMatrixRow; bar: TrafficBar } | { kind: 'candy'; row: MonitorMatrixRow; result: MonitorCandyResult; model: string; effort: string }
const timelineMode = computed(() => monitorCardTimelineMode(props.timelineMode))
const tooltipId = useId()
const detail = shallowRef<CardDetail | null>(null)
const anchor = shallowRef<HTMLElement | null>(null)
const tooltipElement = ref<HTMLElement | null>(null)
const placement = ref({ left: 0, top: 0, ready: false })
let closeTimer: ReturnType<typeof setTimeout> | undefined

function cancelClose() {
  if (closeTimer) clearTimeout(closeTimer)
  closeTimer = undefined
}
function closeDetail() {
  cancelClose()
  detail.value = null
  anchor.value = null
}
function scheduleClose() {
  cancelClose()
  // Allow the pointer to cross the gap and scroll multi-bucket details.
  closeTimer = setTimeout(() => {
    if (document.activeElement !== anchor.value && !tooltipElement.value?.contains(document.activeElement)) closeDetail()
  }, 120)
}
function openDetail(event: Event, value: CardDetail) {
  cancelClose()
  anchor.value = event.currentTarget as HTMLElement
  detail.value = value
  placement.value.ready = false
  void nextTick(positionDetail)
}
function positionDetail() {
  if (!anchor.value || !tooltipElement.value || !detail.value) return
  const rect = anchor.value.getBoundingClientRect()
  const box = tooltipElement.value.getBoundingClientRect()
  const center = rect.left + rect.width / 2
  const left = Math.max(12, Math.min(window.innerWidth - box.width - 12, center - box.width / 2))
  const below = rect.top < box.height + 22
  const top = Math.max(12, Math.min(window.innerHeight - box.height - 12, below ? rect.bottom + 10 : rect.top - box.height - 10))
  placement.value = { left, top, ready: true }
}
function onOutsidePointer(event: Event) {
  if (!(event.target instanceof Node)) return
  if (!anchor.value?.contains(event.target) && !tooltipElement.value?.contains(event.target)) closeDetail()
}
function onViewportChange(event: Event) {
  if (event.target instanceof Node && tooltipElement.value?.contains(event.target)) return
  closeDetail()
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') closeDetail()
}
function isTrafficDetail(row: MonitorMatrixRow, bar: TrafficBar) {
  return detail.value?.kind === 'traffic' && detail.value.row === row && detail.value.bar.start === bar.start
}
function isCandyDetail(row: MonitorMatrixRow, result: MonitorCandyResult, model: string, effort: string) {
  return detail.value?.kind === 'candy' && detail.value.row === row && detail.value.model === model && detail.value.effort === effort && detail.value.result.checked_at === result.checked_at
}
function timelineBars(row: MonitorMatrixRow) {
  return monitorCardTimeline(row, props.coverage, timelineMode.value)
}
function timelineCaption(row: MonitorMatrixRow) {
  if (timelineMode.value === 'samples') return t('channelMonitorV2.cards.sampledWindows', { count: timelineBars(row).length, limit: MONITOR_CARD_SLOT_COUNT })
  return t('channelMonitorV2.cards.windows', { count: MONITOR_CARD_SLOT_COUNT })
}
function candyHistories(row: MonitorMatrixRow) {
  return monitorCandyHistories(row)
}
function latestCandyTime(row: MonitorMatrixRow) {
  // Each history is ordered oldest-first. Compare instants, not ISO text:
  // fractional seconds do not sort lexicographically.
  let latest = Number.NEGATIVE_INFINITY
  for (const history of candyHistories(row)) {
    const parsed = Date.parse(history.results.at(-1)?.checked_at || '')
    if (Number.isFinite(parsed) && parsed > latest) latest = parsed
  }
  return Number.isFinite(latest) ? time(latest) : '—'
}
watch([() => props.items, () => props.coverage, () => props.timelineMode], closeDetail)
onMounted(() => {
  document.addEventListener('pointerdown', onOutsidePointer, true)
  document.addEventListener('keydown', onKeydown)
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('scroll', onViewportChange, true)
})
onBeforeUnmount(() => {
  cancelClose()
  document.removeEventListener('pointerdown', onOutsidePointer, true)
  document.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
})
const { providerLabel } = useChannelMonitorFormat()
const platforms = computed(() => {
  const groups = new Map<string, MonitorMatrixRow[]>()
  for (const row of props.items) {
    if (!row.group_id) continue
    if (!groups.has(row.platform)) groups.set(row.platform, [])
    groups.get(row.platform)!.push(row)
  }
  const order = props.platformOrder?.length ? props.platformOrder : ['openai', 'anthropic', 'grok', 'gemini', 'antigravity', 'kiro']
  const rank = (name: string) => {
    const index = order.indexOf(name)
    return index < 0 ? order.length : index
  }
  return [...groups].map(([name, items]) => ({ name, items })).sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
})
const healthBadge = { healthy: 'badge-success', warning: 'badge-warning', critical: 'badge-danger', unknown: 'badge-gray' }
const healthBar = { healthy: 'h-full bg-[var(--ritel-leaf)]', warning: 'h-2/3 bg-amber-400', critical: 'h-2/5 bg-red-500', unknown: 'h-1.5 bg-surface-4' }
const candyColor = { correct: 'bg-[var(--ritel-leaf)]', incorrect: 'bg-amber-400', error: 'bg-red-500', unknown: 'bg-surface-4', stale: 'bg-surface-4' }
const time = (value: number | string) => formatDisplayTimestamp(value)
function metrics(row: MonitorMatrixRow) {
  const sampled = hasMonitorSamples(row.metrics)
  return [
    { name: t('channelMonitorV2.cards.cache'), value: sampled ? formatMonitorPercent(row.metrics.cache_rate) : '—' },
    { name: t('channelMonitorV2.cards.availability'), value: sampled ? formatMonitorPercent(1 - row.metrics.error_rate) : '—' },
    { name: t('channelMonitorV2.cards.ttft'), title: t('channelMonitorV2.metrics.ttftP50'), value: formatMonitorMs(row.metrics.ttft.p50_ms) }
  ]
}
function dateTime(value: number | string) {
  return formatDisplayTimestamp(value)
}
function trafficLabel(row: MonitorMatrixRow, bar: TrafficBar) {
  return rowLabel(row) + ' · ' + dateTime(bar.start) + ' - ' + dateTime(bar.end) + ' · ' + t('channelMonitorV2.cards.health.' + bar.state)
}
function trafficSample(bucket: MonitorMatrixBucket) {
  return t('channelMonitorV2.cards.sampleDetails', {
    time: dateTime(bucket.bucket_start), availability: formatMonitorPercent(1 - bucket.metrics.error_rate),
    cache: formatMonitorPercent(bucket.metrics.cache_rate), ttft: formatMonitorMs(bucket.metrics.ttft.p50_ms),
  })
}
function candyTooltip(result: MonitorCandyResult, model?: string, effort?: string) {
  const label = [model, effort].filter(Boolean).join(' · ')
  return (label ? label + ' · ' : '') + dateTime(result.checked_at) + ' · ' + t('channelMonitorV2.candy.states.' + result.verdict)
    + ' · ' + t('channelMonitorV2.metrics.durationValue', { value: formatMonitorMs(result.latency_ms) })
    + (result.answer_preview ? '\n' + result.answer_preview : '')
}
</script>

<style scoped>
.service-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); gap: var(--ritel-gap); }
.service { display: grid; align-content: start; gap: 20px; padding: 24px 26px; }
.service header { display: flex; align-items: center; gap: 14px; }
.service dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.service dt, .service-caption { color: var(--ritel-muted); font-size: .875rem; }
.service dd { font-size: 1.5rem; }
.service-bars { display: flex; height: 32px; align-items: end; gap: 4px; }
.service-bars > * { flex: 1; min-width: 0; border-radius: 999px; transition: transform var(--ritel-move-fast); }
.service-bars > button { cursor: help; }
.service-bars > button:hover { transform: scaleY(1.12); }
.service-bars.is-thin { height: 20px; align-items: stretch; gap: 1px; }
.service-caption { display: flex; justify-content: space-between; gap: 12px; margin-top: 8px; font-variant-numeric: tabular-nums; }
.service-candy { display: grid; gap: 12px; padding: 14px 18px; border-radius: 20px; background: var(--ritel-surface-2); }
.service-tip { position: fixed; z-index: 100; width: max-content; max-width: calc(100vw - 24px); padding: 14px 18px; border-radius: 22px; background: var(--ritel-surface-2); box-shadow: var(--ritel-lift); font-size: .875rem; }
@media (max-width: 767px) { .service { padding: 20px; } }
</style>
