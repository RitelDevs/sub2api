<template>
  <AppLayout>
    <TablePageLayout open>
      <template #filters>
        <FilterBar :active="[filters.start_at, filters.end_at].filter(Boolean).length" :submittable="false" @submit="reloadFromFirstPage" @reset="clearDates">
          <input v-model="filters.search" type="search" class="input filter-bar-search" :aria-label="t('admin.affiliates.records.search')" :placeholder="t('admin.affiliates.records.searchPlaceholder')" @input="debounceLoad" />
          <template #more>
            <label>{{ t('consoleFields.startDate') }}<input v-model="filters.start_at" type="date" class="input" :max="filters.end_at || undefined" :title="t('admin.affiliates.records.startAt')" @change="reloadFromFirstPage" /></label>
            <label>{{ t('consoleFields.endDate') }}<input v-model="filters.end_at" type="date" class="input" :min="filters.start_at || undefined" :title="t('admin.affiliates.records.endAt')" @change="reloadFromFirstPage" /></label>
          </template>
          <template #tools>
            <TableToolbarTarget kind="actions" />
            <RefreshButton :spinning="loading || refreshing" :disabled="loading || refreshing" @click="loadRecords" />
          </template>
        </FilterBar>
      </template>

      <template #table>
        <DataTable :column-order-key="`table-columns:affiliate-${type}:v1`"
          :columns="columns"
          :primary-columns="type === 'rebates' ? ['order', 'inviter', 'invitee', 'rebate_amount', 'created_at'] : type === 'transfers' ? ['user', 'action', 'amount', 'available_quota_after', 'created_at'] : undefined"
          :data="records"
          :loading="loading"
          :server-side-sort="true"
          default-sort-key="created_at"
          default-sort-order="desc"
          :sort-storage-key="sortStorageKey"
          @sort="handleSort"
        >
          <template #cell-inviter="{ row }">
            <UserCell
              :id="row.inviter_id"
              :email="row.inviter_email"
              :username="row.inviter_username"
              :clickable="props.type !== 'transfers'"
              @open="openUserOverview"
            />
          </template>
          <template #cell-invitee="{ row }">
            <span v-if="row.invitee_id == null" class="text-sm text-ink-muted">-</span>
            <UserCell
              v-else
              :id="row.invitee_id"
              :email="row.invitee_email"
              :username="row.invitee_username"
              :clickable="props.type !== 'transfers'"
              @open="openUserOverview"
            />
          </template>
          <template #cell-user="{ row }">
            <UserCell
              :id="row.user_id"
              :email="row.user_email"
              :username="row.username"
              :clickable="true"
              @open="openUserOverview"
            />
          </template>
          <template #cell-aff_code="{ row }">
            <span class="font-mono text-sm text-ink">{{ row.aff_code || '-' }}</span>
          </template>
          <template #cell-order="{ row }">
            <span v-if="row.order_id == null" class="text-sm text-ink-muted">-</span>
            <div v-else class="space-y-0.5">
              <div class="font-mono text-sm text-ink">#{{ row.order_id }}</div>
              <div class="max-w-56 truncate text-sm text-ink-muted">{{ displayOrderNumber(row.out_trade_no) }}</div>
            </div>
          </template>
          <template #cell-payment_type="{ row }">
            <template v-if="row.payment_type">{{ t('payment.methods.' + row.payment_type, row.payment_type) }}</template>
            <span v-else class="text-sm text-ink-muted">-</span>
          </template>
          <template #cell-order_status="{ row }">
            <OrderStatusBadge v-if="row.order_status" :status="row.order_status" />
            <span v-else class="text-sm text-ink-muted">-</span>
          </template>
          <template #cell-total_rebate="{ row }">
            <AmountText :value="row.total_rebate" />
          </template>
          <template #cell-order_amount="{ row }">
            <NullableAmountText :value="row.order_amount" />
          </template>
          <template #cell-pay_amount="{ row }">
            <span v-if="row.pay_amount == null" class="text-sm text-ink-muted">-</span>
            <span v-else class="text-sm text-ink">¥{{ formatAmount(row.pay_amount) }}</span>
          </template>
          <template #cell-rebate_amount="{ row }">
            <div class="flex flex-wrap items-center gap-2">
              <AmountText :value="row.rebate_amount" strong />
              <StatusBadge v-if="row.action === 'reverse'" status="reverse" tone="warning" :label="t('admin.affiliates.records.refundReversal')" />
            </div>
          </template>
          <template #cell-action="{ row }">
            <span :class="['badge whitespace-nowrap', row.action === 'withdraw' ? 'badge-warning' : 'badge-primary']">
              {{ outflowTypeLabel(row.action) }}
            </span>
          </template>
          <template #cell-amount="{ row }">
            <AmountText :value="row.amount" strong />
          </template>
          <template #cell-balance_after="{ row }">
            <NullableAmountText :value="row.balance_after" />
          </template>
          <template #cell-available_quota_after="{ row }">
            <NullableAmountText :value="row.available_quota_after" />
          </template>
          <template #cell-frozen_quota_after="{ row }">
            <NullableAmountText :value="row.frozen_quota_after" />
          </template>
          <template #cell-history_quota_after="{ row }">
            <NullableAmountText :value="row.history_quota_after" />
          </template>
          <template #cell-created_at="{ row }">
            <span class="text-sm text-ink">{{ formatDateTime(row.created_at) }}</span>
          </template>
        </DataTable>
      </template>

      <template #pagination>
        <InfiniteListSentinel
          :loading="loading || loadingMore || refreshing"
          :error="listError"
          :has-more="hasMore"
          @load-more="loadMore"
          @retry="retry"
        />
      </template>
    </TablePageLayout>



    <BaseDialog
      :show="overviewDialog"
      :title="t('admin.affiliates.overview.title')"
      width="normal"
      @close="overviewVersion++; overviewDialog = false"
    >
      <div v-if="overviewLoading" class="flex justify-center py-8">
        <LoadingSpinner />
      </div>
      <div v-else-if="selectedOverview" class="space-y-4">
        <PersonCell :name="selectedOverview.username" :email="selectedOverview.email" :meta="`#${selectedOverview.user_id}`" />
        <div class="grid gap-3 sm:grid-cols-2">
          <OverviewStat :label="t('admin.affiliates.overview.affCode')" :value="selectedOverview.aff_code || '-'" mono />
          <OverviewStat :label="t('admin.affiliates.overview.rebateRate')" :value="formatPercent(selectedOverview.rebate_rate_percent)" />
          <OverviewStat :label="t('admin.affiliates.overview.invitedCount')" :value="String(selectedOverview.invited_count)" />
          <OverviewStat :label="t('admin.affiliates.overview.rebatedInviteeCount')" :value="String(selectedOverview.rebated_invitee_count)" />
          <OverviewStat :label="t('admin.affiliates.overview.availableQuota')" :value="formatAffiliateMoney(selectedOverview.available_quota)" />
          <OverviewStat :label="t('admin.affiliates.overview.historyQuota')" :value="formatAffiliateMoney(selectedOverview.history_quota)" />
        </div>
      </div>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { formatAffiliateMoney } from '@/features/user-affiliate/affiliateMoney'
