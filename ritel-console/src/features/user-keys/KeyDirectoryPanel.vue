<template>
  <UserKeyRiskNotices hide-when-empty class="keys-notices" />

  <DefineCurrentUsage v-slot="{ row }">
    <div class="usage-today">
      <span v-if="pendingUsage.has(row.id)" data-test="usage-pending" class="skeleton inline-block h-4 w-14" />
      <span v-else class="key-spend" :title="Number.isFinite(usageStats[row.id]?.total_actual_cost) ? `${periodLabel}: ${formatUsageCost(row.id, 'total_actual_cost')}` : t('usage.statsUnavailable')">
        <span class="text-ink-muted">{{ t('keys.today') }}</span>
        <KeyUsageAmount class="font-semibold" data-testid="key-today-usage" :record="row" :period="workbenchCopy.spend"
          :amount="formatUsageCost(row.id, 'today_actual_cost', 2)" :interactive="canAnalyze(row.id, 'today_actual_cost')"
          @analyze="analyzeUsage($event, 'today_actual_cost')" />
      </span>
      <span v-if="row.rate_limit_1d > 0" class="daily-countdown" :title="dailyResetLabel" role="timer" :aria-label="dailyResetLabel">
        <Icon name="clock" size="xs" aria-hidden="true" />{{ dailyCountdown }}
      </span>
    </div>
    <KeyQuotaReading v-if="row.rate_limit_1d > 0" :used="row.usage_1d" :limit="row.rate_limit_1d" :label="t('keys.dailyQuota')" :digits="2" class="text-sm">
      <template #notice><KeyDailyNotice /></template>
    </KeyQuotaReading>
  </DefineCurrentUsage>

  <TablePageLayout open class="keys-page">
    <template #filters>
      <div class="keys-filters" :class="{ 'is-table': table }">
        <FilterBar :active="activeSecondaryFilterCount" :submittable="false" @submit="applyPendingSearch" @reset="clearWorkbenchFilters">
          <SearchInput ref="search" v-model="filterSearch" :label="workbenchCopy.search" :placeholder="t('keys.quickSearch')"
            class="filter-bar-search kw-search" @search="applyPendingSearch" />
          <template #more>
            <div class="keys-filter">
              <label for="keys-filter-group">{{ t('keys.group') }}</label>
              <Select id="keys-filter-group" searchable :model-value="filterGroupId" :aria-label="t('keys.group')" :options="groupFilterOptions"
                :loading="pricingLoading" @open="ensurePricing" @update:model-value="onGroupFilterChange" />
            </div>
            <label>{{ t('common.status') }}
              <select v-model="filterStatus" class="input" :aria-label="t('common.status')" @change="resetApiKeys">
                <option v-for="option in statusFilterOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
              </select>
            </label>
            <div v-if="table" class="keys-filter keys-date-range" data-test="key-usage-date-range">
              <span>{{ t('keys.usageDateRange') }} <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.apiKeyUsageDateRange" :user-id="authStore.user?.id" /></span>
              <DateRangePicker :start-date="usageDates.start" :end-date="usageDates.end" :preset="usagePreset" :show-last24-hours="false" :aria-label="t('keys.usageDateRange')" @change="onUsageDateRangeChange" />
            </div>
            <TableSortControl v-else :columns="sortColumns" :sort-key="sortState.sort_by" :sort-order="sortState.sort_order"
              @select="handleSort($event, 'desc')" @toggle="handleSort(sortState.sort_by, sortState.sort_order === 'desc' ? 'asc' : 'desc')" />
          </template>
          <template #tools>
            <RouterLink v-if="teamKeysVisible && !table" to="/teams?tab=keys" class="btn btn-ghost btn-sm keys-team" :aria-label="workbenchCopy.teamKeys" :title="workbenchCopy.teamKeys" data-testid="team-keys-shortcut">
              <Icon name="users" size="md" aria-hidden="true" /><span class="keys-team-label">{{ workbenchCopy.teamKeys }}</span>
              <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.teamWorkspace" :user-id="authStore.user?.id" />
            </RouterLink>
            <ColumnSettings v-if="table" :columns="orderedColumns" :hidden-columns="hiddenColumns" :required-columns="['id', 'name', 'actions']" @toggle="toggleColumn" @reorder="setColumnOrder" @reset="resetColumns" />
            <RefreshButton :disabled="loading || refreshing || pricingLoading" :spinning="loading || refreshing || pricingLoading" :label="t('common.refresh')" @click="refreshPage" />
          </template>
        </FilterBar>
        <EndpointPopover v-if="table && (settings?.api_base_url || (settings?.custom_endpoints?.length ?? 0) > 0)"
          :api-base-url="settings?.api_base_url || ''" :custom-endpoints="settings?.custom_endpoints || []" />
        <div v-if="failedUsage.size" class="keys-strip is-warning" role="status">
          {{ t('usage.statsUnavailable') }}
          <button type="button" class="btn btn-secondary btn-sm" data-test="retry-key-usage" @click="retryUsage">{{ t('common.retry') }}</button>
        </div>
        <div v-if="selectedIds.length" class="keys-strip">
          <span>{{ t('keys.bulkEdit.selectedCount', { count: selectedIds.length }) }}</span>
          <button type="button" class="btn btn-ghost btn-sm ml-auto" @click="clearSelection">{{ t('keys.bulkEdit.clearSelection') }}</button>
          <button type="button" class="btn btn-secondary btn-sm" :disabled="!canBulkEdit" :data-test="table ? 'bulk-edit-keys' : 'edit-selected-keys'" @click="openBulkEdit">{{ t('keys.bulkEdit.title') }}</button>
        </div>
      </div>
    </template>

    <template #table>
      <KeyWorkbench v-if="!table" :active-id="inspectedId" @update:active-id="inspect" :rows="workbenchRows" :linked="linkedRow"
        :selected-ids="selectedIds" :has-filters="hasWorkbenchFilters" :loading="loading" :loading-more="loadingMore || refreshing"
        :has-more="hasMoreKeys" :load-error="Boolean(listError)" :show-requests="requestsVisible"
        @toggle-selection="toggleWorkbenchSelection"
        @connect="onWorkbenchAction('connect', $event)" @copy="onWorkbenchAction('copy', $event)" @edit="onWorkbenchAction('edit', $event)"
        @toggle-status="onWorkbenchAction('toggle-status', $event)" @usage="openRequests" @remove="onWorkbenchAction('remove', $event)"
        @analysis="analyzeUsage($event, 'today_actual_cost')" @delete-pelican="onWorkbenchAction('delete-pelican', $event)"
        @clear-filters="clearWorkbenchFilters(); focusSearch()" @focus-search="focusSearch" @retry="retryKeys" @load-more="loadMoreKeys" @create="create()">
        <template #daily="{ row }">
          <div>
            <KeyQuotaReading :used="row.dailyUsed" :limit="row.dailyLimit" :label="t('keys.dailyQuota')" :digits="2">
              <template #notice><KeyDailyNotice /></template>
            </KeyQuotaReading>
            <p class="input-hint tabular-nums">{{ dailyResetLabel }}</p>
          </div>
        </template>
      </KeyWorkbench>
      <KeyWorkspaceTable v-else :columns="columns" :data="apiKeys" :loading="loading" :busy-keys="busyKeyIds" :rename="renameKey"
        :sort-key="sortState.sort_by" :sort-order="sortState.sort_order" :selected-keys="selectedIds"
        @column-reorder="setColumnOrder" @update:selected-keys="handleSelectionChange" @sort="handleSort">
        <template #cell-id="{ value }">{{ value }}</template>

        <template #cell-key="{ row }">
          <span v-if="!isPersonalKey(row)">{{ t(managedKeyLabel(row)) }}</span>
          <button v-else type="button" class="keys-key-copy" :title="copiedKeyId === row.id ? t('common.copied') : t('keys.copyToClipboard')" :disabled="busyKeyIds.has(row.id)" :aria-label="`${t('keys.copyToClipboard')}: ${row.name}`" @click.stop="copyKey(row)">
            <span aria-live="polite">{{ copiedKeyId === row.id ? t('common.copied') : maskApiKey(row.key) }}</span><Icon :name="copiedKeyId === row.id ? 'check' : 'copy'" size="sm" />
          </button>
        </template>

        <template #cell-name="{ row }">{{ row.name }}</template>
        <template #name-indicator="{ row }">
          <Icon v-if="row.ip_whitelist?.length > 0 || row.ip_blacklist?.length > 0" name="shield" size="sm" class="shrink-0 text-ink-muted" :title="t('keys.ipRestrictionEnabled')" />
        </template>

        <template #cell-group="{ row }">
          <KeyGroupMenu :record="row" :name="groupName(row.group)" :options="pricing?.options" :loading="pricingLoading" :multi-group="multiGroup"
            :disabled="!canManage(row) || settingsLoading" @refresh="loadPricing" @edit="editKey(row)"
            @select="changeGroup(row, $event, multiGroup)" />
        </template>

        <template #cell-current_concurrency="{ row }">
          <KeyConcurrencyCell :counts="concurrencyRows.get(row.id)" :limit="row.concurrency_limit"
            :max-waiting="queuePolicy?.max_waiting" :status="policyStatus" />
        </template>

        <template #cell-usage="{ row }">
          <div class="key-usage-cell">
            <div v-if="(showSelectedPeriod || compactDaily(row)) && !pendingUsage.has(row.id)" class="key-spend" :title="periodDescription">
              <Icon v-if="compactDaily(row)" name="calendar" size="sm" class="shrink-0 text-ink-muted" aria-hidden="true" />
              <span class="text-ink-muted" :class="{ 'sr-only': compactDaily(row) }">{{ periodLabel }}</span>
              <KeyUsageAmount class="font-semibold" data-testid="key-selected-analysis" :record="row" :period="periodDescription"
                :amount="formatUsageCost(row.id, 'total_actual_cost', 2)" :interactive="canAnalyze(row.id, 'total_actual_cost')"
                @analyze="analyzeUsage($event, 'total_actual_cost')" />
            </div>
            <template v-if="compactDaily(row)">
              <span v-if="pendingUsage.has(row.id)" data-test="usage-pending" class="skeleton inline-block h-4 w-14" />
              <span class="cell-note">{{ t('keys.dailyCap', { amount: formatMoney(row.rate_limit_1d) }) }}</span>
            </template>
            <CurrentUsage v-else :row="row" />
          </div>
        </template>

        <template #cell-rate_limit="{ row }">
          <div v-if="hasRateLimit(row)" class="keys-rates">
            <div v-for="window in rateWindows(row)" :key="window.name">
              <p><span>{{ window.name }}</span><span>{{ window.reading }}</span></p>
              <QuotaBar :value="window.percent" :tone="window.tone" :label="`${row.name} ${window.name}`" />
              <small v-if="window.reset">{{ window.reset }}</small>
            </div>
          </div>
          <span v-else class="text-ink-muted">—</span>
        </template>

        <template #cell-expires_at="{ row }">
          <span :class="row.expires_at && new Date(row.expires_at) < now ? 'text-[var(--ritel-danger)]' : 'text-ink-muted'">{{ row.expires_at ? formatTimestamp(row.expires_at) : t('keys.noExpiration') }}</span>
        </template>

        <template #cell-status="{ row }">
          <StatusBadge v-if="dailyExhausted(row)" class="daily-exhausted" status="daily_exhausted" tone="warning" :label="t('keys.dailyExhausted')" :title="t('keys.dailyQuotaHint')" />
          <StatusBadge v-else-if="!isPersonalKey(row)" :status="row.status" :label="t('keys.status.' + row.status)" />
          <template v-if="isPersonalKey(row)">
            <Toggle v-if="isSwitchable(row)" class="keys-status-switch" size="small" :model-value="row.status === 'active'"
              :aria-label="`${t('common.status')}: ${row.name}`" :title="t('keys.status.' + row.status)" :disabled="busyKeyIds.has(row.id) || loading" @click.stop="toggleKeyStatus(row)" />
            <button v-else type="button" class="min-h-11" :disabled="busyKeyIds.has(row.id)" :title="t('common.edit')" @click.stop="editKey(row)">
              <StatusBadge :status="row.status" :tone="row.status === 'expired' ? 'danger' : 'warning'" :label="t('keys.status.' + row.status)" />
            </button>
          </template>
        </template>

        <template #cell-last_used_at="{ row }">{{ row.last_used_at ? formatTimestamp(row.last_used_at) : '—' }}</template>
        <template #cell-last_used_ip="{ value }">{{ value || '—' }}</template>
        <template #cell-created_at="{ row }">{{ formatTimestamp(row.created_at) }}</template>

        <template #cell-actions="{ row }">
          <button v-if="row.pelican_self_test" type="button" class="btn btn-danger btn-sm" :disabled="busyKeyIds.has(row.id) || confirming" @click.stop="ask('delete', row)">
            <Icon name="trash" size="sm" />{{ t('common.delete') }}
          </button>
          <RouterLink v-else-if="!isPersonalKey(row)" to="/settings/app-grants" class="btn btn-ghost btn-sm">{{ t('apps.grants') }}</RouterLink>
          <div v-else class="keys-row-actions workspace-row-actions" role="group" :aria-label="row.name">
            <button type="button" class="workspace-icon-action text-primary-600" data-testid="connect-key-row" aria-haspopup="dialog"
              :disabled="!!connectionStatus(row, now.getTime()) || busyKeyIds.has(row.id)" :title="t('consoleUi.navigation.connect')" @click.stop="openConnection(row)">
              <Icon name="link" size="md" aria-hidden="true" /><span class="sr-only">{{ t('consoleUi.navigation.connect') }}</span>
            </button>
            <button type="button" class="workspace-icon-action" :disabled="busyKeyIds.has(row.id)" aria-haspopup="dialog" :title="t('common.edit')" @click.stop="editKey(row)">
              <Icon name="edit" size="md" aria-hidden="true" /><span class="sr-only">{{ t('common.edit') }}</span>
            </button>
            <button v-if="requestsVisible" type="button" class="workspace-icon-action" data-testid="key-requests" :data-key-id="row.id" :title="workbenchCopy.usage"
              :aria-label="`${workbenchCopy.usage} · ${row.name}`" @click.stop="openRequests(row.id)">
              <Icon name="document" size="md" aria-hidden="true" /><span class="sr-only">{{ workbenchCopy.usage }}</span>
            </button>
            <button v-if="canResetRate(row)" type="button" class="workspace-icon-action" data-testid="reset-key-rate-limit" :data-key-id="row.id" aria-haspopup="dialog"
              :disabled="busyKeyIds.has(row.id) || confirming || loading" :title="t('keys.resetRateLimitUsage')" @click.stop="ask('rate', row)">
              <Icon name="refresh" size="md" aria-hidden="true" /><span class="sr-only">{{ t('keys.resetRateLimitUsage') }}</span>
            </button>
            <button type="button" class="workspace-icon-action btn-danger" :disabled="busyKeyIds.has(row.id)" aria-haspopup="dialog" :title="t('common.delete')" @click.stop="ask('delete', row)">
              <Icon name="trash" size="md" aria-hidden="true" /><span class="sr-only">{{ t('common.delete') }}</span>
            </button>
          </div>
        </template>

        <template #details-extra="{ row }">
          <dl class="keys-usage-details">
            <div>
              <dt>{{ t('keys.group') }}</dt>
              <dd>
                <GroupBadge v-if="row.group" v-bind="keyGroupBadge(row.group)" />
                <span v-if="(row.group_ids?.length ?? 0) > 1" class="mt-2 block text-sm text-ink-muted">{{ (row.group_ids ?? []).map((id: number) => groups.find(group => group.id === id)?.name || '#' + id).join(' · ') }}</span>
              </dd>
            </div>
            <div>
              <dt>{{ periodLabel }}</dt>
              <dd data-testid="key-total-usage" :aria-busy="pendingUsage.has(row.id) || undefined">
                <span v-if="pendingUsage.has(row.id)" class="skeleton inline-block h-4 w-14"><span class="sr-only">{{ t('common.loading') }}</span></span>
                <KeyUsageAmount v-else data-testid="key-period-analysis" :record="row" :period="periodDescription"
                  :amount="formatUsageCost(row.id, 'total_actual_cost')" :interactive="canAnalyze(row.id, 'total_actual_cost')"
                  @analyze="analyzeUsage($event, 'total_actual_cost')" />
              </dd>
            </div>
            <div v-if="compactDaily(row)">
              <dt class="sr-only">{{ workbenchCopy.spend }}</dt>
              <dd class="key-usage-cell"><CurrentUsage :row="row" /></dd>
            </div>
            <div><dt>{{ t('keys.quota') }}</dt><dd><KeyQuotaReading :used="row.quota_used" :limit="row.quota" /></dd></div>
          </dl>
        </template>

        <template #empty>
          <EmptyState v-if="listError" :title="workbenchCopy.error" :action-text="workbenchCopy.retry" :action-icon="false" shape="burst" tone="rose" @action="retryKeys" />
          <EmptyState v-else-if="hasWorkbenchFilters" :title="workbenchCopy.noMatch" :action-text="workbenchCopy.clear" :action-icon="false" icon="search" @action="clearWorkbenchFilters" />
          <EmptyState v-else :title="workbenchCopy.empty" :action-text="t('keys.createKey')" icon="key" @action="create()" />
        </template>
      </KeyWorkspaceTable>
    </template>

    <template v-if="table" #pagination>
      <InfiniteListSentinel v-if="!(listError && !apiKeys.length)" :loading="loading || loadingMore || refreshing" :error="listError" :has-more="hasMoreKeys" @load-more="loadMoreKeys" @retry="retryKeys" />
    </template>
  </TablePageLayout>

  <KeyEditor v-if="session" :key="session.revision" :selected-key="session.record" :hints="session.hints"
    :settings="settings" :existing-names="existingNames"
    :submitting="saving" :group-pricing="session.hints ? editorPricing : pricing" :pricing-loading="pricingLoading" :multi-group-enabled="multiGroup"
    :settings-loading="settingsLoading" :queue-policy="queuePolicy" :policy-status="policyStatus"
    @needs-policy="needsPolicy = $event" @save="editor.submit" @close="editor.close" @back="emit('setup', $event.returnKeyId, $event)" @reset="ask"
    @retry="loadPricing" @retry-settings="loadSettings" @policy-updated="policyUpdated" />
  <BulkEditKeysModal :show="bulkOpen" :selected-keys="selectedApiKeys" :groups="groups" @close="bulkOpen = false" @updated="handleBulkUpdated">
    <template #daily-notice><KeyDailyNotice /></template>
  </BulkEditKeysModal>
  <ConfirmDialog v-if="prompt" v-bind="prompt" :show="true" danger :busy="confirming" :cancel-text="t('common.cancel')" @confirm="confirm" @cancel="cancel" />
  <KeyConnectionDialogs :request="connection" :settings="settings" @close="closeConnection" @create="create" />
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { createReusableTemplate } from '@vueuse/core'
import { RouterLink } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useConsoleDestination } from '@/navigation/consoleContext'
import { firstManualClient } from '@/data/connectHub'
import type { ApiKey } from '@/types'
import UserKeyRiskNotices from '@/features/ip-audit/UserKeyRiskNotices.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import Toggle from '@/components/common/Toggle.vue'
import ColumnSettings from '@/components/common/ColumnSettings.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import Select from '@/components/common/Select.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import TableSortControl from '@/components/common/TableSortControl.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import BulkEditKeysModal from '@/components/keys/BulkEditKeysModal.vue'
import EndpointPopover from '@/components/keys/EndpointPopover.vue'
import KeyWorkbench from '@/components/keys/KeyWorkbench.vue'
import KeyWorkspaceTable from '@/components/keys/KeyWorkspaceTable.vue'
import { keyWorkbenchText } from '@/components/keys/keyWorkbenchTypes'
import { useKeyWorkspaceCopy } from '@/components/keys/keyWorkspaceCopy'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useTableColumns } from '@/composables/useTableColumns'
import type { Column } from '@/components/common/types'
import { formatMoney, formatTimestamp } from '@/utils/consoleDisplay'
import type { DateRange } from '@/utils/dateRange'
import { maskApiKey } from '@/utils/maskApiKey'
import KeyConcurrencyCell from './KeyConcurrencyCell.vue'
import KeyConnectionDialogs, { type ConnectionRequest } from './KeyConnectionDialogs.vue'
import KeyEditor from './KeyEditor.vue'
import KeyGroupMenu from './KeyGroupMenu.vue'
import KeyDailyNotice from './KeyDailyNotice.vue'
import KeyQuotaReading from './KeyQuotaReading.vue'
import KeyUsageAmount from './KeyUsageAmount.vue'
import { connectionStatus, dailyExhausted, isPersonalKey, isSwitchable, managedKeyLabel } from './keyAccess'
import { hasRateLimit, rateLimits, usageTone } from './keyDraft'
import { useKeyDirectory } from './useKeyDirectory'
import { useKeyActions } from './useKeyActions'
import { useKeyCatalog } from './useKeyCatalog'
import { useKeyConcurrency } from './useKeyConcurrency'
import { useKeyEditor } from './useKeyEditor'
import type { KeyCreationHints } from './setupNavigation'
import { useKeyWorkbench } from './useKeyWorkbench'

