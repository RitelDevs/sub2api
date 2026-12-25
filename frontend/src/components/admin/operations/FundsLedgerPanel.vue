<template>
  <section class="open-page min-w-0" data-testid="funds-ledger">
    <header class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <AppHeading>{{ t('fundsLedger.title') }}</AppHeading>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.fundsLedger" :user-id="auth.user?.id" />
      </div>
      <span class="text-sm text-ink-muted">{{ t('fundsLedger.unit') }}</span>
    </header>
    <div class="space-y-3">
      <div class="flex flex-wrap items-center gap-2" role="group" :aria-label="t('userRecharges.period')" data-testid="funds-time-presets">
        <template v-for="preset in presets" :key="preset">
          <button type="button" class="chip" :aria-pressed="activePreset === preset" :data-on="activePreset === preset"
            :data-testid="`funds-${preset}`" :disabled="loading" @click="setPreset(preset)">{{ t(`profitOps.${preset}`) }}</button>
          <NewFeatureBadge v-if="preset === 'today'" :notice-id="NEW_FEATURE_NOTICES.profitOperationsToday" :user-id="auth.user?.id" />
        </template>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.profitOperationsTimeRanges" :user-id="auth.user?.id" />
      </div>
      <FilterBar data-testid="funds-query" @submit="apply">
        <label class="filter-bar-search text-sm">{{ t('fundsLedger.from') }}
          <input v-model="from" type="datetime-local" step="1" required class="input mt-1 block w-full min-w-0" data-testid="funds-from" @input="activePreset = null" />
        </label>
        <label class="filter-bar-search text-sm">{{ t('fundsLedger.until') }}
          <input v-model="until" type="datetime-local" step="1" required class="input mt-1 block w-full min-w-0" data-testid="funds-until" @input="activePreset = null" />
        </label>
        <button type="submit" class="btn btn-tonal self-end" :disabled="loading">{{ t('profitOps.apply') }}</button>
      </FilterBar>
      <p class="text-sm text-ink-muted">{{ t('fundsLedger.timezone', { timezone }) }}</p>
    </div>
    <div v-if="invalid || failedQuery" role="alert" class="flex flex-wrap items-center gap-3 text-sm text-[var(--ritel-danger)]">
      {{ t(invalid ? 'fundsLedger.invalid' : 'fundsLedger.failed') }}
      <button v-if="failedQuery" type="button" class="btn btn-secondary" @click="load(failedQuery)">{{ t('common.retry') }}</button>
    </div>
    <div v-if="loading" role="status" class="flex items-center gap-2 text-sm text-ink-muted">
      <LoadingSpinner size="sm" />{{ t('fundsLedger.loading') }}
    </div>
    <template v-if="result">
      <div class="card card-tone-primary space-y-4 p-6">
        <dl class="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <div v-for="key in summaryKeys" :key="key" class="min-w-0">
            <dt class="text-sm">{{ t(`fundsLedger.${key}`) }}<span v-if="!result.summary.complete && key !== 'cost'"> · {{ t('fundsLedger.knownOnly') }}</span></dt>
            <dd class="ritel-number-display mt-1 break-words text-2xl tabular-nums" :data-summary="key">
              {{ key === 'margin' ? percent(result.summary.margin) : `¥ ${rechargeAmount(result.summary[key])}` }}
            </dd>
          </div>
        </dl>
        <p class="text-sm" data-testid="funds-applied-range">
          {{ formatTimestamp(result.from) }} — {{ formatTimestamp(result.until) }} · {{ t('fundsLedger.updated', { time: formatTimestamp(result.queried_at) }) }}
        </p>
        <p v-if="result.summary.unknown_income" class="text-sm">{{ t('fundsLedger.unknownIncome', { count: result.summary.unknown_income }) }}</p>
        <p v-if="result.summary.refunded_orders" class="text-sm">{{ t('fundsLedger.refundNote', { count: result.summary.refunded_orders }) }}</p>
      </div>
      <section class="min-w-0 space-y-3" data-testid="funds-income">
        <AppHeading variant="subsection">{{ t('fundsLedger.incomeDetails') }}</AppHeading>
        <UserRechargeRecords ledger :rows="result.income.items" :loading="loading" />
        <RechargePagination :data="result.income" label="fundsLedger.page" :loading="loading" @page="page('income_page', $event)" />
      </section>
      <section class="min-w-0 space-y-3" data-testid="funds-costs">
        <AppHeading variant="subsection">{{ t('fundsLedger.costDetails') }}</AppHeading>
        <ChannelCostRecords ledger :rows="result.costs.items" :loading="loading" />
        <RechargePagination :data="result.costs" label="fundsLedger.page" :loading="loading" @page="page('cost_page', $event)" />
      </section>
      <details class="card p-6">
        <summary class="font-semibold">{{ t('profitOps.method') }}</summary>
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
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { readFundsLedger, type FundsLedgerQuery, type FundsLedgerSnapshot } from '@/api/admin/fundsLedger'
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

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const { t } = useI18n()
const auth = useAuthStore()
const timezone = browserTimezone()
const presets = ['today', 'yesterday', 'thisWeek', 'lastWeek', 'last24h', 'last48h', 'thisMonth', 'lastMonth'] as const
const summaryKeys = ['income', 'cost', 'profit', 'margin'] as const
const activePreset = ref<typeof presets[number] | null>(null)
const from = ref('')
const until = ref('')
const loading = ref(false)
const invalid = ref(false)
const result = shallowRef<FundsLedgerSnapshot | null>(null)
const applied = shallowRef<FundsLedgerQuery | null>(null)
const failedQuery = shallowRef<FundsLedgerQuery | null>(null)
let controller: AbortController | undefined

