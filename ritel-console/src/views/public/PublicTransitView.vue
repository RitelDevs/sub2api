<template>
  <PublicHeader v-if="!adminPreview" />
  <component :is="adminPreview ? 'div' : 'main'" class="open-page" :class="{ 'mx-auto w-full max-w-7xl px-3.5 pb-12 sm:px-6': !adminPreview }">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex min-w-0 flex-wrap items-center gap-3">
        <AppHeading v-if="!adminPreview" variant="page">{{ t('publicTransit.title') }}</AppHeading>
        <span v-if="snapshot?.station.name" class="break-all text-ink-muted">{{ snapshot.station.name }}</span>
        <span v-if="snapshot" class="badge badge-gray">{{ t(`publicTransit.monitoringMode${(snapshot.monitoring_mode || 'v1').toUpperCase()}`) }}</span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <RouterLink v-if="adminPreview" class="btn btn-ghost" to="/admin/settings?tab=features#settings-section-features-public-transit">
          <Icon name="arrowLeft" size="sm" />{{ t('publicTransit.backToSettings') }}
        </RouterLink>
        <button class="btn btn-secondary" type="button" @click="copyToClipboard(snapshotUrl)"><Icon name="copy" size="sm" />{{ t('publicTransit.copyEndpoint') }}</button>
        <a class="btn btn-primary" :href="snapshotUrl" target="_blank" rel="noopener noreferrer">JSON <Icon name="externalLink" size="sm" /></a>
      </div>
    </header>
    <div v-if="loading" role="status" :aria-label="t('common.loading')" class="grid gap-4 md:grid-cols-3">
      <Skeleton v-for="i in 6" :key="i" class="h-28" />
    </div>
    <EmptyState v-else-if="error" icon="exclamationCircle" tone="orange" :title="t('publicTransit.loadFailed')">
      <template #action><button type="button" class="btn btn-secondary" @click="load()">{{ t('common.retry') }}</button></template>
    </EmptyState>
    <template v-else-if="snapshot">
      <dl class="card card-tone-primary grid grid-cols-2 items-center gap-5 p-6 md:grid-cols-4 sm:p-8">
        <div v-for="(value, key) in { rechargeRatio: snapshot.billing.recharge_ratio, groups: snapshot.groups.length, models: modelCount }" :key="key">
          <dt class="text-sm">{{ t(`publicTransit.${key}`) }}</dt>
          <dd class="ritel-number-display break-words text-3xl">{{ value }}</dd>
        </div>
        <div><dt class="text-sm">{{ t('publicTransit.generatedAt') }}</dt><dd class="font-semibold tabular-nums">{{ formatDate(snapshot.generated_at) }}</dd></div>
      </dl>
      <section class="open-section space-y-4">
        <header class="flex flex-wrap items-center justify-between gap-3">
          <AppHeading>{{ t('publicTransit.modelPricing') }}</AppHeading>
          <div class="flex min-w-0 flex-auto flex-wrap gap-2 sm:max-w-lg">
            <SearchInput v-model="search" class="min-w-0 flex-1 basis-52" :label="t('publicTransit.searchPlaceholder')" :placeholder="t('publicTransit.searchPlaceholder')" />
            <select v-model="platformFilter" class="input min-w-0 flex-1 basis-36" :aria-label="t('publicTransit.platform')">
              <option value="">{{ t('publicTransit.allPlatforms') }}</option>
              <option v-for="platform in platforms" :key="platform" :value="platform">{{ platformLabel(platform) }}</option>
            </select>
          </div>
        </header>
        <div v-if="filteredGroups.length" class="segmented">
          <div v-for="row in filteredGroups" :key="row.key" class="is-interactive">
            <button type="button" class="transit-group" :aria-expanded="expandedGroups.has(row.key)" @click="toggleGroup(row.key)">
              <span class="flex min-w-0 items-center gap-3">
                <BrandShape v-bind="markFor(row.group.platform)" :size="44"><PlatformIcon :platform="row.group.platform" size="md" /></BrandShape>
                <span class="min-w-0"><strong class="block [overflow-wrap:anywhere]">{{ row.group.name }}</strong><span class="text-sm text-ink-muted">{{ platformLabel(row.group.platform) }}</span></span>
              </span>
              <span class="flex flex-wrap items-center gap-2 text-sm"><span class="badge badge-gray"><span class="sr-only">{{ t('publicTransit.multiplier') }}</span>{{ formatMultiplier(row.group.rate_multiplier) }}</span>{{ t('publicTransit.models') }} {{ row.models.length }}</span>
              <span v-if="row.monitorSummary" class="min-w-0"><span class="badge" :class="monitorFormat.statusBadgeClass(row.monitorSummary.status)">{{ monitorFormat.statusLabel(row.monitorSummary.status) }}</span><span class="block break-all text-sm text-ink-muted">{{ row.monitorSummary.model }}</span></span>
              <span class="transit-cache text-sm">
                {{ t('publicTransit.totalCacheHitRate') }} <strong class="tabular-nums">{{ row.cache.rate }}</strong>
                <span v-if="row.group.cache_usage?.total" class="block text-ink-muted">{{ t('publicTransit.cacheHit') }} {{ row.cache.read }} · {{ t('publicTransit.cacheCreate') }} {{ row.cache.create }}</span>
              </span>
              <Icon class="transit-chevron" :name="expandedGroups.has(row.key) ? 'chevronDown' : 'chevronRight'" size="sm" />
            </button>
            <div v-if="expandedGroups.has(row.key)" class="grid gap-1 px-3 pb-3">
              <article v-for="model in row.models" :key="model.standard_model" class="rounded-[18px] bg-surface p-4">
                <header class="flex flex-wrap items-center gap-2">
                  <strong class="min-w-0 break-all font-mono">{{ model.standard_model }}</strong>
                  <span class="badge badge-gray">{{ formatBillingMode(model.billing_mode) }}</span>
                  <span class="text-sm text-ink-muted">{{ t('publicTransit.priceSource') }} · {{ formatPriceSource(model.price_source) }}</span>
                </header>
                <dl class="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <template v-if="model.billing_mode !== 'per_request'">
                    <div v-for="(value, key) in tokenPrices(model)" :key="key"><dt class="text-ink-muted">{{ t(`publicTransit.${key}`) }}</dt><dd class="font-semibold tabular-nums">{{ formatTokenPrice(value) }}</dd></div>
                  </template>
                  <div v-for="part in requestPriceParts(model)" :key="part.label"><dt class="text-ink-muted">{{ part.label }}</dt><dd class="font-semibold tabular-nums">{{ part.value }}</dd></div>
                  <div v-if="model.billing_mode === 'per_request' && !requestPriceParts(model).length">{{ t('publicTransit.perRequestPrice') }} —</div>
                </dl>
              </article>
              <p v-if="!row.models.length" class="p-4 text-ink-muted">{{ t('publicTransit.emptyGroupModels') }}</p>
            </div>
          </div>
        </div>
        <EmptyState v-else icon="search" :title="t('publicTransit.emptyModels')">
          <template v-if="search || platformFilter" #action><button type="button" class="btn btn-secondary" @click="search = ''; platformFilter = ''">{{ t('publicTransit.resetFilters') }}</button></template>
        </EmptyState>
      </section>
      <section v-if="monitoringMode === 'v1'" class="open-section space-y-4">
        <header class="flex flex-wrap items-center justify-between gap-3">
          <AppHeading>{{ t('publicTransit.monitoring') }}</AppHeading>
          <SegmentedControl v-model="monitorWindow" :label="t('monitorCommon.availabilityPrefix')" :options="monitorWindows.map(value => ({ value, label: t(`channelStatus.windowTab.${value}`) }))" />
        </header>
        <MonitorCardGrid :items="publicMonitorViews" :window="monitorWindow" :loading="false" :detail-cache="publicMonitorDetailCache" @card-click="openMonitorDetail" />
      </section>
      <PublicPassiveMonitorPanel v-else :monitoring="passiveMonitoring" :groups="snapshot.groups" :range="passiveRange" :loading="passiveLoading" :error="passiveError" @update:range="setPassiveRange" @retry="load(true)" />
      <p class="text-sm text-ink-muted">{{ t('publicTransit.publicNote') }}</p>
    </template>
  </component>
  <BaseDialog :show="showMonitorDetail" :title="selectedMonitorDetail?.name || t('channelStatus.detailTitle')" width="wide" @close="showMonitorDetail = false">
    <MonitorModelDetails v-if="selectedMonitorDetail" :models="selectedMonitorDetail.models" />
    <template #footer><button type="button" class="btn btn-secondary" @click="showMonitorDetail = false">{{ t('channelStatus.closeDetail') }}</button></template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { markFor } from '@/brand/shapes'
