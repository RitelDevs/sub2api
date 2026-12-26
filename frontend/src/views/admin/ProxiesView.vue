<template>
  <AppLayout>
    <template v-if="isProxyList" #actions>
      <RefreshButton :spinning="loading" :disabled="loading" @click="loadProxies" />
      <MoreActions>
        <button v-for="item in checks" :key="item.kind" type="button" class="dropdown-item"
          :disabled="loading || batching[item.kind] || running[item.kind].size > 0" @click="runBatch(item.kind)">
          <Icon :name="item.icon" size="md" />{{ t(item.batchLabel) }}
        </button>
        <button type="button" class="dropdown-item" @click="showImportData = true">{{ t('admin.proxies.dataImport') }}</button>
        <button type="button" class="dropdown-item" @click="pending = { kind: 'export' }">
          {{ t(selectedCount ? 'admin.proxies.dataExportSelected' : 'admin.proxies.dataExport') }}
        </button>
        <button type="button" class="dropdown-item text-[var(--ritel-danger)]" :disabled="!selectedCount" @click="pending = { kind: 'batch' }">
          <Icon name="trash" size="md" />{{ t('admin.proxies.batchDeleteAction') }}
        </button>
      </MoreActions>
      <button type="button" class="btn btn-primary" data-testid="proxy-create" @click="openCreate">
        <Icon name="plus" size="md" />{{ t('admin.proxies.createProxy') }}
      </button>
    </template>

    <TablePageLayout open>
      <template #actions>
        <SegmentedControl class="min-w-0" :model-value="activeTab" :label="t('admin.proxies.managementSections')"
          :options="managementTabs.map(tab => ({ value: tab.key, label: t(tab.label) }))" @update:model-value="selectTab" />
      </template>
      <template v-if="isProxyList" #filters>
        <section v-if="authStore.isAdmin && (ipv6Status || ipv6Error)" class="card-tone-blue mb-3 space-y-2 rounded-[26px] p-4" data-testid="native-ipv6">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex min-w-0 flex-wrap items-center gap-2">
              <h2 class="font-medium">{{ t('admin.proxies.nativeIpv6.title') }}</h2>
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.nativeIpv6" :user-id="authStore.user?.id" />
              <span v-if="ipv6Error" role="alert" class="text-[var(--ritel-danger)]">{{ ipv6Error }}</span>
              <span v-else-if="!ipv6Status?.configured" class="text-ink-muted">{{ t('admin.proxies.nativeIpv6.notConfigured') }}</span>
              <template v-else>
                <code class="break-all text-xs">{{ ipv6Status.prefix }} {{ ipv6Status.interface }}</code>
                <span class="badge badge-success">{{ t('admin.proxies.nativeIpv6.ready', { count: ipv6Status.ready }) }}</span>
                <span class="badge badge-gray">{{ t('admin.proxies.nativeIpv6.pending', { count: ipv6Status.pending }) }}</span>
              </template>
            </div>
            <div v-if="ipv6Status?.configured" class="flex flex-wrap items-center gap-3">
              <label class="flex items-center gap-2">
                {{ t('admin.proxies.nativeIpv6.autoAssign') }}
                <Toggle :model-value="ipv6Status.auto_assign" :aria-label="t('admin.proxies.nativeIpv6.autoAssign')"
                  :disabled="ipv6Busy || (!ipv6Status.available && !ipv6Status.auto_assign)" @update:model-value="saveIpv6Setting" />
              </label>
              <button type="button" data-testid="allocate-ipv6" class="btn btn-secondary" :disabled="ipv6Busy || !ipv6Status.available" @click="allocateIpv6">
                {{ t('admin.proxies.nativeIpv6.allocate') }}
              </button>
            </div>
          </div>
          <template v-if="ipv6Status?.configured">
            <p v-if="!ipv6Status.available || ipv6Status.error" role="alert" class="text-[var(--ritel-danger)]">
              {{ ipv6Status.available ? '' : t('admin.proxies.nativeIpv6.unavailable') }} {{ ipv6Status.error }}
            </p>
            <p class="text-xs text-ink-muted">{{ t('admin.proxies.nativeIpv6.hint') }} <span v-if="ipv6Status.static_pool_platform">{{ t('admin.proxies.nativeIpv6.staticPool', { platform: ipv6Status.static_pool_platform }) }}</span></p>
          </template>
        </section>
        <section class="card-tone-blue mb-3 space-y-2 rounded-[26px] p-4" data-testid="oauth-pool-management">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex min-w-0 flex-wrap items-center gap-2">
              <details class="min-w-0 flex-1">
                <summary class="min-h-11 py-2 font-semibold">
                  {{ poolLoading ? t('common.loading') : t('autoConfig.oauthPool.summary', { count: members.size }) }}
                </summary>
                <p class="max-w-prose text-sm">{{ t('autoConfig.oauthPool.actionHint') }}</p>
              </details>
              <NewFeatureBadge class="pool-badge" :notice-id="NEW_FEATURE_NOTICES.oauthProxyPoolManagement" :user-id="authStore.user?.id" />
            </div>
            <div class="grid w-full grid-cols-2 items-center gap-2 sm:flex sm:w-auto sm:flex-wrap">
              <span v-if="selectedCount" role="status" class="col-span-full text-sm">{{ t('common.selectedCount', { count: selectedCount }) }}</span>
              <button v-if="!poolOnly" type="button" data-testid="oauth-pool-add" class="btn btn-secondary btn-sm"
                :disabled="poolUnavailable || loading" @click="changePool('add')">
                {{ t(selectedCount ? 'autoConfig.oauthPool.addSelected' : 'autoConfig.oauthPool.addFiltered') }}
              </button>
              <button v-if="poolOnly && missingCount" type="button" data-testid="oauth-pool-cleanup" class="btn btn-secondary btn-sm"
                :disabled="poolUnavailable || loading" @click="changePool('cleanup')">
                {{ t('autoConfig.oauthPool.removeMissing', { count: missingCount }) }}
              </button>
              <button type="button" data-testid="oauth-pool-remove" class="btn btn-secondary btn-sm" :class="{ 'col-span-full': poolOnly && !missingCount }"
                :disabled="poolUnavailable || loading" @click="changePool('remove')">
                {{ t(selectedCount ? 'autoConfig.oauthPool.removeSelected' : 'autoConfig.oauthPool.removeFiltered') }}
              </button>
            </div>
          </div>
          <div v-if="poolFailed" role="alert" class="flex flex-wrap items-center gap-2 text-sm text-[var(--ritel-danger)]">
            {{ t('autoConfig.oauthPool.loadingFailed') }}
            <button type="button" class="btn btn-secondary btn-sm" :disabled="loading || poolLoading" @click="loadProxies">{{ t('common.retry') }}</button>
          </div>
          <p v-else-if="notice" role="status" class="text-sm text-[var(--ritel-leaf-deep)]">{{ notice }}</p>
        </section>
        <div class="flex flex-wrap items-center gap-2 pb-2">
          <NewFeatureBadge v-if="authStore.isAdmin" :notice-id="NEW_FEATURE_NOTICES.proxyExitObservation" :user-id="authStore.user?.id" />
          <button type="button" class="btn btn-primary sm:hidden" @click="openCreate"><Icon name="plus" size="md" />{{ t('admin.proxies.createProxy') }}</button>
        </div>
        <div class="filter-controls proxy-filters">
          <div class="w-full sm:w-64">
            <SearchInput v-model="search" :label="t('admin.proxies.searchProxies')" :placeholder="t('admin.proxies.searchProxies')" @search="searchProxies" />
          </div>
          <label class="sm:w-40" data-field-role="filter">
            <span class="sr-only">{{ t('admin.proxies.protocol') }}</span>
            <select v-model="protocol" class="input" :aria-label="t('admin.proxies.allProtocols')" @change="loadProxies">
              <option value="">{{ t('admin.proxies.allProtocols') }}</option>
              <option v-for="value in filterProtocols" :key="value" :value="value">{{ value === 'ipv6' ? 'IPv6' : value.toUpperCase() }}</option>
            </select>
          </label>
          <label class="sm:w-36" data-field-role="filter">
            <span class="sr-only">{{ t('admin.proxies.status') }}</span>
            <select v-model="status" class="input" @change="loadProxies">
              <option value="">{{ t('admin.proxies.allStatus') }}</option>
              <option v-for="value in statuses" :key="value" :value="value">{{ statusLabel(value) }}</option>
            </select>
          </label>
          <div class="flex flex-1 items-center justify-between gap-2">
            <TableToolbarTarget />
            <TableToolbarTarget kind="actions" />
          </div>
        </div>
      </template>

      <template #table>
        <HarvestProxySettings v-if="activeTab === 'harvest'" />
        <MihomoSettings v-else-if="mihomoSection" :section="mihomoSection" @static-proxies-added="loadProxies" />
        <div v-else ref="proxyTableRef" class="proxy-table min-w-0">
          <DataTable ref="proxyTable" :columns="columns" :data="proxies" :loading="loading" selectable
            :selected-keys="selectedIds" :selection-disabled="loading" @update:selected-keys="selection.setSelectedIds($event.map(Number))"
            column-order-key="table-columns:proxies:v1" :primary-columns="['id', 'name', 'status', 'latency', 'actions']"
            server-side-sort :default-sort-key="sort.by" :default-sort-order="sort.order" @sort="sortProxies">
            <template #cell-name="{ value, row }">
              <span class="font-medium [overflow-wrap:anywhere]">{{ value }}</span>
              <StatusBadge v-if="row.mihomo_node_id" class="ml-2" status="mihomo" tone="primary" label="Mihomo" />
              <StatusBadge v-if="members.has(row.id)" class="ml-2" status="oauth" tone="success"
                data-testid="oauth-pool-member" :label="t('autoConfig.oauthPool.member')" />
            </template>
            <template #cell-status="{ value }">
              <StatusBadge :status="value" :label="statusLabel(value)" :tone="value === 'active' ? 'success' : 'danger'" />
            </template>
            <template #cell-latency="{ row }">
              <div class="flex flex-col items-end gap-1 md:items-start">
                <StatusBadge v-if="row.latency_status === 'failed'" status="failed" tone="danger"
                  :label="t('admin.proxies.latencyFailed')" :title="row.latency_message || undefined" />
                <StatusBadge v-else-if="typeof row.latency_ms === 'number'" status="latency"
                  :tone="row.latency_ms < 200 ? 'success' : 'warning'" :label="`${row.latency_ms}ms`" />
                <span v-else class="text-ink-muted">—</span>
                <div v-if="typeof row.quality_checked === 'number'" class="flex flex-wrap items-center justify-end gap-1 text-sm text-ink-muted md:justify-start"
                  :title="row.quality_summary || undefined">
                  {{ t('admin.proxies.qualityInline', { grade: row.quality_grade || '-', score: row.quality_score ?? '-' }) }}
                  <span class="badge" :class="proxyQualityOverallClass(row.quality_status)">{{ t(proxyQualityOverallLabelKey(row.quality_status)) }}</span>
                </div>
              </div>
            </template>
            <template #cell-location="{ row }">
              <div class="text-sm [overflow-wrap:anywhere]">
                <span v-if="row.country_code" aria-hidden="true">{{ flag(row.country_code) }} </span>
                {{ [row.country || row.country_code, row.city].filter(Boolean).join(' · ') || '—' }}
                <span v-if="row.ip_address" class="block font-mono text-ink-muted">{{ row.ip_address }}</span>
              </div>
            </template>
            <template #cell-account_count="{ row, value }">
              <button v-if="value > 0" type="button" class="btn btn-ghost btn-sm" @click="accountsProxy = row">
                {{ t('admin.groups.accountsCount', { count: value }) }}
              </button>
              <span v-else class="text-sm text-ink-muted">{{ t('admin.groups.accountsCount', { count: 0 }) }}</span>
            </template>
            <template #cell-address="{ row }">
              <template v-if="row.protocol === 'ipv6'">
                <button type="button" class="font-mono text-left text-sm underline-offset-2 hover:underline" title="复制代理 URL"
                  @click.stop="copyToClipboard(`ipv6://[${row.host}]`, t('admin.proxies.urlCopied'))"
                  @contextmenu.prevent.stop="copyToClipboard(`ipv6://[${row.host}]`, t('admin.proxies.urlCopied'))">
                  <code class="code font-mono">ipv6://[{{ row.host }}]</code>
                </button>
              </template>
              <ProxyAddress v-else :row="row" />
            </template>
            <template #cell-protocol="{ value }">
              <StatusBadge v-if="value" :status="value" :tone="value.startsWith('socks5') ? 'primary' : 'neutral'" :label="value.toUpperCase()" />
              <span v-else>—</span>
            </template>
            <template #cell-oauth_usage_today="{ row }">
              <span class="tabular-nums" :title="t('autoConfig.staticProxy.todayHint')" :data-testid="`oauth-usage-${row.id}`">{{ row.oauth_usage_today ?? '—' }}</span>
            </template>
            <template #cell-expiry="{ row }">
              <div v-if="row.expires_at" class="flex flex-col items-start gap-1 text-sm">
                {{ formatDateTime(row.expires_at) }}
                <span :class="proxyExpiryBadgeClass(row.expires_at, row.status)">{{ expiryLabel(row) }}</span>
              </div>
              <span v-else class="text-sm text-ink-muted">{{ t('admin.proxies.neverExpires') }}</span>
            </template>
            <template #cell-auth="{ row }">
              <div v-if="row.username || row.password" class="flex items-center gap-1 text-sm">
                <div class="min-w-0 [overflow-wrap:anywhere]">
                  {{ row.username }}
                  <span v-if="row.password" class="block font-mono text-ink-muted">{{ visiblePasswords.has(row.id) ? row.password : '••••••' }}</span>
                </div>
                <button v-if="row.password" type="button" class="btn btn-ghost btn-icon btn-sm shrink-0"
                  :aria-label="t(visiblePasswords.has(row.id) ? 'consoleFields.hidePassword' : 'consoleFields.showPassword')"
                  @click.stop="togglePassword(row.id)">
                  <Icon :name="visiblePasswords.has(row.id) ? 'eyeOff' : 'eye'" size="sm" />
                </button>
              </div>
              <span v-else>—</span>
            </template>
            <template #cell-created_at="{ row }">
              <div class="text-sm text-ink-muted">
                {{ formatDateTime(row.created_at) }}
                <span v-if="row.latency_checked_at" class="block">{{ t('admin.proxies.lastCheckedAt', { time: formatDateTime(row.latency_checked_at) }) }}</span>
              </div>
            </template>
            <template #cell-actions="{ row }">
              <div class="workspace-row-actions" role="group" :aria-label="row.name">
                <button v-for="item in checks" :key="item.kind" type="button" class="btn btn-ghost btn-icon btn-sm p-0"
                  :title="t(item.label)" :aria-label="t(item.label)" :disabled="batching[item.kind] || running[item.kind].has(row.id)"
                  @click="check(item.kind, row.id)">
                  <LoadingSpinner v-if="running[item.kind].has(row.id)" size="sm" />
                  <Icon v-else :name="item.icon" size="md" />
                </button>
                <button type="button" class="btn btn-ghost btn-icon btn-sm p-0" :title="t('common.edit')" :aria-label="t('common.edit')" @click="openEditor(row)">
                  <Icon name="edit" size="md" /><span class="sr-only">{{ t('common.edit') }}</span>
                </button>
                <MoreActions>
                  <button type="button" class="dropdown-item text-[var(--ritel-danger)]" @click="askDelete(row)">
                    <Icon name="trash" size="sm" />{{ t('common.delete') }}
                  </button>
                </MoreActions>
              </div>
            </template>
            <template #empty>
              <EmptyState v-if="list.error.value" :title="t('admin.proxies.failedToLoad')" icon="exclamationCircle" />
              <EmptyState v-else-if="hasProxyFilters(query)" :title="t('admin.proxies.noMatch')" shape="gem" tone="blue" icon="search">
                <template #action><button type="button" class="btn btn-secondary" @click="clearFilters">{{ t('admin.accounts.clearFilters') }}</button></template>
              </EmptyState>
              <EmptyState v-else-if="poolOnly" :title="t('admin.proxies.emptyPool')" icon="server">
                <template #action><button type="button" class="btn btn-secondary" @click="selectTab('proxies')">{{ t('admin.proxies.proxyList') }}</button></template>
              </EmptyState>
              <EmptyState v-else :title="t('admin.proxies.noProxiesYet')">
                <template #action><button type="button" class="btn btn-tonal" @click="editor = {}">{{ t('admin.proxies.createProxy') }}</button></template>
              </EmptyState>
            </template>
          </DataTable>
        </div>
      </template>
      <template v-if="isProxyList" #pagination>
        <InfiniteListSentinel :loading="loading || list.loadingMore.value" :error="list.error.value" :has-more="list.hasMore.value"
          :progress="proxies.length" @load-more="list.loadMore" @retry="list.retry" />
      </template>
    </TablePageLayout>

    <div v-if="editor?.proxy?.protocol === 'ipv6'" class="card-tone-blue rounded-[26px] p-4">
      <form id="edit-proxy-form" @submit.prevent="saveNativeIpv6Proxy">
        <label class="block"><span class="input-label">{{ t('admin.proxies.name') }}</span><input v-model="nativeEditName" class="input" /></label>
        <div data-testid="ipv6-locked" class="mt-3"><code class="break-all text-sm">ipv6://[{{ editor.proxy.host }}]</code><p class="input-hint mt-2">{{ t('admin.proxies.nativeIpv6.locked') }}</p></div>
        <label class="mt-3 block"><span class="input-label">{{ t('admin.proxies.status') }}</span><select v-model="nativeEditStatus" class="input"><option v-for="value in editableStatuses" :key="value" :value="value">{{ t(`admin.accounts.status.${value}`) }}</option></select></label>
        <button type="submit" class="btn btn-primary mt-4">{{ t('common.update') }}</button>
      </form>
    </div>
    <ProxyForm v-if="editor && editor.proxy?.protocol !== 'ipv6'" :key="editor.proxy?.id ?? 'new'" :proxy="editor.proxy" :saving="saving"
      @close="editor = null" @submit="saveProxy" />
    <ConfirmDialog v-if="prompt" :show="true" :busy="confirmation.busy.value" :title="prompt.title" :message="prompt.message"
      :confirm-text="prompt.confirm" :danger="pending?.kind !== 'export'" @confirm="confirmAction" @cancel="pending = null" />
    <ImportDataModal v-if="showImportData" :show="true" @close="showImportData = false" @imported="imported" />
    <ProxyQualityReportDialog v-if="report" :show="true" :name="report.name" :report="report.result" @close="report = undefined" />
    <ProxyAccountsDialog v-if="accountsProxy" :key="accountsProxy.id" :proxy="accountsProxy" @close="accountsProxy = null" />
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { adminAPI } from '@/api/admin'
import HarvestProxySettings from '@/components/admin/HarvestProxySettings.vue'
import ImportDataModal from '@/components/admin/proxy/ImportDataModal.vue'
import ProxyAccountsDialog from '@/components/admin/proxy/ProxyAccountsDialog.vue'
import ProxyAddress from '@/components/admin/proxy/ProxyAddress.vue'
import ProxyForm from '@/components/admin/proxy/ProxyForm.vue'
import ProxyQualityReportDialog from '@/components/admin/proxy/ProxyQualityReportDialog.vue'
import { editableStatuses, type ProxySubmission } from '@/components/admin/proxy/proxyForm'
import { protocols } from '@/components/admin/proxy/proxyUrl'
import { useProxyChecks } from '@/components/admin/proxy/useProxyChecks'
import { hasProxyFilters, type ProxyQuery } from '@/components/admin/proxy/proxyQuery'
import { useProxyPool, type PoolAction } from '@/components/admin/proxy/useProxyPool'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import MoreActions from '@/components/common/MoreActions.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import Toggle from '@/components/common/Toggle.vue'
import type { Column } from '@/components/common/types'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import { useClipboard } from '@/composables/useClipboard'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useSwipeSelect } from '@/composables/useSwipeSelect'
import { useTableSelection } from '@/composables/useTableSelection'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import type { NativeIpv6Status, Proxy } from '@/types'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTime } from '@/utils/format'
import { proxyExpiryBadgeClass, proxyExpiryLabelKey } from '@/utils/proxyExpiry'
import { proxyQualityOverallClass, proxyQualityOverallLabelKey } from '@/utils/proxyQuality'
import { objectQueryId } from './objectContext'
import MihomoSettings from './settings/MihomoSettings.vue'

