<template>
  <div :class="flat ? 'usage-table' : 'usage-table open-section'">
    <div>
      <DataTable :primary-columns="['created_at', 'user', 'model', 'tokens', 'cost', 'latency']"
        :toolbar-target="toolbarTarget"
        :expand-row-key="expandRowKey"
        :columns="columns"
        @column-reorder="emit('column-reorder', $event)"
        :data="data"
        :loading="loading"
        :server-side-sort="serverSideSort"
        :default-sort-key="defaultSortKey"
        :default-sort-order="defaultSortOrder"
        @sort="(key, order) => $emit('sort', key, order)"
      >
        <template #cell-user="{ row }">
          <span class="usage-user">
            <span v-if="observerMode || !row.user?.email" class="font-semibold">{{ row.user?.email || '-' }}</span>
            <button v-else type="button" class="usage-user-link" :title="`${row.user.email} · ${t('admin.usage.clickToViewBalance')}`" @click="$emit('userClick', row.user_id, row.user?.email)">{{ row.user.email }}</button>
            <span class="usage-sub">#{{ row.user_id }}<span v-if="row.user?.deleted_at" class="ml-1 text-red-600 dark:text-red-400">{{ t('admin.usage.userDeletedBadge') }}</span></span>
          </span>
        </template>

        <template #cell-username="{ row }">
          <span v-if="row.user?.username?.trim()" class="text-sm">{{ row.user.username.trim() }}</span>
          <span v-else class="text-sm usage-muted">-</span>
        </template>

        <template #cell-api_key="{ row }">
          <UsageApiKeyName :name="row.api_key?.name" />
        </template>

        <template #cell-account="{ row }">
          <span class="text-sm">{{ row.account?.name || '-' }}</span>
        </template>

        <template #cell-model="{ row }">
          <div class="usage-model">
            <BrandShape v-bind="markFor(row.model || String(row.id))" :size="34" aria-hidden="true"><ModelIcon :model="row.model || ''" size="16px" /></BrandShape>
            <div>
              <template v-if="row.model_mapping_chain && row.model_mapping_chain.includes('→')">
                <div v-for="(step, i) in row.model_mapping_chain.split('→')" :key="i" :class="i === 0 ? 'usage-model-name' : 'usage-sub'"><span v-if="i > 0" class="mr-0.5">↳</span>{{ step }}</div>
              </template>
              <template v-else>
                <span class="usage-model-name">{{ row.model }}</span>
                <div v-if="row.upstream_model && row.upstream_model !== row.model" class="usage-sub"><span class="mr-0.5">↳</span>{{ row.upstream_model }}</div>
                <div v-else-if="row.response_model && row.response_model !== row.model && !userVisibleResponseModel(row)" class="usage-sub" :title="t('usage.responseModel')"><span class="mr-0.5">↳</span>{{ row.response_model }}</div>
              </template>
              <div v-if="userVisibleResponseModel(row)" class="usage-sub" data-testid="user-upstream-response-model"><span class="mr-0.5">↳</span>{{ t('usage.upstreamResponseModel') }}: {{ userVisibleResponseModel(row) }}</div>
              <div v-if="row.upstream_model_mismatch === true && row.upstream_response_model" class="usage-sub"
                :class="isLikelyModelVariant(row) ? 'text-amber-600 dark:text-amber-400' : 'text-orange-600 dark:text-orange-400'" :title="modelAuditTitle(row)">
                <span class="mr-1">↳ {{ t('usage.upstreamResponseModel') }}:</span>{{ row.upstream_response_model }}
                <span class="badge ml-1" :class="isLikelyModelVariant(row) ? 'badge-warning' : 'badge-danger'">{{ isLikelyModelVariant(row) ? t('usage.modelVariant') : t('usage.modelMismatch') }}</span>
              </div>
            </div>
          </div>
        </template>

        <template #cell-reasoning_effort="{ row }">
          <div v-if="hasReasoningEffortMapping(row)" data-testid="reasoning-effort-cell" class="space-y-0.5 text-xs">
            <div class="font-semibold">
              {{ formatReasoningEffort(row.reasoning_effort) }}
            </div>
            <div class="usage-muted">
              <span class="mr-0.5">↳</span>{{ formatReasoningEffort(row.upstream_reasoning_effort) }}
            </div>
          </div>
          <span v-else data-testid="reasoning-effort-cell" class="text-sm">
            {{ formatReasoningEffort(row.reasoning_effort) }}
          </span>
        </template>

        <template #cell-endpoint="{ row }">
          <div class="max-w-[320px] space-y-1 text-xs">
            <div class="break-all">
              <span class="font-medium usage-muted">{{ t('usage.inbound') }}:</span>
              <span class="ml-1">{{ row.inbound_endpoint?.trim() || '-' }}</span>
            </div>
            <div v-if="showUpstreamEndpoint" class="break-all">
              <span class="font-medium usage-muted">{{ t('usage.upstream') }}:</span>
              <span class="ml-1">{{ row.upstream_endpoint?.trim() || '-' }}</span>
            </div>
          </div>
        </template>

        <template #cell-group="{ row }">
          <span v-if="row.group" class="inline-flex items-center gap-1.5 text-sm font-medium" :class="platformTextClass(row.group.platform)">
            <PlatformIcon :platform="row.group.platform" size="sm" aria-hidden="true" />
            {{ row.group.name }}
          </span>
          <span v-else class="text-sm usage-muted">-</span>
        </template>

        <template #cell-stream="{ row }">
          <div class="flex flex-wrap items-center gap-1">
            <span data-testid="request-type-badge" class="text-sm">
              {{ getRequestTypeLabel(row) }}
            </span>
            <span
              v-if="row.native_compaction_v2"
              data-testid="native-compaction-badge"
              class="text-xs text-teal-700 dark:text-teal-300"
            >
              {{ t('usage.nativeCompactionV2') }}
            </span>
          </div>
        </template>

        <template #cell-billing_mode="{ row }">
          <span class="text-sm usage-muted">
            {{ getBillingModeLabel(getDisplayBillingMode(row), t) }}
          </span>
        </template>

        <template #cell-tokens="{ row }">
          <!-- 图片生成请求（仅按次计费时显示图片格式） -->
          <span v-if="isImageUsage(row)" class="usage-line"><Icon name="image" size="sm" aria-hidden="true" />{{ row.image_count }}{{ t('usage.imageUnit') }}<span class="usage-sub">({{ formatImageBillingSize(row, t) }})</span></span>
          <!-- Token 请求 -->
          <button v-else type="button" class="group relative usage-reading" v-bind="detailTrigger('token', row)">
            <span class="usage-line">
              <Icon name="arrowDown" size="xs" :title="t('admin.usage.inputTokens')" />{{ row.input_tokens?.toLocaleString() || 0 }}
              <Icon name="arrowUp" size="xs" :title="t('admin.usage.outputTokens')" class="ml-1.5" />{{ row.output_tokens?.toLocaleString() || 0 }}
            </span>
            <span v-if="row.cache_read_tokens > 0 || row.cache_creation_tokens > 0" class="usage-line usage-sub">
              <span v-if="row.cache_read_tokens > 0">{{ t('usage.cacheReadTokensLabel') }} {{ formatCacheTokens(row.cache_read_tokens) }}</span>
              <span v-if="row.cache_creation_tokens > 0">
                {{ t('usage.cacheCreationTokensLabel') }} {{ formatCacheTokens(row.cache_creation_tokens) }}
                <template v-if="row.cache_creation_1h_tokens > 0"> 1h</template>
                <template v-if="(row.cache_creation_12h_tokens ?? 0) > 0"> 12h</template>
              </span>
              <span v-if="row.cache_ttl_overridden" class="badge badge-danger" :title="t('usage.cacheTtlOverriddenHint')">R</span>
            </span>
            <span v-if="hasImageInputTokens(row) || hasImageOutputTokens(row)" class="usage-line usage-sub">
              <Icon name="image" size="xs" aria-hidden="true" />
              <template v-if="hasImageInputTokens(row)"><Icon name="arrowDown" size="xs" aria-hidden="true" />{{ row.image_input_tokens.toLocaleString() }}</template>
              <template v-if="hasImageOutputTokens(row)"><Icon name="arrowUp" size="xs" aria-hidden="true" />{{ row.image_output_tokens.toLocaleString() }}</template>
            </span>
          </button>
        </template>

        <template #cell-cost="{ row }">
          <span v-if="row.image_failure_reason" data-testid="image-failure-status"
            class="mb-1 block whitespace-normal text-xs font-medium text-red-600 dark:text-red-400">
            {{ imageFailureLabel(row, t) }}
          </span>
          <button type="button" class="group relative usage-reading" v-bind="detailTrigger('cost', row)">
            <strong class="usage-line"><slot name="billed-amount" :row="row">${{ formatDisplayAmount(row.actual_cost, 4) }}</slot></strong>
            <span v-if="showLongContextBadge && row.long_context_billing_applied"
              data-testid="long-context-billing-marker"
              :title="t('admin.usage.longContextPricingTooltip')"
              class="mt-1 block whitespace-nowrap text-xs text-amber-700 dark:text-amber-300"
            >{{ t('admin.usage.longContext') }}</span>
            <span v-if="row.free_fast_applied === true || formatUsageServiceTier(row.service_tier) !== 'standard'"
              data-testid="service-tier-marker" class="mt-1 block whitespace-nowrap text-xs text-cyan-700 dark:text-cyan-300"
            >{{ serviceTierLabel(row, t) }}</span>
            <span v-if="showAccountBilling && row.account_rate_multiplier != null" class="usage-sub block">
              A ${{ accountBilled(row).toFixed(6) }}
            </span>
          </button>
        </template>

        <template #cell-latency="{ row }">
          <UsageTableLatency
            :row="row"
            :enable-timing-details="enableTimingDetails"
            :show-cache-rate="showCacheRate"
            @open="timingRecord = row"
          />
        </template>

        <template v-for="{ field, testId } in contentTimingColumns" :key="field" #[`cell-content_${field}`]="{ row }">
          <span
            :data-testid="testId"
            class="tabular-nums"
            :class="row.content_timing?.[field] == null ? 'usage-muted' : 'font-medium'"
            :title="t('latencyObservability.typedScope')"
          >{{ formatDuration(row.content_timing?.[field], '—') }}</span>
        </template>

        <template #cell-created_at="{ row, value }">
          <span class="usage-muted usage-line">{{ formatDateTime(value) }}</span>
          <slot name="time-note" :row="row" />
        </template>

        <template v-for="{ field, copiedMessage } in requestIdColumns" :key="field" #[`cell-${field}`]="{ row }">
          <div v-if="row[field]" class="flex max-w-[160px] items-center gap-1.5">
            <span class="truncate font-mono text-xs" :title="row[field]">{{ row[field] }}</span>
            <button
              type="button"
              class="grid h-7 w-7 shrink-0 place-items-center rounded-full hover:bg-surface-4"
              :class="{ 'text-green-600 dark:text-green-400': copiedRequestId === row[field] }"
              :title="t(copiedRequestId === row[field] ? 'keys.copied' : 'keys.copyToClipboard')"
              @click="copyIdentifier(row[field], t(copiedMessage))"
            >
              <Icon :name="copiedRequestId === row[field] ? 'check' : 'copy'" size="sm" class="h-3.5 w-3.5" />
            </button>
          </div>
          <span v-else class="text-sm usage-muted">-</span>
        </template>

        <template #cell-user_agent="{ row }">
          <span v-if="row.user_agent" class="text-sm usage-muted block max-w-[320px] truncate" :title="row.user_agent">{{ row.user_agent }}</span>
          <span v-else class="text-sm usage-muted">-</span>
        </template>

        <template #cell-ip_address="{ row }">
          <div v-if="row.ip_address">
            <span class="text-sm font-mono usage-muted">{{ row.ip_address }}</span>
            <IpGeoCell :ip="row.ip_address" />
          </div>
          <span v-else class="text-sm usage-muted">-</span>
        </template>

        <template #row-details="{ row, columns: detailColumns, renderCell }">
          <UsageRowDetails :row="row" :columns="detailColumns" :render-cell="renderCell" :support-enabled="supportEnabled">
            <slot name="detail-actions" :row="row" />
          </UsageRowDetails>
        </template>
        <template #empty>
          <EmptyState :role="error ? 'alert' : undefined" :message="error ? t('usage.failedToLoad') : t('usage.noRecords')" />
        </template>
      </DataTable>
    </div>
    <div v-if="showIpGeoToolbar && pendingIpCount > 0" class="usage-geo">
      <span>{{ t('usage.ipGeo.pending', { count: pendingIpCount }) }}</span>
      <button type="button" class="btn btn-sm btn-ghost" :disabled="ipGeoBatchLoading" @click="handleBatchFetchIpGeo">{{ ipGeoBatchLoading ? t('usage.ipGeo.batchFetching') : t('usage.ipGeo.batchFetch') }}</button>
    </div>
  </div>

  <UsageDetailPopover
    :show="activeDetail !== null"
    :anchor="activeDetail?.anchor ?? null"
    :title="detailTitle"
    @close="closeDetail"
    @mouseenter="cancelHide"
    @mouseleave="scheduleHide"
  >
    <div v-if="breakdown" class="usage-pop">
      <div class="space-y-1.5">
        <div :class="{ 'mb-3': activeDetail?.kind === 'cost' }">
          <div class="usage-pop-title">{{ detailTitle }}</div>
          <div
            v-for="line in breakdown.lines"
            :key="line.testId ?? line.badge ?? line.label"
            :data-testid="line.testId"
            class="flex items-center justify-between gap-4"
          >
            <span v-if="line.badge" class="usage-muted flex items-center gap-1.5">
              {{ line.label }} <span class="badge badge-gray">{{ line.badge }}</span>
            </span>
            <span v-else class="usage-muted">{{ line.label }}</span>
            <span class="font-semibold" :title="line.title">{{ line.value }}</span>
          </div>
        </div>
        <div v-for="line in breakdown.summary" :key="line.label"
          class="flex items-center justify-between gap-6" :class="{ 'pt-2': line.separated }">
          <span class="usage-muted">{{ line.label }}</span>
          <span class="font-semibold">{{ line.value }}</span>
        </div>
      </div>
    </div>
  </UsageDetailPopover>
  <UsageTimingDialog :record="timingRecord" :notice-user-id="noticeUserId" @close="timingRecord = null" />