export type KeyEntry = { kind: 'inspect' | 'edit'; id: number } | { kind: 'create'; hints?: KeyCreationHints } | { kind: 'connect'; id: number | null }
const props = defineProps<{ table: boolean; entry?: KeyEntry }>()
const emit = defineEmits<{
  consume: []
  showDirectory: []
  usage: [id: number, view: 'analysis' | 'records', dates?: DateRange]
  setup: [id: number | undefined, hints?: KeyCreationHints]
}>()
const { t, locale } = useI18n()
const authStore = useAuthStore()
const requestsVisible = useConsoleDestination('/usage?view=records')
const workbenchCopy = computed(() => keyWorkbenchText(locale.value))
const kw = useKeyWorkspaceCopy()
const directory = useKeyDirectory()
const {
  apiKeys, loading, loadingMore, refreshing, listError, hasMoreKeys, loadApiKeys, loadMoreKeys, retryKeys,
  filterSearch, filterGroupId, filterStatus, hasWorkbenchFilters, sortState, applyPendingSearch,
  clearWorkbenchFilters, handleSort, onGroupFilterChange, resetApiKeys,
  selectedIds, selectedApiKeys, canBulkEdit, clearSelection, handleSelectionChange, toggleWorkbenchSelection, handleBulkUpdated,
  now, dailyCountdown, usageStats, pendingUsage, failedUsage, retryUsage, formatUsageCost,
  usagePreset, usageDates, requestDates, todayUsageDates, onUsageDateRangeChange, canAnalyze, inspectedId, inspect,
} = directory
const [DefineCurrentUsage, CurrentUsage] = createReusableTemplate<{ row: ApiKey }>({ inheritAttrs: false })
const compactDaily = (row: ApiKey) => !!requestDates.value && row.rate_limit_1d > 0
const showSelectedPeriod = computed(() => requestDates.value &&
  (requestDates.value.start !== todayUsageDates.value.start || requestDates.value.end !== todayUsageDates.value.end))