const { t } = useI18n()
const app = useAppStore()
const authStore = useAuthStore()
const { copyToClipboard } = useClipboard()
const route = useRoute()
const router = useRouter()
const managementTabs = [
  { key: 'proxies', label: 'admin.proxies.proxyList' },
  { key: 'oauth', label: 'autoConfig.oauthPool.title' },
  { key: 'harvest', label: 'admin.settings.gatewayForwarding.codexTicketHarvestProxy' },
  { key: 'subscriptions', label: 'admin.proxies.subscriptions' },
  { key: 'dynamic', label: 'admin.proxies.dynamicProxies' },
  { key: 'nodes', label: 'admin.proxies.nodes' },
  { key: 'kernel', label: 'admin.proxies.kernelRules' },
] as const
type ManagementTab = typeof managementTabs[number]['key']
const activeTab = ref<ManagementTab>('proxies')
watch(() => route?.hash, hash => {
  activeTab.value = hash === '#mihomo' ? 'subscriptions' : managementTabs.find(tab => '#' + tab.key === hash)?.key ?? 'proxies'
}, { immediate: true })
const poolOnly = computed(() => activeTab.value === 'oauth')
const isProxyList = computed(() => activeTab.value === 'proxies' || poolOnly.value)
const mihomoSection = computed(() => {
  const tab = activeTab.value
  return tab !== 'proxies' && tab !== 'oauth' && tab !== 'harvest' ? tab : undefined
})
function selectTab(tab: ManagementTab) {
  activeTab.value = tab
  void router?.replace({ hash: tab === 'proxies' ? '' : '#' + tab })
}