</template>

<script setup lang="ts">
import { computed, inject, ref, shallowRef } from 'vue'
import { useTimeoutFn, useWindowSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import IpGeoCell from '@/components/common/IpGeoCell.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import type { Column } from '@/components/common/types'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores/app'
import type { AdminUsageLog } from '@/types'
import { getBillingModeLabel, getDisplayBillingMode, isImageUsage } from '@/utils/billingMode'
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'
import { formatDateTime, formatReasoningEffort, reasoningEffortValuesEqual } from '@/utils/format'
import { formatCacheTokens } from '@/utils/formatters'
import { formatImageBillingSize, hasImageInputTokens, hasImageOutputTokens, imageFailureLabel } from '@/utils/imageUsage'
import { fetchBatch, getEntry } from '@/utils/ipGeoLookup'
import { platformTextClass } from '@/utils/platformColors'
import { userVisibleUpstreamResponseModel } from '@/utils/upstreamResponseModel'
import { showUsageCacheRate } from '@/utils/usageCacheRate'
import { resolveUsageRequestType } from '@/utils/usageRequestType'
import { formatUsageServiceTier } from '@/utils/usageServiceTier'
import UsageApiKeyName from './UsageApiKeyName.vue'
import UsageDetailPopover from './UsageDetailPopover.vue'
import UsageRowDetails from './UsageRowDetails.vue'
import UsageTableLatency from './UsageTableLatency.vue'
import UsageTimingDialog from './UsageTimingDialog.vue'
import { observerUsageContext } from './observerUsageContext'
import { costBreakdown, tokenBreakdown } from './usageTableDetails'
import { accountBilled, formatDuration, serviceTierLabel } from './usageTableFormat'

interface Props {
  toolbarTarget?: string | HTMLElement | null
  expandRowKey?: string | number | null
  supportEnabled?: boolean
  data: AdminUsageLog[]
  loading?: boolean
  error?: unknown
  columns: Column[]
  serverSideSort?: boolean
  defaultSortKey?: string
  defaultSortOrder?: 'asc' | 'desc'
  showAccountBilling?: boolean
  enableTimingDetails?: boolean
  /** Current admin ID for the shared feature notice; omitted on user/observer pages. */
  noticeUserId?: number | null
  showUpstreamEndpoint?: boolean
  /** 嵌入统一卡片内使用：去掉自身卡片外观 */
  flat?: boolean
  /** 管理端默认可见；用户端还要打开「向用户展示」。 */
  cacheRateAudience?: 'admin' | 'user'
}

const contentTimingColumns = [
  { field: 'reasoning_first_ms', testId: 'content-timing-reasoning-first' },
  { field: 'visible_text_first_ms', testId: 'content-timing-visible-text-first' },
  { field: 'response_byte_first_ms', testId: 'content-timing-response-byte-first' },
] as const
const requestIdColumns = [
  { field: 'request_id', copiedMessage: 'admin.usage.requestIdCopied' },
  { field: 'upstream_request_id', copiedMessage: 'admin.usage.upstreamRequestIdCopied' },
] as const

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  serverSideSort: false,
  defaultSortKey: '',
  defaultSortOrder: 'asc',
  showAccountBilling: true,
  enableTimingDetails: false,
  showUpstreamEndpoint: true,
  flat: false,
  supportEnabled: false,
  cacheRateAudience: 'admin'
})
const emit = defineEmits<{
  'column-reorder': [keys: string[]]
  rowDetails: [record: AdminUsageLog]
  userClick: [userID: number, email?: string]
  sort: [key: string, order: 'asc' | 'desc']
  ipGeoBatchFailed: []
}>()
const { t } = useI18n()
const { width: viewportWidth } = useWindowSize()
const isMobile = computed(() => viewportWidth.value < 768)
const appStore = useAppStore()
const observerMode = inject(observerUsageContext, false)
const timingRecord = ref<AdminUsageLog | null>(null)
const copiedRequestId = ref<string | null>(null)
const ipGeoBatchLoading = ref(false)

