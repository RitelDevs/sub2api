<template>
  <AppLayout>
    <template #actions>
      <AccountManagementToolbar
        :loading="loading" :selected-count="selIds.length" :refresh="auto.display.value"
        @reload="manualRefresh" @create="open({ kind: 'create' })" @tool="openTool"
        @enabled="auto.settings.enabled = $event" @interval="auto.settings.seconds = $event"
        @sync="(type, enabled) => auto.settings.sync[type] = enabled" @menu-state="toolbarOpen = $event"
      />
    </template>
    <TablePageLayout open>
      <template #filters>
        <div ref="whitelistBatchStatusTarget" />
        <div ref="filterArea" role="search" :aria-label="t('admin.accounts.searchAccounts')">
          <AccountTableFilters
            :search-query="query.search" :filters="query" :groups="groups" :compact="!isDesktopViewport"
            @update:filters="updateFilters" @update:search-query="updateSearch" @change="applyFilters"
          />
        </div>
        <div class="account-summary">
          <OpenAIWeeklyQuotaSummary :can-configure="authStore.isAdmin" :refresh-token="usageRefresh" :account-state-key="quotaKey" />
          <div class="account-tools">
            <TableToolbarTarget />
            <ColumnSettings :columns="orderedColumns" :hidden-columns="hiddenColumns" :required-columns="requiredColumns"
              @toggle="toggleColumn" @reorder="setColumnOrder" @reset="resetColumns" />
          </div>
        </div>
        <div v-if="pendingSync" role="status" class="badge-warning mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[18px] py-2 pl-5 pr-2 text-sm">
          <span>{{ t('admin.accounts.listPendingSyncHint') }}</span>
          <button type="button" class="btn btn-secondary btn-sm" @click="manualRefresh">{{ t('admin.accounts.listPendingSyncAction') }}</button>
        </div>
      </template>
      <template #table>
        <div v-if="!selIds.length || hasFilters || listError" class="result-tools">
          <span role="status" class="text-sm text-ink-muted" aria-atomic="true">
            <template v-if="initialLoading">{{ t('common.loading') }}</template>
            <template v-else-if="listError">{{ t('admin.accounts.failedToLoad') }}</template>
            <template v-else>{{ t('common.total') }} <strong class="tabular-nums text-ink">{{ total }}</strong></template>
          </span>
          <button v-if="hasFilters" type="button" class="btn btn-ghost btn-sm" data-testid="clear-account-filters" @click="clearFilters">
            <Icon name="x" size="sm" />{{ t('admin.accounts.clearFilters') }}
          </button>
          <button v-if="!selIds.length && total" type="button" class="btn btn-secondary btn-sm ml-auto" data-test="edit-filtered"
            :disabled="loading || pending === 'select' || !!listError" :aria-busy="pending === 'edit'" @click="openBulkEditFiltered">
            <Icon name="edit" size="sm" />{{ pending === 'edit' ? t('admin.accounts.bulkActions.selectingAll') : t('admin.accounts.bulkActions.editFiltered', { count: total }) }}
          </button>
        </div>
        <AccountBulkActionsBar v-if="selIds.length" :selected-ids="selIds" :total-results="total" :loaded-count="accounts.length"
          :selecting-all="pending === 'select'" :all-results-selected="allSelected" :can-export2fa="authStore.isAdmin"
          :busy="schedulingBusy || batchBusy || confirmation.busy.value || selIds.some(id => togglingSchedulableIds.has(id) || probingUpstreamBilling.has(id))"
          @delete="confirmBatch('delete')" @reset-status="confirmBatch('resetStatus')" @refresh-token="confirmBatch('refreshToken')"
          @probe-upstream-billing="handleBulkProbeUpstreamBilling([...selIds])" @toggle-schedulable="handleBulkToggleSchedulable"
          @edit-selected="selection.editSelected" @edit-filtered="openBulkEditFiltered"
          @export-2fa="open({ kind: '2fa', ids: [...selIds] })" @clear="selection.clear"
          @select-page="selection.selectPage" @select-all-results="selection.selectAll"
        />
        <div ref="accountTableRef" class="accounts-table" :aria-busy="loading" :inert="(blocking && accounts.length > 0) || undefined">
          <DataTable
            ref="dataTableRef"
            :columns="tableColumns"
            :primary-columns="primaryColumns"
            selectable
            :selection-label="(row: Account) => `${t('common.selectOption')} ${row.name} · ${row.id}`"
            :selected-keys="selIds"
            @update:selected-keys="selection.setSelectedIds($event.map(Number))"
            @column-reorder="setColumnOrder"
            :data="accounts"
            :loading="initialLoading"
            row-key="id"
            :server-side-sort="true"
            @sort="list.sort"
            default-sort-key="name"
            default-sort-order="asc"
            :sort-storage-key="ACCOUNT_SORT_STORAGE_KEY"
          >
            <template #empty>
              <EmptyState
                shape="gem"
                tone="blue"
                icon="server"
                :title="listError ? t('admin.accounts.failedToLoad') : t(hasFilters ? 'admin.accounts.noMatch' : 'admin.accounts.noAccountsYet')"
              >
                <template #action>
                  <button v-if="listError" type="button" class="btn btn-secondary" @click="list.retry">{{ t('common.retry') }}</button>
                  <button v-else-if="!hasFilters" type="button" class="btn btn-tonal" @click="open({ kind: 'create' })">{{ t('admin.accounts.createAccount') }}</button>
                </template>
              </EmptyState>
            </template>
            <template #cell-id="{ value }">
              <span class="font-mono text-xs text-ink-muted">{{ value }}</span>
            </template>
            <template #cell-name="{ row }">
              <AccountNameCell :row="row" :groups="accountGroupsForRow(row)" :syncing="syncingUpstreamGroup.has(row.id) || gatewayModelSyncIds.has(row.id)"
                @sync="syncUpstreamGroup(row)" @gateway="syncGatewayModels(row)" />
            </template>
            <template #cell-notes="{ value }">
              <span v-if="value" :title="value" class="block max-w-xs truncate text-sm text-ink-muted">{{ value }}</span>
              <span v-else class="text-sm text-ink-muted">-</span>
            </template>
            <template #cell-platform_type="{ row }">
              <AccountPlatformCell :row="row" />
            </template>
            <template #cell-links="{ row }">
              <ConsoleObjectLinks v-if="authStore.isAdmin" kind="account" :id="row.id" :proxy-id="row.proxy_id" />
            </template>
            <template #header-capacity="{ column }">
              <div class="flex items-center">
                <span>{{ column.label }}</span>
                <HelpTooltip :content="t('admin.accounts.capacitySortHint')" width-class="w-80" />
              </div>
            </template>
            <template #cell-capacity="{ row }">
              <AccountCapacityCell :account="row" :concurrency-upgrade-enabled="concurrencyUpgradeEnabled" />
            </template>
            <template #cell-status="{ row }">
              <div class="flex items-center gap-1.5">
                <AccountStatusIndicator compact :account="row" :global-bps-enabled="appStore.cachedPublicSettings?.excel_bps_enabled !== false" :borrow-routes="borrowRuntimeByAccount[String(row.id)] || []" :borrow-now="borrowRuntimeNow" :borrow-runtime-loaded="borrowRuntimeLoaded" :borrow-runtime-error="borrowRuntimeFailed" @show-temp-unsched="open({ kind: 'temp', account: $event })" />
              </div>
            </template>
            <template #cell-schedulable="{ row }">
              <div class="flex flex-wrap items-center gap-1">
                <Toggle :model-value="row.schedulable" :aria-label="`${t('admin.accounts.columns.schedulable')} · ${row.name}`" @update:model-value="handleToggleSchedulable(row)" :disabled="togglingSchedulableIds.has(row.id)" :title="row.schedulable ? t('admin.accounts.schedulableEnabled') : t('admin.accounts.schedulableDisabled')" size="small" />
                <SchedulableTimerControl v-if="authStore.isAdmin" :account-id="row.id" :account-name="row.name" :schedulable="row.schedulable" :switching="togglingSchedulableIds.has(row.id)" :can-manage-timers="authStore.isAdmin" :refresh-key="timerRefreshKey" @executed="handleTimerExecuted" @toggle="handleToggleSchedulable(row)" />
              </div>
            </template>
            <template #cell-performance="{ row }">
              <AccountPerformanceCell :metrics="performanceMetrics[row.id]" :unavailable="performanceUnavailable" :can-configure="authStore.isAdmin" :upstream-error-threshold="performanceErrorThreshold" @configure="open({ kind: 'performance', account: row })" />
            </template>
            <template #cell-today_stats="{ row }">
              <AccountTodayStatsCell
                :stats="todayStatsByAccountId[String(row.id)] ?? null"
                :loading="todayStatsLoading"
                :error="todayStatsError"
                @retry="refreshTodayStatsBatch"
              />
            </template>
            <template #cell-groups="{ row }">
              <AccountGroupsCell :groups="accountGroupsForRow(row)" :max-display="1" />
            </template>
            <template #header-usage="{ column }">
              <div class="flex items-center">
                <span>{{ column.label }}</span>
                <HelpTooltip :content="t('admin.accounts.usageWindowsHint')" width-class="w-72" />
              </div>
            </template>
            <template #cell-usage="{ row }">
              <AccountUsageCell compact
                :account="row"
                :today-stats="todayStatsByAccountId[String(row.id)] ?? null"
                :today-stats-loading="todayStatsLoading"
                :today-stats-error="todayStatsError"
                @retry-stats="refreshTodayStatsBatch"
                :manual-refresh-token="usageRefresh"
                :batched-usage="usage[row.id]?.data ?? null"
                :batched-usage-error="usage[row.id]?.error ?? null"
                :batched-usage-loading="usage[row.id]?.loading === true"
                :request-batched-usage="isDesktopViewport ? queue : null"
                @account-updated="handleAccountUpdated"
                @account-error="handleAccountError"
                @usage-loaded="loaded(row.id, $event)"
              />
            </template>
            <template #cell-proxy="{ row }">
              <div class="flex flex-col gap-1">
                <div v-if="row.proxy" class="flex items-center gap-2">
                  <span class="text-sm text-ink">{{ row.proxy.name }}</span>
                  <span v-if="row.proxy.country_code" class="text-xs text-ink-muted">
                    ({{ row.proxy.country_code }})
                  </span>
                </div>
                <span v-else class="text-sm text-ink-muted">-</span>
                <div v-if="row.proxy && row.proxy.expires_at" class="flex items-center gap-2 text-xs">
                  <span class="text-ink-muted">{{ formatDateTime(row.proxy.expires_at) }}</span>
                  <span :class="proxyExpiryBadge(row.proxy)">{{ proxyExpiryText(row.proxy) }}</span>
                </div>
                <div v-if="row.proxy_fallback_origin_id" class="flex items-center gap-1">
                  <span class="badge badge-warning" :title="t('admin.accounts.fallbackActiveTip', { origin: row.proxy_fallback_origin_name })">
                    {{ t('admin.accounts.fallbackActive') }}
                  </span>
                  <button type="button" class="theme-action-link text-xs" @click="onRevertFallback(row)">{{ t('admin.accounts.revertProxy') }}</button>
                </div>
              </div>
            </template>
            <template #cell-rate_multiplier="{ row }">
              <span class="inline-flex items-center gap-1 text-sm font-mono text-ink">
                <span>{{ formatMultiplier(row.rate_multiplier ?? 1) }}x</span>
                <span
                  v-if="row.extra?.upstream_billing_rate_sync_enabled === true && row.extra?.upstream_billing_probe?.data?.billing_mode !== 'multi_group'"
                  class="inline-flex cursor-help text-[var(--ritel-leaf-deep)]"
                  :aria-label="t('admin.accounts.upstreamBilling.syncedRateTooltip')"
                  :title="t('admin.accounts.upstreamBilling.syncedRateTooltip')"
                  data-testid="account-rate-sync-indicator"
                >
                  <Icon name="sync" size="xs" />
                </span>
              </span>
            </template>
            <template #header-upstream_billing_rate="{ column }">
              <div class="flex items-center gap-1">
                <span>{{ column.label }}</span>
                <span @click.stop>
                  <HelpTooltip :content="t('admin.accounts.upstreamBilling.trustWarning')" width-class="w-80" />
                </span>
                <button v-if="upstreamBillingReadError" type="button" class="text-[var(--ritel-gold-deep)] underline" :disabled="upstreamBillingRateRefreshing" :title="t('admin.accounts.statsRead.stale')" @click.stop="refreshUpstreamBillingRates(true)">{{ t('admin.accounts.statsRead.retry') }}</button>
              </div>
            </template>
            <template #cell-upstream_billing_rate="{ row }">
              <UpstreamBillingRateCell
                :account="row"
                :can-configure="authStore.isAdmin"
                :global-probe-enabled="upstreamBillingProbeGloballyEnabled"
                :now="upstreamBillingNow"
                :probing="probingUpstreamBilling.has(row.id)"
                @probe="handleProbeUpstreamBilling(row)"
                @configure="configure(row)"
              />
            </template>
            <template #cell-priority="{ row }">
              <AccountPriorityCell
                :account="row"
                @updated="handleAccountUpdated"
                @error="(message: string) => appStore.showError(message)"
              />
            </template>
            <template #header-scheduler_score="{ column }">
              <div class="flex items-center">
                <span>{{ column.label }}</span>
                <HelpTooltip :content="t('admin.accounts.schedulerScore.hint')" width-class="w-80" />
              </div>
            </template>
            <template #cell-scheduler_score="{ row }">
              <AccountScoreCell :row="row" />
            </template>
            <template #cell-last_used_at="{ value }">
              <span class="text-sm text-ink-muted">{{ formatRelativeTime(value) }}</span>
            </template>
            <template #cell-created_at="{ value }">
              <span class="text-sm text-ink-muted">{{ formatDateTime(value) }}</span>
            </template>
            <template #cell-expires_at="{ row, value }">
              <div class="flex flex-col items-start gap-1">
                <span class="text-sm text-ink-muted">{{ formatExpiresAt(value) }}</span>
                <div v-if="isExpired(value) || (row.auto_pause_on_expired && value)" class="flex items-center gap-1">
                  <span
                    v-if="isExpired(value)"
                    class="badge badge-warning"
                  >
                    {{ t('admin.accounts.expired') }}
                  </span>
                  <span
                    v-if="row.auto_pause_on_expired && value"
                    class="badge badge-success"
                  >
                    {{ t('admin.accounts.autoPauseOnExpired') }}
                  </span>
                </div>
              </div>
            </template>
            <template #cell-actions="{ row }">
              <div class="account-row-actions" role="group" :aria-label="row.name">
                <button type="button" class="workspace-icon-action" :aria-label="t('common.edit')" :title="t('common.edit')"
                  :aria-busy="loadingDetail?.id === row.id" @click.stop="detail('edit', row)">
                  <Icon :name="loadingDetail?.id === row.id ? 'clock' : 'edit'" size="sm" />
                </button>
                <button type="button" class="workspace-icon-action" data-testid="account-row-more" :data-account-id="row.id"
                  :title="t('admin.accounts.moreActions')" :aria-label="t('admin.accounts.moreActions')" :aria-expanded="menu?.account.id === row.id"
                  @click.stop="showRowMenu(row, $event)" @keydown.down.stop.prevent="showRowMenu(row, $event)" @keydown.up.stop.prevent="showRowMenu(row, $event)">
                  <Icon name="more" size="sm" />
                </button>
              </div>
            </template>
            <template #row-details="{ row, columns, renderCell }">
              <AccountRowDetails :columns="columns" :render-cell="renderCell">
                <template #actions>
                  <AccountActionMenu inline :account="row" v-on="rowActions" />
                </template>
                <template v-if="row.platform === 'openai' && row.type === 'oauth'" #supplementary>
                  <OpenAIQuotaResetCell mode="supplementary" :account="row" @account-updated="handleAccountUpdated" @account-error="handleAccountError" />
                </template>
              </AccountRowDetails>
            </template>
          </DataTable>
        </div>
      </template>
      <template #pagination>
        <InfiniteListSentinel v-if="!listError || accounts.length" :loading="loading" :error="listError" :has-more="hasMore"
          :progress="accounts.length" @load-more="list.loadMore" @retry="list.retry" />
      </template>
    </TablePageLayout>
    <AccountActionMenu v-if="menu" show :account="menu.account" :anchor-rect="menu.rect" @close="closeRowMenu" v-on="rowActions" />
    <AccountEditorHost v-if="singleEditorKey" :key="singleEditorKey"
      :editor="singleEditor" :preparing="loadingDetail?.kind === 'edit' ? 'edit' : undefined" :catalogs="formCatalogs"
      @close="close" @retry-proxies="retryProxyCatalog" @created="created" @updated="handleAccountUpdated"
      @start-pool="open({ kind: 'pools', seed: $event })" />
    <AccountEditorHost v-if="bulkEditor || pending === 'edit' || retainBatch" :editor="bulkEditor" :catalogs="formCatalogs"
      :preparing="pending === 'edit' ? 'bulk' : undefined" :batch-status-target="whitelistBatchStatusTarget" @retain-batch="retainBatch = $event"
      @close="close(); selection.cancel()" @bulk-updated="bulkUpdated" @whitelists-saved="reload()" />
    <ConfirmDialog :show="!!decision" :busy="decisionBusy" :danger="decision?.kind === 'delete'"
      :title="t(decision?.kind === 'delete' ? 'admin.accounts.deleteAccount' : 'admin.accounts.createSparkShadow')"
      :message="t(decision?.kind === 'delete' ? 'admin.accounts.deleteConfirm' : 'admin.accounts.createSparkShadowConfirm', { name: decision?.account.name ?? '' })"
      :confirm-text="decision?.kind === 'delete' ? t('common.delete') : t('common.confirm')" @confirm="confirm" @cancel="close" />
    <AccountToolDialog v-if="dialog && !decision && !editor"
      :key="dialog.kind" :dialog="dialog" :accounts="accounts" :threshold="performanceErrorThreshold" :global-bps-enabled="appStore.cachedPublicSettings?.excel_bps_enabled !== false"
      @close="closeTool" @updated="handleAccountUpdated" @reload="reload()" @performance="refreshPerformance"
      @pool-imported="open({ kind: 'pools' })" />
    <ConfirmationPrompt :confirmation="confirmation" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useGatewayBorrowRuntime } from '@/composables/useGatewayBorrowRuntime'
