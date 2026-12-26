<template>
  <AppLayout>
    <template #actions>
      <button type="button" class="btn btn-primary" @click="showCreateDialog = true"><Icon name="plus" size="sm" />{{ t('admin.promo.createCode') }}</button>
    </template>

    <TablePageLayout open class="people-list">
      <template #filters>
        <div class="filter-controls">
          <SearchInput v-model="searchQuery" class="w-full sm:w-64" :label="t('admin.promo.searchCodes')" :placeholder="t('admin.promo.searchCodes')" @search="loadCodes" />
          <Select v-model="filters.status" class="w-[calc(50%-4px)] sm:w-36" :aria-label="t('admin.promo.status')" :options="filterStatusOptions" @change="loadCodes" />
          <TableToolbarTarget />
          <span class="ml-auto flex items-center gap-1">
            <RefreshButton :spinning="loading" :disabled="loading" @click="loadCodes" />
            <TableToolbarTarget kind="actions" />
          </span>
        </div>
      </template>

      <template #table>
        <DataTable
          column-order-key="table-columns:promo-codes:v1"
          :columns="columns"
          :data="codes"
          :loading="loading"
          :server-side-sort="true"
          default-sort-key="created_at"
          default-sort-order="desc"
          @sort="handleSort"
        >
          <template #cell-code="{ value, row }">
            <div class="list-title flex items-center gap-1">
              <code class="font-semibold [overflow-wrap:anywhere]">{{ value }}</code>
              <button type="button" class="workspace-icon-action" :title="copiedCode === value ? t('admin.promo.copied') : t('keys.copyToClipboard')" :aria-label="copiedCode === value ? t('admin.promo.copied') : t('keys.copyToClipboard')" @click="copyToClipboard(value)">
                <Icon :name="copiedCode === value ? 'check' : 'copy'" size="sm" />
              </button>
            </div>
            <span v-if="row.notes" class="block text-sm text-ink-muted">{{ row.notes }}</span>
          </template>

          <template #cell-bonus_amount="{ value }"><span class="font-semibold">${{ value.toFixed(2) }}</span></template>

          <template #cell-usage="{ row }">
            <span class="block"><strong>{{ row.used_count }}</strong> / {{ row.max_uses === 0 ? '∞' : row.max_uses }}</span>
            <QuotaBar v-if="row.max_uses > 0" class="mt-1 max-w-32" :value="(row.used_count / row.max_uses) * 100" :label="t('admin.promo.columns.usage')" />
          </template>

          <template #cell-status="{ value, row }"><span class="badge" :class="getStatusClass(value, row)">{{ getStatusLabel(value, row) }}</span></template>
          <template #cell-expires_at="{ value }"><span class="text-ink-muted">{{ value ? formatDateTime(value) : t('admin.promo.neverExpires') }}</span></template>
          <template #cell-created_at="{ value }"><span class="text-ink-muted">{{ formatDateTime(value) }}</span></template>

          <template #cell-actions="{ row }">
            <div class="workspace-row-actions">
              <button type="button" class="workspace-icon-action" :title="t('admin.promo.copyRegisterLink')" :aria-label="t('admin.promo.copyRegisterLink')" @click="copyRegisterLink(row)"><Icon name="link" size="sm" /></button>
              <button type="button" class="workspace-icon-action" :title="t('admin.promo.viewUsages')" :aria-label="t('admin.promo.viewUsages')" @click="handleViewUsages(row)"><Icon name="users" size="sm" /></button>
              <button type="button" class="workspace-icon-action" :title="t('common.edit')" :aria-label="t('common.edit')" @click="handleEdit(row)"><Icon name="edit" size="sm" /></button>
              <button type="button" class="workspace-icon-action" :title="t('common.delete')" :aria-label="t('common.delete')" @click="handleDelete(row)"><Icon name="trash" size="sm" /></button>
            </div>
          </template>

          <template #empty><EmptyState icon="gift" :title="t('empty.noData')" :action-text="t('admin.promo.createCode')" @action="showCreateDialog = true" /></template>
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

    <BaseDialog :show="showCreateDialog || showEditDialog" :title="showEditDialog ? t('admin.promo.editCode') : t('admin.promo.createCode')" width="normal" @close="closeForm">
      <form id="promo-form" class="grid gap-5 sm:grid-cols-2" @submit.prevent="showEditDialog ? handleUpdate() : handleCreate()">
        <div class="sm:col-span-2">
          <label :for="fieldLabelScope + '-code'" class="input-label">{{ t('admin.promo.code') }}</label>
          <input :id="fieldLabelScope + '-code'" v-model="activeForm.code" type="text" class="input font-mono uppercase" :placeholder="showEditDialog ? '' : t('admin.promo.autoGenerate')" />
        </div>
        <div>
          <label :for="fieldLabelScope + '-bonus'" class="input-label">{{ t('admin.promo.bonusAmount') }}</label>
          <input :id="fieldLabelScope + '-bonus'" v-model.number="activeForm.bonus_amount" type="number" step="0.01" min="0" required class="input" />
        </div>
        <div>
          <label :for="fieldLabelScope + '-uses'" class="input-label">{{ t('admin.promo.maxUses') }}</label>
          <input :id="fieldLabelScope + '-uses'" v-model.number="activeForm.max_uses" type="number" min="0" class="input" :aria-describedby="fieldLabelScope + '-uses-hint'" />
          <p :id="fieldLabelScope + '-uses-hint'" class="input-hint">{{ t('admin.promo.zeroUnlimited') }}</p>
        </div>
        <div :class="{ 'sm:col-span-2': !showEditDialog }">
          <label :for="fieldLabelScope + '-expires'" class="input-label">{{ t('admin.promo.expiresAt') }}</label>
          <input :id="fieldLabelScope + '-expires'" v-model="activeForm.expires_at_str" type="datetime-local" class="input" />
        </div>
        <div v-if="showEditDialog">
          <span :id="fieldLabelScope + '-status'" class="input-label">{{ t('admin.promo.status') }}</span>
          <Select v-model="editForm.status" :aria-labelledby="fieldLabelScope + '-status'" :aria-label="t('admin.promo.status')" :options="statusOptions" />
        </div>
        <div class="sm:col-span-2">
          <label :for="fieldLabelScope + '-notes'" class="input-label">{{ t('admin.promo.notes') }}</label>
          <textarea :id="fieldLabelScope + '-notes'" v-model="activeForm.notes" rows="2" class="input" :placeholder="t('common.optional')"></textarea>
        </div>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeForm">{{ t('common.cancel') }}</button>
        <button v-if="showEditDialog" type="submit" form="promo-form" :disabled="updating" class="btn btn-primary">{{ updating ? t('common.saving') : t('common.save') }}</button>
        <button v-else type="submit" form="promo-form" :disabled="creating" class="btn btn-primary">{{ creating ? t('common.creating') : t('common.create') }}</button>
      </template>
    </BaseDialog>

    <BaseDialog :show="showUsagesDialog" :title="t('admin.promo.usageRecords')" :description="currentViewingCode?.code" width="normal" @close="showUsagesDialog = false">
      <div v-if="usagesLoading" class="flex justify-center py-8">
        <Icon role="status" :aria-label="t('common.loading')" name="refresh" size="lg" class="animate-spin text-ink-muted" />
      </div>
      <EmptyState v-else-if="usages.length === 0" icon="users" :title="t('admin.promo.noUsages')" />
      <div v-else>
        <DocumentRows :items="usages" item-key="id" :estimate-height="68" item-class="pb-1">
          <template #default="{ item: usage }">
            <div data-testid="promo-usage-record" class="flex items-center justify-between gap-4 rounded-[12px] bg-surface-2 px-4 py-3">
              <div class="min-w-0">
                <p class="break-words font-semibold">{{ usage.user?.email || t('admin.promo.userPrefix', { id: usage.user_id }) }}</p>
                <p class="text-sm text-ink-muted">{{ formatDateTime(usage.used_at) }}</p>
              </div>
              <strong class="shrink-0">+${{ formatDisplayAmount(usage.bonus_amount, 2) }}</strong>
            </div>
          </template>
        </DocumentRows>
        <InfiniteListSentinel
          :loading="usagesLoading || usageList.loadingMore.value"
          :error="usageList.error.value"
          :has-more="usageList.hasMore.value"
          @load-more="usageList.loadMore"
          @retry="usageList.retry"
        />
      </div>
    </BaseDialog>

    <ConfirmDialog
      :busy="confirmDeleteAction.busy.value"
      :show="showDeleteDialog"
      :title="t('admin.promo.deleteCode')"
      :message="t('admin.promo.deleteCodeConfirm')"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      danger
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { formatAmount as formatDisplayAmount } from '@/utils/consoleDisplay'
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import '@/components/admin/user/peopleList.css'
import QuotaBar from '@/components/brand/QuotaBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useClipboard } from '@/composables/useClipboard'
import { adminAPI } from '@/api/admin'
import { formatDateTime, formatDateTimeLocalInput } from '@/utils/format'
import type { PromoCode, PromoCodeUsage } from '@/types'
import type { Column } from '@/components/common/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import DocumentRows from '@/components/common/DocumentRows.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'