const columns = computed<Column[]>(() => [
  { key: 'id', label: 'ID', sortable: true },
  { key: 'name', label: t('admin.proxies.columns.name'), sortable: true },
  { key: 'status', label: t('admin.proxies.columns.status'), sortable: true },
  { key: 'latency', label: t('admin.proxies.columns.latency') },
  { key: 'location', label: t('admin.proxies.columns.location') },
  { key: 'account_count', label: t('admin.proxies.columns.accounts'), sortable: true },
  { key: 'address', label: t('admin.proxies.columns.address') },
  { key: 'protocol', label: t('admin.proxies.columns.protocol'), sortable: true },
  { key: 'oauth_usage_today', label: t('autoConfig.staticProxy.todayCount') },
  { key: 'expiry', label: t('admin.proxies.columns.expiry'), sortable: true },
  { key: 'auth', label: t('admin.proxies.columns.auth') },
  { key: 'created_at', label: t('admin.proxies.columns.createdAt'), sortable: true },
  { key: 'actions', label: t('admin.proxies.columns.actions'), width: 228 },
])
const statuses = [...editableStatuses, 'expired'] as const
const filterProtocols = [...protocols, 'ipv6'] as const
const statusLabel = (value: Proxy['status']) => t(value === 'expired' ? 'admin.proxies.expired' : `admin.accounts.status.${value}`)
function expiryLabel(row: Proxy) {
  const { key, params } = proxyExpiryLabelKey(row.expires_at, row.status)
  return params ? t(key, params) : t(key)
}
function flag(code: string) {
  return /^[a-z]{2}$/i.test(code) ? String.fromCodePoint(...Array.from(code.toUpperCase(), letter => letter.charCodeAt(0) + 127397)) : ''
}
const visiblePasswords = reactive(new Set<number>())
function togglePassword(id: number) {
  if (visiblePasswords.has(id)) visiblePasswords.delete(id)
  else visiblePasswords.add(id)
}

