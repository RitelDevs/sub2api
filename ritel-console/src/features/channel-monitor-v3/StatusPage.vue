<template>
  <div class="status-page" data-testid="monitor-v3-page">
    <LoadingRegion v-if="!status && loading" class="grid gap-[14px] xl:grid-cols-2">
      <div class="skeleton h-52 !rounded-[36px] xl:col-span-2" />
      <div v-for="n in 2" :key="n" class="skeleton h-80 !rounded-[36px]" />
    </LoadingRegion>

    <template v-else-if="status">
      <section v-if="status.featured" class="status-hero" :data-status="status.featured.status" data-testid="monitor-v3-featured">
        <header>
          <BrandShape :shape="heroShape" :size="64" class="status-hero-mark"><Icon :name="heroIcon" size="lg" :stroke-width="2.25" /></BrandShape>
          <div class="min-w-0 flex-1">
            <AppHeading as="h2" variant="section" class="truncate" :title="status.featured.description || status.featured.name">{{ status.featured.name }}</AppHeading>
            <span data-testid="monitor-v3-featured-status">{{ t(`channelMonitorV3.headline.${status.featured.status}`) }}</span>
          </div>
          <p class="status-hero-number">
            <strong class="ritel-number-display" data-testid="monitor-v3-featured-availability">{{ formatMonitorV3Availability(status.featured.availability) }}</strong>
            <span>{{ t(`channelMonitorV3.page.availabilityRange.r${status.availability_range}`) }}</span>
          </p>
        </header>
        <StatusBar
          size="lg"
          live
          :cells="status.featured.cells"
          :interval-minutes="status.interval_minutes"
          :label="t('channelMonitorV3.page.historyOf', { name: status.featured.name })"
          :active="activeIndex(status.featured)"
          @inspect="(event, cell, index) => openDetail(event, status!.featured!, cell, index)"
          @leave="scheduleClose"
        />
        <p class="status-hero-meta" :title="t('channelMonitorV3.page.statsSince', { time: formatMonitorV3Full(status.availability_since), zone: timezoneLabel })">
          <span data-testid="monitor-v3-data-through">{{ freshness }}</span>
          <span v-if="status.featured.requests">{{ t('channelMonitorV3.page.requestCount', { count: status.featured.requests }) }}</span>
        </p>
      </section>

      <section class="grid min-w-0 gap-[14px]" :aria-label="t('channelMonitorV3.page.systemStatus')" data-testid="monitor-v3-system">
        <div class="status-tools">
          <div class="status-window">
            <button type="button" class="btn btn-secondary btn-icon btn-sm" :disabled="loading || !status.window.has_older" :aria-label="t('channelMonitorV3.page.older')" data-testid="monitor-v3-older" @click="emit('navigate', olderEnd)"><Icon name="chevronLeft" size="sm" /></button>
            <span data-testid="monitor-v3-window">{{ windowRange.from }} - {{ windowRange.to }}</span>
            <button type="button" class="btn btn-secondary btn-icon btn-sm" :disabled="loading || status.window.latest" :aria-label="t('channelMonitorV3.page.newer')" data-testid="monitor-v3-newer" @click="emit('navigate', newerEnd)"><Icon name="chevronRight" size="sm" /></button>
            <button v-if="!status.window.latest" type="button" class="btn btn-ghost btn-sm" data-testid="monitor-v3-latest" @click="emit('navigate', null)">{{ t('channelMonitorV3.page.backToLatest') }}</button>
          </div>
          <div class="status-actions">
            <button type="button" class="btn btn-sm" :class="status.open_incidents ? 'btn-accent' : 'btn-secondary'" data-testid="monitor-v3-incidents" @click="emit('open-incidents')">
              {{ t('channelMonitorV3.page.incidents') }}<strong v-if="status.open_incidents">{{ status.open_incidents }}</strong>
            </button>
            <select id="monitor-v3-sort" v-model="sortMode" class="input native-select-pill status-sort" :aria-label="t('channelMonitorV3.page.sortLabel')" data-testid="monitor-v3-sort">
              <option value="default">{{ t('channelMonitorV3.page.sortDefault') }}</option>
              <option value="availability">{{ t('channelMonitorV3.page.sortAvailability') }}</option>
            </select>
            <RefreshButton class="btn-sm" :label="t('channelMonitorV3.page.refresh')" :spinning="loading" :disabled="loading" data-testid="monitor-v3-refresh" @click="emit('refresh')" />
          </div>
        </div>

        <EmptyState v-if="!status.categories.length" icon="monitorPulse" :title="t('channelMonitorV3.page.empty')" data-testid="monitor-v3-empty" />
        <div v-else class="grid grid-cols-1 gap-[14px] xl:grid-cols-2">
          <section
            v-for="{ category, fullWidth } in layout"
            :key="category.id"
            class="card card-body min-w-0"
            :class="fullWidth ? 'xl:col-span-2' : ''"
            data-testid="monitor-v3-category"
          >
            <header class="category-head">
              <AppHeading as="h2" variant="section" class="min-w-0 truncate" :title="category.description || category.name">{{ category.name }}</AppHeading>
              <span class="ml-auto tabular-nums text-ink-muted">{{ t('channelMonitorV3.page.availabilityValue', { value: formatMonitorV3Availability(category.availability) }) }}</span>
              <button
                type="button"
                class="btn btn-ghost btn-icon btn-sm"
                :aria-expanded="!collapsed.has(category.id)"
                :aria-label="`${category.name} ${t('channelMonitorV3.page.componentCount', { count: category.components.length })}`"
                data-testid="monitor-v3-category-toggle"
                @click="toggle(category.id)"
              ><Icon :name="collapsed.has(category.id) ? 'chevronDown' : 'chevronUp'" size="sm" /></button>
            </header>
            <div v-show="!collapsed.has(category.id)" class="category-rows">
              <div v-for="component in category.components" :key="component.id" data-testid="monitor-v3-component">
                <p class="component-head">
                  <StatusDot size="md" :status="component.status" :label="t(`channelMonitorV3.status.${component.status}`)" />
                  <strong :title="component.description || component.name">{{ component.name }}</strong>
                  <span>{{ formatMonitorV3Availability(component.availability) }}</span>
                </p>
                <StatusBar
                  :cells="component.cells"
                  :interval-minutes="status.interval_minutes"
                  :label="t('channelMonitorV3.page.historyOf', { name: component.name })"
                  :active="activeIndex(component)"
                  :live="status.window.latest"
                  @inspect="(event, cell, index) => openDetail(event, component, cell, index)"
                  @leave="scheduleClose"
                />
              </div>
            </div>
          </section>
        </div>
      </section>

      <footer class="status-foot">
        <span v-for="item in legend" :key="item" class="inline-flex items-center gap-2"><i class="h-3 w-3 rounded" :class="item === 'empty' ? MONITOR_V3_EMPTY_CELL : MONITOR_V3_COLORS[item]" aria-hidden="true" />{{ t(`channelMonitorV3.legend.${item}`) }}</span>
        <span class="inline-flex cursor-help" :title="rules" tabindex="0" role="note" :aria-label="rules" data-testid="monitor-v3-rules"><Icon name="questionCircle" size="sm" /></span>
        <p class="w-full max-w-3xl whitespace-pre-line" data-testid="monitor-v3-footer-note">{{ footer }}</p>
      </footer>
    </template>

    <Teleport to="body">
      <div
        v-if="detail && status"
        :id="tooltipId"
        ref="tooltipElement"
        role="tooltip"
        class="status-tip"
        :style="{ left: placement.left + 'px', top: placement.top + 'px', visibility: placement.ready ? 'visible' : 'hidden' }"
        data-testid="monitor-v3-tooltip"
        @mouseenter="cancelClose"
        @mouseleave="scheduleClose"
      >
        <p class="text-ink-muted">{{ formatMonitorV3Slot(detail.cell.start, status.interval_minutes) }}</p>
        <p class="status-tip-row">
          <strong class="inline-flex items-center gap-2"><StatusDot :status="detail.cell.status" />{{ t(`channelMonitorV3.status.${detail.cell.status}`) }}</strong>
          <span v-if="detail.cell.probed" class="badge badge-info" data-testid="monitor-v3-tooltip-probe">{{ t('channelMonitorV3.tooltip.probe') }}</span>
          <span v-else>{{ t('channelMonitorV3.tooltip.successRate', { value: formatMonitorV3Rate(detail.cell.success_rate) }) }}</span>
        </p>
        <p class="status-tip-row text-ink-muted">
          <span>{{ t(detail.cell.probed ? 'channelMonitorV3.tooltip.probeLatency' : 'channelMonitorV3.tooltip.ttft') }}</span>
          <span>{{ detail.cell.probed ? probeSeconds(detail.cell.probe_latency_ms) : formatMonitorV3Bucket(detail.cell.ttft_p50_ms) }}</span>
        </p>
        <div v-if="note(detail)" class="status-tip-note" data-testid="monitor-v3-tooltip-note">
          <strong class="sr-only">{{ t(detail.cell.status === 'down' ? 'channelMonitorV3.tooltip.error' : 'channelMonitorV3.tooltip.note') }}</strong>
          <p>{{ note(detail) }}</p>
          <p v-if="detail.cell.probed && detail.cell.status !== 'operational'" class="text-ink-muted" data-testid="monitor-v3-tooltip-probe-note">{{ t('channelMonitorV3.tooltip.probeNote') }}</p>
        </div>
        <p class="text-ink-muted">
          {{ detail.component.name }}<template v-if="componentModels(detail.component).length"> · {{ componentModels(detail.component).join(', ') }}</template>
          <span v-if="detail.cell.probed && detail.cell.probes" class="block" data-testid="monitor-v3-tooltip-volume">{{ t('channelMonitorV3.tooltip.probeVolume', { probes: detail.cell.probes, requests: detail.cell.requests || 0 }) }}</span>
          <span v-else-if="detail.cell.requests" class="block" data-testid="monitor-v3-tooltip-volume">{{ t('channelMonitorV3.tooltip.volume', { requests: detail.cell.requests, errors: detail.cell.errors || 0, ignored: detail.cell.ignored_errors || 0 }) }}</span>
        </p>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import type { MonitorV3Cell, MonitorV3ComponentStatus, MonitorV3StatusPage } from '@/api/channelMonitorV3'