import { requiredBorrowModels } from '@/utils/gatewayBorrowStatus'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import ColumnSettings from '@/components/common/ColumnSettings.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ConfirmationPrompt from '@/components/common/ConfirmationPrompt.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Toggle from '@/components/common/Toggle.vue'
import ConsoleObjectLinks from '@/components/admin/ConsoleObjectLinks.vue'
import OpenAIWeeklyQuotaSummary from '@/components/admin/account/OpenAIWeeklyQuotaSummary.vue'
import AccountTableFilters from '@/components/admin/account/AccountTableFilters.vue'
import AccountActionMenu from '@/components/admin/account/AccountActionMenu.vue'
import AccountRowDetails from '@/components/admin/account/AccountRowDetails.vue'
import OpenAIQuotaResetCell, { type AccountQuotaError } from '@/components/account/OpenAIQuotaResetCell.vue'
import AccountStatusIndicator from '@/components/account/AccountStatusIndicator.vue'
import AccountUsageCell from '@/components/account/AccountUsageCell.vue'
import AccountTodayStatsCell from '@/components/account/AccountTodayStatsCell.vue'
import AccountGroupsCell from '@/components/account/AccountGroupsCell.vue'
import SchedulableTimerControl from '@/components/account/SchedulableTimerControl.vue'
import AccountPerformanceCell from '@/components/account/AccountPerformanceCell.vue'
import AccountCapacityCell from '@/components/account/AccountCapacityCell.vue'
import UpstreamBillingRateCell from '@/components/account/UpstreamBillingRateCell.vue'
import AccountPriorityCell from '@/components/account/AccountPriorityCell.vue'
import Icon from '@/components/icons/Icon.vue'
import { formatDateTime, formatRelativeTime } from '@/utils/format'
import { proxyExpiryBadgeClass, proxyExpiryLabelKey } from '@/utils/proxyExpiry'
import { formatMultiplier } from '@/utils/formatters'
import type { Account, Proxy as AccountProxy } from '@/types'
import AccountManagementToolbar, { type AccountTool } from '@/features/admin-accounts/AccountManagementToolbar.vue'
import AccountBulkActionsBar from '@/features/admin-accounts/AccountBulkActionsBar.vue'
import AccountNameCell from '@/features/admin-accounts/AccountNameCell.vue'
import AccountPlatformCell from '@/features/admin-accounts/AccountPlatformCell.vue'
import AccountScoreCell from '@/features/admin-accounts/AccountScoreCell.vue'
import AccountToolDialog from '@/features/admin-accounts/AccountToolDialog.vue'
import AccountEditorHost from '@/features/admin-accounts/AccountEditorHost.vue'
import { ACCOUNT_SORT_STORAGE_KEY, emptyAccountFilters } from '@/features/admin-accounts/accountQuery'
import { useAccountCatalogs } from '@/features/admin-accounts/useAccountCatalogs'
import { useAccountColumns, primaryColumns, requiredColumns } from '@/features/admin-accounts/useAccountColumns'
import { useAccountList } from '@/features/admin-accounts/useAccountList'
import { useAccountActions } from '@/features/admin-accounts/useAccountActions'
import { useAccountDialogs } from '@/features/admin-accounts/useAccountDialogs'
import { useAccountUsage } from '@/features/admin-accounts/useAccountUsage'
import { useAccountPerformance } from '@/features/admin-accounts/useAccountPerformance'
import { useAccountSelection } from '@/features/admin-accounts/useAccountSelection'
import { useAccountScheduling } from '@/features/admin-accounts/useAccountScheduling'
import { useBillingProbes } from '@/features/admin-accounts/useBillingProbes'
import { useBulkActions } from '@/features/admin-accounts/useBulkActions'
import { useRowMenu } from '@/features/admin-accounts/useRowMenu'