import { displayOrderNumber, formatAmount } from '@/utils/consoleDisplay'
import { computed, defineComponent, h, onMounted, onUnmounted, watch, reactive, ref, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import PersonCell from '@/components/admin/user/PersonCell.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'
import type { Column } from '@/components/common/types'
import { useAppStore } from '@/stores/app'
import { affiliatesAPI, type AffiliateInviteRecord, type AffiliateRebateRecord, type AffiliateTransferRecord, type AffiliateUserOverview, type ListAffiliateRecordsParams } from '@/api/admin/affiliates'
import type { PaginatedResponse } from '@/types'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { formatDateTime as formatDisplayDateTime } from '@/utils/format'

type RecordType = 'invites' | 'rebates' | 'transfers'
type AffiliateRecord = AffiliateInviteRecord | AffiliateRebateRecord | AffiliateTransferRecord

const props = defineProps<{
  type: RecordType
}>()

const { t } = useI18n()
const appStore = useAppStore()
const filters = reactive({ search: '', start_at: '', end_at: '' })
const appliedSearch = ref('')
const overviewDialog = ref(false)
const overviewLoading = ref(false)
const selectedOverview = ref<AffiliateUserOverview | null>(null)
let debounceTimer: ReturnType<typeof setTimeout> | null = null

const columns = computed<Column[]>(() => {
  if (props.type === 'invites') {
    return [
      { key: 'inviter', label: t('admin.affiliates.records.inviter'), sortable: true },
      { key: 'invitee', label: t('admin.affiliates.records.invitee'), sortable: true },
      { key: 'aff_code', label: t('admin.affiliates.records.affCode'), sortable: true },
      { key: 'total_rebate', label: t('admin.affiliates.records.totalRebate'), sortable: true },
      { key: 'created_at', label: t('admin.affiliates.records.invitedAt'), sortable: true },
    ]
  }
  if (props.type === 'rebates') {
    return [
      { key: 'order', label: t('admin.affiliates.records.order'), sortable: true },
      { key: 'inviter', label: t('admin.affiliates.records.inviter'), sortable: true },
      { key: 'invitee', label: t('admin.affiliates.records.invitee'), sortable: true },
      { key: 'order_amount', label: t('admin.affiliates.records.orderAmount'), sortable: true },
      { key: 'pay_amount', label: t('admin.affiliates.records.payAmount'), sortable: true },
      { key: 'rebate_amount', label: t('admin.affiliates.records.rebateAmount') },
      { key: 'payment_type', label: t('admin.affiliates.records.paymentType'), sortable: true },
      { key: 'order_status', label: t('admin.affiliates.records.orderStatus'), sortable: true },
      { key: 'created_at', label: t('admin.affiliates.records.rebatedAt'), sortable: true },
    ]
  }
  return [
    { key: 'user', label: t('admin.affiliates.records.user'), sortable: true },
    { key: 'action', label: t('admin.affiliates.records.outflowType'), sortable: true },
    { key: 'amount', label: t('admin.affiliates.records.transferAmount'), sortable: true },
    { key: 'balance_after', label: t('admin.affiliates.records.balanceAfter'), sortable: true },
    { key: 'available_quota_after', label: t('admin.affiliates.records.availableQuotaAfter'), sortable: true },
    { key: 'frozen_quota_after', label: t('admin.affiliates.records.frozenQuotaAfter'), sortable: true },
    { key: 'history_quota_after', label: t('admin.affiliates.records.historyQuotaAfter'), sortable: true },
    { key: 'created_at', label: t('admin.affiliates.records.transferredAt'), sortable: true },
  ]
})

const sortStorageKey = computed(() => `admin-affiliate-${props.type}-table-sort`)

function loadInitialSortState(): { sort_by: string; sort_order: 'asc' | 'desc' } {
  const fallback = { sort_by: 'created_at', sort_order: 'desc' as 'asc' | 'desc' }
  try {
    const raw = localStorage.getItem(sortStorageKey.value)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as { key?: string; order?: string }
    const key = typeof parsed.key === 'string' ? parsed.key : ''
    if (!columns.value.some((column) => column.key === key && column.sortable)) return fallback
    return {
      sort_by: key,
      sort_order: parsed.order === 'asc' ? 'asc' : 'desc',
    }
  } catch {
    return fallback
  }
}

const sortState = reactive(loadInitialSortState())

function userTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return 'UTC'
  }
}