const showLongContextBadge = computed(() => appStore.cachedPublicSettings?.usage_show_long_context_badge !== false)
const showCacheRate = computed(() => showUsageCacheRate(appStore.cachedPublicSettings, props.cacheRateAudience))
const userVisibleResponseModel = (row: AdminUsageLog): string => (
  props.cacheRateAudience === 'user'
    ? userVisibleUpstreamResponseModel(appStore.cachedPublicSettings, row)
    : ''
)

const showIpGeoToolbar = computed(() => props.columns.some((col) => col.key === 'ip_address'))

const hasReasoningEffortMapping = (row: AdminUsageLog): boolean => {
  const requested = row.reasoning_effort?.trim() || ''
  const forwarded = row.upstream_reasoning_effort?.trim() || ''
  return requested !== '' && forwarded !== '' && !reasoningEffortValuesEqual(requested, forwarded)
}

const sentUpstreamModel = (row: AdminUsageLog): string => row.upstream_model?.trim() || row.model?.trim() || ''

const normalizeModelVariant = (model: string): string => model
  .trim()
  .toLowerCase()
  .replace(/-latest$/, '')
  .replace(/-\d{4}-\d{2}-\d{2}$/, '')
  .replace(/-\d{8}$/, '')

const GEMINI_THINKING_TIER_SUFFIX = /-(minimal|low|medium|high|xhigh|max|tiered)$/

