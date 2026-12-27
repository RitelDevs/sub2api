<template>
  <AppLayout>
    <template #actions>
      <RefreshButton :spinning="loading" :disabled="loading" @click="reload" />
      <ColumnSettings :columns="orderedColumns" :hidden-columns="hiddenColumns" :required-columns="['name', 'actions']"
        @toggle="toggleColumn" @reorder="setColumnOrder" @reset="resetColumns" />
      <button v-if="!simple" type="button" class="btn btn-secondary" :title="t('admin.groups.sortOrder')" @click="sorting = true">
        <Icon name="arrowsUpDown" size="md" /><span class="max-sm:sr-only">{{ t('admin.groups.sortOrder') }}</span>
      </button>
      <button type="button" class="btn btn-primary" data-testid="groups-create-btn" @click="openEditor()">
        <Icon name="plus" size="md" />{{ t('admin.groups.createGroup') }}
      </button>
    </template>
    <TablePageLayout open>
      <template #filters>
        <div class="grid min-w-0 flex-1 grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap sm:gap-3">
          <label data-field-role="filter" class="relative col-span-full min-w-0 sm:w-64">
            <Icon name="search" size="md" class="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <span class="sr-only">{{ t('admin.groups.searchGroups') }}</span>
            <input v-model="filters.search" type="search" :placeholder="t('admin.groups.searchGroups')" class="input scroll-mt-20 pl-10" @focus="focusSearch" @input="scheduleSearch" @keydown.enter.prevent="applySearch" />
          </label>
          <label data-field-role="filter" class="min-w-0 sm:w-44">
            <span class="sr-only">{{ t('admin.groups.form.platform') }}</span>
            <Select v-model="filters.platform" searchable :options="platformOptions" :aria-label="t('admin.groups.form.platform')" @change="reload" />
          </label>
          <label data-field-role="filter" class="min-w-0 sm:w-40">
            <span class="sr-only">{{ t('common.status') }}</span>
            <select v-model="filters.status" class="input" @change="reload">
              <option value="">{{ t('admin.groups.allStatus') }}</option>
              <option value="active">{{ t('admin.accounts.status.active') }}</option>
              <option value="inactive">{{ t('admin.accounts.status.inactive') }}</option>
            </select>
          </label>
          <label v-if="!simple" data-field-role="filter" class="min-w-0 sm:w-44">
            <span class="sr-only">{{ t('admin.groups.allGroups') }}</span>
            <select v-model="filters.exclusive" class="input" @change="reload">
              <option value="">{{ t('admin.groups.allGroups') }}</option>
              <option value="true">{{ t('admin.groups.exclusive') }}</option>
              <option value="false">{{ t('admin.groups.nonExclusive') }}</option>
            </select>
          </label>
          <button v-if="hasFilters" type="button" class="btn btn-ghost whitespace-normal" @click="clear">{{ t('admin.accounts.clearFilters') }}</button>
          <TableToolbarTarget class="col-span-full" />
        </div>
      </template>
      <template #table>
        <div v-if="usageIssue || capacityFailed" role="alert" class="mb-2 flex flex-wrap items-center gap-2 text-sm">
          <span v-if="usageIssue">{{ local(usageIssue) }}</span>
          <span v-if="capacityFailed">{{ local('capacityFailed') }}</span>
          <button type="button" class="btn btn-secondary" @click="retrySummaries">{{ t('common.retry') }}</button>
        </div>
        <DataTable :columns="columns" :data="groups" :loading="loading" :actions-count="simple ? 2 : 7" row-key="id"
          server-side-sort default-sort-key="sort_order" default-sort-order="asc" @sort="sort" @column-reorder="setColumnOrder">
          <template #cell-name="{ value, row }">
            <span class="inline-flex max-w-full items-center gap-2 font-semibold text-ink">
              <BrandShape v-bind="markFor(row.name)" :size="36" aria-hidden="true"><Icon name="users" size="sm" /></BrandShape>
              <span class="min-w-0 [overflow-wrap:anywhere]">{{ value }}</span>
            </span>
            <StatusBadge v-if="row.codex_cli_only" status="warning" data-testid="group-codex-cli-only-badge" :label="t('admin.groups.form.codexCLIOnly')" />
            <StatusBadge v-if="row.stream_only" status="warning" data-testid="group-stream-only-badge" :label="t('admin.groups.form.streamOnlyBadge')" />
          </template>
          <template #cell-id="{ value }"><span class="font-mono text-xs text-ink-muted">#{{ value }}</span></template>
          <template #cell-platform="{ value }">
            <GroupBadge :name="t(`admin.groups.platforms.${value}`, platformLabel(value))" :platform="value" :show-rate="false" :truncate="false" />
          </template>
          <template #cell-billing_type="{ row }"><GroupBillingCell :group="row" :usage="usage?.get(row.id)" :loading="usageLoading" /></template>
          <template #cell-rate_multiplier="{ value }">{{ value }}x</template>
          <template #cell-is_exclusive="{ value }">
            <StatusBadge :status="value ? 'exclusive' : 'public'" :tone="value ? 'primary' : 'neutral'" :label="t(value ? 'admin.groups.exclusive' : 'admin.groups.public')" />
          </template>
          <template #cell-account_count="{ row }">
            <dl class="space-y-1 text-xs text-ink-muted">
              <template v-for="[field, key, color] in accountRows" :key="field">
                <div v-if="field !== 'rate_limited_account_count' || row[field]" class="flex flex-wrap gap-1">
                  <dt>{{ t(`admin.groups.${key}`) }}</dt><dd><span class="font-medium" :class="color">{{ row[field] || 0 }}</span> {{ t('admin.groups.accountsUnit') }}</dd>
                </div>
              </template>
            </dl>
          </template>
          <template #cell-capacity="{ row }">
            <GroupCapacityBadge v-if="capacity?.has(row.id)" :concurrency-used="capacity.get(row.id)!.concurrency_used" :concurrency-max="capacity.get(row.id)!.concurrency_max"
              :sessions-used="capacity.get(row.id)!.sessions_used" :sessions-max="capacity.get(row.id)!.sessions_max"
              :rpm-used="capacity.get(row.id)!.rpm_used" :rpm-max="capacity.get(row.id)!.rpm_max" />
            <span v-else>—</span>
          </template>
          <template #cell-usage="{ row }">
            <span v-if="usageLoading">—</span>
            <span v-else-if="!usage?.has(row.id)">{{ t('common.notAvailable') }}</span>
            <dl v-else class="space-y-1 text-xs text-ink-muted">
              <div v-for="[field, key] in usageRows" :key="field" class="flex flex-wrap gap-1">
                <dt>{{ t(`admin.groups.${key}`) }}</dt>
                <dd class="font-medium tabular-nums">{{ formatGroupCost(usage.get(row.id)?.[field]) ?? t('common.notAvailable') }}</dd>
              </div>
            </dl>
          </template>
          <template #cell-status="{ value }">
            <StatusBadge :status="value" :tone="value === 'active' ? 'success' : 'danger'" :label="t(`admin.accounts.status.${value}`)" />
          </template>
          <template #cell-actions="{ row }">
            <GroupRowActions :simple="simple" :composite="row.platform === 'composite'" :duplicating="duplicating.has(row.id)" @action="act($event, row)">
              <template #stats><RowStatsButton v-if="canViewStats" kind="group" :id="row.id" :name="row.name" @open="openStats(row)" /></template>
            </GroupRowActions>
          </template>
          <template #empty>
            <EmptyState v-if="list.error.value" :title="t('admin.groups.failedToLoad')" icon="exclamationCircle" />
            <EmptyState v-else-if="hasFilters" :title="t('admin.groups.noMatch')" shape="gem" tone="blue" icon="search">
              <template #action><button class="btn btn-secondary" type="button" @click="clear">{{ t('admin.accounts.clearFilters') }}</button></template>
            </EmptyState>
            <EmptyState v-else :title="t('admin.groups.noGroupsYet')">
              <template #action><button class="btn btn-tonal" type="button" @click="openEditor()">{{ t('admin.groups.createGroup') }}</button></template>
            </EmptyState>
          </template>
        </DataTable>
      </template>
      <template #pagination>
        <InfiniteListSentinel :loading="loading || list.loadingMore.value" :error="list.error.value" :has-more="list.hasMore.value" @load-more="list.loadMore" @retry="list.retry" />
      </template>
    </TablePageLayout>

    <RowStatsDialog v-if="statsTarget" :key="statsTarget.key" :target="statsTarget" @close="closeStats" />

    <GroupFormDialog v-if="editor" :key="editor.key" :group="editor.group" :media-entry="editor.media" :visible-groups="groups" :submitting="saving"
      @close="editor = undefined" @save="save" />
    <GroupOrderDialog v-if="sorting" @close="sorting = false" @saved="sorting = false; reload()" />
    <CompositeRoutesDialog v-if="routeGroup" :key="routeGroup.id" v-model="compositeRouteForm" :group="routeGroup" :routes="compositeRoutes"
      :loading="compositeRoutesLoading" :saving="routeSaving" :editing-id="compositeRouteEditingId"
      @close="closeCompositeRoutesModal" @refresh="reloadRoutes" @edit="editRoute" @save="saveRoute" @remove="removeRoute" />
    <GroupOverrideDialog v-if="override" :key="`${override.kind}-${override.group.id}`" :target="override"
      @close="override = undefined" @success="list.refresh" />
    <ConfirmationPrompt :confirmation="deletion" />
    <ConfirmationPrompt :confirmation="routeConfirmation" />
  </AppLayout>
