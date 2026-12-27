<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import type { BoardAccount, SupplierBoard } from '@/api/admin/suppliers'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'

const props = defineProps<{ board: SupplierBoard }>()
const { t } = useI18n()
const auth = useAuthStore()
const filter = ref<number | ''>('')
const blocks = computed(() => [
  { group_id: 0, group_name: t('supplierPortal.unbound'), accounts: props.board.unbound },
  ...props.board.groups,
])
const accounts = computed(() => blocks.value.flatMap(group => group.accounts.map(account => ({
  ...account,
  id: `${group.group_id}/${account.account_id}`,
  group: group.group_name,
  groupId: group.group_id,
  state: supplyState(account),
}))))
const rows = computed(() => filter.value === '' ? accounts.value : accounts.value.filter(row => row.groupId === filter.value))
const distinct = computed(() => new Set(accounts.value.map(row => row.account_id)).size)
const columns = computed(() => [
  { key: 'account_name', label: t('supplierPortal.name'), weight: 1.6 },
  { key: 'supplier_name', label: t('supplierPortal.suppliers') },
  { key: 'group', label: t('supplierPortal.groupName') },
  { key: 'state', label: t('common.status') },
  { key: 'effective_rate', label: t('supplierPortal.effectiveRate') },
  ...(rows.value.some(row => !row.groupId) ? [{ key: 'reason', label: t('supplierPortal.reason'), weight: 1.5 }] : []),
])
function supplyState(account: BoardAccount) {
  if (account.supplier_paused) return 'paused'
  return account.schedulable && account.status === 'active' ? 'schedulable' : 'unscheduled'
}
function reasonLabel(reason?: string) {
  if (!reason) return '—'
  return reason.split(/;\s*/).map(part => {
    const match = /^(?:(\d+):\s*)?(pending_rate|no_rule_matched|supplier_binding_forbidden|group_unavailable)$/.exec(part)
    if (!match) return part
    const label = t(`supplierPortal.reasons.${match[2]}`)
    return match[1] ? `#${match[1]} · ${label}` : label
  }).join(' / ')
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-3">
    <label class="min-w-0 max-w-full">
      <span class="sr-only">{{ t('supplierPortal.groupName') }}</span>
      <select v-model="filter" class="input max-w-full">
        <option value="">{{ t('supplierPortal.allGroups') }}</option>
        <option v-for="block in blocks" :key="block.group_id" :value="block.group_id">
          {{ block.group_name }} {{ block.group_id ? `#${block.group_id}` : '' }} · {{ block.accounts.length }}
        </option>
      </select>
    </label>
    <button type="button" class="chip" :data-on="filter === 0" :aria-pressed="filter === 0" @click="filter = filter === 0 ? '' : 0">
      {{ t('supplierPortal.unbound') }} · {{ board.unbound.length }}
    </button>
    <div class="flex min-w-0 items-center gap-2">
      <span class="text-sm text-ink-muted">{{ t('supplierPortal.distinctAccounts', { count: distinct }) }}</span>
      <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.supplierOperations" :user-id="auth.user?.id" />
    </div>
  </div>
  <DataTable :columns="columns" :data="rows">
    <template #cell-account_name="{ row }">
      <span class="block truncate font-semibold" :title="row.account_name">{{ row.account_name }}</span><p class="cell-note">#{{ row.account_id }} · {{ row.platform }}</p>
    </template>
    <template #cell-supplier_name="{ row }">{{ row.supplier_name }}<p class="cell-note">#{{ row.supplier_id }}</p></template>
    <template #cell-group="{ row }">{{ row.group }}<p v-if="row.groupId" class="cell-note">#{{ row.groupId }}</p></template>
    <template #cell-state="{ row }">
      <StatusBadge :status="row.state" :tone="row.state === 'paused' ? 'warning' : row.state === 'schedulable' ? 'success' : 'neutral'"
        :label="t(`supplierPortal.${row.state}`)" />
    </template>
    <template #cell-effective_rate="{ row }"><span class="tabular-nums">{{ row.effective_rate ?? '—' }}</span></template>
    <template #cell-reason="{ row }"><span class="whitespace-normal [overflow-wrap:anywhere]">{{ reasonLabel(row.reason) }}</span></template>
    <template #empty><EmptyState :title="t('common.noData')" /></template>
  </DataTable>
</template>
