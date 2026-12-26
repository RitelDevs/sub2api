<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { formatDateTime } from '@/utils/format'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import '@/components/admin/user/peopleList.css'
import PersonCell from '@/components/admin/user/PersonCell.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import UserLiveUsageCell from '@/components/user/UserLiveUsageCell.vue'
import UserConcurrencyCell from '@/components/user/UserConcurrencyCell.vue'
import PlatformUsageBreakdown from '@/components/user/PlatformUsageBreakdown.vue'
import PlatformCostCell from '@/components/user/PlatformCostCell.vue'
import UserFilters from './UserFilters.vue'
import UserGroupsCell from './UserGroupsCell.vue'
import UserQuotaCell from './UserQuotaCell.vue'
import UserRowActions from './UserRowActions.vue'
import UserTaskDialog from './UserTaskDialog.vue'
import UserUsageSort from './UserUsageSort.vue'
import { useUserList } from './useUserList'
import { formatAttribute } from './useUserMetrics'
import { platforms, tableSortKey, usageKeys } from './useUserSort'
import type { UserTask } from './userTasks'
import type { useUserColumns } from './useUserColumns'
import type { AdminUser } from '@/types'

const { table } = defineProps<{ table: ReturnType<typeof useUserColumns> }>()
const { t } = useI18n()
const app = useAppStore()
const auth = useAuthStore()
const { columns, definitions } = table
const {
  users, list, error, busy, filters, sorting, metrics, quotas, changing, toggleStatus,
  select, selectedIds, clearSelection, deletable, balanceChanged, limitsChanged, deleted, attributesChanged
} = useUserList(table)
const { usage, attributes, now, concurrency } = metrics
const { usage: usageSort, field } = sorting
const usageColumns = computed(() => columns.value.filter(column => usageKeys.includes(column.key)))
const task = shallowRef<UserTask | null>(null)
const canReview = computed(() => auth.isAdmin && app.cachedPublicSettings?.teams_enabled === true)
watch(canReview, allowed => { if (!allowed && task.value?.kind === 'review') task.value = null })
function open(next: UserTask) {
  if (task.value || !auth.isAdmin || (next.kind === 'review' && !canReview.value)) return
  task.value = next
}
defineExpose({ create: () => open({ kind: 'create' }) })
const selectionLabel = (user: AdminUser) => t('admin.users.bulkLimits.selectUser', { email: user.email })
const daysLeft = (end: string) => Math.ceil((Date.parse(end) - Date.now()) / 86_400_000)
const failures = computed(() => [
  { label: error.value, retry: list.retry },
  { label: usage.failed.value.size ? `${t('admin.users.columns.usage')} · ${t('common.notAvailable')}` : '', retry: usage.retry },
  { label: attributes.failed.value.size ? t('admin.users.attributes.failedToLoad') : '', retry: attributes.retry }
].filter(entry => entry.label))
</script>