const { t } = useI18n()
const appStore = useAppStore()
const { copyToClipboard: clipboardCopy } = useClipboard()

// State
const continuousList = useInfiniteList<PromoCode>({
  fetchPage: fetchListPage,
  keyOf: row => row.id,
  pageSize: 50
})
const { items: codes, loading } = continuousList
const creating = ref(false)
const updating = ref(false)
const searchQuery = ref('')
const copiedCode = ref<string | null>(null)

const filters = reactive({
  status: ''
})

const sortState = reactive({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc'
})

// Dialogs
const showCreateDialog = ref(false)
const showEditDialog = ref(false)
const showDeleteDialog = ref(false)
const showUsagesDialog = ref(false)

const editingCode = ref<PromoCode | null>(null)
const deletingCode = ref<PromoCode | null>(null)

// Usages
const usageList = useInfiniteList<PromoCodeUsage>({
  keyOf: row => row.id,
  pageSize: 50,
  fetchPage: async (page, signal) => {
    const code = currentViewingCode.value
    if (!code) return { items: [], total: 0 }
    try {
      return await adminAPI.promo.getUsages(code.id, page, 50, { signal })
    } catch (error: unknown) {
      if (!signal.aborted) appStore.showError(t('admin.promo.failedToLoadUsages'))
      throw error
    }
  }
})
const { items: usages, loading: usagesLoading } = usageList
const currentViewingCode = ref<PromoCode | null>(null)