const periodLabel = computed(() => usagePreset.value === '30days' ? t('keys.total') : t('keys.selectedPeriod'))
const periodDescription = computed(() => {
  const { start, end } = usageDates.value
  return `${periodLabel.value} · ${start === end ? start : `${start} – ${end}`}`
})
const dailyResetLabel = computed(() => t('keys.dailyResetIn', { time: dailyCountdown.value }))
const existingNames = computed(() => new Set(apiKeys.value.map(key => key.name)))
const canResetRate = (key: ApiKey) => rateLimits.some(({ field, usage }) => key[field] > 0 && key[usage] > 0)
watch(() => props.table, () => {
  applyPendingSearch()
  if (props.table) directory.cancelInspection()
})
const { needsPolicy, concurrencyRows, queuePolicy, policyStatus } = useKeyConcurrency(
  apiKeys, () => props.table, () => loadingMore.value || refreshing.value,
)
const bulkOpen = ref(false)
const connection = shallowRef<ConnectionRequest>()
const editor = useKeyEditor(loadApiKeys, (saved, action, hints) => {
  const key = { ...saved, group: saved.group ?? groups.value.find(group => group.id === saved.group_id) }
  const defaultClient = firstManualClient(key.group)
  if (hints?.returnToConnect) {
    // The short Claude link only works when the hub infers Claude from the saved group.
    const client = !hints.tool && hints.client === 'claude' && defaultClient === 'claude' ? undefined : hints.client
    return emit('setup', key.id, { ...hints, client })
  }
  // Opening the setup dialog immediately would fetch the model catalog with the new secret.
  // The hub rechecks the ID first. Groups without a hub client can still use their detail actions.
  const setup = action === 'connect' && !connectionStatus(key) && (!key.group || !!defaultClient)
  if (!setup && props.table) emit('showDirectory')
  if (!setup || !props.table) directory.revealKey(key)
  if (setup) emit('setup', key.id, hints)
  else if (action === 'copy') void copyKey(key, 'keys.createdAndCopied')
})
const { session, saving } = editor
watch(() => session.value?.record && directory.findKey(session.value.record.id), key => {
  // Replace the live counters without remounting the draft. Revoked access closes the editor.
  if (key) editor.reconcile(key)
})
const actions = useKeyActions(directory)
const { busyKeyIds, copiedKeyId, copyKey, canManage, renameKey, toggleKeyStatus, changeGroup,
  ask, cancel, prompt, confirming, confirm } = actions

