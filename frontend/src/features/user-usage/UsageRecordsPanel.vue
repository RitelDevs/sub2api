<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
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
import type { UsageLog, UserErrorRequest } from '@/types'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import type { RecordSort, UsageQuery } from './usageQuery'
import type { UsageColumns } from './useUsageColumns'
import type { useUsageRecords } from './useUsageRecords'

type Records = ReturnType<typeof useUsageRecords>
const props = defineProps<{
  allowErrors: boolean
  query: UsageQuery
  logs: Records['logs']
  errors: Records['errors']
  columns: UsageColumns
  toolbarTarget: HTMLElement | null
}>()
const emit = defineEmits<{
  sort: [key: string, order: RecordSort['sort_order']]
  related: [row: UsageLog | UserErrorRequest]
  inspect: [id?: number]
}>()
const { t, locale } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const route = inject(routeLocationKey, undefined)
const supportEnabled = computed(() => !authStore.isAdmin && !authStore.isObserver && resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.supportTickets))
// A custom column layout always keeps the order chosen in ColumnSettings.
const compact = computed(() => {
  const { columns, defaultFields } = props.columns
  const main = columns.filter(column => column.primary)
  return main.length === defaultFields.length && main.every((column, i) => column.key === defaultFields[i])
})
const receipt = ref<InstanceType<typeof UsageReceiptDialog>>()
const ledger = ref<HTMLElement>()
watch(() => [props.logs.selectedId, props.logs.loading] as const, ([id, loading]) => {
  if (!id || loading) return
  const row = ledger.value?.querySelector<HTMLButtonElement>(`[data-usage-receipt="${id}"]`)
  if (row && row.getBoundingClientRect().bottom > window.innerHeight) row.scrollIntoView?.({ block: 'center' })
}, { flush: 'post' })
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
  <div ref="ledger" class="usage-ledger" :class="{ compact }">
    <template v-if="query.task === 'usage'">
      <div v-if="logs.detailFailed" class="card-tone-orange mb-3 flex flex-wrap items-center justify-between gap-2 rounded-3xl px-5 py-3" role="alert">
        {{ t('usage.personal.requestUnavailable', { id: query.usageId }) }}
        <button type="button" class="btn btn-sm btn-secondary" data-testid="retry-request" @click="logs.retryDetail">{{ t('common.retry') }}</button>
      </div>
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
          <button v-if="allowErrors" class="btn btn-sm btn-ghost" type="button" @click.stop="emit('related', row)">{{ t('usage.personal.dayFailures') }}</button>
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
      :columns="columns.columns" :linked-id="query.errorId" @inspect="emit('inspect', $event)" @compare="emit('related', $event)"
      :sort-by="query.errorSort.sort_by" :sort-order="query.errorSort.sort_order"
      @column-reorder="columns.setColumnOrder" @sort="sort" @ipGeoBatchFailed="ipGeoFailed"
      @load-more="errors.loadMore" @retry="errors.retry"
    />
  </div>
</template>

<style scoped>
.usage-ledger :deep(.usage-row-details .usage-row-actions) { order: -1; }
.usage-ledger :deep(.usage-row-details .usage-reading) { justify-items: start; text-align: left; }
@media (max-width: 767px) {
  .usage-ledger :deep(.table-details-toggle), .usage-ledger :deep(.usage-reading) { min-height: 44px; align-content: center; }
  .usage-ledger :deep(.usage-row-actions) { align-items: stretch; gap: 4px; }
  .usage-ledger :deep(.usage-row-actions .btn) { flex: 1 1 0; min-width: 0; padding-inline: 6px; font-size: .875rem; text-align: center; }
  .usage-ledger :deep(.usage-row-details > dl), .usage-ledger :deep(.table-details-grid) {
    grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding: 14px; border-radius: var(--ritel-radius-tile); background: var(--ritel-surface-1);
  }
  .usage-ledger :deep(dl > :is([data-field='latency'], [data-field='request_id'], [data-field='user_agent'], [data-field='ip_address'], [data-field='client_ip'])) { grid-column: 1 / -1; }
  .usage-ledger :deep(dl > [data-field='latency']) { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 4px 12px; }
  .usage-ledger :deep(dl > [data-field='request_id'] dd > div) { max-width: none; justify-content: space-between; }
  .usage-ledger :deep(dl > [data-field='request_id'] button) { width: 44px; height: 44px; }
  .usage-ledger :deep(dl > [data-field] .truncate) { white-space: normal; overflow-wrap: anywhere; }
  .compact :deep(.table-card) { padding: 12px 16px; }
  .compact :deep(.table-card > div) { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 38%); align-items: center; gap: 4px 8px; }
  .compact :deep(.table-card > div > *) { min-width: 0; margin-block: 0; }
  .compact :deep(.table-record-field) { grid-template-columns: minmax(0, 1fr); }
  .compact :deep(.table-record-label) { @apply sr-only; }
  .compact :deep(.table-record-field.is-title .table-record-value) { font-size: .875rem; font-weight: 500; }
  .compact :deep(.table-record-field:is([data-field='api_key'], [data-field='key_name'])) { grid-area: 1 / 2; color: var(--ritel-muted); }
  .compact :deep([data-field='api_key'] button) { min-height: 44px; margin-left: auto; }
  .compact :deep(.table-record-field[data-field='model']) { grid-area: 2 / 1; }
  .compact :deep(.table-record-field:is([data-field='cost'], [data-field='status'])) { grid-area: 2 / 2; }
  .compact :deep(.table-record-field[data-field='message']) { grid-column: 1; }
  .compact :deep(.error-table .table-details-toggle) { grid-column: 2; }
  .compact :deep(.table-record-field:is([data-field='message'], [data-field='tokens'], [data-field='model']) .table-record-value) { text-align: left; }
  .compact :deep(.table-record-field :is(.usage-model, .error-model)) { flex-direction: row; justify-content: flex-start; gap: 8px; text-align: left; }
  .compact :deep(.table-record-field[data-field='tokens'] .usage-reading) { justify-items: start; }
  .compact :deep(.table-record-field .usage-line) { flex-wrap: wrap; white-space: normal; }
  .compact :deep(.usage-reading) { max-width: 100%; overflow-wrap: anywhere; }
  .compact :deep(.table-details-toggle) { justify-self: end; min-width: 64px; }
  .compact :deep(.table-details-toggle + div) { grid-column: 1 / -1; }
}
</style>