// Forms
const createForm = reactive({
  code: '',
  bonus_amount: 1,
  max_uses: 0,
  expires_at_str: '',
  notes: ''
})

const editForm = reactive({
  code: '',
  bonus_amount: 0,
  max_uses: 0,
  status: 'active' as 'active' | 'disabled',
  expires_at_str: '',
  notes: ''
})

// Options
const filterStatusOptions = computed(() => [
  { value: '', label: t('admin.promo.allStatus') },
  { value: 'active', label: t('admin.promo.statusActive') },
  { value: 'disabled', label: t('admin.promo.statusDisabled') }
])

const statusOptions = computed(() => [
  { value: 'active', label: t('admin.promo.statusActive') },
  { value: 'disabled', label: t('admin.promo.statusDisabled') }
])

const columns = computed<Column[]>(() => [
  { key: 'code', label: t('admin.promo.columns.code'), minWidth: 210, weight: 1.5 },
  { key: 'bonus_amount', label: t('admin.promo.columns.bonusAmount'), sortable: true, width: 150 },
  { key: 'usage', label: t('admin.promo.columns.usage'), width: 160 },
  { key: 'status', label: t('admin.promo.columns.status'), sortable: true, width: 116 },
  { key: 'expires_at', label: t('admin.promo.columns.expiresAt'), sortable: true, width: 176 },
  { key: 'created_at', label: t('admin.promo.columns.createdAt'), sortable: true, primary: false },
  { key: 'actions', label: t('admin.promo.columns.actions'), width: 190 }
])

// Helpers
const getStatusClass = (status: string, row: PromoCode) => {
  if (row.expires_at && new Date(row.expires_at) < new Date()) {
    return 'badge-danger'
  }
  if (row.max_uses > 0 && row.used_count >= row.max_uses) {
    return 'badge-gray'
  }
  return status === 'active' ? 'badge-success' : 'badge-gray'
}

const getStatusLabel = (status: string, row: PromoCode) => {
  if (row.expires_at && new Date(row.expires_at) < new Date()) {
    return t('admin.promo.statusExpired')
  }
  if (row.max_uses > 0 && row.used_count >= row.max_uses) {
    return t('admin.promo.statusMaxUsed')
  }
  return status === 'active' ? t('admin.promo.statusActive') : t('admin.promo.statusDisabled')
}

// API calls

async function fetchListPage(page: number, signal: AbortSignal) {
  try {
    return await adminAPI.promo.list(page, 50, {
      status: filters.status || undefined, search: searchQuery.value || undefined,
      sort_by: sortState.sort_by, sort_order: sortState.sort_order
    }, { signal })
  } catch (error: unknown) {
    if (!signal.aborted) appStore.showError(t('admin.promo.failedToLoad'))
    throw error
  }
}

const loadCodes = async () => {
  await continuousList.reset()
}


const handleSort = (key: string, order: 'asc' | 'desc') => {
  sortState.sort_by = key
  sortState.sort_order = order

  loadCodes()
}

const copyToClipboard = async (text: string) => {
  const success = await clipboardCopy(text, t('admin.promo.copied'))
  if (success) {
    copiedCode.value = text
    setTimeout(() => {
      copiedCode.value = null
    }, 2000)
  }
}

