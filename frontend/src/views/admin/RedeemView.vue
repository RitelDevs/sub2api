<template>
  <AppLayout>
    <template #actions>
      <button type="button" class="btn btn-secondary max-sm:!w-12 max-sm:!px-0" :title="t('admin.redeem.exportCsv')" :aria-busy="exporting" :disabled="exportDisabled" @click="handleExportCodes">
        <LoadingSpinner v-if="exporting" size="sm" />
        <Icon v-else name="download" size="sm" class="sm:hidden" />
        <span class="max-sm:sr-only">{{ exporting ? local('exporting') : t('admin.redeem.exportCsv') }}</span>
      </button>
      <button type="button" class="btn btn-primary" @click="showGenerateDialog = true"><Icon name="plus" size="sm" />{{ t('admin.redeem.generateCodes') }}</button>
    </template>

    <TablePageLayout open class="people-list">
      <template #filters>
        <RedeemStats :revision="statsRevision" />
        <FilterBar @submit="applySearch">
          <SearchInput v-model="searchQuery" class="filter-bar-search" :label="t('admin.redeem.searchCodes')" :placeholder="t('admin.redeem.searchCodes')" @search="applySearch" />
          <select v-model="filters.type" class="input" :aria-label="t('admin.redeem.codeType')" @change="resetList">
            <option v-for="option in filterTypeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
          <select v-model="filters.status" class="input" :aria-label="t('common.status')" @change="resetList">
            <option v-for="option in filterStatusOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
          <button v-if="allUnusedScope" type="button" class="btn btn-ghost btn-md text-[var(--ritel-danger)]" @click="showDeleteUnusedDialog = true">{{ t('admin.redeem.deleteAllUnused') }}</button>
          <template #tools>
            <RefreshButton :spinning="loading" :disabled="loading" @click="loadCodes" />
            <TableToolbarTarget kind="actions" />
          </template>
        </FilterBar>
      </template>

      <template #table>
        <div v-if="selectedCount > 0" class="card-tone-primary mb-3 flex flex-wrap items-center gap-2 rounded-[22px] px-5 py-3" role="status">
          <strong class="mr-auto">{{ t('admin.redeem.selectedCount', { count: selectedCount }) }}</strong>
          <button type="button" class="btn btn-secondary btn-sm" data-test="batch-update-open" :disabled="batchUpdating" @click="openBatchUpdateDialog">{{ t('admin.redeem.batchUpdate') }}</button>
          <button type="button" class="btn btn-ghost btn-sm" @click="clearSelectedCodes">{{ t('admin.redeem.clearSelection') }}</button>
        </div>
        <DataTable
          column-order-key="table-columns:redeem-codes:v1"
          :columns="columns"
          :data="codes"
          :loading="loading"
          :server-side-sort="true"
          default-sort-key="id"
          default-sort-order="desc"
          @sort="handleSort"
        >
          <template #header-select>
            <SelectAll :state="allVisibleSelected || (selectedCount ? 'mixed' : false)" @toggle="toggleVisible" />
          </template>
          <template #cell-select="{ row }">
            <input data-test="select-code" type="checkbox" :checked="selectedCodeIds.has(row.id)" :aria-label="t('consoleFields.selectRow')" @click.stop @change="toggleSelectRow(row.id, $event)" />
          </template>

          <template #cell-code="{ value, row }">
            <div class="list-title flex items-center gap-1">
              <code class="font-semibold [overflow-wrap:anywhere]">{{ value }}</code>
              <button type="button" class="workspace-icon-action" :title="copiedCode === value ? t('admin.redeem.copied') : t('keys.copyToClipboard')" :aria-label="copiedCode === value ? t('admin.redeem.copied') : t('keys.copyToClipboard')" @click="copyToClipboard(value)">
                <Icon :name="copiedCode === value ? 'check' : 'copy'" size="sm" />
              </button>
            </div>
            <span v-if="row.notes" class="block text-sm text-ink-muted">{{ row.notes }}</span>
          </template>

          <template #cell-type="{ value }">{{ typeLabel(value) }}</template>

          <template #cell-value="{ value, row }">
            <span class="block font-semibold">
              <template v-if="row.type === 'balance' || row.type === 'admin_balance'">{{ formatAdaptiveMoney(value) }}</template>
              <template v-else-if="row.type === 'subscription'">{{ row.validity_days || 30 }} {{ t('admin.redeem.days') }}</template>
              <template v-else-if="row.type === 'invitation'">{{ t('admin.redeem.types.invitation') }}</template>
              <template v-else>{{ value }}</template>
            </span>
            <span v-if="row.type !== 'invitation'" class="block text-sm text-ink-muted">{{ row.type === 'subscription' && row.group ? row.group.name : typeLabel(row.type) }}</span>
          </template>

          <template #cell-status="{ value }">
            <StatusBadge :status="value" :label="t('admin.redeem.status.' + value)" :tone="value === 'unused' ? 'success' : value === 'used' ? 'neutral' : 'danger'" />
          </template>

          <template #cell-used_by="{ value, row }">
            <template v-if="row.user || value">
              <span class="block">{{ row.user?.email || t('admin.redeem.userPrefix', { id: value }) }}</span>
              <span v-if="row.used_at" class="block text-sm text-ink-muted">{{ formatTimestamp(row.used_at) }}</span>
            </template>
            <span v-else class="text-ink-muted">-</span>
          </template>

          <template #cell-used_at="{ value }">{{ value ? formatTimestamp(value) : '-' }}</template>

          <template #cell-expires_at="{ value, row }">
            <span :class="row.status === 'expired' ? 'text-[var(--ritel-danger)]' : 'text-ink-muted'">{{ value ? formatTimestamp(value) : t('admin.redeem.neverExpires') }}</span>
          </template>

          <template #cell-actions="{ row }">
            <div class="workspace-row-actions">
              <button v-if="row.status === 'unused'" type="button" class="workspace-icon-action" :title="t('common.delete')" :aria-label="t('common.delete')" @click="handleDelete(row)">
                <Icon name="trash" size="sm" />
              </button>
            </div>
          </template>

          <template #empty><EmptyState icon="gift" :title="continuousList.error.value ? t('admin.redeem.failedToLoad') : t('empty.noData')" /></template>
        </DataTable>
      </template>

      <template #pagination>
        <InfiniteListSentinel
          :loading="loading || continuousList.loadingMore.value"
          :error="continuousList.error.value"
          :has-more="continuousList.hasMore.value"
          @load-more="continuousList.loadMore"
          @retry="continuousList.retry"
        />
      </template>
    </TablePageLayout>

    <ConfirmDialog
      :busy="confirmDeleteAction.busy.value"
      :show="showDeleteDialog"
      :title="t('admin.redeem.deleteCode')"
      :message="t('admin.redeem.deleteCodeConfirm')"
      :confirm-text="t('common.delete')"
      danger
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />
    <ConfirmDialog
      :busy="confirmDeleteUnusedAction.busy.value"
      :show="showDeleteUnusedDialog"
      :title="t('admin.redeem.deleteAllUnused')"
      :message="t('admin.redeem.deleteAllUnusedConfirm')"
      :confirm-text="t('admin.redeem.deleteAll')"
      danger
      @confirm="confirmDeleteUnused"
      @cancel="showDeleteUnusedDialog = false"
    />

    <BaseDialog :show="showGenerateDialog" :title="t('admin.redeem.generateCodesTitle')" width="normal" :close-on-escape="!generating" :close-on-click-outside="!generating" :show-close-button="!generating" @close="!generating && (showGenerateDialog = false)">
      <form id="redeem-generate-form" class="space-y-5" @submit.prevent="handleGenerateCodes">
        <SegmentedControl v-model="generateForm.type" :options="typeOptions" :label="t('admin.redeem.codeType')" />
        <template v-if="generateForm.type === 'subscription'">
          <div>
            <label :id="'field-' + fieldLabelScope + '-3'" class="input-label">{{ t('admin.redeem.selectGroup') }}</label>
            <Select v-model="generateForm.group_id" :aria-labelledby="'field-' + fieldLabelScope + '-3'" :aria-label="t('admin.redeem.selectGroup')" :options="subscriptionGroupOptions" :placeholder="t('admin.redeem.selectGroupPlaceholder')">
              <template #selected="{ option }">
                <GroupBadge
                  v-if="option"
                  :name="(option as unknown as GroupOption).label"
                  :platform="(option as unknown as GroupOption).platform"
                  :subscription-type="(option as unknown as GroupOption).subscriptionType"
                  :rate-multiplier="(option as unknown as GroupOption).rate"
                />
                <span v-else class="text-ink-muted">{{ t('admin.redeem.selectGroupPlaceholder') }}</span>
              </template>
              <template #option="{ option, selected }">
                <GroupOptionItem
                  :name="(option as unknown as GroupOption).label"
                  :platform="(option as unknown as GroupOption).platform"
                  :subscription-type="(option as unknown as GroupOption).subscriptionType"
                  :rate-multiplier="(option as unknown as GroupOption).rate"
                  :description="(option as unknown as GroupOption).description"
                  :selected="selected"
                />
              </template>
            </Select>
          </div>
          <div>
            <label :for="'field-' + fieldLabelScope + '-4'" class="input-label">{{ t('admin.redeem.validityDays') }}</label>
            <input :id="'field-' + fieldLabelScope + '-4'" v-model.number="generateForm.validity_days" type="number" min="1" max="36500" required class="input" />
          </div>
        </template>
        <div class="grid gap-4 sm:grid-cols-2">
          <div v-if="generateForm.type !== 'subscription' && generateForm.type !== 'invitation'">
            <label :for="'field-' + fieldLabelScope + '-2'" class="input-label">{{ generateForm.type === 'balance' ? t('admin.redeem.amount') : t('admin.redeem.columns.value') }}</label>
            <input
              :id="'field-' + fieldLabelScope + '-2'"
              v-model.number="generateForm.value"
              type="number"
              :step="generateForm.type === 'balance' ? '0.01' : '1'"
              :min="generateForm.type === 'balance' ? '0.01' : '1'"
              required
              class="input"
            />
          </div>
          <div>
            <label :for="'field-' + fieldLabelScope + '-6'" class="input-label">{{ t('admin.redeem.count') }}</label>
            <input :id="'field-' + fieldLabelScope + '-6'" v-model.number="generateForm.count" type="number" min="1" max="100" required class="input" />
          </div>
        </div>
        <div>
          <span class="input-label">{{ t('admin.redeem.codeExpiry') }}</span>
          <SegmentedControl v-model="generateForm.expiry_option" :options="redeemCodeExpiryOptions" :label="t('admin.redeem.codeExpiry')" />
          <input
            v-if="generateForm.expiry_option === 'custom'"
            v-model.number="generateForm.custom_expiry_days"
            type="number"
            min="1"
            max="3650"
            required
            class="input mt-2"
            :aria-label="t('admin.redeem.customExpiryDays')"
            :placeholder="t('admin.redeem.customExpiryDays')"
          />
        </div>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="generating" @click="showGenerateDialog = false">{{ t('common.cancel') }}</button>
        <button type="submit" form="redeem-generate-form" class="btn btn-primary" :disabled="generating">{{ generating ? t('admin.redeem.generating') : t('admin.redeem.generate') }}</button>
      </template>
    </BaseDialog>

    <!-- 勾选要改的字段，没勾的保持原样。 -->
    <BaseDialog :show="showBatchUpdateDialog" :title="t('admin.redeem.batchUpdateTitle')" :description="t('admin.redeem.selectedCount', { count: selectedCount })" width="normal" :close-on-escape="!batchUpdating" :close-on-click-outside="!batchUpdating" :show-close-button="!batchUpdating" @close="!batchUpdating && closeBatchUpdateDialog()">
      <form id="redeem-batch-update-form" data-test="batch-update-form" class="segmented" @submit.prevent="handleBatchUpdate">
        <div class="space-y-3 px-5 py-4">
          <label class="flex min-h-7 items-center gap-3 font-semibold"><input v-model="batchUpdateForm.update_status" data-test="batch-field-status" type="checkbox" />{{ t('admin.redeem.batchFields.status') }}</label>
          <Select v-if="batchUpdateForm.update_status" v-model="batchUpdateForm.status" data-test="batch-status-select" :aria-label="t('admin.redeem.batchFields.status')" :options="batchStatusOptions" />
        </div>
        <div class="space-y-3 px-5 py-4">
          <label class="flex min-h-7 items-center gap-3 font-semibold"><input v-model="batchUpdateForm.update_expires_at" type="checkbox" />{{ t('admin.redeem.batchFields.expiresAt') }}</label>
          <template v-if="batchUpdateForm.update_expires_at">
            <Select v-model="batchUpdateForm.expires_mode" :aria-label="t('admin.redeem.batchFields.expiresAt')" :options="batchExpiryModeOptions" />
            <template v-if="batchUpdateForm.expires_mode === 'custom'">
              <input v-model="batchUpdateForm.expires_at_local" type="datetime-local" class="input" :aria-label="t('admin.redeem.customExpiry')" />
              <p class="input-hint">{{ t('admin.redeem.localTimeZoneHint', { timezone: browserTimeZone }) }}</p>
            </template>
          </template>
        </div>
        <div class="space-y-3 px-5 py-4">
          <label class="flex min-h-7 items-center gap-3 font-semibold"><input v-model="batchUpdateForm.update_notes" data-test="batch-field-notes" type="checkbox" />{{ t('admin.redeem.batchFields.notes') }}</label>
          <textarea v-if="batchUpdateForm.update_notes" v-model="batchUpdateForm.notes" data-test="batch-notes-input" rows="3" class="input" :aria-label="t('admin.redeem.batchFields.notes')" :placeholder="t('admin.redeem.batchNotesPlaceholder')"></textarea>
        </div>
        <div class="space-y-3 px-5 py-4">
          <label class="flex min-h-7 items-center gap-3 font-semibold"><input v-model="batchUpdateForm.update_group_id" type="checkbox" />{{ t('admin.redeem.batchFields.group') }}</label>
          <Select v-if="batchUpdateForm.update_group_id" v-model="batchUpdateForm.group_id" :aria-label="t('admin.redeem.batchFields.group')" :options="batchGroupOptions" :placeholder="t('admin.redeem.selectGroupPlaceholder')" />
        </div>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" :disabled="batchUpdating" @click="closeBatchUpdateDialog">{{ t('common.cancel') }}</button>
        <button data-test="batch-update-submit" type="submit" form="redeem-batch-update-form" class="btn btn-primary" :disabled="batchUpdating">{{ batchUpdating ? t('common.submitting') : t('admin.redeem.batchUpdate') }}</button>
      </template>
    </BaseDialog>

    <BaseDialog :show="showResultDialog" :title="t('admin.redeem.codesCreated', { count: generatedCodes.length })" width="normal" :close-on-click-outside="true" @close="closeResultDialog">
      <textarea readonly class="input resize-none font-mono" :aria-label="t('admin.redeem.columns.code')" :value="generatedCodesText" :rows="Math.min(Math.max(generatedCodes.length, 2), 10)"></textarea>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="downloadGeneratedCodes"><Icon name="download" size="sm" />{{ t('admin.redeem.download') }}</button>
        <button type="button" class="btn btn-primary" @click="copyGeneratedCodes"><Icon :name="copiedAll ? 'check' : 'copy'" size="sm" />{{ copiedAll ? t('admin.redeem.copied') : t('admin.redeem.copyAll') }}</button>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { saveAs } from 'file-saver'
