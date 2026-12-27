<template>
  <SubsitePage v-bind="page" section="customerLedger" :description="t('companySites.customerHint')" @refresh="refresh">
    <dl v-if="ledger" class="grid min-w-0 gap-3 sm:grid-cols-3">
      <div v-for="key in metrics" :key="key" class="rounded-3xl p-4" :class="key === 'commission' ? 'card-tone-primary' : 'bg-surface'">
        <dt class="text-sm">{{ t(`companySites.${key}`) }}</dt>
        <dd class="ritel-number-display mt-1 break-all text-2xl">{{ formatTeamUsd(ledger.totals[key]) }}</dd>
      </div>
    </dl>
    <section class="grid min-w-0 gap-4">
      <AppHeading as="h2" variant="section">{{ t('companySites.customers') }}</AppHeading>
      <DataTable :columns="customerColumns" :data="customers" row-key="id" column-order-key="user-subsite-customers" :loading="page.busy">
        <template #cell-username="{ row }">
          <span class="font-medium">{{ row.username || row.email }}</span>
          <span class="cell-note">#{{ row.id }}<template v-if="row.username"> · {{ row.email }}</template></span>
        </template>
        <template #cell-status="{ value }">
          <StatusBadge :status="value" :tone="value === 'active' ? 'success' : 'neutral'"
            :label="value === 'active' ? t('common.active') : t('common.disabled')" />
        </template>
        <template #cell-balance="{ value }"><span class="font-mono tabular-nums">{{ formatTeamUsd(value) }}</span></template>
        <template #empty><EmptyState :title="t('companySites.noCustomers')" /></template>
      </DataTable>
      <div v-if="customerPage > 1 || customers.length === 50" class="flex items-center justify-end gap-3">
        <button type="button" class="btn btn-secondary" :disabled="page.busy || customerPage === 1" @click="changePage(customerPage - 1)">{{ t('common.back') }}</button>
        <span class="tabular-nums">{{ customerPage }}</span>
        <button type="button" class="btn btn-secondary" :disabled="page.busy || customers.length < 50" @click="changePage(customerPage + 1)">{{ t('common.next') }}</button>
      </div>
    </section>
    <section class="grid min-w-0 gap-4">
      <AppHeading as="h2" variant="section">{{ t('companySites.ledger') }}</AppHeading>
      <p class="text-sm text-ink-muted">{{ t('companySites.settlementHint') }}</p>
      <DataTable :columns="ledgerColumns" :data="ledger?.entries ?? []" row-key="id" column-order-key="user-subsite-ledger">
        <template #cell-created_at="{ value }">{{ formatTeamDateTime(value) }}</template>
        <template #cell-user_id="{ value }">#{{ value }}</template>
        <template #cell-actual_cost="{ value }"><span class="font-mono tabular-nums">{{ formatTeamUsd(value) }}</span></template>
        <template #cell-purchase_amount="{ value }"><span class="font-mono tabular-nums">{{ formatTeamUsd(value) }}</span></template>
        <template #cell-commission_amount="{ value }"><strong class="font-mono tabular-nums">{{ formatTeamUsd(value) }}</strong></template>
        <template #cell-settlement_status="{ value }">
          <StatusBadge :status="value" :tone="value === 'settled' ? 'success' : 'warning'" class="max-w-full whitespace-normal"
            :label="value === 'settled' ? t('companySites.settled') : t('companySites.pending')" />
        </template>
        <template #empty><EmptyState :title="t('companySites.noEntries')" /></template>
      </DataTable>
    </section>
    <CommissionPanel v-if="page.site" :site="page.site" @changed="refresh" />
  </SubsitePage>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import CommissionPanel from '@/components/user/subsite/CommissionPanel.vue'
import SubsitePage from '@/components/user/subsite/SubsitePage.vue'
import { useSubsitePage } from '@/components/user/subsite/useSubsitePage'
import { subsitesAPI, type SubsiteCustomer, type SubsiteLedger } from '@/api/subsites'
import { formatTeamDateTime, formatTeamUsd } from '@/utils/teamFormat'

const { t } = useI18n()
const metrics = ['commission', 'pending', 'settled'] as const
const customerColumns = computed(() => [
  { key: 'username', label: t('companySites.customer'), weight: 1.8 },
  { key: 'status', label: t('common.status') },
  { key: 'balance', label: t('companySites.balance'), class: 'text-right' },
])
const ledgerColumns = computed(() => [
  { key: 'created_at', label: t('companySites.entryTime'), width: 180 },
  { key: 'user_id', label: t('companySites.customer') },
  { key: 'actual_cost', label: t('companySites.spend'), class: 'text-right' },
  { key: 'purchase_amount', label: t('companySites.purchase'), class: 'text-right' },
  { key: 'commission_amount', label: t('companySites.commission'), class: 'text-right' },
  { key: 'settlement_status', label: t('common.status'), width: 192 },
])
const customers = ref<SubsiteCustomer[]>([])
const customerPage = ref(1)
const ledger = ref<SubsiteLedger>()
const { page, refresh, action } = useSubsitePage(async site => {
  if (!site) return
  const [members, summary] = await Promise.all([subsitesAPI.customers(site.id), subsitesAPI.ledger(site.id)])
  customers.value = members
  customerPage.value = 1
  ledger.value = summary
})

function changePage(number: number) {
  action(async id => {
    customers.value = await subsitesAPI.customers(id, number)
    customerPage.value = number
  }, false)
}
</script>