// Create
const handleCreate = async () => {
  creating.value = true
  try {
    await adminAPI.promo.create({
      code: createForm.code || undefined,
      bonus_amount: createForm.bonus_amount,
      max_uses: createForm.max_uses,
      expires_at: createForm.expires_at_str ? Math.floor(new Date(createForm.expires_at_str).getTime() / 1000) : undefined,
      notes: createForm.notes || undefined
    })
    appStore.showSuccess(t('admin.promo.codeCreated'))
    showCreateDialog.value = false
    resetCreateForm()
    loadCodes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.promo.failedToCreate'))
  } finally {
    creating.value = false
  }
}

const resetCreateForm = () => {
  createForm.code = ''
  createForm.bonus_amount = 1
  createForm.max_uses = 0
  createForm.expires_at_str = ''
  createForm.notes = ''
}

// 新建和编辑共用一个表单，编辑时多一个状态。
const activeForm = computed(() => (showEditDialog.value ? editForm : createForm))
function closeForm() {
  if (showEditDialog.value) closeEditDialog()
  else showCreateDialog.value = false
}

// Edit
const handleEdit = (code: PromoCode) => {
  editingCode.value = code
  editForm.code = code.code
  editForm.bonus_amount = code.bonus_amount
  editForm.max_uses = code.max_uses
  editForm.status = code.status
  editForm.expires_at_str = code.expires_at
    ? formatDateTimeLocalInput(Math.floor(new Date(code.expires_at).getTime() / 1000))
    : ''
  editForm.notes = code.notes || ''
  showEditDialog.value = true
}

const closeEditDialog = () => {
  showEditDialog.value = false
  editingCode.value = null
}

const handleUpdate = async () => {
  if (!editingCode.value) return

  updating.value = true
  try {
    await adminAPI.promo.update(editingCode.value.id, {
      code: editForm.code,
      bonus_amount: editForm.bonus_amount,
      max_uses: editForm.max_uses,
      status: editForm.status,
      expires_at: editForm.expires_at_str ? Math.floor(new Date(editForm.expires_at_str).getTime() / 1000) : 0,
      notes: editForm.notes
    })
    appStore.showSuccess(t('admin.promo.codeUpdated'))
    closeEditDialog()
    loadCodes()
  } catch (error: any) {
    appStore.showError(error.response?.data?.detail || t('admin.promo.failedToUpdate'))
  } finally {
    updating.value = false
  }
}

// Copy Register Link
const copyRegisterLink = async (code: PromoCode) => {
  const baseUrl = window.location.origin
  const registerLink = `${baseUrl}/register?promo=${encodeURIComponent(code.code)}`

  try {
    await navigator.clipboard.writeText(registerLink)
    appStore.showSuccess(t('admin.promo.registerLinkCopied'))
  } catch (error) {
    // Fallback for older browsers
    const textArea = document.createElement('textarea')
    textArea.value = registerLink
    document.body.appendChild(textArea)
    textArea.select()
    document.execCommand('copy')
    document.body.removeChild(textArea)
    appStore.showSuccess(t('admin.promo.registerLinkCopied'))
  }
}

// Delete
const handleDelete = (code: PromoCode) => {
  deletingCode.value = code
  showDeleteDialog.value = true
}

function confirmDelete() {
  return confirmDeleteAction.run(async (isCurrent) => {
    const targetId = deletingCode.value?.id
    if (targetId == null) return

    if (!deletingCode.value) return

    try {
      await adminAPI.promo.delete(targetId)
      if (!isCurrent()) return
      appStore.showSuccess(t('admin.promo.codeDeleted'))
      showDeleteDialog.value = false
      deletingCode.value = null
      loadCodes()
    } catch (error: any) {
      if (!isCurrent()) return
      appStore.showError(error.response?.data?.detail || t('admin.promo.failedToDelete'))
    }
  })
}

// View Usages
const handleViewUsages = async (code: PromoCode) => {
  currentViewingCode.value = code
  showUsagesDialog.value = true
  await loadUsages()
}

const loadUsages = () => usageList.reset()
watch(showUsagesDialog, (visible) => { if (!visible) usageList.cancel() })


onMounted(() => {
  loadCodes()
})

// Direct confirmations share one execution and stale-context contract.
const confirmDeleteAction = useConfirmedAction(() => ({ active: showDeleteDialog.value, identity: deletingCode.value?.id }))
watch(() => ({ active: showDeleteDialog.value, identity: JSON.stringify(deletingCode.value?.id) }), (next, previous) => { if (previous.active && next.active && next.identity !== previous.identity) { showDeleteDialog.value = false } }, { flush: 'sync' })
</script>