function buildParams(page: number): ListAffiliateRecordsParams {
  return {
    page,
    page_size: 20,
    search: appliedSearch.value.trim() || undefined,
    start_at: filters.start_at || undefined,
    end_at: filters.end_at || undefined,
    sort_by: sortState.sort_by,
    sort_order: sortState.sort_order,
    timezone: userTimezone(),
  }
}

async function fetchRecords(params: ListAffiliateRecordsParams): Promise<PaginatedResponse<AffiliateRecord>> {
  if (props.type === 'invites') {
    return affiliatesAPI.listInviteRecords(params)
  }
  if (props.type === 'rebates') {
    return affiliatesAPI.listRebateRecords(params)
  }
  return affiliatesAPI.listTransferRecords(params)
}

const {
  items: records, loading, loadingMore, refreshing, error: listError, hasMore,
  reset: reloadFromFirstPage, refresh: loadRecords, loadMore, retry,
} = useInfiniteList<AffiliateRecord>({
  pageSize: 20,
  // Rebate accruals have no unique ID in this API. Keep equal ledger entries.
  fetchPage: page => fetchRecords(buildParams(page)),
})
watch(listError, error => {
  if (error) appStore.showError(extractI18nErrorMessage(error, t, 'admin.affiliates.errors', t('common.error')))
})
watch(() => props.type, () => {
  Object.assign(sortState, loadInitialSortState())
  void reloadFromFirstPage()
})
onUnmounted(() => { if (debounceTimer) clearTimeout(debounceTimer) })