import '@/components/admin/user/peopleList.css'
import FilterBar from '@/components/common/FilterBar.vue'
import SelectAll from '@/components/common/table/SelectAll.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import RedeemStats from '@/features/admin-redeem/RedeemStats.vue'
import { messages } from '@/features/admin-redeem/messages'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import { ref, reactive, computed, onMounted, onScopeDispose, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useClipboard } from '@/composables/useClipboard'
import { useTableSelection } from '@/composables/useTableSelection'
import { adminAPI } from '@/api/admin'
import type { AdminRedeemCode, RedeemCodeFilters } from '@/api/admin/redeem'
import { formatAdaptiveMoney, formatTimestamp } from '@/utils/consoleDisplay'
import {
  getBrowserTimeZone,
  parseDateTimeLocalInput
} from '@/utils/format'
import type {
  RedeemCode,
  RedeemCodeType,
  Group,
  GroupPlatform,
  SubscriptionType,
  BatchUpdateRedeemCodeFields
} from '@/types'
import type { Column } from '@/components/common/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Select from '@/components/common/Select.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import GroupOptionItem from '@/components/common/GroupOptionItem.vue'
import Icon from '@/components/icons/Icon.vue'

const fieldLabelScope = useId()
const { t } = useI18n()
const { t: local } = useI18n({ useScope: 'local', messages })
const appStore = useAppStore()
const { copyToClipboard: clipboardCopy } = useClipboard()
const browserTimeZone = getBrowserTimeZone()

