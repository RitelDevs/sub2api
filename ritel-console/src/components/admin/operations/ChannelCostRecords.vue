<template>
  <DataTable :row-key="rowKey" :columns="columns" :data="rows" :loading="loading" :column-order-key="ledger ? 'funds-costs' : 'channel-costs'">
    <template #cell-channel_name="{ row }">
      <span class="font-medium [overflow-wrap:anywhere]">{{ row.channel_name }}</span>
      <span class="cell-note">{{ t('accountOps.desk.ref', { id: maskedReference(row.id) }) }}</span>
    </template>
    <template #cell-amount="{ row }">
      <span class="font-medium tabular-nums">{{ ledger ? `¥ ${rechargeAmount(row.amount)}` : `${rechargeAmount(row.amount)} ${row.currency}` }}</span>
      <span v-if="!ledger" class="cell-note">{{ t('accountOps.desk.recorded') }}</span>
    </template>
    <template #cell-currency="{ value }">{{ t(`profitOps.costRecords.${value}`) }}</template>
    <template #cell-payment_method="{ value }">{{ t(`profitOps.costRecords.methods.${value}`) }}</template>
    <template #cell-recharged_at="{ value }"><time :datetime="value">{{ formatTimestamp(value) }}</time></template>
    <template #cell-actions="{ row }">
      <button type="button" class="btn btn-ghost btn-sm min-h-11" data-testid="check-cost" :disabled="loading" @click="emit('inspect', { row, ledger: !!ledger })">
        {{ t('accountOps.desk.check') }}<span class="sr-only">{{ row.channel_name }} {{ maskedReference(row.id) }}</span>
      </button>
    </template>
    <template #empty><EmptyState :title="t(ledger ? 'fundsLedger.empty' : 'profitOps.costRecords.empty')" /></template>
  </DataTable>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ChannelCostRecord } from '@/api/admin/channelCostRecords'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { rechargeAmount } from './rechargeDisplay'
import { maskedReference, useRecordKey, type Entry } from './reconciliation'

const props = defineProps<{ rows: ChannelCostRecord[]; loading: boolean; ledger?: boolean }>()
const emit = defineEmits<{ inspect: [entry: Entry] }>()
const { t } = useI18n()
const rowKey = useRecordKey(() => props.rows)
const columns = computed(() => [
  { key: 'channel_name', label: t('profitOps.costRecords.channel'), weight: 1.5, primary: true, minWidth: 108 },
  { key: 'amount', label: t(props.ledger ? 'fundsLedger.amount' : 'accountOps.desk.original'), minWidth: 124 },
  ...(props.ledger ? [] : [{ key: 'currency', label: t('profitOps.costRecords.currency'), primary: false }]),
  { key: 'payment_method', label: t('profitOps.costRecords.method'), minWidth: 108 },
  { key: 'recharged_at', label: t('profitOps.costRecords.time'), width: 166 },
  { key: 'actions', label: t('common.actions'), width: 112 },
])
</script>
