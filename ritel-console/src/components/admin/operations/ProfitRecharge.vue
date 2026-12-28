<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { readRechargeSummary, type RechargeQuery, type RechargeSummary } from '@/api/admin/profitOperations'
import AppHeading from '@/components/common/AppHeading.vue'
import DataTable from '@/components/common/DataTable.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import { useAuthStore } from '@/stores/auth'
import { browserTimezone, formatMoney, formatTimestamp } from '@/utils/consoleDisplay'
import ChannelCostRecords from './ChannelCostRecords.vue'
import UserRechargeRecords from './UserRechargeRecords.vue'
import RechargePagination from './RechargePagination.vue'
import TimePresetFilter from './TimePresetFilter.vue'
import type { Entry } from './reconciliation'
import { localRechargeTime } from './rechargeDisplay'
import { timeRange, type TimePreset } from './timeRange'

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const { t } = useI18n()
const auth = useAuthStore()
const metrics = ['income', 'cost', 'profit'] as const
const timezone = browserTimezone()
const columns = computed(() => [
  { key: 'channel_name', label: t('profitOps.costRecords.channel'), weight: 1.4 },
  ...metrics.map(key => ({ key, label: t(`profitOps.${key === 'profit' ? 'net' : key}`) })),
  { key: 'records', label: t('profitOps.details') },
])
const from = ref(''), until = ref('')
const activePreset = ref<TimePreset | null>(null)
const report = shallowRef<RechargeSummary>()
// The empty channel ID is the unassigned income row. Null means no drilldown.
const selected = ref<string | null>(null)
const selectedName = computed(() => selected.value
  ? report.value?.rows.find(row => row.channel_id === selected.value)?.channel_name || selected.value
  : t('profitOps.unassigned'))
const page = computed(() => selected.value ? report.value?.costs : report.value?.income)
const details = ref<HTMLElement>()
const invalid = ref(false), loading = ref(false)
type Request = { query: RechargeQuery; channel: string | null }
const failed = shallowRef<Request>()
let controller: AbortController | undefined
let trigger: HTMLElement | null = null

const { lazy, retry } = useTaskDialogs()
const RecordCheckDialog = lazy(() => import('./RecordCheckDialog.vue'))
const inspection = shallowRef<Entry>()
function inspect(entry: Entry) {
  if (auth.isAdmin && props.active && !loading.value && !inspection.value) inspection.value = entry
}
function closeInspection() {
  inspection.value = undefined
  retry.value = undefined
}
// The cash tab stays mounted, but the dialog is teleported outside the tab.
watch(() => props.active, closeInspection)
watch(() => auth.isAdmin, allowed => {
  closeInspection()
  controller?.abort()
  loading.value = false
  report.value = undefined
  failed.value = undefined
  selected.value = null
  if (allowed) preset('today')
})

