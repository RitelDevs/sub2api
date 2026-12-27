<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import ConsoleObjectLinks from '@/components/admin/ConsoleObjectLinks.vue'
import PersonCell from '@/components/admin/user/PersonCell.vue'
import '@/components/admin/user/peopleList.css'
import ColumnSettings from '@/components/common/ColumnSettings.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import Select from '@/components/common/Select.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { GROUP_PLATFORM_OPTIONS } from '@/constants/platforms'
import AssignSubscriptionDialog from '@/features/admin-subscriptions/AssignSubscriptionDialog.vue'
import SubscriptionActionDialog from '@/features/admin-subscriptions/SubscriptionActionDialog.vue'
import SubscriptionBulkActions from '@/features/admin-subscriptions/SubscriptionBulkActions.vue'
import SubscriptionExpiry from '@/features/admin-subscriptions/SubscriptionExpiry.vue'
import SubscriptionQuota from '@/features/admin-subscriptions/SubscriptionQuota.vue'
import SubscriptionUserSearch from '@/features/admin-subscriptions/SubscriptionUserSearch.vue'
import { actionLabels, actionsFor } from '@/features/admin-subscriptions/subscriptions'
import { useSubscriptionActions } from '@/features/admin-subscriptions/useSubscriptionActions'
import { requiredColumns, useSubscriptionColumns, useSubscriptionList } from '@/features/admin-subscriptions/useSubscriptionList'
import type { UserSubscription } from '@/types'
import { objectQueryId } from './objectContext'

const { t } = useI18n()
const route = useRoute()
const contextUserId = computed(() => objectQueryId(route?.query?.user_id))
const { columns, orderedColumns, hiddenColumns, toggleColumn, setColumnOrder, resetColumns } = useSubscriptionColumns()
const {
  list, filters, user, filterUser, sort, reload, groups, groupsFailed, loadGroups,
  selectedIds, selectedRows, select, clearSelection, completeBulk
} = useSubscriptionList(contextUserId)
const assigning = ref(false)
const { pending, busy, open, close, submit } = useSubscriptionActions(reload)
const groupOptions = computed(() => [
  { value: '', label: t('admin.subscriptions.allGroups') },
  ...groups.value.map(group => ({ value: String(group.id), label: group.name }))
])
const platformOptions = computed(() => [
  { value: '', label: t('admin.subscriptions.allPlatforms') }, ...GROUP_PLATFORM_OPTIONS
])

function statusBadge(status: UserSubscription['status']) {
  const tone = status === 'active' ? 'success' : status === 'expired' ? 'warning' : 'danger'
  return { status, tone, label: t(`admin.subscriptions.status.${status}`) } as const
}
</script>

<template>
  <AppLayout>
    <template #actions>
      <ColumnSettings
        :columns="orderedColumns" :hidden-columns="hiddenColumns" :required-columns="requiredColumns"
        @toggle="toggleColumn" @reorder="setColumnOrder" @reset="resetColumns"
      />
      <button type="button" class="btn btn-primary" @click="assigning = true">
        <Icon name="plus" size="sm" />{{ t('admin.subscriptions.assignSubscription') }}
      </button>
    </template>

    <TablePageLayout open class="people-list">
      <template #filters>
        <ConsoleObjectLinks v-if="contextUserId && user?.id === contextUserId" kind="user" :id="contextUserId" context class="mb-3" />
        <div class="filter-controls">
          <SubscriptionUserSearch :key="contextUserId" class="w-full sm:w-72" data-filter-user-search purpose="filter" :selected="user" @select="filterUser" />
          <select v-model="filters.status" class="input w-[calc(50%-4px)] sm:w-36" :aria-label="t('common.status')" @change="reload">
            <option value="">{{ t('admin.subscriptions.allStatus') }}</option>
            <option v-for="status in ['active', 'expired', 'revoked']" :key="status" :value="status">{{ t(`admin.subscriptions.status.${status}`) }}</option>
          </select>
          <Select v-model="filters.group_id" class="w-[calc(50%-4px)] sm:w-44" :aria-label="t('admin.subscriptions.form.group')"
            :options="groupOptions" :placeholder="t('admin.subscriptions.allGroups')" @change="reload" />
          <Select v-model="filters.platform" class="w-[calc(50%-4px)] sm:w-36" :aria-label="t('admin.subscriptions.allPlatforms')"
            :options="platformOptions" :placeholder="t('admin.subscriptions.allPlatforms')" @change="reload" />
          <TableToolbarTarget />
          <RefreshButton class="ml-auto" :spinning="list.loading" :disabled="list.loading" @click="reload" />
        </div>
        <p v-if="groupsFailed" role="alert" class="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {{ t('admin.users.failedToLoadGroups') }}
          <button type="button" class="btn btn-secondary" @click="loadGroups">{{ t('common.retry') }}</button>
        </p>
      </template>

      <template #table>
        <SubscriptionBulkActions :selected="selectedRows" :count="selectedIds.length" :loading="list.loading" @clear="clearSelection" @completed="completeBulk" />
        <DataTable
          :columns="columns" :data="list.items" :loading="list.loading" row-key="id" selectable :selected-keys="selectedIds"
          :selection-label="row => t('admin.subscriptions.bulk.selectSubscription', { id: row.id })"
          server-side-sort default-sort-key="created_at" default-sort-order="desc"
          @column-reorder="setColumnOrder" @sort="sort" @update:selected-keys="select"
        >
          <template #cell-user="{ row }">
            <PersonCell :name="row.user?.username || (row.user?.email ? '' : t('admin.redeem.userPrefix', { id: row.user_id }))"
              :email="row.user?.email" :to="{ path: '/admin/usage', query: { user_id: row.user_id } }">
              <template #badge><StatusBadge v-if="row.status !== 'active'" v-bind="statusBadge(row.status)" /></template>
            </PersonCell>
          </template>
          <template #cell-group="{ row }">
            <GroupBadge v-if="row.group" :name="row.group.name" :platform="row.group.platform" :subscription-type="row.group.subscription_type"
              :rate-multiplier="row.group.rate_multiplier" :show-rate="false" />
            <span v-else>-</span>
          </template>
          <template #cell-usage="{ row }"><SubscriptionQuota :subscription="row" /></template>
          <template #cell-expires_at="{ value }"><SubscriptionExpiry :expires-at="value" /></template>
          <template #cell-status="{ value }"><StatusBadge v-bind="statusBadge(value)" /></template>
          <template #cell-actions="{ row }">
            <div class="workspace-row-actions">
              <button
                v-for="action in actionsFor(row)" :key="action" type="button" class="workspace-icon-action"
                :title="t(`admin.subscriptions.${actionLabels[action].label}`)" :aria-label="t(`admin.subscriptions.${actionLabels[action].label}`)"
                :disabled="busy && pending?.action === action && pending.subscription.id === row.id"
                @click="open(action, row)"
              >
                <Icon :name="actionLabels[action].icon" size="sm" />
              </button>
            </div>
          </template>
          <template #empty><EmptyState icon="creditCard" :title="t('admin.subscriptions.noSubscriptionsYet')" /></template>
        </DataTable>
      </template>

      <template #pagination>
        <InfiniteListSentinel :loading="list.loading || list.loadingMore" :error="list.error" :has-more="list.hasMore"
          @load-more="list.loadMore" @retry="list.retry" />
      </template>
    </TablePageLayout>

    <AssignSubscriptionDialog v-if="assigning" :groups="groups" @close="assigning = false" @assigned="reload" />
    <SubscriptionActionDialog v-if="pending" v-bind="pending" :busy="busy" @close="close" @submit="submit" />
  </AppLayout>
</template>
