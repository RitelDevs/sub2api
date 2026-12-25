<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { routeLocationKey } from 'vue-router'
import UsageTable from '@/components/admin/usage/UsageTable.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import UserErrorRequestsTable from '@/components/user/UserErrorRequestsTable.vue'
import UsageReceiptDialog from '@/components/user/UsageReceiptDialog.vue'
import { usageCharge } from '@/components/user/dashboard/overviewRequests'
import { consoleUiMessages } from '@/i18n/consoleCopy'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import type { UsageLog } from '@/types'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import type { RecordSort, UsageQuery } from './usageQuery'
import type { UsageColumns } from './useUsageColumns'
import type { useUsageRecords } from './useUsageRecords'

type Records = ReturnType<typeof useUsageRecords>
const props = defineProps<{
  query: UsageQuery
  logs: Records['logs']
  errors: Records['errors']
  columns: UsageColumns
  toolbarTarget: HTMLElement | null
}>()
const emit = defineEmits<{ sort: [key: string, order: RecordSort['sort_order']] }>()
const { t, locale } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const route = inject(routeLocationKey, undefined)
const supportEnabled = computed(() => !authStore.isAdmin && !authStore.isObserver && resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.supportTickets))
const visibleKeys = computed(() => props.columns.columns.map(column => column.key))
const primaryKeys = computed(() => props.columns.columns.filter(column => column.primary !== false).map(column => column.key))
const receipt = ref<InstanceType<typeof UsageReceiptDialog>>()
const receiptLabel = computed(() => consoleUiMessages(locale?.value ?? 'en').requestDetails.receipt)
const receiptDetails = (row: UsageLog) => ({
  path: '/usage',
  query: { ...route?.query, view: 'records', usage_id: row.id },
  hash: route?.hash,
})
function sort(key: string, order: RecordSort['sort_order']) { emit('sort', key, order) }
function ipGeoFailed() { appStore.showError(t('usage.ipGeo.batchFailed')) }
</script>

<template>
  <template v-if="query.task === 'usage'">
    <UsageTable
      :toolbar-target="toolbarTarget" flat :data="logs.items" :expand-row-key="logs.selectedId"
      :support-enabled="supportEnabled" :loading="logs.loading" :error="logs.error" :columns="columns.columns"
      server-side-sort :show-account-billing="false" :show-upstream-endpoint="false" cache-rate-audience="user"
      :default-sort-key="query.sort.sort_by" :default-sort-order="query.sort.sort_order"
      @column-reorder="columns.setColumnOrder" @sort="sort" @ipGeoBatchFailed="ipGeoFailed"
    >
      <template #detail-actions="{ row }">
        <button class="btn btn-sm btn-tonal" type="button" aria-haspopup="dialog" :data-usage-receipt="row.id"
          :aria-label="`${receiptLabel} · ${row.model} · #${row.id}`" @click.stop="receipt?.show(row)">
          {{ receiptLabel }}
        </button>
      </template>
      <template #billed-amount="{ row }">{{ usageCharge(row.actual_cost) }}</template>
    </UsageTable>
    <UsageReceiptDialog :key="route?.fullPath" ref="receipt" :details-link="receiptDetails" />
    <InfiniteListSentinel :loading="logs.loading || logs.loadingMore || logs.refreshing" :error="logs.error"
      :has-more="logs.hasMore" @load-more="logs.loadMore" @retry="logs.retry" />
  </template>
  <UserErrorRequestsTable v-else-if="query.task === 'errors'"
    :toolbar-target="toolbarTarget" :rows="errors.items" :loading="errors.loading"
    :loading-more="errors.loadingMore || errors.refreshing" :has-more="errors.hasMore" :error="errors.error"
    :visible-column-keys="visibleKeys" :primary-column-keys="primaryKeys"
    :sort-by="query.errorSort.sort_by" :sort-order="query.errorSort.sort_order"
    @column-reorder="columns.setColumnOrder" @sort="sort" @ipGeoBatchFailed="ipGeoFailed"
    @load-more="errors.loadMore" @retry="errors.retry"
  />
</template>
