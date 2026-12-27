<template>
  <section v-if="admin || error || loading || total || search || appliedSearch || status" class="grid gap-4" aria-labelledby="coupon-usage">
    <h2 id="coupon-usage" :class="admin ? 'sr-only' : 'px-5 text-xl font-bold'">{{ t('coupon.usage') }}</h2>
    <TablePageLayout>
      <template #filters>
        <FilterBar :resettable="false" @submit="find">
          <input v-model="search" :placeholder="t(admin ? 'coupon.usageSearch' : 'coupon.usageSearchMine')" :aria-label="t(admin ? 'coupon.usageSearch' : 'coupon.usageSearchMine')" class="input filter-bar-search" />
          <select v-model="status" :aria-label="t('coupon.status')" class="input" @change="find">
            <option value="">{{ t('coupon.all') }}</option>
            <option v-for="s in ['reserved', 'used', 'released', 'conflict', 'honored']" :key="s" :value="s">{{ t('coupon.' + s) }}</option>
          </select>
        </FilterBar>
        <p v-if="error" role="alert" class="mt-3 text-[var(--ritel-danger)]">{{ error }}</p>
      </template>
      <template #table>
        <DataTable v-if="!error" :columns="columns" :data="rows" :loading="loading" row-key="order_id" :column-order-key="admin ? 'table-columns:coupon-usage-admin:v1' : 'table-columns:coupon-usage:v1'">
          <template #cell-name="{ row }"><span class="font-semibold">{{ row.name }}</span><span class="cell-note">#{{ row.coupon_id }}</span></template>
          <template #cell-user_email="{ row }"><span class="block truncate" :title="row.user_email">{{ row.user_email || '#' + row.user_id }}</span></template>
          <template #cell-order_id="{ row }">#{{ row.order_id }}<span class="cell-note">{{ t('payment.status.' + row.order_status.toLowerCase(), row.order_status) }}</span></template>
          <template #cell-status="{ row }"><span class="badge" :class="{ used: 'badge-success', honored: 'badge-success', reserved: 'badge-warning', conflict: 'badge-danger' }[row.status as string] || 'badge-gray'">{{ t('coupon.' + row.status) }}</span></template>
          <template #cell-discount_amount="{ row }"><span class="tabular-nums">{{ formatPaymentAmount(row.discount_amount, row.currency) }}<template v-if="row.bonus_amount"> + ${{ row.bonus_amount.toFixed(2) }}</template></span></template>
          <template #cell-used_at="{ row }">{{ formatTimestamp(row.used_at || row.created_at) }}</template>
          <template #empty><p class="py-8 text-center text-ink-muted">{{ t('coupon.noUsage') }}</p></template>
        </DataTable>
      </template>
      <template v-if="total > 20" #pagination><Pagination :page="page" :total="total" :page-size="20" @update:page="page = $event; load()" /></template>
    </TablePageLayout>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import FilterBar from '@/components/common/FilterBar.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import type { Column } from '@/components/common/types'
import { formatTimestamp } from '@/utils/consoleDisplay'
import { formatPaymentAmount } from './currency'
import Pagination from '@/components/common/Pagination.vue'
import { useListSearch } from '@/composables/useListSearch'
import { adminCouponAPI, couponAPI, type CouponUsage } from '@/api/coupons'
const props = defineProps<{ admin?: boolean }>()
const { t } = useI18n()
const rows = ref<CouponUsage[]>([]), page = ref(1), total = ref(0), status = ref(''), error = ref(''), loading = ref(false)
const { search, appliedSearch, applySearch: find } = useListSearch(() => {
  page.value = 1
  void load()
})
const columns = computed<Column[]>(() => [
  { key: 'name', label: t('coupon.name') },
  ...(props.admin ? [{ key: 'user_email', label: t('coupon.user') }] : []),
  { key: 'order_id', label: t('coupon.order') }, { key: 'status', label: t('coupon.status') },
  { key: 'discount_amount', label: t('coupon.benefit') }, { key: 'used_at', label: t('coupon.usageTime') },
])
let version = 0
async function load() {
  const v = ++version; loading.value = true; error.value = ''
  try {
    const { data } = await (props.admin ? adminCouponAPI : couponAPI).usage({ page: page.value, page_size: 20, search: appliedSearch.value, status: status.value })
    if (v === version) { rows.value = data.items; total.value = data.total }
  } catch (e) { if (v === version) error.value = (e as Error).message }
  finally { if (v === version) loading.value = false }
}
onMounted(load)
onBeforeUnmount(() => { version++ })
</script>