const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const isDesktopViewport = useMediaQuery('(min-width: 768px)')
const toolbarOpen = ref(false)
const filterArea = ref<HTMLElement>()
const whitelistBatchStatusTarget = ref<HTMLElement | null>(null)
const { menu, show: showRowMenu, close: closeRowMenu } = useRowMenu()
const paused = ref(false)
const list = useAccountList(paused)
const { accounts, query, total, loading, blocking, initialLoading, error: listError, hasMore, hasFilters, pendingSync,
  concurrencyUpgradeEnabled, usageRefresh, auto, reload } = list
const { stats: todayStatsByAccountId, loading: todayStatsLoading, error: todayStatsError, refresh: refreshTodayStatsBatch } = list.today
const { now: upstreamBillingNow, error: upstreamBillingReadError, refreshing: upstreamBillingRateRefreshing, refresh: refreshUpstreamBillingRates } = list.billing
const { groups, accountGroupsForRow, formCatalogs, retryProxyCatalog, loadProxies } = useAccountCatalogs()
const { performanceMetrics, performanceUnavailable, performanceMinutes, performanceErrorThreshold, refreshPerformance } = useAccountPerformance(accounts)
const { tableColumns, orderedColumns, hiddenColumns, toggleColumn, setColumnOrder, resetColumns } = useAccountColumns(isDesktopViewport, performanceMinutes)
const { usage, queue, loaded } = useAccountUsage(accounts, isDesktopViewport)
const quotaKey = computed(() => accounts.value.map(row => [row.id, row.status, row.schedulable, row.credentials?.plan_type, row.extra?.codex_usage_updated_at].join(':')).join('|'))
const visibleBorrowRequired = computed(() => accounts.value.some(account => requiredBorrowModels(account).length > 0))
const { byAccount: borrowRuntimeByAccount, now: borrowRuntimeNow, loaded: borrowRuntimeLoaded, failed: borrowRuntimeFailed, refresh: refreshBorrowRuntime } = useGatewayBorrowRuntime(visibleBorrowRequired)
watch(accounts, () => { void refreshBorrowRuntime() })