const normalizeAuditModelName = (model: string): string => model.trim().toLowerCase().replace(/^models\//, '')

// Antigravity reports the base Gemini model (gemini-4-neon) for tier IDs such as
// gemini-4-neon-high. The backend no longer flags this pair; this keeps rows recorded
// before that fix classified as a variant rather than a different model.
const isGeminiThinkingTierBaseResponse = (sent: string, response: string): boolean => {
  const sentName = normalizeAuditModelName(sent)
  if (!sentName.startsWith('gemini-') || !GEMINI_THINKING_TIER_SUFFIX.test(sentName)) return false
  const base = sentName.replace(GEMINI_THINKING_TIER_SUFFIX, '')
  return base !== 'gemini' && base === normalizeAuditModelName(response)
}

const isLikelyModelVariant = (row: AdminUsageLog): boolean => {
  const sent = sentUpstreamModel(row)
  const response = row.upstream_response_model?.trim() || ''
  if (sent === '' || response === '') return false
  return normalizeModelVariant(sent) === normalizeModelVariant(response) ||
    isGeminiThinkingTierBaseResponse(sent, response)
}

const modelAuditTitle = (row: AdminUsageLog): string => [
  `${t('usage.requestedModel')}: ${row.model || '-'}`,
  `${t('usage.sentUpstreamModel')}: ${sentUpstreamModel(row) || '-'}`,
  `${t('usage.upstreamResponseModel')}: ${row.upstream_response_model || '-'}`,
].join('\n')

const currentPageIps = computed(() =>
  Array.from(new Set(props.data.map((row) => row.ip_address).filter((ip): ip is string => Boolean(ip))))
)

const pendingIpCount = computed(() => {
  if (!showIpGeoToolbar.value) return 0
  return currentPageIps.value.filter((ip) => {
    const status = getEntry(ip).status
    return status === 'idle' || status === 'error'
  }).length
})

const handleBatchFetchIpGeo = async () => {
  ipGeoBatchLoading.value = true
  try {
    const ok = await fetchBatch(currentPageIps.value)
    if (!ok) emit('ipGeoBatchFailed')
  } finally {
    ipGeoBatchLoading.value = false
  }
}

const copyIdentifier = async (value: string, copiedMessage: string) => {
  try {
    await navigator.clipboard.writeText(value)
    copiedRequestId.value = value
    appStore.showSuccess(copiedMessage)
    window.setTimeout(() => {
      if (copiedRequestId.value === value) copiedRequestId.value = null
    }, 2000)
  } catch {
    appStore.showError(t('common.copyFailed'))
  }
}

const getRequestTypeLabel = (row: AdminUsageLog): string => {
  const type = resolveUsageRequestType(row)
  return t(type === 'ws_v2' ? 'usage.ws' : `usage.${type}`)
}

const detailTitles = { token: 'usage.tokenDetails', cost: 'usage.costDetails' } as const
type DetailKind = keyof typeof detailTitles
const activeDetail = shallowRef<{ kind: DetailKind; row: AdminUsageLog; anchor: DOMRect } | null>(null)
const detailTitle = computed(() => activeDetail.value ? t(detailTitles[activeDetail.value.kind]) : '')
const breakdown = computed(() => {
  if (!activeDetail.value) return null
  const { kind, row } = activeDetail.value
  return kind === 'token' ? tokenBreakdown(row, showCacheRate.value, t) : costBreakdown(row, props.showAccountBilling, t)
})

// Give the pointer time to cross the gap between the cell and the scrollable panel.
const { start: scheduleHide, stop: cancelHide } = useTimeoutFn(closeDetail, 120, { immediate: false })
function closeDetail() {
  cancelHide()
  activeDetail.value = null
}

function detailTrigger(kind: DetailKind, row: AdminUsageLog) {
  function open(event: MouseEvent) {
    cancelHide()
    const anchor = (event.currentTarget as HTMLElement).getBoundingClientRect()
    activeDetail.value = { kind, row, anchor }
  }
  return {
    'aria-label': t(detailTitles[kind]),
    'aria-expanded': activeDetail.value?.kind === kind && activeDetail.value.row === row,
    onMouseenter: (event: MouseEvent) => { if (!isMobile.value) open(event) },
    onMouseleave: () => { if (!isMobile.value) scheduleHide() },
    onClick: open,
  }
}
</script>

<style scoped>
.usage-geo { display: flex; align-items: center; justify-content: flex-end; gap: 4px; color: var(--ritel-muted); font-size: .875rem; }
.usage-user, .usage-reading { display: inline-grid; min-width: 0; justify-items: start; text-align: left; }
.usage-user { max-width: 100%; }
.usage-user-link { max-width: 100%; overflow: hidden; border-radius: 0; font-weight: 600; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
.usage-user-link:hover { text-decoration: underline; text-underline-offset: 4px; }
.usage-model { display: flex; align-items: center; gap: 12px; text-align: left; }
.usage-model > div { min-width: 0; }
.usage-model-name { font-weight: 600; overflow-wrap: anywhere; }
.usage-line { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.usage-line :deep(svg) { flex: none; color: var(--ritel-muted); }
.usage-muted, .usage-sub { color: var(--ritel-muted); }
.usage-sub { font-size: .8125rem; overflow-wrap: anywhere; }
.usage-line.usage-sub { gap: 8px; }
@media (max-width: 767px) { .usage-user, .usage-reading { justify-items: end; text-align: right; } .usage-model { flex-direction: row-reverse; text-align: right; } }
.usage-pop { width: max-content; max-width: calc(100vw - 1rem); padding: 18px 20px; font-size: .875rem; }
.usage-pop-title { margin-bottom: 8px; font-size: 1rem; font-weight: 600; }
:global(.modal-body .usage-pop) { width: 100%; max-width: none; padding: 0; }
</style>