function create() {
  directory.cancelInspection()
  connection.value = undefined
  editor.open()
}
defineExpose({ create })
function editKey(key: ApiKey) {
  if (!canManage(key)) return
  directory.cancelInspection()
  editor.open(key)
}
function policyUpdated(key: ApiKey) {
  if (!authStore.isAdmin || session.value?.record?.id !== key.id) return
  directory.replaceKey(key)
}
function openBulkEdit() {
  if (!canBulkEdit.value) return
  directory.cancelInspection()
  bulkOpen.value = true
}
function openConnection(key: ApiKey) {
  if (!canManage(key) || connectionStatus(key)) return
  directory.cancelInspection()
  connection.value = { record: key }
}
function closeConnection() {
  connection.value = undefined
  if (props.entry?.kind === 'connect') emit('consume')
}
function analyzeUsage(id: number, field: 'today_actual_cost' | 'total_actual_cost') {
  if (!canAnalyze(id, field)) return
  emit('usage', id, 'analysis', field === 'today_actual_cost' ? todayUsageDates.value : usageDates.value)
}
function openRequests(id: number) {
  const key = directory.findKey(id)
  if (!requestsVisible.value || !key || key.pelican_self_test || (props.table && !isPersonalKey(key))) return
  emit('usage', id, 'records', requestDates.value)
}
function onWorkbenchAction(action: 'connect' | 'copy' | 'edit' | 'toggle-status' | 'remove' | 'delete-pelican', id: number) {
  const key = directory.findKey(id)
  if (!key) return
  if (action === 'delete-pelican') {
    if (key.pelican_self_test) ask('delete', key)
    return
  }
  if (key.pelican_self_test) return
  switch (action) {
    case 'edit': return editKey(key)
    case 'copy': return copyKey(key)
    case 'toggle-status': return toggleKeyStatus(key)
    case 'remove': return ask('delete', key)
    case 'connect': return openConnection(key)
  }
}
watch(() => session.value?.revision, () => {
  needsPolicy.value = false
  cancel()
}, { flush: 'sync' })
// Consume one-time actions before the initial pricing watch so direct creation shares the table request.
watch(() => props.entry, (entry, previous) => {
  if (previous?.kind === 'connect') connection.value = undefined
  if (!entry) return
  directory.cancelInspection()
  editor.close()
  cancel()
  bulkOpen.value = false
  connection.value = undefined
  if (entry.kind === 'connect') {
    connection.value = { id: entry.id }
    return
  }
  if (entry.kind === 'create') editor.open(undefined, entry.hints)
  else void directory.inspectLinkedKey(entry.id).then(key => {
    if (entry.kind === 'edit' && key && inspectedId.value === key.id) editKey(key)
  })
  emit('consume')
}, { immediate: true })