const search = ref('')
const protocol = ref<Proxy['protocol'] | ''>('')
const status = ref<Proxy['status'] | ''>('')
const sort = reactive({ by: 'id', order: 'desc' as 'asc' | 'desc' })
const query = computed<ProxyQuery>(() => ({
  protocol: protocol.value || undefined,
  status: status.value || undefined,
  search: search.value.trim() || undefined,
  sort_by: sort.by,
  sort_order: sort.order,
}))
const { members, missingCount, loading: poolLoading, unavailable: poolUnavailable, failed: poolFailed, notice, read, loadMembers, change } = useProxyPool()
const pageSize = 50
let poolRows: Proxy[] = []
let listQuery: ProxyQuery = {}
const list = useInfiniteList<Proxy>({ pageSize, keyOf: row => row.id, fetchPage: fetchListPage })
const { items: proxies, loading } = list
const selection = useTableSelection({ rows: proxies, getId: row => row.id })
const { selectedIds, selectedCount } = selection
const ipv6Status = ref<NativeIpv6Status | null>(null)
const ipv6Busy = ref(false)
const ipv6Error = ref('')
const nativeEditName = ref('')
const nativeEditStatus = ref<'active' | 'inactive'>('active')

async function loadIpv6Status() {
  if (!authStore.isAdmin || activeTab.value !== 'proxies' || ipv6Busy.value) return
  ipv6Busy.value = true
  try {
    ipv6Status.value = await adminAPI.proxies.getNativeIpv6Status()
    ipv6Error.value = ''
  } catch (error) {
    ipv6Status.value = null
    ipv6Error.value = extractApiErrorMessage(error, t('admin.proxies.nativeIpv6.loadFailed'))
  } finally {
    ipv6Busy.value = false
  }
}