import StatusBar from './StatusBar.vue'
import StatusDot from './StatusDot.vue'
import {
  MONITOR_V3_COLORS,
  MONITOR_V3_EMPTY_CELL,
  componentModels,
  formatMonitorV3Availability,
  formatMonitorV3Bucket,
  formatMonitorV3Full,
  formatMonitorV3Offset,
  formatMonitorV3Rate,
  formatMonitorV3Seconds,
  formatMonitorV3Slot,
  monitorV3CategoryLayout,
  sortMonitorV3ComponentsByAvailability,
  monitorV3TimezoneOffsetHours,
  monitorV3WindowRange,
} from './monitorV3'

const props = defineProps<{ status: MonitorV3StatusPage | null; loading: boolean }>()
const emit = defineEmits<{
  (e: 'refresh'): void
  (e: 'navigate', end: number | null): void
  (e: 'open-incidents'): void
}>()
const { t, te } = useI18n()

const legend = ['operational', 'degraded', 'down', 'empty'] as const
const heroShape = computed(() => ({ operational: 'cookie9', degraded: 'sunny', down: 'burst', unknown: 'circle' } as const)[props.status?.featured?.status ?? 'unknown'])
const heroIcon = computed(() => ({ operational: 'check', degraded: 'exclamationCircle', down: 'x', unknown: 'clock' } as const)[props.status?.featured?.status ?? 'unknown'])
const sortMode = ref<'default' | 'availability'>('default')
const layout = computed(() => monitorV3CategoryLayout((props.status?.categories || []).map((category) => ({
  ...category,
  components: sortMode.value === 'availability'
    ? sortMonitorV3ComponentsByAvailability(category.components)
    : category.components,
}))))
const windowRange = computed(() => (props.status
  ? monitorV3WindowRange(props.status.window.start, props.status.window.end, props.status.generated_at)
  : { from: '—', to: '—' }))
