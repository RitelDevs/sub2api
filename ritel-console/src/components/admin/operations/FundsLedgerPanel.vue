<template>
  <section class="open-page min-w-0" data-testid="funds-ledger">
    <header class="flex items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <AppHeading>{{ t('accountOps.desk.summary') }}</AppHeading>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.fundsLedger" :user-id="auth.user?.id" />
        <span class="text-sm text-ink-muted">{{ t('accountOps.desk.ledgerUnit') }}</span>
      </div>
      <RefreshButton class="shrink-0" :spinning="loading" :disabled="loading" @click="refresh" />
    </header>
    <details class="space-y-2" :open="width >= 768">
      <summary class="flex-wrap gap-x-2 text-sm">
        <span class="font-medium">{{ t(activePreset ? `profitOps.${activePreset}` : 'accountOps.desk.custom') }}</span>
        <span class="text-ink-muted">{{ timezone }}</span>
      </summary>
      <TimePresetFilter data-testid="funds-time-presets" :label="t('userRecharges.period')" :active="activePreset"
        :loading="loading" :user-id="auth.user?.id" :test-id="preset => `funds-${preset}`" @select="setPreset" />
      <details class="text-sm text-ink-muted">
        <summary class="py-3">{{ t('accountOps.desk.custom') }}</summary>
        <FilterBar data-testid="funds-query" @submit="apply">
          <label class="filter-bar-search">{{ t('fundsLedger.from') }}
            <input v-model="from" type="datetime-local" step="1" required class="input mt-1 block w-full min-w-0" data-testid="funds-from" @input="activePreset = null" />
          </label>
          <label class="filter-bar-search">{{ t('fundsLedger.until') }}
            <input v-model="until" type="datetime-local" step="1" required class="input mt-1 block w-full min-w-0" data-testid="funds-until" @input="activePreset = null" />
          </label>
          <button type="submit" class="btn btn-tonal self-end" :disabled="loading">{{ t('profitOps.apply') }}</button>
        </FilterBar>
      </details>
    </details>
    <p v-if="invalid" role="alert" class="text-sm text-[var(--ritel-danger)]">{{ t('fundsLedger.invalid') }}</p>
    <div v-if="failedQuery" role="alert" data-testid="range-error" class="flex flex-wrap items-center gap-3 text-sm text-[var(--ritel-danger)]">
      <span>{{ t('accountOps.desk.rangeFailed', { range: periodName(failedQuery) }) }}</span>
      <span v-if="applied">{{ t('accountOps.desk.stillShowing', { range: periodName(applied) }) }}</span>
      <button type="button" class="btn btn-secondary" :disabled="loading" @click="load(failedQuery)">{{ t('common.retry') }}</button>
    </div>
    <div v-if="failedPage" role="alert" data-testid="page-error" class="flex flex-wrap items-center gap-3 text-sm text-[var(--ritel-danger)]">
      {{ t('fundsLedger.failed') }}
      <button type="button" class="btn btn-secondary" :disabled="loading" @click="load(failedPage)">{{ t('common.retry') }}</button>
    </div>
    <div v-if="loading" role="status" class="flex items-center gap-2 text-sm text-ink-muted">
      <LoadingSpinner size="sm" />{{ t('fundsLedger.loading') }}
    </div>
    <div v-if="receipt" role="status" class="flex flex-wrap items-center gap-3 text-sm" data-testid="ledger-receipt">
      <StatusBadge status="success" :label="t('accountOps.desk.saved')" />
      <span>{{ clockTime(receipt.recharged_at) }} · {{ t(`accountOps.desk.${receiptScope}`) }}</span>
      <button type="button" class="btn btn-tonal btn-sm" data-testid="inspect-receipt" @click="emit('inspect', { row: receipt, ledger: false })">
        {{ t('accountOps.desk.receiptReview') }}
      </button>
    </div>
    <template v-if="result">
      <section class="card card-tone-primary space-y-4 p-5 sm:p-6" data-testid="ledger-summary" :aria-label="t('accountOps.desk.summary')">
        <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm" data-testid="funds-applied-range">
          <span><strong v-if="applied?.preset">{{ t(`profitOps.${applied.preset}`) }} · </strong>{{ clockTime(result.from) }} — {{ clockTime(result.until) }}</span>
          <span>{{ t('fundsLedger.updated', { time: formatTimestamp(result.queried_at) }) }}</span>
        </div>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <StatusBadge v-if="!result.summary.complete" status="partial" tone="warning" :label="t('accountOps.desk.incomplete')" />
          <strong>{{ t('accountOps.desk.noDeduction') }}</strong>
          <span v-if="result.summary.book_value_income">{{ t('accountOps.desk.basis', { count: result.summary.book_value_income }) }}</span>
          <span v-if="result.unlinked_legacy_card_orders">{{ t('accountOps.desk.legacy', { count: result.unlinked_legacy_card_orders }) }}</span>
        </div>
        <dl class="grid gap-4 min-[370px]:grid-cols-2 xl:grid-cols-4">
          <div v-for="item in metrics" :key="item.key" class="min-w-0">
            <dt class="text-sm">{{ t(`accountOps.desk.${item.label}`) }}</dt>
            <dd class="mt-1 break-words tabular-nums" :class="item.primary ? 'ritel-number-display text-xl sm:text-2xl' : 'font-medium sm:text-lg'" :data-summary="item.key">
              {{ item.key === 'margin' ? percent(result.summary.margin) : `¥ ${rechargeAmount(result.summary[item.key])}` }}
            </dd>
            <dd v-if="item.key === 'margin' && result.summary.margin === null" class="text-sm">{{ t('accountOps.desk.zeroBase') }}</dd>
          </div>
        </dl>
        <div v-if="result.summary.unknown_income || result.summary.refunded_orders" class="review-actions flex flex-wrap items-center gap-2">
          <button v-if="result.summary.unknown_income" type="button" class="btn btn-secondary btn-sm max-w-full whitespace-normal" :disabled="loading || !active"
            data-testid="review-excluded" @click="reviewPage('missing')">
            <Icon name="search" size="sm" />{{ t('accountOps.desk.excluded', { count: result.summary.unknown_income }) }}
            <span class="sr-only">{{ t('accountOps.desk.reviewPage') }}</span>
          </button>
          <button v-if="result.summary.refunded_orders" type="button" class="btn btn-secondary btn-sm max-w-full whitespace-normal" :disabled="loading || !active"
            data-testid="review-refunds" @click="reviewPage('withAmount')">
            <Icon name="search" size="sm" />{{ t('accountOps.desk.refundCount', { count: result.summary.refunded_orders }) }}
            <span class="sr-only">{{ t('accountOps.desk.reviewPage') }}</span>
          </button>
        </div>
      </section>
      <div id="funds-details" class="min-w-0 space-y-3">
        <SegmentedControl v-model="side" :label="t('accountOps.desk.ledger')" :options="sides" test-id-prefix="ledger-side" />
        <section v-show="side === 'income'" class="min-w-0 space-y-3" data-testid="funds-income" :aria-label="t('fundsLedger.incomeDetails')">
          <UserRechargeRecords ref="recharges" v-model:scope="scope" ledger :page="result.income.page" :rows="result.income.items" :loading="loading" @inspect="emit('inspect', $event)" />
          <RechargePagination :data="result.income" label="fundsLedger.page" :loading="loading" @page="page('income_page', $event)" />
        </section>
        <section v-show="side === 'costs'" class="min-w-0 space-y-3" data-testid="funds-costs" :aria-label="t('fundsLedger.costDetails')">
          <p class="text-sm text-ink-muted">{{ t('accountOps.desk.readOnly') }} · {{ t('accountOps.desk.noFx') }}</p>
          <ChannelCostRecords ledger :rows="result.costs.items" :loading="loading" @inspect="emit('inspect', $event)" />
          <RechargePagination :data="result.costs" label="fundsLedger.page" :loading="loading" @page="page('cost_page', $event)" />
        </section>
      </div>
      <details>
        <summary class="py-3 font-semibold">{{ t('profitOps.method') }}</summary>
        <div class="mt-3 space-y-2 text-sm text-ink-muted">
          <p>{{ t('accountOps.desk.ledgerFormula') }}</p>
          <p>{{ t('accountOps.desk.noFx') }}</p>
          <p v-if="result.summary.refunded_orders">{{ t('accountOps.desk.refundBasis') }}</p>
          <p v-if="result.summary.book_value_income">{{ t('fundsLedger.bookValue', { count: result.summary.book_value_income }) }}</p>
          <p v-if="result.unlinked_legacy_card_orders">{{ t('fundsLedger.legacyCards', { count: result.unlinked_legacy_card_orders }) }}</p>
        </div>
      </details>
    </template>
  </section>
