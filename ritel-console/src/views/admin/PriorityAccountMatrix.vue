<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { performanceScope, type PriorityCandidate, type PrioritySnapshot } from '@/api/admin/priorityScheduling'
import AccountPerformanceCell from '@/components/account/AccountPerformanceCell.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import { dimensions, measuredMinutes, performanceSource, tierStatus, tierTones } from '@/features/priority-scheduling/priorityDisplay'
import PriorityPerformanceCell from '@/features/priority-scheduling/PriorityPerformanceCell.vue'
import { useAuthStore } from '@/stores/auth'
import { performanceWindowMinutes } from '@/types/accountPerformance'
import { formatMoney, formatTimestamp } from '@/utils/consoleDisplay'
import { getConfiguredTablePageSizeOptions } from '@/utils/tablePreferences'

const props = defineProps<{
  snapshot: PrioritySnapshot
  groupName: string
  snapshotError: boolean
  refreshing: boolean
  accountId?: number
  multiple?: boolean
}>()
const { t } = useI18n()
const auth = useAuthStore()
const historical = computed(() => props.snapshot.selection_policy === 'read_only_analysis')
const scope = computed(() => performanceScope(props.snapshot.performance_scope))
const page = ref(1)
const pageSize = ref(getPersistedPageSize())
const sizes = computed(() => [...new Set([...getConfiguredTablePageSizeOptions(), pageSize.value])].sort((a, b) => a - b))
const rows = computed(() => props.snapshot.candidates
  .filter(row => !props.accountId || row.account_id === props.accountId)
  .sort((a, b) => b.score - a.score))