const timezoneLabel = computed(() => {
  const hours = monitorV3TimezoneOffsetHours()
  return hours === 8 ? t('channelMonitorV3.page.beijingTime') : formatMonitorV3Offset(hours)
})
const freshness = computed(() => (props.status?.data_through
  ? t('channelMonitorV3.page.dataThrough', { time: formatMonitorV3Full(props.status.data_through) })
  : t('channelMonitorV3.page.noData')))
const rules = computed(() => {
  if (!props.status) return ''
  const text = t('channelMonitorV3.page.rules', {
    down: formatMonitorV3Rate(props.status.down_error_rate),
    degraded: formatMonitorV3Rate(props.status.degraded_error_rate),
    ttft: props.status.degraded_ttft_ms / 1000,
    min: props.status.min_requests,
  })
  return props.status.idle_probe ? `${text}${t('channelMonitorV3.page.probeRules')}` : text
})
/** An admin's own footer is shown as written; the default one mentions idle probes when they fill slots. */
const footer = computed(() => {
  if (!props.status) return ''
  if (props.status.footer_note) return props.status.footer_note
  const text = t('channelMonitorV3.page.defaultFooter')
  return props.status.idle_probe ? `${text}${t('channelMonitorV3.page.probeFooter')}` : text
})

const intervalSeconds = computed(() => (props.status?.interval_minutes || 1) * 60)
/** The older window ends one slot before the current one starts. */
const olderEnd = computed(() => (props.status ? Math.floor(new Date(props.status.window.start).getTime() / 1000) - intervalSeconds.value : null))
const newerEnd = computed(() => {
  if (!props.status) return null
  const end = Math.floor(new Date(props.status.window.end).getTime() / 1000)
  return end + (props.status.cells - 1) * intervalSeconds.value
})

