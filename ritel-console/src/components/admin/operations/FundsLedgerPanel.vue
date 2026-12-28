<template>
  <section class="open-page min-w-0" data-testid="funds-ledger">
    <header class="flex items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <AppHeading>{{ t('accountOps.desk.summary') }}</AppHeading>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.fundsLedger" :user-id="auth.user?.id" />
        <span class="text-sm text-ink-muted">{{ t('fundsLedger.unit') }}</span>
      </div>
      <RefreshButton :spinning="loading" :disabled="loading" @click="refresh" />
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
    <div v-if="invalid || failedQuery" role="alert" class="flex flex-wrap items-center gap-3 text-sm text-[var(--ritel-danger)]">
      {{ t(invalid ? 'fundsLedger.invalid' : result ? 'fundsLedger.failed' : 'accountOps.desk.loadFailed') }}
      <button v-if="failedQuery" type="button" class="btn btn-secondary" @click="load(failedQuery)">{{ t('common.retry') }}</button>
    </div>
    <div v-if="loading" role="status" class="flex items-center gap-2 text-sm text-ink-muted">
      <LoadingSpinner size="sm" />{{ t('fundsLedger.loading') }}
    </div>
    <template v-if="result">
      <div class="card card-tone-primary space-y-4 p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="funds-applied-range">
          <span>{{ formatTimestamp(result.from) }} — {{ formatTimestamp(result.until) }}</span>
          <span>{{ t('fundsLedger.updated', { time: formatTimestamp(result.queried_at) }) }}</span>
        </div>
        <dl class="grid gap-4 min-[370px]:grid-cols-2 xl:grid-cols-4">
          <div v-for="key in summaryKeys" :key="key" class="min-w-0">
            <dt class="text-sm">{{ t(`fundsLedger.${key}`) }}</dt>
            <dd class="ritel-number-display mt-1 break-words text-xl tabular-nums sm:text-2xl" :data-summary="key">
              {{ key === 'margin' ? percent(result.summary.margin) : `¥ ${rechargeAmount(result.summary[key])}` }}
            </dd>
          </div>
        </dl>
        <div v-if="!result.summary.complete || result.summary.refunded_orders" class="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <span v-if="!result.summary.complete">{{ t('fundsLedger.knownOnly') }} · {{ t('accountOps.desk.excluded', { count: result.summary.unknown_income }) }}</span>
          <span v-if="result.summary.refunded_orders">{{ t('accountOps.desk.refundCount', { count: result.summary.refunded_orders }) }}</span>
        </div>
      </div>
      <div id="funds-details" class="min-w-0 space-y-3">
        <SegmentedControl v-model="side" :label="t('accountOps.desk.ledger')" :options="sides" test-id-prefix="ledger-side" />
        <section v-show="side === 'income'" class="min-w-0 space-y-3" data-testid="funds-income" :aria-label="t('fundsLedger.incomeDetails')">
          <UserRechargeRecords ledger :rows="result.income.items" :loading="loading" @inspect="emit('inspect', $event)" />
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
          <p>{{ t('fundsLedger.formula') }}</p>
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
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useWindowSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { readFundsLedger, type FundsLedgerQuery, type FundsLedgerSnapshot } from '@/api/admin/fundsLedger'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import type { Entry } from './reconciliation'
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

const props = withDefaults(defineProps<{ active?: boolean; revision?: number }>(), { active: true })
const emit = defineEmits<{ inspect: [entry: Entry] }>()
const { t } = useI18n()
const side = ref<'income' | 'costs'>('income')
const sides = computed(() => [
  { value: 'income' as const, label: `${t('accountOps.desk.credits')} · ${result.value?.income.total}` },
  { value: 'costs' as const, label: `${t('accountOps.desk.debits')} · ${result.value?.costs.total}` },
])
let loadedRevision = props.revision
const { width } = useWindowSize()
const auth = useAuthStore()
const timezone = browserTimezone()
const summaryKeys = ['income', 'cost', 'profit', 'margin'] as const
const activePreset = ref<TimePreset | null>('thisMonth')
const from = ref('')
const until = ref('')
const loading = ref(false)
const invalid = ref(false)
const result = shallowRef<FundsLedgerSnapshot | null>(null)
const applied = shallowRef<FundsLedgerQuery | null>(null)
const failedQuery = shallowRef<FundsLedgerQuery | null>(null)
let controller: AbortController | undefined

function percent(value: string | null) { return value === null ? '—' : Number(value).toFixed(2) + '%' }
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
    failedQuery.value = null
    return
  }
  await load({ from: start.toISOString(), until: end.toISOString(), income_page: 1, cost_page: 1, page_size: 20 })
}
async function load(query: FundsLedgerQuery) {
  if (!props.active || loading.value) return
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  loading.value = true
  invalid.value = false
  failedQuery.value = null
  try {
    const next = await readFundsLedger(query, signal)
    if (signal.aborted) return
    result.value = next
    applied.value = query
    loadedRevision = props.revision
  } catch {
    if (!signal.aborted) failedQuery.value = query
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
function page(key: 'income_page' | 'cost_page', next: number) {
  if (applied.value && !loading.value) void load({ ...applied.value, [key]: next })
}
function refresh() {
  if (loading.value) return
  if (failedQuery.value) return load(failedQuery.value)
  if (!applied.value) return apply()
  if (!activePreset.value) return load(applied.value)
  const { start, end } = presetRange(activePreset.value)
  return load({ ...applied.value, from: start.toISOString(), until: end.toISOString() })
}
watch(() => props.active, active => {
  if (!active) {
    controller?.abort()
    loading.value = false
  } else if (!result.value || props.revision !== loadedRevision) void refresh()
})
onMounted(() => { if (props.active) void apply() })
onBeforeUnmount(() => controller?.abort())
defineExpose({ refresh })
</script>