interface GroupOption {
  value: number
  label: string
  description: string | null
  platform: GroupPlatform
  subscriptionType: SubscriptionType
  rate: number
}

const showGenerateDialog = ref(false)
const showResultDialog = ref(false)
const generatedCodes = ref<RedeemCode[]>([])
const subscriptionGroups = ref<Group[]>([])

// 订阅类型分组选项
const subscriptionGroupOptions = computed(() => {
  return subscriptionGroups.value
    .filter((g) => g.subscription_type === 'subscription')
    .map((g) => ({
      value: g.id,
      label: g.name,
      description: g.description,
      platform: g.platform,
      subscriptionType: g.subscription_type,
      rate: g.rate_multiplier
    }))
})

const batchGroupOptions = computed(() => [
  { value: null, label: t('admin.redeem.clearGroup') },
  ...subscriptionGroupOptions.value
])

const generatedCodesText = computed(() => {
  return generatedCodes.value.map((code) => code.code).join('\n')
})

const copiedAll = ref(false)

const closeResultDialog = () => {
  showResultDialog.value = false
  generatedCodes.value = []
  copiedAll.value = false
}

const copyGeneratedCodes = async () => {
  const success = await clipboardCopy(generatedCodesText.value, t('admin.redeem.copied'))
  if (success) {
    copiedAll.value = true
    setTimeout(() => {
      copiedAll.value = false
    }, 2000)
  }
}