const { dialog, editor, singleEditor, singleEditorKey, bulkEditor, open, close, closeTool, loadingDetail,
  detail, configure, rowDialogs, decisionBusy, confirm } = useAccountDialogs(reload)
const retainBatch = ref(false)
const selection = useAccountSelection(accounts, list.snapshot, bulkEditor)
const { accountTableRef, dataTableRef, selectedIds: selIds, allSelected, pending, openBulkEditFiltered } = selection
const { confirmation, confirmBatch } = useBulkActions(selection, reload)
const { busy: schedulingBusy, timerRefreshKey, togglingSchedulableIds, handleTimerExecuted, handleToggleSchedulable,
  handleBulkToggleSchedulable } = useAccountScheduling(accounts, selection, reload, auto.silence)
const decision = computed(() => dialog.value?.kind === 'delete' || dialog.value?.kind === 'shadow' ? dialog.value : null)
const { commands, gatewayModelSyncIds, syncGatewayModels, syncingUpstreamGroup, syncUpstreamGroup, onRevertFallback } =
  useAccountActions(accounts, list.revision, handleAccountUpdated, reload)
const rowActions = { ...commands, ...rowDialogs }
const { probingUpstreamBilling, upstreamBillingProbeGloballyEnabled, batchBusy, handleBulkProbeUpstreamBilling,
  handleProbeUpstreamBilling, loadUpstreamBillingProbeGlobalState } = useBillingProbes(list, patch)