async function saveIpv6Setting(enabled: boolean) {
  if (!ipv6Status.value?.configured || ipv6Busy.value) return
  const previous = ipv6Status.value.auto_assign
  ipv6Status.value = { ...ipv6Status.value, auto_assign: enabled }
  ipv6Busy.value = true
  try {
    ipv6Status.value = await adminAPI.proxies.updateNativeIpv6(enabled)
    app.showSuccess(t('admin.proxies.nativeIpv6.saved'))
  } catch (error) {
    ipv6Status.value = { ...ipv6Status.value, auto_assign: previous }
    app.showError(extractApiErrorMessage(error, t('admin.proxies.nativeIpv6.saveFailed')))
  } finally {
    ipv6Busy.value = false
  }
}

async function allocateIpv6() {
  if (!ipv6Status.value?.available || ipv6Busy.value) return
  ipv6Busy.value = true
  try {
    const proxy = await adminAPI.proxies.allocateNativeIpv6()
    app.showSuccess(t('admin.proxies.nativeIpv6.allocated', { address: `ipv6://[${proxy.host}]` }))
  } catch (error) {
    app.showError(extractApiErrorMessage(error, t('admin.proxies.nativeIpv6.allocateFailed')))
  } finally {
    ipv6Busy.value = false
  }
  await loadProxies()
  await loadIpv6Status()
}
const proxyTableRef = ref<HTMLElement | null>(null)
const proxyTable = ref<InstanceType<typeof DataTable> | null>(null)
useSwipeSelect(proxyTableRef, selection, {
  getVirtualizer: () => proxyTable.value?.virtualizer ?? null,
  getScrollElement: () => proxyTable.value?.selectionScrollElement ?? null,
  getContentOffset: () => proxyTable.value?.selectionContentOffset ?? 0,
  getSortedData: () => proxyTable.value?.sortedData ?? proxies.value,
  getRowId: (row: Proxy) => row.id,
})