const { pricing, editorPricing, pricingLoading, loadPricing, groupName, keyGroupBadge, settings, settingsLoading, multiGroup, loadSettings } = useKeyCatalog(
  () => props.table, () => session.value?.revision, () => bulkOpen.value,
)
const { workbenchRows, linkedRow } = useKeyWorkbench(directory, actions, groupName)
const groups = computed(() => pricing.value?.groups ?? [])
const teamKeysVisible = computed(() => settings.value?.teams_enabled === true && !authStore.isSimpleMode)
const search = ref<InstanceType<typeof SearchInput>>()
function focusSearch() {
  nextTick(() => search.value?.$el.querySelector('input')?.focus())
}
function ensurePricing() {
  if (!pricing.value && !pricingLoading.value) void loadPricing()
}
const activeSecondaryFilterCount = computed(() =>
  Number(filterGroupId.value !== '') + Number(!!filterStatus.value) + Number(props.table
    ? !!requestDates.value : sortState.value.sort_by !== 'usage' || sortState.value.sort_order !== 'desc')
)
function refreshPage() {
  void loadApiKeys()
  if (props.table || settings.value?.subsite_id || pricing.value) void loadPricing()
}
// Filter dropdown options
const groupFilterOptions = computed(() => [
  { value: '', label: t('keys.allGroups') },
  { value: 0, label: t('keys.noGroup') },
  ...groups.value.map((g) => ({ value: g.id, label: g.name }))
])