watch(() => !!(dialog.value || loadingDetail.value || confirmation.show.value || menu.value || toolbarOpen.value ||
  schedulingBusy.value || pending.value), value => { paused.value = value }, { flush: 'sync' })
watch([dialog, loadingDetail], ([active, request]) => { if (active || request) selection.cancel() }, { flush: 'sync' })
watch(pending, mode => { if (mode === 'edit') close() }, { flush: 'sync' })
watch([() => authStore.user?.id, () => authStore.isAdmin], () => {
  retainBatch.value = false
  selection.clear()
}, { flush: 'sync' })
watch(editor, target => { if (target) void loadProxies() })
watch(selIds, () => { if (dialog.value?.kind === 'export') close() }, { flush: 'sync' })

function openTool(kind: AccountTool) {
  if (kind === 'export') open({ kind, ids: [...selIds.value], filters: list.snapshot() })
  else open({ kind })
}
function patch(account: Account) {
  if (list.patch(account) === 'removed') selection.remove([account.id])
}
function handleAccountUpdated(account: Account) {
  patch(account)
  auto.silence()
}
function handleAccountError({ id, message }: AccountQuotaError) {
  const owner = accounts.value.find(row => row.id === id)
  if (!owner) return
  owner.status = 'error'
  owner.schedulable = false
  owner.error_message = message
  handleAccountUpdated(owner)
}
function created() {
  void reload()
  void loadProxies()
}
function bulkUpdated() {
  close()
  selection.clear()
  void reload()
}
async function manualRefresh() {
  await Promise.all([reload(), loadUpstreamBillingProbeGlobalState()])
  usageRefresh.value++
}