async function fetchListPage(page: number, signal: AbortSignal) {
  try {
    if (!poolOnly.value) {
      if (page === 1 && isProxyList.value) void read().catch(() => { /* The pool has an independent retry. */ })
      return await adminAPI.proxies.list(page, pageSize, listQuery, { signal })
    }
    // Loading members already scans all matching pages. Reuse that snapshot on scroll.
    if (page === 1) {
      const rows = await loadMembers(listQuery, signal)
      signal.throwIfAborted()
      poolRows = rows
    }
    const offset = (page - 1) * pageSize
    return { items: poolRows.slice(offset, offset + pageSize), total: poolRows.length, pages: Math.ceil(poolRows.length / pageSize) }
  } catch (error) {
    if (!signal.aborted) app.showError(t('admin.proxies.failedToLoad'))
    throw error
  }
}
function loadProxies() {
  listQuery = query.value
  selection.clear()
  visiblePasswords.clear()
  missingCount.value = 0
  poolRows = []
  return list.reset()
}
watch(activeTab, () => {
  if (isProxyList.value) {
    void loadProxies()
    void loadIpv6Status()
  }
  else {
    list.clear()
    selection.clear()
    visiblePasswords.clear()
    poolRows = []
  }
}, { immediate: true })
function openEditor(row: Proxy) {
  nativeEditName.value = row.name
  nativeEditStatus.value = row.status === 'inactive' ? 'inactive' : 'active'
  editor.value = { proxy: row }
}
function openCreate() {
  editor.value = {}
}
async function saveNativeIpv6Proxy() {
  if (!editor.value?.proxy) return
  await saveProxy({ kind: 'update', id: editor.value.proxy.id, data: { name: nativeEditName.value.trim(), status: nativeEditStatus.value } })
}
function searchProxies(value: string) {
  if (value === search.value && (query.value.search !== listQuery.search || list.error.value)) void loadProxies()
}
function clearFilters() {
  search.value = protocol.value = status.value = ''
  void loadProxies()
}
function sortProxies(key: string, order: 'asc' | 'desc') {
  sort.by = key
  sort.order = order
  void loadProxies()
}
async function changePool(action: PoolAction) {
  if (await change(action, selectedIds.value, query.value, poolOnly.value)) await loadProxies()
}