const collapsed = reactive(new Set<number>())
function toggle(id: number) {
  if (collapsed.has(id)) collapsed.delete(id)
  else collapsed.add(id)
}


function probeSeconds(ms: number | null | undefined) {
  return ms == null ? '—' : t('channelMonitorV3.tooltip.seconds', { value: formatMonitorV3Seconds(ms) })
}

function errorText(category: string | undefined) {
  const key = `channelMonitorV3.errors.${category}`
  return category && te(key) ? t(key) : t('channelMonitorV3.errors.other')
}

/** What the tooltip explains below the numbers, if anything. */
function note({ component, cell, index }: Detail) {
  if (cell.probed) {
    if (cell.status === 'down') return errorText(cell.top_error)
    return t(cell.status === 'degraded' ? 'channelMonitorV3.tooltip.probeSlow' : 'channelMonitorV3.tooltip.probeNote')
  }
  if (cell.status === 'insufficient') {
    const live = component === props.status?.featured || props.status?.window.latest
    if (live && index === component.cells.length - 1) return t('channelMonitorV3.page.collecting')
    return t('channelMonitorV3.tooltip.insufficient', { min: props.status?.min_requests ?? 1 })
  }
  if (cell.status === 'operational') return ''
  if (cell.top_error) return errorText(cell.top_error)
  return cell.status === 'degraded' ? t('channelMonitorV3.tooltip.slow') : ''
}

type Detail = { component: MonitorV3ComponentStatus; cell: MonitorV3Cell; index: number }
const tooltipId = useId()
const detail = shallowRef<Detail | null>(null)
const anchor = shallowRef<HTMLElement | null>(null)
const tooltipElement = ref<HTMLElement | null>(null)
const placement = ref({ left: 0, top: 0, ready: false })
let closeTimer: ReturnType<typeof setTimeout> | undefined