import { PROVIDERS } from '@/constants/channelMonitor'
import PublicHeader from '@/components/layout/PublicHeader.vue'
import MonitorModelDetails from '@/components/user/monitor/MonitorModelDetails.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Icon from '@/components/icons/Icon.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import MonitorCardGrid from '@/components/user/monitor/MonitorCardGrid.vue'
import PublicPassiveMonitorPanel from '@/features/channel-monitor-v2/PublicPassiveMonitorPanel.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useChannelMonitorFormat } from '@/composables/useChannelMonitorFormat'
import type { MonitorStatus, Provider, UserMonitorDetail, UserMonitorView } from '@/api/channelMonitor'
import {
  getPublicTransitSnapshotAuto,
  type PublicTransitCacheUsageWindow,
  type PublicTransitGroup,
  type PublicTransitModel,
  type PublicTransitMonitor,
  type PublicTransitSnapshot,
  type PublicTransitSnapshotV2,
} from '@/api/publicTransit'

const props = defineProps<{ adminPreview?: boolean }>()
const adminPreview = computed(() => props.adminPreview === true)

const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const monitorFormat = useChannelMonitorFormat()

const snapshot = ref<PublicTransitSnapshot | null>(null)
const passiveSnapshot = ref<PublicTransitSnapshotV2 | null>(null)
const loading = ref(true)
const error = ref(false)
const passiveError = ref('')
const passiveLoading = ref(false)
const search = ref('')
const platformFilter = ref('')
const expandedGroups = ref<Set<string>>(new Set())
const monitorWindow = ref<'7d' | '15d' | '30d'>('7d')
const monitorWindows = ['7d', '15d', '30d'] as const
type PassiveRange = '90m' | '24h' | '7d' | '30d'
const passiveRange = ref<PassiveRange>('24h')
const showMonitorDetail = ref(false)
const selectedMonitorId = ref<number | null>(null)