const downloadGeneratedCodes = () => {
  const blob = new Blob([generatedCodesText.value], { type: 'text/plain' })
  saveAs(blob, `redeem-codes-${new Date().toISOString().split('T')[0]}.txt`)
}

const columns = computed<Column[]>(() => [
  { key: 'select', label: '', width: 52 },
  { key: 'code', label: t('admin.redeem.columns.code'), sortable: true, minWidth: 230, weight: 1.6 },
  { key: 'value', label: t('admin.redeem.columns.value'), sortable: true, width: 150 },
  { key: 'status', label: t('admin.redeem.columns.status'), sortable: true, width: 116 },
  { key: 'used_by', label: t('admin.redeem.columns.usedBy'), minWidth: 190, weight: 1.2 },
  { key: 'expires_at', label: t('admin.redeem.columns.expiresAt'), sortable: true, width: 176 },
  { key: 'type', label: t('admin.redeem.columns.type'), sortable: true, primary: false },
  { key: 'used_at', label: t('admin.redeem.columns.usedAt'), sortable: true, primary: false },
  { key: 'actions', label: t('admin.redeem.columns.actions'), width: 80 }
])

const typeOptions = computed(() => [
  { value: 'balance', label: t('admin.redeem.balance') },
  { value: 'concurrency', label: t('admin.redeem.concurrency') },
  { value: 'subscription', label: t('admin.redeem.subscription') },
  { value: 'invitation', label: t('admin.redeem.invitation') }
])