const checks = [
  { kind: 'connection', icon: 'checkCircle', label: 'admin.proxies.testConnection', batchLabel: 'admin.proxies.batchTest' },
  { kind: 'quality', icon: 'shield', label: 'admin.proxies.qualityCheck', batchLabel: 'admin.proxies.batchQualityCheck' },
] as const
const { running, batching, report, check, batch } = useProxyChecks(proxies)
async function runBatch(kind: typeof checks[number]['kind']) {
  if (await batch(kind, selectedIds.value, query.value)) await loadProxies()
}

const editor = shallowRef<{ proxy?: Proxy } | null>(null)
const showImportData = ref(false)
const saving = ref(false)
let disposed = false
onScopeDispose(() => { disposed = true })
function imported() {
  showImportData.value = false
  void loadProxies()
}
async function saveProxy(request: ProxySubmission) {
  if (saving.value || !editor.value) return
  saving.value = true
  try {
    if (request.kind === 'batch') {
      const { created, skipped } = await adminAPI.proxies.batchCreate(request.data)
      if (disposed) return
      if (created) app.showSuccess(t('admin.proxies.batchImportSuccess', { created, skipped }))
      else app.showInfo(t('admin.proxies.batchImportAllSkipped', { skipped }))
    } else {
      if (request.kind === 'create') await adminAPI.proxies.create(request.data)
      else await adminAPI.proxies.update(request.id, request.data)
      if (disposed) return
      app.showSuccess(t(request.kind === 'create' ? 'admin.proxies.proxyCreated' : 'admin.proxies.proxyUpdated'))
    }
    editor.value = null
    void loadProxies()
  } catch (error) {
    const failure = { create: 'failedToCreate', update: 'failedToUpdate', batch: 'failedToImport' }
    if (!disposed) app.showError(extractApiErrorMessage(error, t(`admin.proxies.${failure[request.kind]}`)))
  } finally {
    saving.value = false
  }
}