const snapshotUrl = computed(() => snapshot.value?.endpoints.snapshot_url || `${window.location.origin}/api/public/transit/snapshot`)
const passiveMonitoring = computed(() => passiveSnapshot.value?.passive_monitoring || null)
const monitoringMode = computed<'v1' | 'v2'>(() => {
  const mode = snapshot.value?.monitoring_mode || passiveSnapshot.value?.monitoring_mode
  return mode === 'v2' || mode === 'v3' ? 'v2' : 'v1'
})

const modelCount = computed(() => {
  return (snapshot.value?.groups || []).reduce((total, group) => total + (group.models?.length || 0), 0)
})
const platforms = computed(() => Array.from(new Set((snapshot.value?.groups || []).map((group) => group.platform))).sort())
const monitorByGroup = computed(() => {
  const out = new Map<string, PublicTransitMonitor>()
  for (const item of snapshot.value?.monitoring || []) {
    if (!item.group_name) continue
    out.set(groupKey({ name: item.group_name, platform: item.provider } as PublicTransitGroup), item)
    out.set(item.group_name.toLowerCase(), item)
  }
  return out
})
const filteredGroups = computed(() => {
  const q = search.value.trim().toLowerCase()
  return (snapshot.value?.groups || []).flatMap((group) => {
    const models = group.models || []
    const matchedModels = !q
      ? models
      : models.filter((model) => model.standard_model.toLowerCase().includes(q))
    const matchesSearch =
      !q ||
      group.name.toLowerCase().includes(q) ||
      group.platform.toLowerCase().includes(q) ||
      matchedModels.length > 0
    if ((!platformFilter.value || group.platform === platformFilter.value) && matchesSearch) {
      const key = groupKey(group)
      return [{
        key,
        group,
        models: q && !group.name.toLowerCase().includes(q) && !group.platform.toLowerCase().includes(q)
          ? matchedModels
          : models,
        cache: cacheUsageRow(group.cache_usage?.total),
        monitorSummary: monitorSummaryForGroup(group),
      }]
    }
    return []
  })
})

const publicMonitorViews = computed<UserMonitorView[]>(() => {
  return (snapshot.value?.monitoring || []).map((item, index) => publicMonitorToUserView(item, index + 1))
})