function percent(value: string | null) { return value === null ? '—' : Number(value).toFixed(2) + '%' }
function setPreset(preset: typeof presets[number], submit = true) {
  let end = new Date()
  let start = new Date(end)
  start.setHours(0, 0, 0, 0)
  switch (preset) {
    case 'yesterday':
      end = new Date(start)
      start.setDate(start.getDate() - 1)
      break
    case 'thisWeek':
    case 'lastWeek':
      start.setDate(start.getDate() - (start.getDay() + 6) % 7)
      if (preset === 'lastWeek') {
        end = new Date(start)
        start.setDate(start.getDate() - 7)
      }
      break
    case 'last24h':
    case 'last48h':
      start = new Date(end.getTime() - (preset === 'last24h' ? 24 : 48) * 3_600_000)
      break
    case 'thisMonth':
    case 'lastMonth':
      start.setDate(1)
      if (preset === 'lastMonth') {
        end = new Date(start)
        start.setMonth(start.getMonth() - 1)
      }
      break
  }
  activePreset.value = preset
  from.value = localRechargeTime(start)
  until.value = localRechargeTime(end)
  if (submit) void apply()
}
setPreset('thisMonth', false)

async function apply() {
  const start = new Date(from.value)
  const end = new Date(until.value)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start.getFullYear() < 1970 || start >= end) {
    invalid.value = true
    failedQuery.value = null
    return
  }
  await load({ from: start.toISOString(), until: end.toISOString(), income_page: 1, cost_page: 1, page_size: 20 })
}
async function load(query: FundsLedgerQuery) {
  if (!props.active) return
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
  } catch {
    if (!signal.aborted) failedQuery.value = query
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
function page(key: 'income_page' | 'cost_page', next: number) {
  if (applied.value && !loading.value) void load({ ...applied.value, [key]: next })
}
function refresh() { return applied.value ? load(applied.value) : apply() }
watch(() => props.active, active => {
  if (!active) {
    controller?.abort()
    loading.value = false
  } else if (!result.value) void refresh()
})
onMounted(() => { if (props.active) void apply() })
onBeforeUnmount(() => controller?.abort())
defineExpose({ refresh })
</script>