<template>
  <TablePageLayout open class="people-list user-directory">
    <template #filters>
      <UserFilters :filters="filters" :busy="busy" :usage-sorted="!!usageSort" @configure="open({ kind: 'attributes' })" @refresh="list.refresh">
        <UserUsageSort :columns="usageColumns" :sort="usageSort" :class="{ 'md:hidden': !usageSort && !table.hiddenColumns.has('usage') }"
          @cycle="sorting.cycle" @clear="sorting.clear" />
      </UserFilters>
    </template>
    <template #table>
      <div v-if="selectedIds.length" class="card-tone-primary mb-3 flex flex-wrap items-center gap-2 rounded-[22px] px-5 py-3">
        <strong role="status" class="mr-auto">{{ t('admin.users.bulkLimits.selectedCount', { count: selectedIds.length }) }}</strong>
        <button type="button" class="btn btn-ghost" @click="clearSelection">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-secondary" data-test="bulk-edit-limits" :disabled="!!task" @click="open({ kind: 'limits', ids: [...selectedIds] })">
          {{ t('admin.users.bulkLimits.action', { count: selectedIds.length }) }}
        </button>
        <button type="button" class="btn btn-danger" data-test="bulk-delete-users" :disabled="!!task || !deletable.length" @click="open({ kind: 'bulkDelete', ids: [...deletable] })">
          {{ t('admin.users.bulkDelete.action', { count: deletable.length }) }}
        </button>
      </div>
      <div v-for="failure in failures" :key="failure.label" role="alert" class="badge-danger mb-3 flex items-center justify-between gap-3 rounded-[22px] px-5 py-3">
        <span class="min-w-0 [overflow-wrap:anywhere]">{{ failure.label }}</span>
        <button type="button" class="btn btn-secondary shrink-0" @click="failure.retry">{{ t('common.retry') }}</button>
      </div>
      <span v-if="list.refreshing.value && users.length" role="status" class="sr-only">{{ t('admin.users.refreshingList') }}</span>
      <DataTable :key="usageSort ? 'usage' : 'field'" :columns="columns" :data="users" row-key="id"
        :loading="list.loading.value && !users.length" selectable :selected-keys="selectedIds" :selection-label="selectionLabel"
        :expandable-actions="false" server-side-sort :default-sort-key="usageSort ? '' : field.key" :default-sort-order="field.order"
        :sort-storage-key="usageSort ? undefined : tableSortKey" @sort="sorting.sort"
        @column-reorder="table.setColumnOrder" @update:selected-keys="select">
        <template #cell-email="{ row }">
          <PersonCell :name="row.username" :email="row.email">
            <template #badge>
              <StatusBadge v-if="row.role !== 'user'" tone="violet" :status="row.role" :label="t(`admin.users.roles.${row.role}`)" />
              <StatusBadge v-if="row.status !== 'active'" tone="danger" :status="row.status" :label="t('admin.users.disabled')" />
            </template>
          </PersonCell>
        </template>
        <template #cell-username="{ value }">{{ value || '-' }}</template>
        <template #cell-notes="{ value }"><span class="[overflow-wrap:anywhere]">{{ value || '-' }}</span></template>
        <template v-for="def in definitions" :key="def.id" #[`cell-attr_${def.id}`]="{ row }">
          <span class="[overflow-wrap:anywhere]">{{ formatAttribute(def, attributes.values.get(row.id)?.[def.id]) }}</span>
        </template>
        <template #cell-role="{ value }">
          <StatusBadge :status="value" :tone="value === 'user' ? 'neutral' : 'violet'" :label="t(`admin.users.roles.${value}`)" />
        </template>
        <template #cell-status="{ value }">
          <StatusBadge :status="value" :tone="value === 'active' ? 'success' : 'danger'" :label="t(value === 'active' ? 'common.active' : 'admin.users.disabled')" />
        </template>
        <template #cell-groups="{ row }">
          <UserGroupsCell :user="row" :groups="filters.groups" @replace="group => open({ kind: 'replace', user: row, group })" />
        </template>
        <template #cell-subscriptions="{ row }">
          <div v-if="row.subscriptions?.length" class="flex flex-wrap gap-1.5">
            <GroupBadge v-for="sub in row.subscriptions" :key="sub.id" :name="sub.group?.name || ''" :platform="sub.group?.platform"
              :subscription-type="sub.group?.subscription_type" :rate-multiplier="sub.group?.rate_multiplier"
              :days-remaining="sub.expires_at ? daysLeft(sub.expires_at) : null" :title="sub.expires_at ? formatDateTime(sub.expires_at) : ''" />
          </div>
          <span v-else class="text-ink-muted">{{ t('admin.users.noSubscription') }}</span>
        </template>
        <template #cell-balance="{ row, value }">
          <div class="flex flex-wrap items-center gap-1">
            <button type="button" class="ritel-number min-h-11 text-lg font-bold underline-offset-4 hover:underline [overflow-wrap:anywhere]"
              :title="t('admin.users.balanceHistoryTip')" @click.stop="open({ kind: 'history', user: row })">${{ value.toFixed(2) }}</button>
            <button type="button" class="btn btn-ghost btn-icon" :title="t('admin.users.deposit')" :aria-label="t('admin.users.deposit')"
              @click.stop="open({ kind: 'add', user: row })"><Icon name="plus" size="sm" /></button>
          </div>
          <div v-if="Number(row.auto_credit_outstanding) > 0" class="flex flex-wrap items-center gap-1">
            <button type="button" class="chip" @click.stop="open({ kind: 'credit', user: row })">{{ t('autoCredit.debt', { amount: Number(row.auto_credit_outstanding).toFixed(2) }) }}</button>
          </div>
        </template>
        <template #cell-balance_platform_quota="{ row }">
          <UserQuotaCell :id="row.id" :source="quotas" @edit="open({ kind: 'quota', user: row })" />
        </template>
        <template v-for="key in usageKeys" :key="key" #[`header-${key}`]="{ column }">
          <UserUsageSort header :columns="[column]" :sort="usageSort" @cycle="sorting.cycle" />
        </template>
        <template #cell-usage="{ row }">
          <PlatformUsageBreakdown v-if="usage.values.has(row.id)" :today="usage.values.get(row.id)?.today_actual_cost ?? 0"
            :total="usage.values.get(row.id)?.total_actual_cost ?? 0" :by-platform="usage.values.get(row.id)?.by_platform" />
          <span v-else class="text-ink-muted">{{ usage.failed.value.has(row.id) ? '—' : '…' }}</span>
        </template>
        <template v-for="platform in platforms" :key="platform" #[`cell-usage_${platform}`]="{ row }">
          <PlatformCostCell :usage="usage.values.get(row.id)?.by_platform?.find(item => item.platform === platform)" />
        </template>
        <template #header-live_usage>
          <span class="inline-flex items-center gap-1" :title="t('admin.users.liveUsageHint')">
            {{ t('admin.users.columns.liveUsage') }}
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.userLiveLoad" :user-id="auth.user?.id" />
          </span>
        </template>
        <template #cell-live_usage="{ row }">
          <div class="flex flex-wrap items-start gap-1">
            <UserLiveUsageCell :user="row" :now="now" />
            <span v-if="row.id === users[0]?.id" class="md:hidden">
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.userLiveLoad" :user-id="auth.user?.id" />
            </span>
          </div>
        </template>
        <template #cell-concurrency="{ row }">
          <UserConcurrencyCell v-if="concurrency(row) != null" :current="concurrency(row)!" :max="row.concurrency" />
          <span v-else :title="t('admin.users.liveUsageUnavailable')">—</span>
        </template>
        <template v-for="key in ['created_at', 'last_used_at', 'last_active_at']" :key="key" #[`cell-${key}`]="{ value }">
          <span class="text-ink-muted">{{ value ? formatDateTime(value) : '-' }}</span>
        </template>
        <template #cell-actions="{ row }">
          <UserRowActions :user="row" :changing="changing.has(row.id)" :can-review="canReview"
            @toggle-status="toggleStatus(row)" @action="kind => open({ kind, user: row })" />
        </template>
        <template #empty>
          <EmptyState v-if="!error" icon="users" :title="t(filters.filtered ? 'admin.accounts.noMatch' : 'admin.users.noUsersYet')">
            <template v-if="filters.filtered" #action>
              <button type="button" class="btn btn-secondary" @click="filters.clear">{{ t('admin.accounts.clearFilters') }}</button>
            </template>
          </EmptyState>
          <span v-else />
        </template>
      </DataTable>
    </template>
    <template #pagination>
      <InfiniteListSentinel v-if="!error" :loading="busy" :has-more="list.hasMore.value" :progress="users.length" @load-more="list.loadMore" />
    </template>
  </TablePageLayout>
  <UserTaskDialog v-if="task" :key="task.kind" :task="task" :users="users" :groups="filters.groups.items" @close="task = null"
    @refresh="list.refresh" @deleted="deleted" @balance-changed="balanceChanged" @limits-changed="limitsChanged" @attributes-changed="attributesChanged" />
</template>