function debounceLoad() {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => { appliedSearch.value = filters.search; void reloadFromFirstPage() }, 300)
}

function handleSort(key: string, order: 'asc' | 'desc') {
  sortState.sort_by = key
  sortState.sort_order = order
  void reloadFromFirstPage()
}



function outflowTypeLabel(action: string | null | undefined): string {
  return action === 'withdraw'
    ? t('admin.affiliates.outflowTypes.withdraw')
    : t('admin.affiliates.outflowTypes.transfer')
}

function formatPercent(value: number | null | undefined): string {
  const rounded = Math.round(Number(value || 0) * 100) / 100
  return `${Number.isInteger(rounded) ? rounded.toString() : rounded.toString()}%`
}

function formatDateTime(value: string | null | undefined): string {
  return value ? formatDisplayDateTime(value) : '-'
}

let overviewVersion = 0
async function openUserOverview(userId: number) {
  if (!userId) return
  const version = ++overviewVersion
  overviewDialog.value = true
  overviewLoading.value = true
  selectedOverview.value = null
  try {
    const overview = await affiliatesAPI.getUserOverview(userId)
    if (version === overviewVersion) selectedOverview.value = overview
  } catch (error) {
    if (version !== overviewVersion) return
    overviewDialog.value = false
    appStore.showError(extractI18nErrorMessage(error, t, 'admin.affiliates.errors', t('common.error')))
  } finally {
    if (version === overviewVersion) overviewLoading.value = false
  }
}

const UserCell = defineComponent({
  props: {
    id: { type: Number, required: true },
    email: { type: String, default: '' },
    username: { type: String, default: '' },
    clickable: { type: Boolean, default: false },
  },
  emits: ['open'],
  setup(cellProps, { emit }) {
    return () => h(cellProps.clickable ? 'button' : 'div', {
      class: 'min-h-11 max-w-full text-left hover:underline underline-offset-4',
      type: cellProps.clickable ? 'button' : undefined,
      onClick: cellProps.clickable ? () => emit('open', cellProps.id) : undefined,
    }, [h(PersonCell, { name: cellProps.username, email: cellProps.email, meta: `#${cellProps.id}`, size: 34 })])
  },
})

const AmountText = defineComponent({
  props: {
    value: { type: Number, default: 0 },
    strong: { type: Boolean, default: false },
  },
  setup(amountProps) {
    return () => h('span', {
      class: !amountProps.strong
        ? 'text-sm text-ink'
        : amountProps.value < 0
          ? 'text-sm font-semibold text-[var(--ritel-danger)]'
          : 'text-sm font-semibold text-[var(--ritel-leaf-deep)]',
    }, formatAffiliateMoney(amountProps.value))
  },
})

const NullableAmountText = defineComponent({
  props: {
    value: { type: Number as PropType<number | null | undefined>, default: null },
  },
  setup(amountProps) {
    return () => {
      const value = amountProps.value
      if (value === null || value === undefined) {
        return h('span', { class: 'text-sm text-ink-muted' }, '-')
      }
      return h(AmountText, { value })
    }
  },
})

const OverviewStat = defineComponent({
  props: {
    label: { type: String, required: true },
    value: { type: String, required: true },
    mono: { type: Boolean, default: false },
  },
  setup(statProps) {
    return () => h('div', { class: 'rounded-[22px] bg-surface-2 p-4 [overflow-wrap:anywhere]' }, [
      h('div', { class: 'text-sm text-ink-muted' }, statProps.label),
      h('div', {
        class: statProps.mono
          ? 'mt-1 font-mono text-base font-semibold text-ink'
          : 'mt-1 text-base font-semibold text-ink',
      }, statProps.value),
    ])
  },
})

onMounted(() => {
  void reloadFromFirstPage()
})

function clearDates() {
  filters.start_at = ''
  filters.end_at = ''
  reloadFromFirstPage()
}
</script>