function typeLabel(type: AdminRedeemCode['type']) {
  return type === 'trial' ? local('trial') : t('admin.redeem.types.' + type)
}

const filterTypeOptions = computed(() => [
  { value: '', label: t('admin.redeem.allTypes') },
  ...typeOptions.value,
  { value: 'trial', label: local('trial') }
])

const filterStatusOptions = computed(() => [
  { value: '', label: t('admin.redeem.allStatus') },
  { value: 'unused', label: t('admin.redeem.unused') },
  { value: 'used', label: t('admin.redeem.used') },
  { value: 'expired', label: t('admin.redeem.status.expired') },
  { value: 'disabled', label: t('admin.redeem.status.disabled') }
])

const batchStatusOptions = computed(() => [
  { value: 'unused', label: t('admin.redeem.status.unused') },
  { value: 'disabled', label: t('admin.redeem.status.disabled') }
])

const batchExpiryModeOptions = computed(() => [
  { value: 'clear', label: t('admin.redeem.neverExpires') },
  { value: 'custom', label: t('admin.redeem.customExpiry') }
])

const continuousList = useInfiniteList<AdminRedeemCode>({
  fetchPage: (page, signal) => adminAPI.redeem.list(page, 50, query.value, { signal }),
  keyOf: row => row.id,
  pageSize: 50
})
const { items: codes, loading } = continuousList
const generating = ref(false)
const batchUpdating = ref(false)
const searchQuery = ref('')
const appliedSearch = ref('')
const filters = reactive<{ type: RedeemCodeFilters['type'] | ''; status: RedeemCodeFilters['status'] | '' }>({ type: '', status: '' })
const sortState = reactive({
  sort_by: 'id',
  sort_order: 'desc' as 'asc' | 'desc'
})