</template>

<script setup lang="ts">
import RowStatsButton from '@/features/admin-statistics/RowStatsButton.vue'
import RowStatsDialog from '@/features/admin-statistics/RowStatsDialog.vue'
import { useRowStats } from '@/features/admin-statistics/useRowStats'
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import type { AdminGroup } from '@/types'
import { platformLabel } from '@/utils/platformColors'
import { extractApiErrorMessage } from '@/utils/apiError'
import { GROUP_PLATFORM_OPTIONS } from '@/constants/platforms'
import { useConfirmation } from '@/composables/useConfirmation'
import { markFor } from '@/brand/shapes'
import BrandShape from '@/components/brand/BrandShape.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import ColumnSettings from '@/components/common/ColumnSettings.vue'
import DataTable from '@/components/common/DataTable.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import Select from '@/components/common/Select.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import GroupCapacityBadge from '@/components/common/GroupCapacityBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import GroupOverrideDialog, { type OverrideTarget } from '@/features/admin-groups/GroupOverrideDialog.vue'
import GroupFormDialog from '@/features/admin-groups/GroupFormDialog.vue'
import GroupOrderDialog from '@/features/admin-groups/GroupOrderDialog.vue'
import GroupRowActions, { type RowAction } from '@/features/admin-groups/GroupRowActions.vue'
import GroupBillingCell from '@/features/admin-groups/GroupBillingCell.vue'
import CompositeRoutesDialog from '@/features/admin-groups/CompositeRoutesDialog.vue'
import { messages } from '@/features/admin-groups/messages'
import type { GroupPayload } from '@/features/admin-groups/groupFormModel'
import { formatGroupCost, usageRows, useGroupColumns, useGroupList, useGroupSummaries } from '@/features/admin-groups/useGroupList'
import { useCompositeRoutes } from '@/features/admin-groups/useCompositeRoutes'

