<template>
  <TablePageLayout>
    <template #filters>
      <FilterBar>
        <button type="button" class="btn btn-primary" :aria-expanded="adding" :disabled="busy || !accounts || denied" @click="toggleForm">
          {{ t(adding ? 'common.cancel' : 'supplierPortal.import') }}
        </button>
        <template #tools><RefreshButton :spinning="loading" :disabled="busy" @click="load()" /></template>
      </FilterBar>
    </template>
    <template #table>
      <div class="space-y-4">
        <div v-if="denied || error" role="alert" class="open-section flex flex-wrap items-center justify-between gap-3">
          {{ denied ? copy('denied') : t('supplierPortal.error') }}
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="load()">{{ t('common.retry') }}</button>
        </div>
        <p v-if="writeFailed" role="alert" class="text-error">{{ t('common.error') }} · {{ t('common.tryAgain') }}</p>
        <SupplierImportForm v-if="adding && !denied" :guard="guard" :disabled="busy" :list-error="error" :batch-supported="!error && accounts?.batchSupported === true"
          @saving="saving = $event" @imported="imported" @unconfirmed="load()" @denied="deny" />
        <div v-if="receipts.length" role="status" class="open-section space-y-3">
          <p ref="receiptTitle" class="font-semibold" tabindex="-1">{{ copy('submitted', { count: receipts.length }) }}</p>
          <ol class="space-y-2">
            <li v-for="row in receipts" :key="row.id" class="flex flex-wrap items-center gap-2">
              <span class="break-all">{{ row.name }} · #{{ row.id }}</span>
              <StatusBadge :status="row.review_status" :label="t(`supplierPortal.${row.review_status}`)"
                :tone="row.review_status === 'approved' ? 'success' : 'warning'" />
              <span class="text-sm text-ink-muted">{{ copy(row.schedulable ? 'ready' : 'stopped') }}</span>
            </li>
          </ol>
        </div>
        <DataTable v-if="!denied && (accounts || !error)" :columns="columns" :data="accounts?.items ?? []" :loading="loading">
          <template #cell-name="{ row }">
            {{ row.name }}<span class="cell-note">{{ row.platform }} · {{ row.status }}</span>
          </template>
          <template #cell-review_status="{ row }">
            <StatusBadge :status="row.review_status" :label="t(`supplierPortal.${row.review_status}`)"
              :tone="row.review_status === 'approved' ? 'success' : row.review_status === 'rejected' ? 'danger' : 'warning'" />
            <p v-if="row.review_note" class="cell-note">{{ row.review_note }}</p>
          </template>
          <template #cell-settlement_rate="{ row }">{{ row.settlement_rate ?? '—' }}</template>
          <template #cell-actions="{ row }">
            <button v-if="row.review_status === 'approved'" class="btn btn-ghost btn-sm" type="button" :disabled="busy" @click="update(row, { schedulable: !row.schedulable })">
              {{ t(row.schedulable ? 'supplierPortal.stop' : 'supplierPortal.start') }}
            </button>
          </template>
          <template #cell-policies="{ row }">
            <div class="choice-list">
              <label v-for="policy in policies" :key="policy.key">
                <input type="checkbox" :checked="row[policy.key]" :disabled="busy" @change="editPolicy(row, policy.key, $event)" />{{ t(policy.label) }}
              </label>
            </div>
          </template>
          <template #empty><EmptyState :title="t('supplierPortal.empty')" /></template>
        </DataTable>
      </div>
    </template>
  </TablePageLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@/api/client'
import { listSupplierAccounts, supplierAccessDenied, supplierWriteConfig, type SupplierAccount, type SupplierGuard, type SupplierReceipt } from '@/api/supplier'
import { policies } from '@/features/supplier/accountImport'
import SupplierImportForm from './SupplierImportForm.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { useSupplierRequest } from '@/features/supplier/useSupplierRequest'
import { useSupplierImportCopy } from '@/features/supplier/importCopy'

const { guard } = defineProps<{ guard: SupplierGuard }>()
const { t } = useI18n()
const copy = useSupplierImportCopy()
type Policy = typeof policies[number]['key']
const columns = computed(() => [
  { key: 'name', label: t('supplierPortal.name') }, { key: 'review_status', label: t('common.status') },
  { key: 'settlement_rate', label: t('supplierPortal.settlementRate') },
  { key: 'policies', label: t('supplierPortal.groups'), primary: false },
  { key: 'actions', label: t('common.actions') },
])
const { data: accounts, loading, error, load, denied, deny } = useSupplierRequest(guard, listSupplierAccounts)
onMounted(() => load())
const saving = ref(false)
const busy = computed(() => saving.value || loading.value)
const writeFailed = ref(false)
const adding = ref(false)
const receipts = ref<SupplierReceipt[]>([])
const receiptTitle = ref<HTMLElement>()
watch(denied, locked => {
  if (!locked) return
  adding.value = false
  receipts.value = []
  writeFailed.value = false
}, { flush: 'sync' })
function toggleForm() {
  if (busy.value || denied.value || !accounts.value || !guard.current()) return
  adding.value = !adding.value
  writeFailed.value = false
  receipts.value = []
}
function imported(rows: SupplierReceipt[]) {
  if (denied.value || !guard.current()) return
  adding.value = false
  receipts.value = rows
  void load()
  void nextTick(() => receiptTitle.value?.focus())
}
async function save(write: () => Promise<unknown>) {
  if (busy.value || denied.value || !accounts.value || !guard.current()) return
  saving.value = true
  writeFailed.value = false
  try {
    await write()
    if (guard.current()) await load()
  } catch (error) {
    if (supplierAccessDenied(error)) deny()
    else writeFailed.value = true
  }
  finally { saving.value = false }
}
function editPolicy(account: SupplierAccount, key: Policy, event: Event) {
  const input = event.target as HTMLInputElement
  update(account, { [key]: input.checked })
  input.checked = account[key]
}
function update(account: SupplierAccount, patch: Partial<Pick<SupplierAccount, Policy | 'schedulable'>>) {
  void save(() => api.put(`/supplier/accounts/${account.id}`, patch, supplierWriteConfig(guard.canSend)))
}
</script>