function activeIndex(component: MonitorV3ComponentStatus) {
  return detail.value?.component === component ? detail.value.index : null
}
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
  // Leave time to move onto the tooltip (which cancels this) to read it.
  closeTimer = setTimeout(closeDetail, 120)
}
function openDetail(event: Event, component: MonitorV3ComponentStatus, cell: MonitorV3Cell, index: number) {
  cancelClose()
  anchor.value = event.currentTarget as HTMLElement
  detail.value = { component, cell, index }
  placement.value = { ...placement.value, ready: false }
  void nextTick(position)
}
function position() {
  if (!anchor.value || !tooltipElement.value) return
  const rect = anchor.value.getBoundingClientRect()
  const box = tooltipElement.value.getBoundingClientRect()
  const left = Math.max(12, Math.min(window.innerWidth - box.width - 12, rect.left + rect.width / 2 - box.width / 2))
  const above = rect.top - box.height - 8
  const top = above >= 12 ? above : Math.min(window.innerHeight - box.height - 12, rect.bottom + 8)
  placement.value = { left, top, ready: true }
}
function onOutsidePointer(event: Event) {
  if (!(event.target instanceof Node)) return
  if (!anchor.value?.contains(event.target) && !tooltipElement.value?.contains(event.target)) closeDetail()
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') closeDetail()
}
function onViewportChange(event: Event) {
  if (event.target instanceof Node && tooltipElement.value?.contains(event.target)) return
  closeDetail()
}
watch(() => props.status, closeDetail)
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
</script>

<style scoped>
.status-page { display: grid; gap: var(--ritel-gap); min-width: 0; }
.status-hero { --hero-mid: var(--ritel-surface-4); display: grid; min-width: 0; gap: 20px; padding: 26px 28px; border-radius: 40px; background: var(--ritel-surface-1); }
.status-hero[data-status='operational'] { --hero-mid: var(--ritel-leaf-mid); background: var(--ritel-leaf-container); color: var(--ritel-on-leaf-container); }
.status-hero[data-status='degraded'] { --hero-mid: var(--ritel-gold-mid); background: var(--ritel-gold-container); color: var(--ritel-on-gold-container); }
.status-hero[data-status='down'] { --hero-mid: var(--ritel-orange-mid); background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
.status-hero header { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 18px; }
.status-hero .status-hero-mark { background: var(--hero-mid); color: inherit; }
.status-hero-number { display: grid; text-align: right; }
.status-hero-number strong { font-size: clamp(2.25rem, 4vw, 3.25rem); line-height: 1.1; }
.status-hero-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 20px; font-size: .9375rem; }
.status-tools, .status-window, .status-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.status-tools { justify-content: space-between; gap: 10px 20px; }
.status-window > span { padding-inline: 6px; font-variant-numeric: tabular-nums; }
.category-head { display: flex; align-items: center; gap: 12px; }
.category-rows { display: grid; gap: 22px; margin-top: 16px; }
.component-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.component-head strong { min-width: 0; flex: 1; overflow-wrap: anywhere; font-weight: 600; }
.component-head > span { color: var(--ritel-muted); font-variant-numeric: tabular-nums; }
.status-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; padding: 6px 28px; color: var(--ritel-muted); font-size: .875rem; }
.status-tip { position: fixed; z-index: 100; display: grid; width: 288px; max-width: calc(100vw - 24px); gap: 6px; padding: 16px 18px; border-radius: 22px; background: var(--ritel-surface-2); box-shadow: var(--ritel-lift); font-size: .875rem; overflow-wrap: anywhere; }
.status-tip-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.status-tip-note { padding: 10px 12px; border-radius: 14px; background: var(--ritel-surface-3); }
@media (max-width: 767px) {
  .status-hero { padding: 22px; border-radius: 32px; }
  .status-hero-number { width: 100%; grid-auto-flow: column; align-items: baseline; justify-content: space-between; text-align: left; }
  .status-tools .btn { min-height: 44px; }
  .status-tools .btn-icon { width: 44px; }
  .status-actions { width: 100%; }
  .status-sort { flex: 1; }
}
</style>