const { t } = useI18n()
const { t: local } = useI18n({ useScope: 'local', messages })
const app = useAppStore()
const auth = useAuthStore()
const simple = computed(() => auth.isSimpleMode)
const { columns, orderedColumns, hiddenColumns, toggleColumn, setColumnOrder, resetColumns } = useGroupColumns(() => simple.value)
const { filters, list, hasFilters, reload, clear, scheduleSearch, applySearch, sort } = useGroupList(() => simple.value)
const { items: groups, loading } = list
const { canViewStats, statsTarget, openStats, closeStats } = useRowStats('group', groups)
const { usage, usageLoading, usageIssue, capacity, capacityFailed, retry: retrySummaries } = useGroupSummaries(() => groups.value, () => simple.value)
const platformOptions = computed(() => [{ value: '', label: t('admin.groups.allPlatforms') }, ...GROUP_PLATFORM_OPTIONS])
const accountRows = [
  ['active_account_count', 'accountsAvailable', 'text-[var(--ritel-leaf-deep)]'],
  ['rate_limited_account_count', 'accountsRateLimited', 'text-[var(--ritel-gold-deep)]'],
  ['account_count', 'accountsTotal', 'text-ink'],
] as const
function focusSearch(event: FocusEvent) {
  const input = event.target as HTMLInputElement
  if (input.getBoundingClientRect().top < parseFloat(getComputedStyle(input).scrollMarginTop)) input.scrollIntoView({ block: 'start' })
}

