<template>
  <DataTable :columns="columns" :data="rows" :loading="loading" :column-order-key="ledger ? 'funds-costs' : 'channel-costs'">
    <template #cell-amount="{ value }">
      <span class="font-medium tabular-nums">{{ ledger ? `¥ ${rechargeAmount(value)}` : value }}</span>
    </template>
    <template #cell-currency="{ value }">{{ t(`profitOps.costRecords.${value}`) }}</template>
    <template #cell-payment_method="{ value }">{{ t(`profitOps.costRecords.methods.${value}`) }}</template>
    <template #cell-recharged_at="{ value }"><time :datetime="value">{{ formatTimestamp(value) }}</time></template>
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

const props = defineProps<{ rows: ChannelCostRecord[]; loading: boolean; ledger?: boolean }>()
const { t } = useI18n()
const columns = computed(() => [
  { key: 'channel_name', label: t('profitOps.costRecords.channel'), weight: 1.5 },
  { key: 'amount', label: t(props.ledger ? 'fundsLedger.amount' : 'profitOps.costRecords.amount') },
  ...(props.ledger ? [] : [{ key: 'currency', label: t('profitOps.costRecords.currency') }]),
  { key: 'payment_method', label: t('profitOps.costRecords.method') },
  { key: 'recharged_at', label: t('profitOps.costRecords.time'), width: 195 },
])
</script>