const pageRows = computed(() => rows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
const performanceColumn = computed(() => {
  if (!scope.value) return t('accountPerformance.column', { minutes: performanceWindowMinutes(rows.value[0]?.performance) })
  for (const row of rows.value) {
    const minutes = measuredMinutes(row.performance)
    if (minutes) return t(scope.value === 'model' ? 'priorityScheduling.performanceColumnModel' : 'accountPerformance.column', { minutes })
  }
  return t('priorityScheduling.performanceScope.speed')
})
const columns = computed(() => [
  { key: 'account', label: t('priorityScheduling.account'), weight: 1.5 },
  { key: 'tier', label: t('priorityScheduling.tier'), weight: 1.5 },
  { key: 'score', label: t('priorityScheduling.score'), width: 150 },
  { key: 'performance', label: performanceColumn.value, width: scope.value ? 224 : 288 },
  ...(scope.value ? [
    { key: 'upstream', label: t('accountPerformance.upstreamErrorRate'), width: 172 },
    { key: 'evidence', label: t('priorityScheduling.performanceScope.details'), primary: false },
  ] : []),
  { key: 'load', label: t('priorityScheduling.load'), width: 116, primary: !historical.value },
  { key: 'priority', label: t('priorityScheduling.priority'), width: 96, primary: !scope.value || historical.value },
  { key: 'rate', label: t('priorityScheduling.rate'), width: 116, primary: !scope.value },
  { key: 'profit', label: t('priorityScheduling.profit'), weight: 1.5 },
  { key: 'details', label: t('priorityScheduling.dashboard.reasons'), primary: false },
])
const hasScores = computed(() => pageRows.value.some(hasDimensions))
const status = computed(() => props.snapshotError ? 'reading.stale' : props.refreshing ? 'reading.refreshing' : 'filters.updated')
const toolbar = ref<HTMLElement>()
const viewport = ref<HTMLElement>()

function hasDimensions(row: PriorityCandidate) {
  return dimensions.every(part => Number.isFinite(row[part.key]))
}
function scoreLabel(row: PriorityCandidate, labels = true) {
  return dimensions.map(({ key, label }) => {
    const value = row[key]
    const score = value == null ? '—' : Math.round(value * 100)
    return labels ? `${t(`priorityScheduling.${label}`)} ${score}` : score
  }).join(' · ')
}
function tierLabel(row: PriorityCandidate) {
  const tier = tierStatus(row)
  if (!historical.value || tier === 'unknown') return t(`priorityScheduling.dashboard.${tier}`)
  return t(`priorityScheduling.analysis.${tier === 'cold' ? 'insufficient' : tier}`)
}
function rowAttrs(row: PriorityCandidate) {
  return { 'data-reading-account': row.account_id }
}
watch([rows, pageSize], () => {
  page.value = Math.max(1, Math.min(page.value, Math.ceil(rows.value.length / pageSize.value)))
})
// Anchor the visible account across re-ranking. DataTable retains the row and its horizontal scroll host by key.
watch(() => props.snapshot, async () => {
  const el = viewport.value
  if (!el || !el.clientHeight) return
  const reader = el.scrollHeight > el.clientHeight ? el : document.scrollingElement
  if (!reader?.scrollTop) return
  const top = reader.scrollTop
  const edge = reader === el ? el.getBoundingClientRect().top : 0
  if (reader !== el && (el.getBoundingClientRect().top > 0 || el.getBoundingClientRect().bottom < 0)) return
  const anchor = [...el.querySelectorAll<HTMLElement>('[data-reading-account]')]
    .find(item => item.getBoundingClientRect().bottom > edge)
  if (!anchor) return
  const offset = anchor.getBoundingClientRect().top
  await nextTick()
  if (anchor.isConnected && reader.scrollTop === top) reader.scrollTop += anchor.getBoundingClientRect().top - offset
})
</script>

<template>
  <section data-testid="group-matrix" :data-group-id="snapshot.group_id" class="min-w-0 space-y-3">
    <header class="flex flex-wrap items-center gap-3">
      <AppHeading variant="subsection">{{ groupName }} · {{ rows.length }}</AppHeading>
      <StatusBadge :status="historical ? 'analysis' : 'live'" :tone="historical ? 'info' : 'success'"
        :label="t(historical ? 'priorityScheduling.dashboard.analysis' : 'priorityScheduling.dashboard.live')" />
      <span v-if="scope" class="text-sm text-muted">{{ performanceSource(snapshot, t) }}</span>
      <span data-testid="candidate-status" :role="snapshotError ? 'alert' : 'status'" class="text-sm"
        :class="snapshotError ? 'text-[var(--ritel-danger)]' : 'text-muted'">{{ t(`priorityScheduling.${status}`) }}</span>
      <label v-if="rows.length" class="ml-auto flex items-center gap-2 whitespace-nowrap text-sm sm:hidden">
        {{ t('priorityScheduling.reading.pageSize') }}
        <select v-model.number="pageSize" class="input w-24" data-testid="candidate-mobile-size">
          <option v-for="size in sizes" :key="size" :value="size">{{ size }}</option>
        </select>
      </label>
      <div v-if="multiple" ref="toolbar" class="ml-auto" />
    </header>
    <div v-if="hasScores" class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      <span v-for="part in dimensions" :key="part.key" class="inline-flex items-center gap-1">
        <i class="h-2 w-2 rounded-full" :class="part.color" />{{ t(`priorityScheduling.${part.label}`) }}
      </span>
    </div>
    <div class="space-y-1 text-sm text-[var(--ritel-orange-deep)]" role="status">
      <p v-if="snapshot.history_status && snapshot.history_status !== 'ready'">{{ t(`priorityScheduling.historyStates.${snapshot.history_status}`) }}</p>
      <p v-else-if="!snapshot.history_ready">{{ t('priorityScheduling.historyPending') }}</p>
      <p v-if="snapshot.history_error && snapshot.history_ready">{{ t('priorityScheduling.historyRetry') }}</p>
      <p v-if="snapshot.latency_fallback" data-testid="priority-latency-fallback">{{ t('priorityScheduling.latencyFallback') }}</p>
    </div>
    <div v-if="rows.length" data-testid="priority-candidate-scroll">
      <div ref="viewport" data-testid="candidate-table" data-reading-scroll="candidates" class="candidate-table">
        <DataTable :columns="columns" :data="pageRows" row-key="account_id" :row-attrs="rowAttrs"
          :toolbar-target="toolbar" column-order-key="admin-priority-candidates">
          <template #cell-account="{ row }">
            <strong class="block truncate font-medium" :title="row.account_name">{{ row.account_name }}</strong>
            <p class="cell-note">#{{ row.account_id }}</p>
          </template>
          <template #cell-tier="{ row }">
            <StatusBadge :data-tier="tierStatus(row)" :status="tierStatus(row)" :tone="tierTones[tierStatus(row)]" :label="tierLabel(row)" />
          </template>
          <template #cell-score="{ row }">
            <div class="flex items-center gap-2 tabular-nums" :title="scoreLabel(row)">
              <strong>{{ row.score.toFixed(1) }}</strong>
              <div v-if="hasDimensions(row)" data-testid="score-bar" role="img" :aria-label="scoreLabel(row)"
                class="flex h-2 w-16 rounded-full bg-surface-3">
                <span v-for="part in dimensions" :key="part.key" :class="part.color" :style="{ width: `${25 * row[part.key]}%` }" />
              </div>
            </div>
            <p v-if="hasDimensions(row)" class="cell-note tabular-nums">{{ scoreLabel(row, false) }}</p>
          </template>
          <template #cell-performance="{ row }">
            <PriorityPerformanceCell v-if="scope" :row="row" :scope="scope" part="speed" :unavailable="snapshotError" />
            <AccountPerformanceCell v-else :metrics="row.performance" :unavailable="snapshotError" :can-configure="false" :notice-user-id="auth.user?.id" />
          </template>
          <template #cell-upstream="{ row }">
            <PriorityPerformanceCell v-if="scope" :row="row" :scope="scope" part="errors" :unavailable="snapshotError" />
          </template>
          <template #cell-evidence="{ row }">
            <PriorityPerformanceCell v-if="scope" :row="row" :scope="scope" part="details" :unavailable="snapshotError" />
          </template>
          <template #cell-load="{ row }">
            {{ row.load_percent == null ? '—' : `${row.load_percent}%` }}
            <p v-if="!scope" class="cell-note">{{ row.samples }} {{ t('priorityScheduling.samples') }}</p>
          </template>
          <template #cell-priority="{ row }">
            {{ row.priority }}
            <p v-if="row.priority_tie_breaker" class="cell-note">{{ t('priorityScheduling.dashboard.tie', { priority: row.priority }) }}</p>
          </template>
          <template #cell-rate="{ row }">
            {{ row.rate == null ? '—' : `${row.rate.toFixed(3)}×` }}
            <p v-if="row.economics_source === 'usage'" class="cell-note">{{ t('priorityScheduling.economics.usage') }}</p>
          </template>
          <template #cell-profit="{ row }">
            <span v-if="row.economics_source === 'usage'" :class="(row.profit ?? 0) < 0 ? 'text-[var(--ritel-danger)]' : 'text-[var(--ritel-leaf-deep)]'">
              {{ row.profit == null ? '—' : formatMoney(row.profit) }} · {{ row.margin == null ? '—' : `${(row.margin * 100).toFixed(1)}%` }}
            </span>
            <span v-else class="text-sm text-muted">{{ t(row.economics_source === 'rate' ? 'priorityScheduling.economics.rate' : 'priorityScheduling.economics.unknown') }}</span>
          </template>
          <template #cell-details="{ row }">
            <div class="space-y-1 text-sm">
              <div class="flex flex-wrap gap-1" data-testid="reason-chips">
                <StatusBadge v-for="reason in row.reasons" :key="reason" :status="reason" :label="t(`priorityScheduling.reasons.${reason}`)" />
              </div>
              <p v-if="row.bound_groups != null">{{ t('priorityScheduling.boundGroups') }} {{ row.bound_groups }}</p>
              <p v-if="row.oauth_quota_role" class="text-[var(--ritel-primary)]">{{ t(`priorityScheduling.oauthQuotaRoles.${row.oauth_quota_role}`) }}</p>
              <p v-if="row.history_status && row.history_status !== 'ready'">{{ t(`priorityScheduling.historyStates.${row.history_status}`) }}</p>
              <p v-if="row.latency_stopped" class="text-[var(--ritel-danger)]">{{ t('priorityScheduling.latencyPenaltyModes.stop') }}</p>
              <p v-if="row.reasons?.includes('latency_above_target') && snapshot.latency_penalty_mode !== 'stop'">{{ t('priorityScheduling.softPenalty') }}</p>
              <p v-if="row.latency_recovery">{{ t('priorityScheduling.recoveryNote') }}</p>
              <p v-else-if="row.latency_penalty_until">{{ t('priorityScheduling.latencyPenaltyUntil') }} {{ formatTimestamp(row.latency_penalty_until) }}</p>
              <p v-if="row.selection_weight != null">
                {{ t(historical ? 'priorityScheduling.analysis.estimatedWeight' : 'priorityScheduling.selectionWeight') }} {{ row.selection_weight.toFixed(2) }}
              </p>
              <p v-if="row.exploration_eligible">{{ t('priorityScheduling.explorationEligible') }}</p>
              <p>{{ t('priorityScheduling.baseScore') }} {{ row.base_score?.toFixed(1) ?? '—' }} · {{ t('priorityScheduling.errorPenalty') }} {{ row.error_penalty?.toFixed(3) ?? '—' }}</p>
              <p>{{ scoreLabel(row) }}</p>
              <template v-if="row.performance">
                <p v-if="!scope">{{ t('accountPerformance.samples', { tps: row.performance.tps_samples, ttft: row.performance.ttft_samples, quality: row.performance.quality_samples }) }}</p>
                <p v-if="!scope || measuredMinutes(row.performance)">{{ formatTimestamp(row.performance.window_start) }} – {{ formatTimestamp(row.performance.window_end) }}</p>
              </template>
              <p v-if="row.economics_source === 'usage'">{{ formatMoney(row.revenue) }} − {{ formatMoney(row.theoretical_cost) }}</p>
            </div>
          </template>
        </DataTable>
      </div>
      <Pagination v-model:page="page" v-model:page-size="pageSize" :total="rows.length" data-testid="candidate-pagination" />
    </div>
    <EmptyState v-else data-testid="priority-no-candidates" :title="t('priorityScheduling.noCandidates')" />
    <details class="card px-5 py-2 text-sm text-muted">
      <summary class="flex-wrap gap-x-3">
        <span>{{ t('priorityScheduling.reading.diagnostics') }}</span>
        <span>{{ snapshot.model }} · {{ formatTimestamp(snapshot.at) }}</span>
      </summary>
      <div class="space-y-2 pb-3 leading-6">
        <p v-if="historical || scope" data-testid="priority-analysis-notice">
          {{ t(scope === 'model' ? 'priorityScheduling.analysis.modelNotice' : 'priorityScheduling.analysis.notice') }}
        </p>
        <p>{{ t(historical ? 'priorityScheduling.filters.analysisHint' : 'priorityScheduling.snapshotHint') }}</p>
        <p data-testid="priority-snapshot-at">
          {{ formatTimestamp(snapshot.at) }} · {{ t('priorityScheduling.model') }} {{ snapshot.model }} · {{ t('priorityScheduling.group') }} {{ snapshot.group_id ?? '—' }} ·
          {{ t(`priorityScheduling.modes.${snapshot.mode}`) }} · {{ t('priorityScheduling.latencyPenaltyMode') }}
          {{ t(`priorityScheduling.latencyPenaltyModes.${snapshot.latency_penalty_mode || 'deprioritize'}`) }}
        </p>
        <p v-if="snapshot.evaluated_at && snapshot.evaluated_at !== snapshot.at" data-testid="priority-evaluated-at">
          {{ t('priorityScheduling.evaluatedAt') }} {{ formatTimestamp(snapshot.evaluated_at) }}
        </p>
        <p v-if="snapshot.history_observed_at">{{ t('priorityScheduling.historyObservedAt') }} {{ formatTimestamp(snapshot.history_observed_at) }}</p>
        <p>
          <template v-if="!scope">{{ performanceSource(snapshot, t) }} · </template>
          {{ t('priorityScheduling.window_minutes') }} {{ snapshot.window_minutes ?? '—' }} ·
          {{ t('priorityScheduling.configRevision') }} {{ snapshot.config_revision ?? '—' }}
          <template v-if="snapshot.history_window_end"> · {{ t('priorityScheduling.windowEnd') }} {{ formatTimestamp(snapshot.history_window_end) }}</template>
        </p>
      </div>
    </details>
  </section>
</template>

<style scoped>
.candidate-table { overflow-anchor: none; }
@media (min-width: 768px) {
  .candidate-table { max-height: min(32rem, 55dvh); overflow: auto; }
}
.candidate-table :deep(.table-record-field[data-field='performance']) { grid-template-columns: minmax(0, 1fr); }
.candidate-table :deep(.table-record-field[data-field='performance'] .performance-cell) { max-width: none; text-align: left; }
.candidate-table :deep(.badge) { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
</style>