const statusFilterOptions = computed(() => [
  { value: '', label: t('keys.allStatus') },
  { value: 'active', label: t('keys.status.active') },
  { value: 'inactive', label: t('keys.status.inactive') },
  { value: 'quota_exhausted', label: t('keys.status.quota_exhausted') },
  { value: 'expired', label: t('keys.status.expired') }
])

const allColumns = computed<Column[]>(() => [
  { key: 'id', label: t('keys.id'), sortable: true },
  { key: 'name', label: t('common.name'), sortable: true },
  { key: 'key', label: t('keys.apiKey'), sortable: false },
  { key: 'group', label: t('keys.group'), sortable: true },
  { key: 'usage', label: t('keys.usage'), sortable: true },
  { key: 'current_concurrency', label: kw.value.concurrent, sortable: true },
  { key: 'status', label: t('common.status'), sortable: true },
  { key: 'actions', label: t('common.actions'), sortable: false },
  { key: 'rate_limit', label: t('keys.rateLimitColumn'), sortable: false },
  { key: 'last_used_at', label: t('keys.lastUsedAt'), sortable: true },
  { key: 'expires_at', label: t('keys.expiresAt'), sortable: true },
  { key: 'last_used_ip', label: t('keys.lastUsedIP'), sortable: false },
  { key: 'created_at', label: t('keys.created'), sortable: true }
])