const sorting = ref(false)
const override = shallowRef<OverrideTarget>()
const duplicating = reactive(new Set<number>())
const deletion = useConfirmation()
const {
  group: routeGroup, rows: compositeRoutes, loading: compositeRoutesLoading, saving: routeSaving,
  form: compositeRouteForm, editingId: compositeRouteEditingId, confirmation: routeConfirmation,
  open: handleCompositeRoutes, close: closeCompositeRoutesModal, reload: reloadRoutes,
  edit: editRoute, save: saveRoute, remove: removeRoute,
} = useCompositeRoutes()
function act(action: RowAction, group: AdminGroup) {
  if (action === 'edit') return openEditor(group)
  if (action === 'delete') return remove(group)
  if (simple.value) return
  if (action === 'duplicate') return duplicate(group)
  if (action === 'routes') return handleCompositeRoutes(group)
  override.value = { kind: action, group }
}
async function duplicate(group: AdminGroup) {
  if (duplicating.has(group.id)) return
  duplicating.add(group.id)
  try {
    const copy = await adminAPI.groups.duplicate(group.id)
    app.showSuccess(t('admin.groups.duplicateSuccess', { name: copy.name }))
    await reload()
  } catch (error) {
    app.showError(extractApiErrorMessage(error, t('admin.groups.duplicateFailed')))
  } finally {
    duplicating.delete(group.id)
  }
}
function remove(group: AdminGroup) {
  const message = t(group.subscription_type === 'subscription' ? 'admin.groups.deleteConfirmSubscription' : 'admin.groups.deleteConfirm', { name: group.name })
  return deletion.run({ message, title: t('admin.groups.deleteGroup'), confirmText: t('common.delete'), danger: true }, async isCurrent => {
    try {
      await adminAPI.groups.delete(group.id)
      if (!isCurrent()) return
      app.showSuccess(t('admin.groups.groupDeleted'))
      void reload()
    } catch (error) {
      if (isCurrent()) app.showError(extractApiErrorMessage(error, t('admin.groups.failedToDelete')))
    }
  })
}

const editor = shallowRef<{ key: number, group?: AdminGroup, media: boolean }>()
const saving = ref(false)
let revision = 0
function openEditor(group?: AdminGroup, media = false) {
  if (!saving.value) editor.value = { key: ++revision, group, media }
}
async function save(payload: GroupPayload) {
  if (saving.value || !editor.value) return
  const { group, key } = editor.value
  saving.value = true
  try {
    if (group) await adminAPI.groups.update(group.id, payload)
    else await adminAPI.groups.create(payload)
    if (editor.value?.key !== key) return
    app.showSuccess(t(group ? 'admin.groups.groupUpdated' : 'admin.groups.groupCreated'))
    editor.value = undefined
    if (group) void list.refresh()
    else void reload()
  } catch (error) {
    if (editor.value?.key === key) app.showError(extractApiErrorMessage(error, t(group ? 'admin.groups.failedToUpdate' : 'admin.groups.failedToCreate')))
  } finally {
    saving.value = false
  }
}
const route = useRoute()
watch(() => [route?.query.edit, route?.query.create_media], async ([edit, media]) => {
  const token = ++revision
  const id = Number(edit)
  if (Number.isSafeInteger(id) && id > 0) {
    try {
      const group = await adminAPI.groups.getById(id)
      if (token === revision) openEditor(group, true)
    } catch {
      if (token === revision) app.showError(t('mediaGeneration.loadFailed'))
    }
  } else if (media === 'image' || media === 'video') openEditor(undefined, true)
}, { immediate: true })
onScopeDispose(() => { revision++; editor.value = undefined })
</script>
