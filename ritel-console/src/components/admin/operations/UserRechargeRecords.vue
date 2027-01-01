<template>
  <DataTable :columns="columns" :data="rows" :loading="loading" :column-order-key="ledger ? 'funds-income' : 'user-recharges'">
    <template #cell-user_account="{ row }">
      <span class="[overflow-wrap:anywhere]">{{ row.user_account || (ledger ? `#${row.user_id}` : t('userRecharges.deletedUser', { id: row.user_id })) }}</span>
      <span v-if="!ledger" class="cell-note">{{ row.user_name }} · #{{ row.user_id }}</span>
    </template>
    <template #cell-source="{ row }">
      {{ t(`userRecharges.sources.${row.source}`) }}
      <span class="cell-note">{{ t(`userRecharges.kinds.${row.kind}`) }}</span>
    </template>
    <template #cell-amount="{ row }">
      <span v-if="ledger" class="tabular-nums">{{ row.included && row.amount != null ? `¥ ${rechargeAmount(row.amount)}` : t('fundsLedger.notCounted') }}</span>
      <template v-else>
        <span class="font-medium tabular-nums">{{ row.amount == null ? t('userRecharges.unknown') : rechargeAmount(row.amount) }}</span>
        <span class="cell-note">{{ t(`userRecharges.bases.${row.amount_basis}`) }}</span>
      </template>
    </template>
    <template #cell-currency="{ value }">{{ currency(value) }}</template>
    <template #cell-method="{ row }">
      {{ t(`userRecharges.methods.${row.method}`) }}
      <span v-if="!ledger && row.method_detail && row.method_detail !== row.method" class="cell-note">{{ methodDetail(row.method_detail) }}</span>
    </template>
    <template #cell-recharged_at="{ value }"><time :datetime="value">{{ formatTimestamp(value) }}</time></template>
    <template #cell-status="{ row }">
      <StatusBadge :status="row.status" :tone="tones.get(row.status)" :label="tones.has(row.status) ? t(`userRecharges.states.${row.status}`) : t('userRecharges.unknown')" />
      <span v-if="row.refund_amount" class="cell-note" :title="refund(row)">{{ refund(row) }}</span>
    </template>
    <template #empty><EmptyState :title="t(ledger ? 'fundsLedger.empty' : 'userRecharges.empty')" /></template>
  </DataTable>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UserRechargeRecord } from '@/api/admin/userRecharges'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { rechargeAmount } from './rechargeDisplay'

const props = defineProps<{ rows: UserRechargeRecord[]; loading: boolean; ledger?: boolean }>()
const { t } = useI18n()
const columns = computed(() => [
  { key: 'user_account', label: t('userRecharges.account'), primary: true, weight: 1.35 },
  { key: 'source', label: t('userRecharges.source') },
  { key: 'amount', label: t(props.ledger ? 'fundsLedger.amount' : 'userRecharges.amount') },
  ...(props.ledger ? [] : [{ key: 'currency', label: t('userRecharges.currency') }]),
  { key: 'method', label: t('userRecharges.method') },
  { key: 'recharged_at', label: t('userRecharges.time'), width: 186 },
  ...(props.ledger ? [] : [{ key: 'status', label: t('userRecharges.status'), width: 222 }]),
])
const tones = new Map<string, BadgeTone>([
  ['PAID', 'info'], ['RECHARGING', 'info'], ['COMPLETED', 'success'], ['FAILED', 'danger'],
  ['REFUND_REQUESTED', 'primary'], ['REFUNDING', 'primary'], ['REFUND_PENDING', 'primary'],
  ['PARTIALLY_REFUNDED', 'violet'], ['REFUNDED', 'violet'], ['REFUND_FAILED', 'danger'],
])
function currency(value: string | null) {
  return value === 'CNY' ? t('userRecharges.cny') : value || t('userRecharges.unknown')
}
function refund(row: UserRechargeRecord) {
  return t('userRecharges.refund', { amount: row.refund_amount, currency: currency(row.refund_currency) })
}
function methodDetail(value: string) {
  return ['alipay', 'wxpay', 'dfy_checkout'].includes(value) ? t(`userRecharges.methods.${value}`) : value
}
</script>