// SearchInput emits both an immediate model update and a trailing search on desktop.
// Invalidate the selection immediately and debounce only once on both layouts.
let searchChanged = false
function updateSearch(search: string) {
  query.search = search
  searchChanged = true
  reloadFilters()
}
function updateFilters(values: Record<string, unknown>) {
  searchChanged = false
  for (const key of Object.keys(emptyAccountFilters) as (keyof typeof emptyAccountFilters)[]) {
    const value = values[key]
    if (typeof value === 'string') query[key] = value
  }
}
function applyFilters() {
  if (!searchChanged) reloadFilters()
  searchChanged = false
}
function reloadFilters() {
  selection.clear()
  loadingDetail.value = undefined
  list.filter()
}
function clearFilters() {
  Object.assign(query, emptyAccountFilters)
  reloadFilters()
  void nextTick(() => filterArea.value?.querySelector('input')?.focus())
}

const formatExpiresAt = (value: number | null) => {
  if (!value) return '-'
  return formatDateTime(
    new Date(value * 1000),
    {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    },
    'sv-SE'
  )
}
const isExpired = (value: number | null) => {
  if (!value) return false
  return value * 1000 <= Date.now()
}
// 所绑定代理的有效期(逻辑同 /admin/proxies,见 utils/proxyExpiry)
const proxyExpiryBadge = (p: AccountProxy): string => proxyExpiryBadgeClass(p.expires_at, p.status)
const proxyExpiryText = (p: AccountProxy): string => {
  const { key, params } = proxyExpiryLabelKey(p.expires_at, p.status)
  return params ? t(key, params) : t(key)
}
</script>