const showDeleteDialog = ref(false)
const showDeleteUnusedDialog = ref(false)
const showBatchUpdateDialog = ref(false)
const deletingCode = ref<AdminRedeemCode | null>(null)
const copiedCode = ref<string | null>(null)

const {
  selectedSet: selectedCodeIds,
  selectedCount,
  allVisibleSelected,
  select,
  deselect,
  clear: clearSelectedCodes,
  toggleVisible
} = useTableSelection<AdminRedeemCode>({
  rows: codes,
  getId: (code) => code.id
})

const batchUpdateForm = reactive({
  update_status: false,
  status: 'disabled' as 'unused' | 'disabled',
  update_expires_at: false,
  expires_mode: 'clear' as 'clear' | 'custom',
  expires_at_local: '',
  update_notes: false,
  notes: '',
  update_group_id: false,
  group_id: null as number | null
})

type RedeemCodeExpiryOption = 'never' | '1' | '3' | '7' | 'custom'

const redeemCodeExpiryOptions = computed<{ value: RedeemCodeExpiryOption; label: string }[]>(() => [
  { value: 'never', label: t('admin.redeem.neverExpires') },
  { value: '1', label: t('admin.redeem.expiryPresetDays', { days: 1 }) },
  { value: '3', label: t('admin.redeem.expiryPresetDays', { days: 3 }) },
  { value: '7', label: t('admin.redeem.expiryPresetDays', { days: 7 }) },
  { value: 'custom', label: t('admin.redeem.customExpiry') }
])

const generateForm = reactive({
  type: 'balance' as RedeemCodeType,
  value: 10,
  count: 1,
  group_id: null as number | null,
  validity_days: 30,
  expiry_option: 'never' as RedeemCodeExpiryOption,
  custom_expiry_days: 7
})

// 监听类型变化，邀请码类型时自动设置 value 为 0
watch(
  () => generateForm.type,
  (newType) => {
    if (newType === 'invitation') {
      generateForm.value = 0
    } else if (generateForm.value === 0) {
      generateForm.value = 10
    }
  }
)

const query = computed<RedeemCodeFilters>(() => ({
  type: filters.type || undefined,
  status: filters.status || undefined,
  search: appliedSearch.value || undefined,
  ...sortState
}))

function applySearch() {
  const search = searchQuery.value.trim()
  if (search === appliedSearch.value) return
  appliedSearch.value = search
  resetList()
}

// The bulk deletion targets every unused code, regardless of list filters.
const allUnusedScope = computed(() => query.value.status === 'unused' && !query.value.type && !query.value.search && !searchQuery.value.trim())
watch(allUnusedScope, allowed => { if (!allowed) showDeleteUnusedDialog.value = false }, { flush: 'sync' })

function resetList() {
  clearSelectedCodes()
  void continuousList.reset()
}

const statsRevision = ref(0)
function loadCodes() {
  statsRevision.value++
  resetList()
}

const handleSort = (key: string, order: 'asc' | 'desc') => {
  sortState.sort_by = key
  sortState.sort_order = order

  resetList()
}

const toggleSelectRow = (id: number, event: Event) => {
  const target = event.target as HTMLInputElement
  if (target.checked) {
    select(id)
    return
  }
  deselect(id)
}