function money(value: string | null) {
  return value && Number.isFinite(Number(value)) ? formatMoney(Number(value), 'CNY') : '—'
}
function tone(value: string) {
  if (Number(value)) return Number(value) > 0 ? 'text-[var(--ritel-leaf-deep)]' : 'text-[var(--ritel-danger)]'
}
function preset(key: TimePreset) {
  const { start, end } = timeRange(key)
  from.value = localRechargeTime(start)
  until.value = localRechargeTime(end)
  activePreset.value = key
  apply()
}
function apply() {
  const start = Date.parse(from.value), end = Date.parse(until.value)
  invalid.value = !(start >= 0 && end > start && end - start <= 32 * 86400000)
  if (invalid.value) { failed.value = undefined; return }
  void load({ channel: null, query: {
    from: new Date(start).toISOString(), until: new Date(end).toISOString(),
    page_size: 10, cost_page: 1, income_page: 1,
  } })
}
function drill(channel: string | null, number = 1, event?: Event) {
  if (!report.value || loading.value) return
  if (event) trigger = event.currentTarget as HTMLElement
  const { from, until } = report.value
  void load({ channel, query: {
    from, until, page_size: 10, income_page: channel ? 1 : number, cost_page: channel ? number : 1,
    ...(channel ? { cost_channel_id: channel } : {}),
  } })
}
function closeDetails() {
  closeInspection()
  selected.value = null
  failed.value = undefined
  trigger?.focus()
}
async function load(request: Request) {
  if (!auth.isAdmin) return
  closeInspection()
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  loading.value = true
  invalid.value = false
  failed.value = undefined
  try {
    const result = await readRechargeSummary(request.query, signal)
    if (signal.aborted) return
    if (!result?.summary || !Array.isArray(result.rows) || !result.costs || !result.income) throw new Error('Incomplete recharge summary')
    report.value = result
    selected.value = request.channel
    await nextTick()
    if (!signal.aborted && props.active) details.value?.focus()
  } catch {
    if (!signal.aborted) failed.value = request
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
onMounted(() => { if (auth.isAdmin) preset('today') })
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <TablePageLayout v-if="auth.isAdmin" data-testid="profit-cash">
    <template #filters>
      <div class="space-y-3">
        <TimePresetFilter :active="activePreset" :loading="loading" :label="t('userRecharges.period')"
          :user-id="auth.user?.id" :test-id="key => `cash-${key}`" @select="preset" />
        <FilterBar data-testid="cash-filters" @submit="apply">
          <label class="filter-bar-search text-sm">{{ t('fundsLedger.from') }}
            <input v-model="from" type="datetime-local" class="input mt-1 block w-full min-w-0" step="1" required @input="activePreset = null" />
          </label>
          <label class="filter-bar-search text-sm">{{ t('fundsLedger.until') }}
            <input v-model="until" type="datetime-local" class="input mt-1 block w-full min-w-0" step="1" required @input="activePreset = null" />
          </label>
          <button class="btn btn-tonal self-end" :disabled="loading">{{ t('profitOps.apply') }}</button>
          <template #tools>
            <RefreshButton :spinning="loading" :disabled="loading" :label="t('profitOps.refresh')" @click="report ? drill(selected, selected === null ? 1 : page?.page) : apply()" />
          </template>
        </FilterBar>
        <p class="text-sm text-ink-muted">{{ t('fundsLedger.timezone', { timezone }) }}</p>
      </div>
    </template>
    <template #table>
      <div class="open-page" :aria-busy="loading">
        <p v-if="loading" role="status" class="text-sm text-ink-muted">{{ t('fundsLedger.loading') }}</p>
        <div v-else-if="invalid || failed" role="alert" class="flex flex-wrap items-center gap-3 text-sm text-[var(--ritel-danger)]">
          {{ t(invalid ? 'profitOps.invalidRange' : 'profitOps.cashError') }}
          <button v-if="failed" class="btn btn-secondary" @click="load(failed)">{{ t('common.retry') }}</button>
        </div>
        <template v-if="report">
          <section class="card card-tone-primary space-y-3 p-6" data-testid="cash-totals">
            <dl class="grid gap-4 sm:grid-cols-3" :aria-label="t('profitOps.total')">
              <div v-for="key in metrics" :key="key" class="min-w-0">
                <dt>{{ t(`profitOps.${key}`) }}<span v-if="!report.summary.complete && key !== 'cost'"> · {{ t('fundsLedger.knownOnly') }}</span></dt>
                <dd class="ritel-number-display mt-1 break-words text-2xl tabular-nums" :class="key === 'profit' && tone(report.summary.profit)"
                  :data-summary="key" :title="report.summary[key]">{{ money(report.summary[key]) }}</dd>
              </div>
            </dl>
            <p class="text-sm">{{ formatTimestamp(report.from) }} — {{ formatTimestamp(report.until) }} · {{ report.currency }} · {{ t('fundsLedger.updated', { time: formatTimestamp(report.queried_at) }) }}</p>
            <p v-if="report.summary.unknown_income" class="text-sm">{{ t('fundsLedger.unknownIncome', { count: report.summary.unknown_income }) }}</p>
            <p v-if="report.summary.refunded_orders" class="text-sm">{{ t('fundsLedger.refundNote', { count: report.summary.refunded_orders }) }}</p>
          </section>
          <section class="min-w-0 space-y-3">
            <AppHeading>{{ t('profitOps.breakdown') }}</AppHeading>
            <p class="text-sm text-ink-muted">{{ t('profitOps.allocation') }}</p>
            <DataTable :columns="columns" :data="report.rows" row-key="channel_id" column-order-key="profit-cash">
              <template #cell-channel_name="{ row }">
                <span class="font-medium [overflow-wrap:anywhere]">{{ row.channel_name || row.channel_id || t('profitOps.unassigned') }}</span>
                <span v-if="row.channel_id" class="cell-note">{{ row.channel_id }}</span>
              </template>
              <template #cell-income="{ value }">{{ money(value) }}</template>
              <template #cell-cost="{ row }">{{ row.channel_id ? money(row.cost) : '—' }}</template>
              <template #cell-profit="{ value }"><span class="tabular-nums" :class="tone(value)">{{ money(value) }}</span></template>
              <template #cell-records="{ row }">
                <button type="button" class="btn btn-ghost btn-sm" :disabled="loading" :aria-expanded="selected === row.channel_id"
                  :aria-label="`${t('profitOps.details')} · ${row.channel_name || row.channel_id || t('profitOps.unassigned')}`"
                  data-testid="cash-drill" @click="drill(row.channel_id, 1, $event)">{{ t('profitOps.details') }} ({{ row.records }})</button>
              </template>
              <template #empty><EmptyState :title="t('fundsLedger.empty')" /></template>
            </DataTable>
          </section>
          <section v-if="selected !== null && page" ref="details" tabindex="-1" class="min-w-0 space-y-3" data-testid="cash-details">
            <header class="flex flex-wrap items-center justify-between gap-2">
              <AppHeading class="[overflow-wrap:anywhere]">{{ t(selected ? 'fundsLedger.costDetails' : 'fundsLedger.incomeDetails') }} · {{ selectedName }}</AppHeading>
              <button class="btn btn-secondary" :disabled="loading" @click="closeDetails">{{ t('common.close') }}</button>
            </header>
            <ChannelCostRecords v-if="selected" ledger :rows="report.costs.items" :loading="loading" @inspect="inspect" />
            <UserRechargeRecords v-else ledger :page="report.income.page" :rows="report.income.items" :loading="loading" @inspect="inspect" />
            <RechargePagination :data="page" label="fundsLedger.page" :loading="loading" @page="drill(selected, $event)" />
          </section>
          <details class="card p-6">
            <summary class="font-semibold">{{ t('profitOps.method') }}</summary>
            <div class="mt-3 space-y-2 text-sm text-ink-muted">
              <p>{{ t('profitOps.cashFormula') }}</p>
              <p v-if="report.summary.book_value_income">{{ t('fundsLedger.bookValue', { count: report.summary.book_value_income }) }}</p>
              <p v-if="report.unlinked_legacy_card_orders">{{ t('fundsLedger.legacyCards', { count: report.unlinked_legacy_card_orders }) }}</p>
            </div>
          </details>
        </template>
      </div>
    </template>
  </TablePageLayout>
  <template v-if="inspection && active && auth.isAdmin">
    <RecordCheckDialog :entry="inspection" @close="closeInspection" />
    <DialogLoadError v-if="retry" @retry="retry" @close="closeInspection" />
  </template>
</template>