<style scoped>
.result-tools { @apply mb-2 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-1; }
.result-tools button { min-height: 44px; white-space: normal; overflow-wrap: anywhere; }
.account-summary { @apply mt-2 flex items-start gap-2; }
.account-summary > :first-child { @apply min-w-0 flex-1; }
.account-tools { @apply flex shrink-0 items-center gap-2; }
.accounts-table { min-width: 0; }
.accounts-table :deep(.table-row > td) { padding: 10px 6px 10px 12px; }
.accounts-table :deep(th) { padding-inline: 12px 6px; }

/* 手机：一行一张卡。名称和开关在最上面，用量占整行，编号和操作收在底部。 */
.accounts-table :deep(.table-record > div) { display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto; align-items: center; gap: 8px; }
.accounts-table :deep(.table-record > div > *) { grid-column: 1 / -1; margin: 0; }
.accounts-table :deep(.table-record > div > :is([data-field='name'], [data-field='schedulable'], [data-field='platform_type'], [data-field='status'], [data-field='capacity'], [data-field='usage'], [data-field='id'], [data-field='actions']) > span:first-child) { display: none; }
.accounts-table :deep(.table-record > div > [data-field]:has(> span:first-child)) { grid-template-columns: minmax(0, 1fr); gap: 2px; }
.accounts-table :deep(.table-record-value > *) { margin-left: 0; justify-content: flex-start; }
.accounts-table :deep(.table-record > div > [data-field] > div) { text-align: left; }
.accounts-table :deep(.table-record > div > [data-field='name']) { grid-column: 1 / 4; grid-row: 1; }
.accounts-table :deep(.table-record > div > [data-field='name'] > div) { width: 100%; }
.accounts-table :deep(.table-record > div > [data-field='schedulable']) { grid-column: 4; grid-row: 1; }
.accounts-table :deep(.table-record > div > [data-field='platform_type']) { grid-column: 1; grid-row: 2; }
.accounts-table :deep(.table-record > div > [data-field='status']) { grid-column: 2 / 4; grid-row: 2; }
.accounts-table :deep(.table-record > div > [data-field='capacity']) { grid-column: 4; grid-row: 2; justify-self: end; }
.accounts-table :deep(.table-record > div > [data-field='usage']) { grid-row: 3; }
.accounts-table :deep(.table-record > div > [data-field='usage'] > div) { width: 100%; }
.accounts-table :deep(.table-record > div > .table-details-toggle) { grid-column: 1 / 3; grid-row: 4; justify-self: start; min-height: 44px; }
.accounts-table :deep(.table-record > div > [data-field='id']) { grid-column: 3; grid-row: 4; justify-self: center; }
.account-row-actions { @apply flex items-center gap-1; }
.accounts-table :deep(.table-record > div > [data-field='actions']) { grid-column: 4; grid-row: 4; justify-self: end; padding-top: 0; }
@media (max-width: 767px) {
  .accounts-table :deep(.table-id-button) { min-height: 44px; min-width: 44px; }
  .accounts-table :deep(.workspace-icon-action) { min-width: 44px; min-height: 44px; }
  .account-summary { @apply flex-col items-stretch; }
  .account-tools { @apply justify-between; }
  .accounts-table :deep(.table-record) { padding: 14px 16px; }
  .accounts-table :deep(.table-record > div > [data-field='status']) { overflow-wrap: anywhere; }
  .accounts-table :deep(.table-record > div > [data-field='status'] > div) { min-width: 0; }
  .accounts-table :deep(.table-details-toggle) { min-width: 44px; }
  .accounts-table :deep(.table-record > div > div[id]) { grid-row: auto; order: 1; }
  .accounts-table :deep([data-field='id'] .table-id-button) { background: var(--ritel-surface-3); }
  .accounts-table :deep([data-field='id'] .table-id-button[aria-checked='true']) { background: var(--ritel-primary); color: var(--ritel-on-primary); }
  .account-summary :deep(.weekly-quota-heading) { column-gap: 4px; }
  .account-summary :deep(.weekly-quota-heading > .weekly-quota-secondary) { order: 1; flex-basis: 100%; padding: 0 8px 8px; }
}
@media (min-width: 768px) {
  .account-summary { flex-wrap: wrap; }
  .account-summary > :first-child { flex-basis: 22rem; }
  .account-tools { margin-left: auto; }
  [role='search'] :deep(.account-filter) { width: 9.5rem; }
}
</style>