const getRedeemCodeExpiresInDays = () => {
  if (generateForm.expiry_option === 'never') {
    return undefined
  }
  if (generateForm.expiry_option === 'custom') {
    if (
      !Number.isFinite(generateForm.custom_expiry_days) ||
      generateForm.custom_expiry_days < 1
    ) {
      return null
    }
    return Math.floor(generateForm.custom_expiry_days)
  }
  return Number(generateForm.expiry_option)
}

const toDatetimeLocalInputValue = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`
}

const resetBatchUpdateForm = () => {
  batchUpdateForm.update_status = false
  batchUpdateForm.status = 'disabled'
  batchUpdateForm.update_expires_at = false
  batchUpdateForm.expires_mode = 'clear'
  batchUpdateForm.expires_at_local = toDatetimeLocalInputValue(
    new Date(Date.now() + 24 * 60 * 60 * 1000)
  )
  batchUpdateForm.update_notes = false
  batchUpdateForm.notes = ''
  batchUpdateForm.update_group_id = false
  batchUpdateForm.group_id = null
}

const openBatchUpdateDialog = () => {
  if (selectedCount.value === 0) {
    appStore.showInfo(t('admin.redeem.selectCodesFirst'))
    return
  }
  resetBatchUpdateForm()
  showBatchUpdateDialog.value = true
}

const closeBatchUpdateDialog = () => {
  showBatchUpdateDialog.value = false
}

const buildBatchUpdateFields = (): BatchUpdateRedeemCodeFields | null => {
  const fields: BatchUpdateRedeemCodeFields = {}

  if (batchUpdateForm.update_status) {
    fields.status = batchUpdateForm.status
  }
  if (batchUpdateForm.update_expires_at) {
    if (batchUpdateForm.expires_mode === 'clear') {
      fields.expires_at = null
    } else {
      const expiresAt = parseDateTimeLocalInput(batchUpdateForm.expires_at_local)
      if (expiresAt === null) {
        appStore.showError(t('admin.redeem.expiryDateRequired'))
        return null
      }
      fields.expires_at = new Date(expiresAt * 1000).toISOString()
    }
  }
  if (batchUpdateForm.update_notes) {
    fields.notes = batchUpdateForm.notes
  }
  if (batchUpdateForm.update_group_id) {
    fields.group_id =
      batchUpdateForm.group_id == null ? null : Number(batchUpdateForm.group_id)
  }

  return Object.keys(fields).length > 0 ? fields : null
}

const handleGenerateCodes = async () => {
  // 订阅类型必须选择分组
  if (generateForm.type === 'subscription' && !generateForm.group_id) {
    appStore.showError(t('admin.redeem.groupRequired'))
    return
  }

  const expiresInDays = getRedeemCodeExpiresInDays()
  if (expiresInDays === null) {
    appStore.showError(t('admin.redeem.expiryDaysRequired'))
    return
  }

  generating.value = true
  try {
    const result = await adminAPI.redeem.generate(
      generateForm.count,
      generateForm.type,
      generateForm.value,
      generateForm.type === 'subscription' ? generateForm.group_id : undefined,
      generateForm.type === 'subscription' ? generateForm.validity_days : undefined,
      expiresInDays
    )
    showGenerateDialog.value = false
    generatedCodes.value = result
    showResultDialog.value = true
    // 重置表单
    generateForm.group_id = null
    generateForm.validity_days = 30
    generateForm.expiry_option = 'never'
    generateForm.custom_expiry_days = 7
    loadCodes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.redeem.failedToGenerate'))
    console.error('Error generating codes:', error)
  } finally {
    generating.value = false
  }
}

const copyToClipboard = async (text: string) => {
  const success = await clipboardCopy(text, t('admin.redeem.copied'))
  if (success) {
    copiedCode.value = text
    setTimeout(() => {
      copiedCode.value = null
    }, 2000)
  }
}

const exporting = ref(false)
const exportDisabled = computed(() => exporting.value || loading.value || searchQuery.value.trim() !== appliedSearch.value)
const exportController = new AbortController()
onScopeDispose(() => exportController.abort())

async function handleExportCodes() {
  if (exportDisabled.value) return
  exporting.value = true
  const { signal } = exportController
  try {
    const blob = await adminAPI.redeem.exportCodes(query.value, signal)
    if (signal.aborted) return
    saveAs(blob, `redeem-codes-${new Date().toISOString().split('T')[0]}.csv`)
    appStore.showSuccess(t('admin.redeem.codesExported'))
  } catch {
    if (!signal.aborted) appStore.showError(t('admin.redeem.failedToExport'))
  } finally {
    exporting.value = false
  }
}

const handleDelete = (code: AdminRedeemCode) => {
  deletingCode.value = code
  showDeleteDialog.value = true
}

function confirmDelete() {
  return confirmDeleteAction.run(async (isCurrent) => {
    const targetId = deletingCode.value?.id
    if (targetId == null) return

    if (!deletingCode.value) return

    try {
      await adminAPI.redeem.delete(targetId)
      if (!isCurrent()) return
      appStore.showSuccess(t('admin.redeem.codeDeleted'))
      showDeleteDialog.value = false
      deletingCode.value = null
      loadCodes()
    } catch (error: any) {
      if (!isCurrent()) return
      appStore.showError(error.response?.data?.detail || t('admin.redeem.failedToDelete'))
      console.error('Error deleting code:', error)
    }
  })
}

function confirmDeleteUnused() {
  return confirmDeleteUnusedAction.run(async (isCurrent) => {
    try {
      // Get all unused codes and delete them
      const unusedCodesResponse = await adminAPI.redeem.list(1, 1000, { status: 'unused' })
      if (!isCurrent()) return
      const unusedCodeIds = unusedCodesResponse.items.map((code) => code.id)

      if (unusedCodeIds.length === 0) {
        appStore.showInfo(t('admin.redeem.noUnusedCodes'))
        showDeleteUnusedDialog.value = false
        return
      }

      const result = await adminAPI.redeem.batchDelete(unusedCodeIds)
      if (!isCurrent()) return
      appStore.showSuccess(t('admin.redeem.codesDeleted', { count: result.deleted }))
      showDeleteUnusedDialog.value = false
      loadCodes()
    } catch (error: any) {
      if (!isCurrent()) return
      appStore.showError(error.response?.data?.detail || t('admin.redeem.failedToDeleteUnused'))
      console.error('Error deleting unused codes:', error)
    }
  })
}

const handleBatchUpdate = async () => {
  const ids = Array.from(selectedCodeIds.value)
  if (ids.length === 0) {
    appStore.showInfo(t('admin.redeem.selectCodesFirst'))
    return
  }

  const hasSelectedFields =
    batchUpdateForm.update_status ||
    batchUpdateForm.update_expires_at ||
    batchUpdateForm.update_notes ||
    batchUpdateForm.update_group_id
  if (!hasSelectedFields) {
    appStore.showError(t('admin.redeem.noBatchFieldsSelected'))
    return
  }

  const fields = buildBatchUpdateFields()
  if (!fields) {
    return
  }

  batchUpdating.value = true
  try {
    const result = await adminAPI.redeem.batchUpdate(ids, fields)
    appStore.showSuccess(t('admin.redeem.batchUpdateSuccess', { count: result.updated }))
    showBatchUpdateDialog.value = false
    clearSelectedCodes()
    loadCodes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.redeem.failedToBatchUpdate'))
    console.error('Error batch updating codes:', error)
  } finally {
    batchUpdating.value = false
  }
}

// 加载订阅类型分组
const loadSubscriptionGroups = async () => {
  try {
    const groups = await adminAPI.groups.getAll()
    subscriptionGroups.value = groups
  } catch (error) {
    console.error('Error loading subscription groups:', error)
  }
}

onMounted(() => {
  resetList()
  loadSubscriptionGroups()
})

// Direct confirmations share one execution and stale-context contract.
const confirmDeleteAction = useConfirmedAction(() => ({ active: showDeleteDialog.value, identity: deletingCode.value?.id }))
watch(() => ({ active: showDeleteDialog.value, identity: JSON.stringify(deletingCode.value?.id) }), (next, previous) => { if (previous.active && next.active && next.identity !== previous.identity) { showDeleteDialog.value = false } }, { flush: 'sync' })
const confirmDeleteUnusedAction = useConfirmedAction(() => ({ active: showDeleteUnusedDialog.value, identity: undefined }))
</script>
