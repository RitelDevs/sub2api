<template>
  <LoadingSpinner v-if="loading" class="mx-auto my-12" />
  <EmptyState v-else-if="failed" icon="exclamationTriangle" :title="t('agentReseller.loadFailed')" :action-text="t('common.retry')" @action="refresh" />
  <section v-else-if="totals" class="open-page" aria-labelledby="agent-title">
    <div class="card card-body card-tone-blue">
      <AppHeading id="agent-title" variant="section" as="h2">{{ t('agentReseller.title') }}</AppHeading>
      <dl class="mt-4 flex flex-wrap gap-x-10 gap-y-3">
        <div v-for="key in (['commission', 'pending', 'settled'] as const)" :key="key" class="min-w-0 flex-1 basis-32">
          <dt>{{ t(`agentReseller.${key === 'commission' ? 'total' : key}`) }}</dt>
          <dd class="ritel-number-display mt-1 break-all text-3xl">{{ formatAdaptiveMoney(totals[key]) }}</dd>
        </div>
      </dl>
    </div>
    <DataTable v-if="ledger.length" :data="ledger" :columns="columns" row-key="id" column-order-key="user-agent-ledger">
      <template #cell-created_at="{ row }">{{ formatTimestamp(row.created_at) }}</template>
      <template #cell-user_email="{ row }">{{ row.user_email || `#${row.user_id}` }}</template>
      <template #cell-actual_cost="{ row }">{{ formatAdaptiveMoney(row.actual_cost) }}</template>
      <template #cell-commission_amount="{ row }">
        <strong :class="{ 'text-[color:var(--ritel-danger)]': row.commission_amount < 0 }">{{ formatAdaptiveMoney(row.commission_amount) }}</strong>
      </template>
      <template #cell-settlement_status="{ row }">
        <StatusBadge :status="status(row)" :tone="tones[status(row)]" :label="t(`agentReseller.${status(row)}`)" />
      </template>
    </DataTable>
    <EmptyState v-else icon="document" :title="t('agentReseller.noLedger')" />
    <button v-if="hasMore" type="button" class="btn btn-secondary self-center" :disabled="loadingMore" @click="loadMore">{{ t(loadingMore ? 'common.loading' : 'agentReseller.loadMore') }}</button>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import userAPI, { type AgentUsageSettlement } from '@/api/user'
import { useAppStore } from '@/stores/app'
import { formatAdaptiveMoney, formatTimestamp } from '@/utils/consoleDisplay'
import { extractApiErrorMessage } from '@/utils/apiError'
import AppHeading from '@/components/common/AppHeading.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'

const { t } = useI18n()
const app = useAppStore()
const ledger = ref<AgentUsageSettlement[]>([])
const totals = ref<Awaited<ReturnType<typeof userAPI.getMyAgentTotals>>>()
const pageSize = 100
const hasMore = ref(false)
const loadingMore = ref(false)
const loading = ref(true)
const failed = ref(false)
const tones = { reversal: 'danger', settled: 'success', pending: 'warning' } as const
function status(row: AgentUsageSettlement) {
  return row.kind === 'refund' ? 'reversal' : row.settlement_status === 'settled' ? 'settled' : 'pending'
}
const columns = computed(() => [
  { key: 'created_at', label: t('agentReseller.time') },
  { key: 'user_email', label: t('agentReseller.customer') },
  { key: 'group_name', label: t('agentReseller.group') },
  { key: 'actual_cost', label: t('agentReseller.customerCharge'), class: 'text-right' },
  { key: 'commission_amount', label: t('agentReseller.profit'), class: 'text-right' },
  { key: 'settlement_status', label: t('agentReseller.status') },
])
let revision = 0
async function refresh() {
  const request = ++revision
  loading.value = true
  failed.value = loadingMore.value = false
  try {
    const [rows, summary] = await Promise.all([userAPI.getMyAgentSettlements(pageSize), userAPI.getMyAgentTotals()])
    if (request !== revision) return
    ledger.value = rows
    totals.value = summary
    hasMore.value = rows.length >= pageSize
  } catch {
    if (request === revision) failed.value = true
  } finally {
    if (request === revision) loading.value = false
  }
}
async function loadMore() {
  const last = ledger.value.at(-1)
  if (!last || !hasMore.value || loadingMore.value || loading.value) return
  const request = revision
  loadingMore.value = true
  try {
    const rows = await userAPI.getMyAgentSettlements(pageSize, last.id)
    if (request !== revision) return
    ledger.value.push(...rows)
    hasMore.value = rows.length >= pageSize
  } catch (error) {
    if (request === revision) app.showError(extractApiErrorMessage(error, t('agentReseller.loadFailed')))
  } finally {
    if (request === revision) loadingMore.value = false
  }
}
onMounted(refresh)
onScopeDispose(() => { revision++ })
defineExpose({ refresh, loading })
</script>