const accountsProxy = shallowRef<Proxy | null>(null)
watch(() => objectQueryId(route?.query?.proxy_id), async (id, _, onCleanup) => {
  accountsProxy.value = null
  if (!id) return
  let current = true
  onCleanup(() => { current = false })
  try {
    const row = await adminAPI.proxies.getById(id)
    if (current && !accountsProxy.value) accountsProxy.value = row
  } catch {
    if (current) app.showError(t('admin.proxies.accountsFailed'))
  }
}, { immediate: true })

type Pending = { kind: 'delete'; row: Proxy } | { kind: 'batch' } | { kind: 'export' }
const pending = shallowRef<Pending | null>(null)
function askDelete(row: Proxy) {
  if (row.account_count) app.showError(t('admin.proxies.deleteBlockedInUse'))
  else pending.value = { kind: 'delete', row }
}
const prompt = computed(() => {
  const action = pending.value
  if (!action) return null
  if (action.kind === 'export') return {
    title: t('admin.proxies.dataExport'), message: t('admin.proxies.dataExportConfirmMessage'), confirm: t('admin.proxies.dataExportConfirm'),
  }
  return {
    title: t(action.kind === 'delete' ? 'admin.proxies.deleteProxy' : 'admin.proxies.batchDelete'),
    message: action.kind === 'delete' ? t('admin.proxies.deleteConfirm', { name: action.row.name })
      : t('admin.proxies.batchDeleteConfirm', { count: selectedCount.value }),
    confirm: t('common.delete'),
  }
})
const identity = computed(() => {
  const action = pending.value
  if (!action) return null
  if (action.kind === 'delete') return [activeTab.value, action.kind, action.row.id]
  return [activeTab.value, action.kind, selectedIds.value, action.kind === 'export' ? query.value : null]
})
watch(identity, (next, previous) => {
  if (previous && next) pending.value = null
}, { flush: 'sync' })
const confirmation = useConfirmedAction(() => ({ active: !!pending.value, identity: identity.value }))
function confirmAction() {
  return confirmation.run(async isCurrent => {
    const action = pending.value
    if (!action) return
    const ids = selectedIds.value
    try {
      if (action.kind === 'export') {
        const data = await adminAPI.proxies.exportData(ids.length ? { ids } : { filters: query.value })
        if (!isCurrent()) return
        downloadExport(data)
        app.showSuccess(t('admin.proxies.dataExported'))
      } else if (action.kind === 'delete') {
        await adminAPI.proxies.delete(action.row.id)
        if (!isCurrent()) return
        app.showSuccess(t('admin.proxies.proxyDeleted'))
      } else {
        if (!ids.length) return
        const result = await adminAPI.proxies.batchDelete(ids)
        if (!isCurrent()) return
        const deleted = result.deleted_ids?.length ?? 0
        const skipped = result.skipped?.length ?? 0
        if (deleted) app.showSuccess(t('admin.proxies.batchDeleteDone', { deleted, skipped }))
        else if (skipped) app.showInfo(t('admin.proxies.batchDeleteSkipped', { skipped }))
      }
      pending.value = null
      if (action.kind !== 'export') void loadProxies()
    } catch (error) {
      if (!isCurrent()) return
      const failure = { delete: 'failedToDelete', batch: 'batchDeleteFailed', export: 'dataExportFailed' }
      app.showError(extractApiErrorMessage(error, t(`admin.proxies.${failure[action.kind]}`)))
      if (action.kind === 'export') pending.value = null
    }
  })
}
function downloadExport(data: unknown) {
  const now = new Date()
  const timestamp = [now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()]
    .map(value => String(value).padStart(2, '0')).join('')
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = `sub2api-proxy-${timestamp}.json`
    link.click()
  } finally {
    URL.revokeObjectURL(url)
  }
}
</script>

<style scoped>
@media (max-width: 767px) {
  .proxy-filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .proxy-filters > :first-child, .proxy-filters > :last-child { grid-column: 1 / -1; }
  .proxy-filters > label { width: 100%; }
  .workspace-row-actions { flex-wrap: wrap; }
  .pool-badge { min-width: 44px; min-height: 44px; }
  .proxy-table :deep(.table-id-button), .proxy-table :deep(.table-details-toggle) { min-width: 44px; min-height: 44px; }
}
</style>