</template>

<script setup lang="ts">
import TimePresetFilter from './TimePresetFilter.vue'
import { timeRange, type TimePreset } from './timeRange'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useWindowSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import type { ChannelCostRecord } from '@/api/admin/channelCostRecords'
import { readFundsLedger, type FundsLedgerQuery, type FundsLedgerSnapshot } from '@/api/admin/fundsLedger'
import Icon from '@/components/icons/Icon.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import type { Entry, RechargeScope } from './reconciliation'
import AppHeading from '@/components/common/AppHeading.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import { browserTimezone, formatTimestamp } from '@/utils/consoleDisplay'
import ChannelCostRecords from './ChannelCostRecords.vue'
import RechargePagination from './RechargePagination.vue'
import UserRechargeRecords from './UserRechargeRecords.vue'
import { localRechargeTime, rechargeAmount } from './rechargeDisplay'

const props = withDefaults(defineProps<{ active?: boolean; revision?: number; receipt?: ChannelCostRecord | null }>(), { active: true })
const emit = defineEmits<{ inspect: [entry: Entry] }>()
const { t } = useI18n()
const side = ref<'income' | 'costs'>('income')
const sides = computed(() => [
  { value: 'income' as const, label: `${t('accountOps.desk.credits')} · ${result.value?.income.total}` },
  { value: 'costs' as const, label: `${t('accountOps.desk.debits')} · ${result.value?.costs.total}` },
])
const loadedRevision = ref(props.revision)
const { width } = useWindowSize()
const auth = useAuthStore()
const timezone = browserTimezone()
const metrics = [
  { key: 'income', label: 'included', primary: true },
  { key: 'cost', label: 'costs', primary: true },
  { key: 'profit', label: 'difference', primary: false },
  { key: 'margin', label: 'share', primary: false },
] as const
const recharges = ref<InstanceType<typeof UserRechargeRecords>>()
const scope = ref<RechargeScope>('all')
async function reviewPage(filter: 'missing' | 'withAmount') {
  if (!props.active || loading.value) return
  side.value = 'income'
  scope.value = filter
  await nextTick()
  if (props.active && side.value === 'income' && scope.value === filter) recharges.value?.focusFilter()
}
const activePreset = ref<TimePreset | null>('thisMonth')
const from = ref('')
const until = ref('')
const loading = ref(false)
const invalid = ref(false)
const result = shallowRef<FundsLedgerSnapshot | null>(null)
// The editor may have unsent changes. Carry the submitted preset with each read,
// separately from the HTTP params, so a retry and a live refresh can differ.
type Selection = { query: FundsLedgerQuery; preset: TimePreset | null; paging?: boolean }
function clockTime(iso: string) {
  const date = new Date(iso)
  return Number.isFinite(date.getTime()) ? localRechargeTime(date).replace('T', ' ') : '—'
}
function periodName({ preset, query }: Selection) {
  return preset ? t(`profitOps.${preset}`) : `${clockTime(query.from)} — ${clockTime(query.until)}`
}
const applied = shallowRef<Selection | null>(null)
const failedQuery = shallowRef<Selection | null>(null)
const failedPage = shallowRef<Selection | null>(null)
let inFlight: Selection | null = null
const receiptScope = computed(() => {
  const snapshot = result.value
  if (!snapshot || loadedRevision.value !== props.revision) return 'receiptStale'
  // The server filters on recharged_at, not created_at or queried_at.
  const at = Date.parse(props.receipt?.recharged_at ?? '')
  return at >= Date.parse(snapshot.from) && at < Date.parse(snapshot.until) ? 'receiptInside' : 'receiptOutside'
})
let controller: AbortController | undefined

