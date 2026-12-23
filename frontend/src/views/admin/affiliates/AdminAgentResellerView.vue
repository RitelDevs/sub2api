<template>
  <AppLayout :title="t('agentReseller.admin.title')">
    <div class="space-y-5 [overflow-wrap:anywhere]">
      <div class="grid grid-cols-1 gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <section class="card min-w-0 p-4">
          <form class="flex items-center gap-1" @submit.prevent="loadAgents">
            <input v-model="search" type="search" class="input min-w-0" :aria-label="t('agentReseller.admin.search')" :placeholder="t('agentReseller.admin.search')" />
            <button class="btn btn-ghost btn-icon shrink-0" :aria-label="t('common.search')"><Icon name="search" /></button>
          </form>
          <div class="segmented mt-3 max-h-60 overflow-y-auto xl:max-h-[70vh]">
            <button v-for="profile in profiles" :key="profile.user_id" class="is-interactive px-4 py-3 text-left" :data-selected="selected?.user_id === profile.user_id" :aria-pressed="selected?.user_id === profile.user_id" :disabled="saving" @click="selectAgent(profile)">
              <PersonCell :name="profile.username" :email="profile.email" :meta="`#${profile.user_id}`" :size="32">
                <template #badge><span class="badge" :class="profile.is_agent ? 'badge-success' : 'badge-gray'">{{ t(profile.is_agent ? 'agentReseller.admin.agent' : 'agentReseller.admin.customer') }}</span></template>
              </PersonCell>
            </button>
          </div>
          <div v-if="searching" class="flex justify-center py-4"><LoadingSpinner /></div>
          <button v-else-if="searchFailed" class="btn btn-secondary" @click="loadAgents">{{ t('common.retry') }}</button>
          <EmptyState v-else-if="!profiles.length" :title="t('agentReseller.admin.empty')" />
        </section>

        <div v-if="selected" class="agent-detail min-w-0 space-y-5">
          <div v-if="loading && !loaded" class="flex justify-center py-4"><LoadingSpinner /></div>
          <button v-else-if="!loaded" class="btn btn-secondary" @click="loadAgentData">{{ t('common.retry') }}</button>
          <section class="card card-tone-blue flex flex-wrap items-center justify-between gap-4 p-5">
            <PersonCell :name="selected.username" :email="selected.email" :meta="`#${selected.user_id}`" />
            <label class="flex items-center gap-3 text-sm"><span>{{ t('agentReseller.admin.agentEnabled') }}</span><Toggle :disabled="saving || loading" :model-value="selected.is_agent" @update:model-value="toggleAgent" /></label>
          </section>

          <section v-if="loaded" class="card min-w-0 space-y-4 p-5">
            <div class="flex flex-wrap items-end justify-between gap-3">
              <div><AppHeading>{{ t('agentReseller.admin.groupsTitle') }}</AppHeading><p class="mt-1 text-xs text-ink-muted">{{ t('agentReseller.admin.groupsHint') }}</p></div>
              <div class="grid w-full min-w-0 grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
                <label class="min-w-0 text-xs text-ink-muted">{{ t('agentReseller.admin.group') }}
                  <select v-model.number="newGroupId" class="input mt-1 w-full min-w-0"><option :value="0">{{ t('agentReseller.admin.chooseGroup') }}</option><option v-for="g in availableGroups" :key="g.id" :value="g.id">{{ g.name }}</option></select>
                </label>
                <label class="min-w-0 text-xs text-ink-muted">{{ t('agentReseller.admin.purchaseMultiplier') }}
                  <input v-model.number="newPurchaseRate" class="input mt-1 w-full min-w-0" type="number" min="0" max="100" step="0.000001" :aria-label="t('agentReseller.admin.purchaseMultiplier')" />
                </label>
                <button class="btn btn-tonal" :disabled="!selected.is_agent || !newGroupId || saving || !validRate(newPurchaseRate)" @click="addGroup">{{ t('agentReseller.admin.assignGroup') }}</button>
              </div>
            </div>
            <ul v-if="rates.length" class="segmented">
              <li v-for="rate in rates" :key="rate.group_id" class="flex flex-wrap items-center justify-between gap-3 p-4">
                <div class="min-w-0 flex-auto">
                  <strong>{{ rate.group_name }}</strong> <span class="text-sm text-ink-muted">#{{ rate.group_id }}</span>
                  <span class="badge ml-2" :class="rate.enabled ? 'badge-success' : 'badge-gray'">{{ t(rate.enabled ? 'agentReseller.admin.enabled' : 'agentReseller.admin.disabled') }}</span>
                  <p class="text-sm text-ink-muted">{{ t('agentReseller.admin.sellMultiplier') }} · {{ rate.sell_multiplier }}</p>
                </div>
                <form class="flex min-w-0 flex-wrap items-end gap-1" @submit.prevent="savePurchase(rate)">
                  <label class="min-w-0 flex-1 text-xs text-ink-muted sm:w-36">{{ t('agentReseller.admin.purchaseMultiplier') }}
                    <input v-model.number="purchaseDrafts[rate.group_id]" class="input mt-1" type="number" required min="0" max="100" step="0.000001" />
                  </label>
                  <button type="submit" class="btn btn-ghost" :disabled="saving || loading || !validRate(purchaseDrafts[rate.group_id])" @click.prevent="savePurchase(rate)">{{ t('common.save') }}</button>
                  <button type="button" class="btn btn-ghost" :disabled="saving || loading" @click="toggleGroup(rate)">{{ t(rate.enabled ? 'agentReseller.admin.disable' : 'agentReseller.admin.enable') }}</button>
                </form>
              </li>
            </ul>
            <EmptyState v-else :title="t('agentReseller.admin.noGroups')" />
          </section>

          <section v-if="loaded" class="card min-w-0 space-y-4 p-5">
            <div class="flex flex-wrap items-center justify-between gap-3"><div><AppHeading>{{ t('agentReseller.admin.ledgerTitle') }}</AppHeading><p class="mt-1 text-sm text-ink-muted">{{ t('agentReseller.admin.totals', { commission: money(totals.commission), pending: money(totals.pending), settled: money(totals.settled) }) }}</p></div>
              <div class="flex w-full min-w-0 flex-wrap items-end gap-2">
                <label class="min-w-0 flex-[1_1_15rem] text-xs text-ink-muted">{{ t('agentReseller.admin.from') }}
                  <input v-model="periodStart" type="datetime-local" class="input mt-1 w-full min-w-0" />
                </label>
                <label class="min-w-0 flex-[1_1_15rem] text-xs text-ink-muted">{{ t('agentReseller.admin.to') }}
                  <input v-model="periodEnd" type="datetime-local" class="input mt-1 w-full min-w-0" />
                </label>
                <button class="btn btn-primary w-full sm:w-auto" :disabled="saving || loading || !loaded || !periodStart || !periodEnd || periodStart >= periodEnd" @click="settle">{{ t('agentReseller.admin.settle') }}</button>
              </div>
            </div>
            <DataTable :key="selected.user_id" :columns="ledgerColumns" :data="ledger" column-order-key="table-columns:agent-ledger:v1" :primary-columns="['time', 'customer', 'commission', 'status', 'actions']">
              <template #cell-time="{ row }">{{ date(row.created_at) }}</template>
              <template #cell-customer="{ row }">{{ row.user_email || `#${row.user_id}` }}</template>
              <template #cell-group="{ row }">{{ row.group_name }}</template>
              <template #cell-customerCharge="{ row }">{{ money(row.actual_cost) }}</template>
              <template #cell-purchaseAmount="{ row }">{{ money(row.purchase_amount) }}</template>
              <template #cell-commission="{ row }"><strong class="tabular-nums" :class="row.commission_amount < 0 ? 'text-[var(--ritel-danger)]' : 'text-[var(--ritel-leaf-deep)]'">{{ money(row.commission_amount) }}</strong></template>
              <template #cell-status="{ row }">{{ t(row.kind === 'refund' ? 'agentReseller.admin.reversal' : row.settlement_status === 'settled' ? 'agentReseller.admin.settled' : 'agentReseller.admin.pending') }}</template>
              <template #cell-actions="{ row }"><button v-if="row.kind === 'accrual'" class="btn btn-ghost btn-sm text-[var(--ritel-danger)]" :disabled="saving || reversedIds.has(row.id)" @click="reverse(row)">{{ t(reversedIds.has(row.id) ? 'agentReseller.admin.reversed' : 'agentReseller.admin.reverse') }}</button></template>
              <template #empty><EmptyState :title="t('agentReseller.admin.noLedger')" /></template>
            </DataTable>
            <button v-if="ledger.length && hasMore" class="btn btn-secondary" :disabled="saving || loading" @click="loadMore">{{ t('agentReseller.loadMore') }}</button>
          </section>
        </div>
        <section v-else class="card flex min-h-64 items-center justify-center p-8 text-center text-ink-muted">{{ t('agentReseller.admin.selectAgent') }}</section>
      </div>
    </div>
  <ConfirmDialog :show="confirmation !== null" :title="t('common.confirm')" :message="confirmation?.message ?? ''" @confirm="confirmAction" @cancel="confirmation = null" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import PersonCell from '@/components/admin/user/PersonCell.vue'