const sortColumns = computed(() => allColumns.value.filter(column => column.sortable))
const {
  columns, orderedColumns, hiddenColumns, toggleColumn, setColumnOrder, resetColumns
} = useTableColumns('table-columns:keys:v1', allColumns, {
  required: ['id', 'name', 'actions'],
  primary: ['id', 'name', 'key', 'group', 'usage', 'current_concurrency', 'status', 'actions']
})

const rateWindows = (key: ApiKey) => rateLimits.filter(({ field }) => key[field] > 0).map(({ name, field, usage, reset }) => ({
  name, percent: key[usage] / key[field] * 100, tone: usageTone(key[usage], key[field]),
  reading: `$${key[usage]?.toFixed(2) || '0.00'} / $${key[field].toFixed(2)}`, reset: formatResetTime(key[reset]),
}))

function formatResetTime(resetAt: string | null): string {
  if (!resetAt) return ''
  const diff = new Date(resetAt).getTime() - now.value.getTime()
  if (diff <= 0) return t('keys.resetNow')
  const days = Math.floor(diff / 86400000)
  const hours = Math.floor((diff % 86400000) / 3600000)
  const mins = Math.floor((diff % 3600000) / 60000)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}
</script>

<style scoped>
.keys-notices { margin-bottom: var(--ritel-gap); }
.keys-filters { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.keys-filter { display: grid; min-width: 0; gap: 6px; }
.keys-filter > :is(label, span) { color: var(--ritel-muted); font-size: .875rem; }
.keys-team { min-height: 44px; }
.keys-page { container: keys / inline-size; }
.keys-strip { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; min-height: 56px; padding: 8px 8px 8px 22px; border-radius: 28px; background: var(--ritel-blue-container); color: var(--ritel-on-blue-container); }
.keys-strip.is-warning { background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
.keys-key-copy { display: inline-flex; max-width: 100%; min-height: 44px; align-items: center; gap: 8px; text-align: left; }
.keys-key-copy { color: var(--ritel-muted); font-family: var(--ritel-mono); font-size: .875rem; }
.keys-key-copy > span:first-child { display: flex; min-width: 0; justify-content: flex-end; overflow: hidden; white-space: nowrap; }
.keys-key-copy > :not(:first-child) { flex: none; }
.keys-key-copy:hover:not(:disabled) { color: var(--ritel-primary); }
.keys-key-copy:disabled { opacity: .5; cursor: not-allowed; }
.key-usage-cell { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 4px; font-variant-numeric: tabular-nums; }
.key-spend { display: flex; flex-wrap: wrap; align-items: center; gap: 0 4px; min-width: 0; }
.key-spend + .usage-today .key-spend { flex: auto; }
.key-spend button { margin-inline-start: auto; text-align: right; }
@media (min-width: 768px) and (hover: hover) and (pointer: fine) {
  .key-spend { font-size: .8125rem; }
  .key-spend button, .keys-usage-details button { min-height: 24px; }
}
.usage-today, .daily-countdown { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 6px; }
.daily-countdown { color: var(--ritel-muted); font-size: .8125rem; }
.daily-exhausted { max-width: 100%; white-space: normal; }
.keys-rates { display: grid; max-width: 260px; gap: 10px; font-size: .875rem; }
.keys-rates p { display: flex; justify-content: space-between; margin-bottom: 4px; font-variant-numeric: tabular-nums; }
.keys-rates small { color: var(--ritel-muted); font-size: .8125rem; }
.keys-usage-details { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 20px 24px; margin-top: 20px; font-variant-numeric: tabular-nums; }
.keys-usage-details dt { margin-bottom: 4px; color: var(--ritel-muted); font-size: .875rem; }
@container keys (max-width: 759px) {
  .keys-page:has(.kw-inspected) :deep(.table-filter-workspace) { display: none; }
  .keys-date-range { grid-column: 1 / -1; }
}
@media (max-width: 767px) {
  .keys-row-actions .workspace-icon-action { flex-basis: 44px; height: 44px; }
}
@media (max-width: 639px) {
  .keys-filters.is-table :deep(.filter-bar-tools) { flex: 1 1 100%; min-width: 0; }
  .keys-filters.is-table :deep(.inline-table-tools) { flex: 1 1 0; }
  .keys-filters.is-table :deep(.workspace-tools) { gap: 4px; }
  .keys-filters.is-table :deep(.workspace-sort-control) { flex: 1 1 142px; min-width: 0; }
  .keys-filters.is-table :deep(.filter-bar-tools > .btn-icon) { flex: none; }
  .kw-search :deep(input:placeholder-shown) { padding-inline-end: 8px; }
  .keys-team { min-width: 44px; padding-inline: 4px; }
  .keys-filters :deep(.filter-bar-row > .kw-search) { flex: 1 1 120px; min-width: 0; }
  .keys-filters :deep(.filter-bar-toggle) { gap: 6px; padding-inline: 12px; }
  .keys-filters :deep(.filter-bar-tools) { gap: 4px; }
  .keys-filters :deep(.filter-bar-panel) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .keys-filters:not(.is-table) :deep(.filter-bar-actions) { grid-column: 2; }
}
@media (max-width: 360px) {
  .keys-filters:not(.is-table) :deep(.filter-bar-tools) { flex: 1 1 100%; justify-content: flex-end; }
}
@media (min-width: 361px) and (max-width: 639px) {
  .keys-team-label { display: none; }
}
</style>