const publicMonitorDetailCache = computed<Record<number, UserMonitorDetail>>(() => {
  const out: Record<number, UserMonitorDetail> = {}
  for (const [index, item] of (snapshot.value?.monitoring || []).entries()) {
    const id = index + 1
    out[id] = publicMonitorToUserDetail(item, id)
  }
  return out
})

const selectedMonitorDetail = computed(() => {
  if (selectedMonitorId.value == null) return null
  return publicMonitorDetailCache.value[selectedMonitorId.value] || null
})

function setPassiveRange(range: PassiveRange) {
  if (passiveRange.value === range) return
  passiveRange.value = range
  void load(true)
}

let controller: AbortController | undefined
async function load(passive = false) {
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = !passive
  passiveLoading.value = passive
  error.value = false
  passiveError.value = ''
  try {
    const result = await getPublicTransitSnapshotAuto({
      signal: current.signal,
      range: passiveRange.value,
      cacheBust: adminPreview.value ? Date.now() : undefined,
    })
    if (current.signal.aborted) return
    snapshot.value = result
    passiveSnapshot.value = 'passive_monitoring' in result ? result : null
  } catch {
    if (current.signal.aborted) return
    if (passive) passiveError.value = t('channelMonitorV2.loadFailed')
    else error.value = true
  } finally {
    if (controller === current) {
      loading.value = false
      passiveLoading.value = false
    }
  }
}

function formatPrice(value?: number) {
  if (value == null) return '-'
  if (!Number.isFinite(value)) return '-'
  const abs = Math.abs(value)
  const fractionDigits = abs > 0 && abs < 0.000001 ? 10 : 8
  const normalized = value.toFixed(fractionDigits).replace(/\.?0+$/, '')
  return `$${normalized}`
}

function formatTokenPrice(value?: number) {
  if (value == null || !Number.isFinite(value)) return '-'
  return formatCompactUsd(value * 1_000_000)
}

function tokenPrices(model: PublicTransitModel) {
  return {
    inputPrice: model.price?.input_usd_per_token,
    outputPrice: model.price?.output_usd_per_token,
    cacheInputPrice: model.price?.cache_read_usd_per_token,
    cacheCreatePrice: model.price?.cache_write_usd_per_token,
  }
}

function formatCompactUsd(value: number) {
  const abs = Math.abs(value)
  const fractionDigits = abs >= 100 ? 2 : abs >= 1 ? 4 : 6
  const normalized = value.toFixed(fractionDigits).replace(/\.?0+$/, '')
  return `$${normalized}`
}

function requestPriceParts(model: PublicTransitModel) {
  const parts: Array<{ label: string; value: string }> = []
  if (model.price?.per_request_usd != null) {
    parts.push({ label: t('publicTransit.billingPerRequest'), value: formatCompactUsd(model.price.per_request_usd) })
  }
  const imagePrices = model.price?.image_size_prices || {}
  for (const size of ['1k', '2k', '4k']) {
    const value = imagePrices[size]
    if (value != null) {
      parts.push({ label: size.toUpperCase(), value: formatPrice(value) })
    }
  }
  return parts
}

function formatBillingMode(value?: string) {
  if (value === 'per_request') return t('publicTransit.billingPerRequest')
  if (value === 'token') return t('publicTransit.billingToken')
  return value || '-'
}

function formatPriceSource(value?: string) {
  if (value === 'custom') return t('publicTransit.priceSourceCustom')
  if (value === 'standard') return t('publicTransit.priceSourceStandard')
  if (value === 'unknown') return t('publicTransit.priceSourceUnknown')
  return value || '-'
}

function platformLabel(platform: string) {
  switch (platform) {
    case 'anthropic':
      return 'Anthropic'
    case 'openai':
      return 'OpenAI'
    case 'gemini':
      return 'Gemini'
    case 'antigravity':
      return 'Antigravity'
    case 'grok':
      return 'Grok'
    default:
      return platform
  }
}

function formatPercent(value: number) {
  return `${value.toFixed(1)}%`
}

function formatMultiplier(value: number) {
  if (!Number.isFinite(value)) return '-'
  const normalized = Number.isInteger(value) ? value.toFixed(0) : value.toFixed(3).replace(/\.?0+$/, '')
  return `${normalized}x`
}