import DataTable from '@/components/common/DataTable.vue'
import Icon from '@/components/icons/Icon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import Toggle from '@/components/common/Toggle.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import adminAPI from '@/api/admin'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTime } from '@/utils/format'
import { useAppStore } from '@/stores/app'
import type { AgentProfile, AgentGroupRate, AgentLedgerEntry, AgentLedgerTotals } from '@/api/admin/affiliates'
import type { AdminGroup } from '@/types'

const { t } = useI18n()
const app = useAppStore()
const searching = ref(false)
const searchFailed = ref(false)
const hasMore = ref(true)
const validRate = (rate: number) => Number.isFinite(rate) && rate >= 0 && rate <= 100
const ledgerColumns = computed(() => ['time', 'customer', 'group', 'customerCharge', 'purchaseAmount', 'commission', 'status', 'actions'].map(key => ({
  key, label: t(key === 'actions' ? 'common.actions' : `agentReseller.admin.${key}`),
})))
const search = ref('')
const profiles = ref<AgentProfile[]>([])
const groups = ref<AdminGroup[]>([])
const selected = ref<AgentProfile | null>(null)
const rates = ref<AgentGroupRate[]>([])
const ledger = ref<AgentLedgerEntry[]>([])
const totals = ref<AgentLedgerTotals>({ commission: 0, pending: 0, settled: 0 })
const purchaseDrafts = ref<Record<number, number>>({})
const newGroupId = ref(0)
const newPurchaseRate = ref(1)
const saving = ref(false)
const loading = ref(false)
const loaded = ref(false)
const confirmation = ref<null | { message: string; run: () => Promise<void> }>(null)
const reversalKeys = new Map<string, string>()
const settlementKeys = new Map<string, string>()
const reversedIds = computed(() => new Set(ledger.value.flatMap(v => v.original_id ? [v.original_id] : [])))
const asLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
const now = new Date()
const periodStart = ref(asLocal(new Date(now.getFullYear(), now.getMonth(), 1)))
const periodEnd = ref(asLocal(now))
const availableGroups = computed(() => groups.value.filter(g => g.subscription_type === 'standard' && !rates.value.some(r => r.group_id === g.id)))
const money = (n: number) => `$${n.toFixed(8)}`
const date = (value: string) => formatDateTime(value)
let searchGeneration = 0
let selectionGeneration = 0