function percent(value: string | null) { return value === null ? '—' : rechargeAmount(value) + '%' }
function setPreset(preset: TimePreset) {
  if (loading.value) return
  activePreset.value = preset
  void apply()
}
// Keep the preset's actual exclusive end. The editor only displays seconds, so
// reparsing it could exclude costs registered earlier in this same second.
function presetRange(preset: TimePreset) {
  const range = timeRange(preset)
  from.value = localRechargeTime(range.start)
  until.value = localRechargeTime(range.end)
  return range
}
async function apply() {
  if (loading.value) return
  const { start, end } = activePreset.value ? presetRange(activePreset.value)
    : { start: new Date(from.value), end: new Date(until.value) }
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start.getFullYear() < 1970 || start >= end) {
    invalid.value = true
    return
  }
  await load({
    preset: activePreset.value,
    query: { from: start.toISOString(), until: end.toISOString(), income_page: 1, cost_page: 1, page_size: 20 },
  })
}
async function load(selection: Selection) {
  if (!props.active || loading.value) return
  const { query } = selection
  const revision = props.revision
  controller?.abort()
  inFlight = selection
  controller = new AbortController()
  const { signal } = controller
  loading.value = true
  // Paging belongs to the last successful period. Its success or failure must
  // never acknowledge a failed request to switch to a different period.
  if (!selection.paging) invalid.value = false
  try {
    const next = await readFundsLedger(query, signal)
    if (signal.aborted) return
    if (!selection.paging) failedQuery.value = null
    failedPage.value = null
    const previous = applied.value
    if (previous?.preset !== selection.preset || (!selection.preset &&
      (previous.query.from !== query.from || previous.query.until !== query.until))) scope.value = 'all'
    result.value = next
    applied.value = { query, preset: selection.preset }
    loadedRevision.value = revision
  } catch {
    if (signal.aborted) return
    if (selection.paging) failedPage.value = selection
    else {
      failedQuery.value = selection
      failedPage.value = null
    }
  } finally {
    if (!signal.aborted) {
      loading.value = false
      inFlight = null
    }
  }
}
function page(key: 'income_page' | 'cost_page', next: number) {
  if (!applied.value || loading.value) return
  const { query, preset } = applied.value
  void load({ preset, paging: true, query: { ...query, [key]: next } })
}
function refresh() {
  if (loading.value) return
  // A pending range switch takes precedence over paging the older snapshot.
  const switching = inFlight && !inFlight.paging ? inFlight : failedQuery.value
  const selection = switching ?? inFlight ?? failedPage.value ?? applied.value
  if (!selection) return apply()
  const { query, preset } = selection
  if (!preset || preset === 'yesterday' || preset === 'lastWeek' || preset === 'lastMonth') return load({ query, preset })
  const { start, end } = activePreset.value === preset ? presetRange(preset) : timeRange(preset)
  return load({ preset, query: { ...query, from: start.toISOString(), until: end.toISOString() } })
}
watch(() => props.active, active => {
  if (!active) {
    controller?.abort()
    loading.value = false
  } else if (inFlight && props.revision === loadedRevision.value) {
    // Resume interrupted paging against its own range, preserving any range error.
    void load(inFlight)
  } else if (!result.value || props.revision !== loadedRevision.value) void refresh()
})
onMounted(() => { if (props.active) void apply() })
onBeforeUnmount(() => controller?.abort())
defineExpose({ refresh })
</script>

<style scoped>
@media (max-width: 600px) {
  .review-actions .btn { padding-inline: 10px; gap: 6px; font-size: .875rem; }
}
</style>