function formatTokenCompact(value?: number) {
  const safe = value != null && Number.isFinite(value) ? value : 0
  if (safe >= 1_000_000_000) return `${(safe / 1_000_000_000).toFixed(1)}B`
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(1)}M`
  if (safe >= 1_000) return `${(safe / 1_000).toFixed(1)}K`
  return String(safe)
}

function cacheUsageRow(usage?: PublicTransitCacheUsageWindow) {
  return {
    rate: usage?.cache_hit_rate == null ? '—' : formatPercent(usage.cache_hit_rate),
    read: formatTokenCompact(usage?.cache_read_tokens),
    create: formatTokenCompact(usage?.cache_creation_tokens),
  }
}

function formatDate(value: string) {
  if (!value) return '-'
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function normalizeStatus(status: string): MonitorStatus {
  if (status === 'operational' || status === 'degraded' || status === 'failed' || status === 'error') {
    return status
  }
  return 'error'
}

function normalizeProvider(provider: string): Provider {
  return PROVIDERS.find(value => value === provider) ?? 'openai'
}

function groupKey(group: Pick<PublicTransitGroup, 'name' | 'platform'>) {
  return `${group.platform}:${group.name}`
}

function toggleGroup(key: string) {
  const next = new Set(expandedGroups.value)
  if (next.has(key)) {
    next.delete(key)
  } else {
    next.add(key)
  }
  expandedGroups.value = next
}

function monitorSummaryForGroup(group: PublicTransitGroup) {
  const item = monitorByGroup.value.get(groupKey(group)) || monitorByGroup.value.get(group.name.toLowerCase())
  if (!item) return null
  return {
    status: normalizeStatus(item.primary_status),
    model: item.primary_model,
  }
}

function publicMonitorToUserView(item: PublicTransitMonitor, id: number): UserMonitorView {
  return {
    id,
    name: item.name,
    provider: normalizeProvider(item.provider),
    group_name: item.group_name || '',
    primary_model: item.primary_model,
    primary_status: normalizeStatus(item.primary_status),
    primary_latency_ms: item.latest_latency_ms ?? null,
    primary_ping_latency_ms: item.latest_ping_latency_ms ?? null,
    availability_7d: item.availability_7d,
    extra_models: (item.extra_models || []).map((m) => ({
      model: m.model,
      status: normalizeStatus(m.status),
      latency_ms: m.latency_ms ?? null,
    })),
    timeline: (item.timeline || []).map((point) => ({
      status: normalizeStatus(point.status),
      latency_ms: point.latency_ms ?? null,
      ping_latency_ms: point.ping_latency_ms ?? null,
      checked_at: point.checked_at,
    })),
  }
}

function publicMonitorToUserDetail(item: PublicTransitMonitor, id: number): UserMonitorDetail {
  const models = item.models?.length
    ? item.models
    : [{
        model: item.primary_model,
        latest_status: item.primary_status,
        latest_latency_ms: item.latest_latency_ms,
        availability_7d: item.availability_7d,
        availability_15d: item.availability_15d,
        availability_30d: item.availability_30d,
        avg_latency_7d_ms: item.avg_latency_7d_ms,
      }]
  return {
    id,
    name: item.name,
    provider: normalizeProvider(item.provider),
    group_name: item.group_name || '',
    models: models.map((m) => ({
      model: m.model,
      latest_status: normalizeStatus(m.latest_status),
      latest_latency_ms: m.latest_latency_ms ?? null,
      availability_7d: m.availability_7d,
      availability_15d: m.availability_15d,
      availability_30d: m.availability_30d,
      avg_latency_7d_ms: m.avg_latency_7d_ms ?? null,
    })),
  }
}

function openMonitorDetail(item: UserMonitorView) {
  selectedMonitorId.value = item.id
  showMonitorDetail.value = true
}

onMounted(() => load())
onBeforeUnmount(() => controller?.abort())
</script>

<style scoped>
.transit-group { display: grid; width: 100%; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 18px; text-align: left; border-radius: inherit; }
.transit-group > :not(.transit-chevron) { grid-column: 1; }
.transit-chevron { grid-area: 1 / 2; }
@media (min-width: 900px) {
  .transit-group { grid-template-columns: minmax(0, 1.5fr) 1fr 1fr minmax(0, 1.5fr) auto; gap: 16px; padding: 18px 24px; }
  .transit-group > :not(.transit-chevron) { grid-column: auto; }
  .transit-group > .transit-cache:not(.transit-chevron) { grid-column: 4; }
  .transit-chevron { grid-area: 1 / 5; }
}
</style>
