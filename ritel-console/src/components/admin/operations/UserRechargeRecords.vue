<template>
  <div class="space-y-2">
    <div class="flex flex-wrap items-center gap-2" role="group" :aria-label="t('accountOps.desk.pageScope')">
      <button v-for="option in filters" :key="option.key" type="button" class="chip" :data-on="scope === option.key"
        :aria-pressed="scope === option.key" :data-testid="`scope-${option.key}`" @click="scope = option.key">
        {{ t(`accountOps.desk.${option.key}`, { count: option.count }) }}
      </button>
      <span class="ml-auto text-sm text-ink-muted">{{ t('accountOps.desk.readOnly') }}</span>
    </div>
    <DataTable :columns="columns" :data="shown" :loading="loading" :column-order-key="ledger ? 'funds-income' : 'user-recharges'">
      <template #cell-user_account="{ row }">
        <span class="font-medium">{{ row.user_account || row.user_name ? maskedAccount(row) : t('accountOps.desk.missingUser') }}</span>
        <span class="cell-note">{{ t('accountOps.desk.ref', { id: maskedReference(row.id) }) }}</span>
      </template>
      <template #cell-source="{ row }">
        {{ t(`userRecharges.sources.${row.source}`) }}
        <span class="cell-note">{{ t(`userRecharges.kinds.${row.kind}`) }}</span>
      </template>
      <template #cell-amount="{ row }">
        <span class="font-medium tabular-nums">{{ row.included === false ? t('fundsLedger.notCounted') : row.amount == null ? t('userRecharges.unknown') : `¥ ${rechargeAmount(row.amount)}` }}</span>
        <span v-if="row.amount != null" class="cell-note">{{ t(`userRecharges.bases.${row.amount_basis}`) }}</span>
      </template>
      <template #cell-currency="{ value }">{{ currency(value) }}</template>
      <template #cell-method="{ row }">
        {{ t(`userRecharges.methods.${row.method}`) }}
        <span v-if="row.method_detail && row.method_detail !== row.method" class="cell-note">{{ methodDetail(row.method_detail) }}</span>
      </template>
      <template #cell-recharged_at="{ value }"><time :datetime="value">{{ formatTimestamp(value) }}</time></template>
      <template #cell-status="{ row }">
        <StatusBadge :status="row.status" :tone="statusTones.get(row.status)" :label="statusTones.has(row.status) ? t(`userRecharges.states.${row.status}`) : t('userRecharges.unknown')" />
        <span v-if="row.refund_amount != null" class="cell-note">{{ t(refundLabel(row.status), { amount: rechargeAmount(row.refund_amount), currency: row.refund_currency || t('userRecharges.unknown') }) }}</span>
      </template>
      <template #cell-actions="{ row }">
        <button type="button" class="btn btn-ghost btn-sm min-h-11" data-testid="check-income" @click="emit('inspect', { row, ledger: !!ledger })">
          {{ t('accountOps.desk.check') }}<span class="sr-only">{{ maskedReference(row.id) }} {{ formatTimestamp(row.recharged_at) }}</span>
        </button>
      </template>
      <template #empty><EmptyState :title="t(scope !== 'all' ? 'accountOps.desk.pageEmpty' : ledger ? 'fundsLedger.empty' : 'userRecharges.empty')" /></template>
    </DataTable>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useWindowSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { rechargeAmount } from './rechargeDisplay'
import { hasRefund, maskedAccount, maskedReference, refundLabel, statusTones, type Entry, type Income } from './reconciliation'

const props = defineProps<{ rows: Income[]; loading: boolean; ledger?: boolean }>()
const emit = defineEmits<{ inspect: [entry: Entry] }>()
const { t } = useI18n()
const scope = ref<'all' | 'refunds' | 'missing'>('all')
const groups = computed(() => ({
  all: props.rows, refunds: props.rows.filter(hasRefund),
  missing: props.rows.filter(row => row.included === false || row.amount == null),
}))
const filters = computed(() => (['all', 'refunds', 'missing'] as const).map(key => ({ key, count: groups.value[key].length })))
const shown = computed(() => groups.value[scope.value])
const { width } = useWindowSize()
const compact = computed(() => width.value >= 768 && width.value < 1200)
const columns = computed(() => [
  { key: 'user_account', label: t('userRecharges.account'), primary: true, minWidth: 102 },
  { key: 'amount', label: t('fundsLedger.amount'), weight: 1.2, minWidth: 122 },
  { key: 'status', label: t('userRecharges.status'), width: compact.value ? 168 : 206 },
  { key: 'source', label: t('userRecharges.source'), weight: 1.1, primary: !compact.value },
  { key: 'method', label: t('userRecharges.method'), primary: false },
  ...(!props.ledger ? [{ key: 'currency', label: t('userRecharges.currency'), primary: false }] : []),
  { key: 'recharged_at', label: t('userRecharges.time'), width: compact.value ? 140 : 168 },
  { key: 'actions', label: t('common.actions'), width: 106 },
])
function currency(value: string | null) {
  return value === 'CNY' ? t('userRecharges.cny') : value || t('userRecharges.unknown')
}
function methodDetail(value: string) {
  return ['alipay', 'wxpay'].includes(value) ? t(`userRecharges.methods.${value}`) : value
}
</script>