async function loadAgents() {
  const generation = ++searchGeneration
  searching.value = true
  searchFailed.value = false
  try {
    const result = await adminAPI.affiliates.listAgents(search.value)
    if (generation === searchGeneration) profiles.value = result
  } catch (error) {
    if (generation !== searchGeneration) return
    searchFailed.value = true
    app.showError(extractApiErrorMessage(error, t('common.error')))
  } finally {
    if (generation === searchGeneration) searching.value = false
  }
}
async function loadAgentData() {
  const id = selected.value?.user_id
  if (!id) return
  const generation = ++selectionGeneration
  loading.value = true
  loaded.value = false
  try {
    const [resultRates, resultLedger, resultTotals] = await Promise.all([
      adminAPI.affiliates.listAgentRates(id), adminAPI.affiliates.listAgentLedger(id), adminAPI.affiliates.getAgentTotals(id)
    ])
    if (generation !== selectionGeneration || selected.value?.user_id !== id) return
    rates.value = resultRates
    ledger.value = resultLedger
    hasMore.value = true
    totals.value = resultTotals
    purchaseDrafts.value = Object.fromEntries(resultRates.map(v => [v.group_id, v.purchase_multiplier]))
    loaded.value = true
  } catch (error) {
    if (generation === selectionGeneration) app.showError(extractApiErrorMessage(error, t('common.error')))
  } finally {
    if (generation === selectionGeneration) loading.value = false
  }
}
async function loadMore() {
  const id = selected.value?.user_id
  const last = ledger.value.at(-1)
  if (!id || !last || loading.value || !hasMore.value) return
  const generation = selectionGeneration
  loading.value = true
  try {
    const page = await adminAPI.affiliates.listAgentLedger(id, { before_id: last.id })
    if (generation !== selectionGeneration) return
    const next = page.filter(row => row.id < last.id)
    hasMore.value = next.length > 0
    ledger.value.push(...next)
  } catch (error) {
    if (generation === selectionGeneration) app.showError(extractApiErrorMessage(error, t('common.error')))
  } finally {
    if (generation === selectionGeneration) loading.value = false
  }
}
async function selectAgent(profile: AgentProfile) {
  if (saving.value) return
  selected.value = profile
  rates.value = []; ledger.value = []; newGroupId.value = 0
  await loadAgentData()
}
async function change(action: () => Promise<unknown>) {
  if (saving.value) return
  saving.value = true
  try { await action(); app.showSuccess(t('common.saved')); await loadAgentData() }
  catch (error) { app.showError(extractApiErrorMessage(error, t('common.error'))) }
  finally { saving.value = false }
}
async function toggleAgent(value: boolean) {
  const profile = selected.value
  if (!profile) return
  await change(async () => {
    await adminAPI.affiliates.setAgentEnabled(profile.user_id, value)
    profile.is_agent = value
    await loadAgents()
  })
}
async function addGroup() {
  const id = selected.value?.user_id
  if (!id || !newGroupId.value || !validRate(newPurchaseRate.value)) return
  const group = newGroupId.value, rate = newPurchaseRate.value
  await change(async () => { await adminAPI.affiliates.setAgentPurchaseRate(id, group, rate); newGroupId.value = 0 })
}
async function savePurchase(row: AgentGroupRate) {
  const id = selected.value?.user_id
  if (!id || !validRate(purchaseDrafts.value[row.group_id])) return
  await change(() => adminAPI.affiliates.setAgentPurchaseRate(id, row.group_id, purchaseDrafts.value[row.group_id]))
}
async function toggleGroup(row: AgentGroupRate) {
  const id = selected.value?.user_id
  if (id) await change(() => adminAPI.affiliates.setAgentGroupEnabled(id, row.group_id, !row.enabled))
}
function settle() {
  const id = selected.value?.user_id
  const start = new Date(periodStart.value), end = new Date(periodEnd.value)
  if (!id || !loaded.value || !Number.isFinite(+start) || !Number.isFinite(+end) || +start >= +end) return
  const key = `${id}:${start.toISOString()}:${end.toISOString()}`
  const operation = settlementKeys.get(key) ?? crypto.randomUUID()
  settlementKeys.set(key, operation)
  confirmation.value = {
    message: t('agentReseller.admin.confirmSettle'),
    run: async () => change(async () => {
      const result = await adminAPI.affiliates.settleAgent(id, { operation_id: operation, period_start: start.toISOString(), period_end: end.toISOString() })
      app.showSuccess(t('agentReseller.admin.settledResult', { amount: money(result.amount), count: result.entry_count }))
    })
  }
}
function reverse(row: AgentLedgerEntry) {
  const id = selected.value?.user_id
  if (!id || !loaded.value) return
  const key = `${id}:${row.id}`
  const operation = reversalKeys.get(key) ?? crypto.randomUUID()
  reversalKeys.set(key, operation)
  confirmation.value = { message: t('agentReseller.admin.confirmReverse'), run: () => change(() => adminAPI.affiliates.reverseAgentUsage(id, row.id, operation)) }
}
async function confirmAction() {
  const action = confirmation.value
  confirmation.value = null
  if (action) await action.run()
}
onMounted(async () => {
  try { groups.value = await adminAPI.groups.getAll() }
  catch (error) { app.showError(extractApiErrorMessage(error, t('common.error'))) }
  await loadAgents()
})
</script>
