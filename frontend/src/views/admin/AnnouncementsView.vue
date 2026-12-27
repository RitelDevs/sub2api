<template>
  <AppLayout>
    <template #actions>
      <button type="button" class="btn btn-primary" @click="openCreateDialog"><Icon name="plus" size="sm" />{{ t('admin.announcements.createAnnouncement') }}</button>
    </template>

    <TablePageLayout open class="people-list">
      <template #filters>
        <div class="filter-controls">
          <SearchInput v-model="searchQuery" class="w-full sm:w-64" :label="t('admin.announcements.searchAnnouncements')" :placeholder="t('admin.announcements.searchAnnouncements')" @search="loadAnnouncements" />
          <Select v-model="filters.status" class="w-[calc(50%-4px)] sm:w-36" :aria-label="t('admin.announcements.form.status')" :options="statusFilterOptions" @change="loadAnnouncements" />
          <TableToolbarTarget />
          <span class="ml-auto flex items-center gap-1">
            <RefreshButton :spinning="loading" :disabled="loading" @click="loadAnnouncements" />
            <TableToolbarTarget kind="actions" />
          </span>
        </div>
      </template>

      <template #table>
        <DataTable
          column-order-key="table-columns:announcements:v1"
          :columns="columns"
          :data="announcements"
          :loading="loading"
          :server-side-sort="true"
          default-sort-key="created_at"
          default-sort-order="desc"
          @sort="handleSort"
        >
          <template #cell-title="{ value, row }">
            <div class="list-title min-w-0">
              <button type="button" class="line-clamp-2 text-left font-semibold underline-offset-4 hover:underline" @click="openPreview(row)">{{ value }}</button>
              <span class="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                {{ targetingSummary(row.targeting) }}
                <span v-if="row.notify_mode === 'popup'" class="badge badge-gray">{{ t('admin.announcements.notifyModeLabels.popup') }}</span>
                <span v-if="row.show_in_header && displayStatus(row) === 'active'" class="badge badge-gray">{{ t('admin.announcements.headerBadge') }}</span>
              </span>
            </div>
          </template>

          <template #cell-status="{ row }">
            <span class="badge" :class="displayStatus(row) === 'active' ? 'badge-success' : displayStatus(row) === 'scheduled' ? 'badge-warning' : 'badge-gray'">{{ t('admin.announcements.statusLabels.' + displayStatus(row)) }}</span>
          </template>

          <template #cell-notify_mode="{ row }">{{ row.notify_mode === 'popup' ? t('admin.announcements.notifyModeLabels.popup') : t('admin.announcements.notifyModeLabels.silent') }}</template>
          <template #cell-targeting="{ row }">{{ targetingSummary(row.targeting) }}</template>

          <template #cell-timeRange="{ row }">
            <span class="block">{{ row.starts_at ? formatDateTime(row.starts_at) : t('admin.announcements.timeImmediate') }}</span>
            <span class="block text-ink-muted">→ {{ row.ends_at ? formatDateTime(row.ends_at) : t('admin.announcements.timeNever') }}</span>
          </template>

          <template #cell-created_at="{ value }"><span class="text-ink-muted">{{ formatDateTime(value) }}</span></template>

          <template #cell-actions="{ row }">
            <div class="workspace-row-actions">
              <button type="button" class="workspace-icon-action" :title="t('admin.announcements.preview')" :aria-label="t('admin.announcements.preview')" @click="openPreview(row)"><Icon name="eye" size="sm" /></button>
              <button type="button" class="workspace-icon-action" :title="t('admin.announcements.readStatus')" :aria-label="t('admin.announcements.readStatus')" @click="openReadStatus(row)"><Icon name="users" size="sm" /></button>
              <button type="button" class="workspace-icon-action" :title="t('common.edit')" :aria-label="t('common.edit')" @click="openEditDialog(row)"><Icon name="edit" size="sm" /></button>
              <button type="button" class="workspace-icon-action" :title="t('common.delete')" :aria-label="t('common.delete')" @click="handleDelete(row)"><Icon name="trash" size="sm" /></button>
            </div>
          </template>

          <template #empty>
            <EmptyState v-if="continuousList.error.value" icon="bell" tone="orange" :title="t('admin.announcements.failedToLoad')" :action-text="t('common.retry')" @action="continuousList.retry" />
            <EmptyState v-else icon="bell" :title="t('empty.noData')" :action-text="t('admin.announcements.createAnnouncement')" @action="openCreateDialog" />
          </template>
        </DataTable>
      </template>

      <template #pagination>
        <InfiniteListSentinel
          v-if="announcements.length"
          :loading="loading || continuousList.loadingMore.value"
          :error="continuousList.error.value"
          :has-more="continuousList.hasMore.value"
          @load-more="continuousList.loadMore"
          @retry="continuousList.retry"
        />
      </template>
    </TablePageLayout>

    <BaseDialog :show="showEditDialog" :title="isEditing ? t('admin.announcements.editAnnouncement') : t('admin.announcements.createAnnouncement')" width="wide" @close="closeEdit">
      <form id="announcement-form" class="space-y-5" @submit.prevent="handleSave">
        <div>
          <label :for="fieldLabelScope + '-title'" class="input-label">{{ t('admin.announcements.form.title') }}</label>
          <input :id="fieldLabelScope + '-title'" v-model="form.title" type="text" class="input" required />
        </div>
        <div>
          <label :for="fieldLabelScope + '-content'" class="input-label">{{ t('admin.announcements.form.content') }}</label>
          <textarea :id="fieldLabelScope + '-content'" v-model="form.content" rows="7" class="input" required></textarea>
        </div>
        <div class="grid gap-5 sm:grid-cols-2">
          <div>
            <span class="input-label">{{ t('admin.announcements.form.status') }}</span>
            <SegmentedControl v-model="form.status" :options="statusOptions" :label="t('admin.announcements.form.status')" />
          </div>
          <div>
            <span class="input-label">{{ t('admin.announcements.form.notifyMode') }}</span>
            <SegmentedControl v-model="form.notify_mode" :options="notifyModeOptions" :label="t('admin.announcements.form.notifyMode')" />
          </div>
          <div>
            <label :for="fieldLabelScope + '-starts'" class="input-label">{{ t('admin.announcements.form.startsAt') }}</label>
            <input :id="fieldLabelScope + '-starts'" v-model="form.starts_at_str" type="datetime-local" max="9999-12-31T23:59" class="input" :aria-describedby="fieldLabelScope + '-starts-hint'" />
            <p :id="fieldLabelScope + '-starts-hint'" class="input-hint">{{ t('admin.announcements.form.startsAtHint') }}</p>
          </div>
          <div>
            <label :for="fieldLabelScope + '-ends'" class="input-label">{{ t('admin.announcements.form.endsAt') }}</label>
            <input :id="fieldLabelScope + '-ends'" v-model="form.ends_at_str" type="datetime-local" max="9999-12-31T23:59" class="input" :aria-describedby="fieldLabelScope + '-ends-hint'" />
            <p :id="fieldLabelScope + '-ends-hint'" class="input-hint">{{ t('admin.announcements.form.endsAtHint') }}</p>
          </div>
        </div>
        <p v-if="invalidRange" class="input-error-text" role="alert">{{ t('dates.invalidRange') }}</p>
        <div class="space-y-4 rounded-[22px] bg-surface-2 px-5 py-4">
          <SwitchField id="announcement-header" v-model="form.show_in_header" hint-id="announcement-header-hint"
            :label="t('admin.announcements.form.showInHeader')" :hint="t('admin.announcements.form.showInHeaderHint')">
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.announcementHeader" :user-id="authStore.user?.id" />
          </SwitchField>
          <SwitchField id="announcement-subsites" v-model="form.targeting.include_subsites" hint-id="announcement-subsites-hint"
            :label="t('admin.announcements.form.includeSubsites')" :hint="t('admin.announcements.form.includeSubsitesHint')">
            <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.announcementSubsites" :user-id="authStore.user?.id" />
          </SwitchField>
        </div>
        <AnnouncementTargetingEditor v-model="form.targeting" :groups="subscriptionGroups" />
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeEdit">{{ t('common.cancel') }}</button>
        <button type="submit" form="announcement-form" :disabled="saving || invalidRange" class="btn btn-primary">{{ saving ? t('common.saving') : t('common.save') }}</button>
      </template>
    </BaseDialog>

    <ConfirmDialog
      :busy="confirmDeleteAction.busy.value"
      :show="showDeleteDialog"
      :title="t('admin.announcements.deleteAnnouncement')"
      :message="t('admin.announcements.deleteConfirm')"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      danger
      @confirm="confirmDelete"
      @cancel="showDeleteDialog = false"
    />

    <AnnouncementReadStatusDialog :show="showReadStatusDialog" :announcement-id="readStatusAnnouncementId" @close="showReadStatusDialog = false" />
    <AnnouncementPopup :announcement="previewAnnouncement" preview @close="previewAnnouncement = null" />
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { useId as useFieldLabelId } from 'vue'
const fieldLabelScope = useFieldLabelId()

import '@/components/admin/user/peopleList.css'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTimestamp } from '@vueuse/core'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useAnnouncementStore } from '@/stores/announcements'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { adminAPI } from '@/api/admin'
import { formatDateTime, formatDateTimeLocalInput, parseDateTimeLocalInput } from '@/utils/format'
import type { AdminGroup, Announcement, AnnouncementTargeting } from '@/types'
import type { Column } from '@/components/common/types'

import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useConfirmedAction } from '@/composables/useConfirmation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Select from '@/components/common/Select.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/icons/Icon.vue'

import AnnouncementTargetingEditor from '@/components/admin/announcements/AnnouncementTargetingEditor.vue'
import AnnouncementReadStatusDialog from '@/components/admin/announcements/AnnouncementReadStatusDialog.vue'
import AnnouncementPopup from '@/components/common/AnnouncementPopup.vue'
import { hasEmptyUserCondition, onlyTargetsSpecificUsers, targetingUserIds } from '@/utils/announcementTargeting'

const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const announcementStore = useAnnouncementStore()

const continuousList = useInfiniteList<Announcement>({
  fetchPage: fetchListPage,
  keyOf: row => row.id,
  pageSize: 50
})
const { items: announcements, loading } = continuousList

const filters = reactive({
  status: '',
})
const searchQuery = ref('')


const sortState = reactive({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc'
})

const statusFilterOptions = computed(() => [
  { value: '', label: t('admin.announcements.allStatus') },
  { value: 'draft', label: t('admin.announcements.statusLabels.draft') },
  { value: 'active', label: t('admin.announcements.statusLabels.active') },
  { value: 'archived', label: t('admin.announcements.statusLabels.archived') }
])

const statusOptions = computed(() => [
  { value: 'draft', label: t('admin.announcements.statusLabels.draft') },
  { value: 'active', label: t('admin.announcements.statusLabels.active') },
  { value: 'archived', label: t('admin.announcements.statusLabels.archived') }
])

const notifyModeOptions = computed(() => [
  { value: 'silent', label: t('admin.announcements.notifyModeLabels.silent') },
  { value: 'popup', label: t('admin.announcements.notifyModeLabels.popup') }
])

const columns = computed<Column[]>(() => [
  { key: 'title', label: t('admin.announcements.columns.title'), sortable: true, minWidth: 300, weight: 2 },
  { key: 'status', label: t('admin.announcements.columns.status'), sortable: true, width: 120 },
  { key: 'timeRange', label: t('admin.announcements.columns.timeRange'), width: 196 },
  { key: 'notify_mode', label: t('admin.announcements.columns.notifyMode'), sortable: true, primary: false },
  { key: 'targeting', label: t('admin.announcements.columns.targeting'), primary: false },
  { key: 'created_at', label: t('admin.announcements.columns.createdAt'), sortable: true, primary: false },
  { key: 'actions', label: t('admin.announcements.columns.actions'), width: 190 }
])

const now = useTimestamp({ interval: 1000 })
function displayStatus(row: Announcement) {
  if (row.status !== 'active') return row.status
  if (row.starts_at && Date.parse(row.starts_at) > now.value) return 'scheduled'
  if (row.ends_at && Date.parse(row.ends_at) <= now.value) return 'expired'
  return 'active'
}

function targetingSummary(targeting: AnnouncementTargeting) {
  const sites = t(targeting?.include_subsites ? 'admin.announcements.allSites' : 'admin.announcements.mainOnly')
  return `${sites} · ${audienceSummary(targeting)}`
}

function audienceSummary(targeting: AnnouncementTargeting) {
  const anyOf = targeting?.any_of ?? []
  if (!anyOf || anyOf.length === 0) return t('admin.announcements.targetingSummaryAll')
  if (onlyTargetsSpecificUsers(targeting)) {
    return t('admin.announcements.targetingSummaryUsers', { count: targetingUserIds(targeting).length })
  }
  return t('admin.announcements.targetingSummaryCustom', { groups: anyOf.length })
}

// ===== CRUD / list =====

async function fetchListPage(page: number, signal: AbortSignal) {
  try {
    return await adminAPI.announcements.list(page, 50, {
      status: filters.status || undefined, search: searchQuery.value || undefined,
      sort_by: sortState.sort_by, sort_order: sortState.sort_order
    }, { signal })
  } catch (error: unknown) {
    if (!signal.aborted) appStore.showError(t('admin.announcements.failedToLoad'))
    throw error
  }
}

const loadAnnouncements = async () => {
  await continuousList.reset()
}




function handleSort(key: string, order: 'asc' | 'desc') {
  sortState.sort_by = key
  sortState.sort_order = order

  loadAnnouncements()
}

// ===== Create/Edit dialog =====
const showEditDialog = ref(false)
const saving = ref(false)
const editingAnnouncement = ref<Announcement | null>(null)

const isEditing = computed(() => !!editingAnnouncement.value)

function targetingDraft(source?: AnnouncementTargeting) {
  return { ...source, any_of: source?.any_of ?? [], include_subsites: source?.include_subsites ?? false }
}

const form = reactive({
  title: '',
  content: '',
  status: 'draft',
  notify_mode: 'silent',
  show_in_header: false,
  starts_at_str: '',
  ends_at_str: '',
  targeting: targetingDraft()
})

const subscriptionGroups = ref<AdminGroup[]>([])

async function loadSubscriptionGroups() {
  try {
    const all = await adminAPI.groups.getAll()
    subscriptionGroups.value = (all || []).filter((g) => g.subscription_type === 'subscription')
  } catch (error: any) {
    console.error('Error loading groups:', error)
    // not fatal
  }
}

function resetForm() {
  form.title = ''
  form.content = ''
  form.status = 'draft'
  form.notify_mode = 'silent'
  form.show_in_header = false
  form.starts_at_str = ''
  form.ends_at_str = ''
  form.targeting = targetingDraft()
}

function fillFormFromAnnouncement(a: Announcement) {
  form.title = a.title
  form.content = a.content
  form.status = a.status
  form.notify_mode = a.notify_mode || 'silent'
  form.show_in_header = a.show_in_header ?? false

  // Backend returns RFC3339 strings
  form.starts_at_str = a.starts_at ? formatDateTimeLocalInput(Math.floor(new Date(a.starts_at).getTime() / 1000)) : ''
  form.ends_at_str = a.ends_at ? formatDateTimeLocalInput(Math.floor(new Date(a.ends_at).getTime() / 1000)) : ''

  form.targeting = targetingDraft(a.targeting)
}

function openCreateDialog() {
  editingAnnouncement.value = null
  resetForm()
  showEditDialog.value = true
}

function openEditDialog(row: Announcement) {
  editingAnnouncement.value = row
  fillFormFromAnnouncement(row)
  showEditDialog.value = true
}

function closeEdit() {
  showEditDialog.value = false
  editingAnnouncement.value = null
}

function buildCreatePayload() {
  const startsAt = parseDateTimeLocalInput(form.starts_at_str)
  const endsAt = parseDateTimeLocalInput(form.ends_at_str)

  return {
    title: form.title,
    content: form.content,
    status: form.status as any,
    notify_mode: form.notify_mode as any,
    show_in_header: form.show_in_header,
    targeting: form.targeting,
    starts_at: startsAt ?? undefined,
    ends_at: endsAt ?? undefined
  }
}

function buildUpdatePayload(original: Announcement) {
  const payload: any = {}

  if (form.title !== original.title) payload.title = form.title
  if (form.content !== original.content) payload.content = form.content
  if (form.status !== original.status) payload.status = form.status
  if (form.notify_mode !== (original.notify_mode || 'silent')) payload.notify_mode = form.notify_mode
  if (form.show_in_header !== !!original.show_in_header) payload.show_in_header = form.show_in_header

  // starts_at / ends_at: distinguish unchanged vs clear(0) vs set
  const originalStarts = original.starts_at ? Math.floor(new Date(original.starts_at).getTime() / 1000) : null
  const originalEnds = original.ends_at ? Math.floor(new Date(original.ends_at).getTime() / 1000) : null

  const newStarts = parseDateTimeLocalInput(form.starts_at_str)
  const newEnds = parseDateTimeLocalInput(form.ends_at_str)

  if (form.starts_at_str !== formatDateTimeLocalInput(originalStarts)) {
    payload.starts_at = newStarts === null ? 0 : newStarts
  }
  if (form.ends_at_str !== formatDateTimeLocalInput(originalEnds)) {
    payload.ends_at = newEnds === null ? 0 : newEnds
  }

  // Legacy announcements omit the default site scope and empty conditions.
  if (JSON.stringify(form.targeting) !== JSON.stringify(targetingDraft(original.targeting))) {
    payload.targeting = form.targeting
  }

  return payload
}

const invalidRange = computed(() => {
  const start = parseDateTimeLocalInput(form.starts_at_str)
  const end = parseDateTimeLocalInput(form.ends_at_str)
  return (!!form.starts_at_str && start === null) || (!!form.ends_at_str && end === null) ||
    (start !== null && end !== null && end <= start)
})

async function handleSave() {
  if (saving.value || invalidRange.value) return
  // Frontend validation for targeting (to avoid ANNOUNCEMENT_INVALID_TARGET)
  const anyOf = form.targeting?.any_of ?? []
  if (anyOf.length > 50) {
    appStore.showError(t('admin.announcements.failedToCreate'))
    return
  }
  for (const g of anyOf) {
    const allOf = g?.all_of ?? []
    if (allOf.length > 50) {
      appStore.showError(t('admin.announcements.failedToCreate'))
      return
    }
  }
  if (hasEmptyUserCondition(form.targeting)) {
    appStore.showError(t('admin.announcements.form.selectUsersRequired'))
    return
  }

  saving.value = true
  try {
    const original = editingAnnouncement.value
    if (original) {
      await adminAPI.announcements.update(original.id, buildUpdatePayload(original))
    } else {
      await adminAPI.announcements.create(buildCreatePayload())
    }
    appStore.showSuccess(t('common.success'))
    closeEdit()
    void announcementStore.fetchAnnouncements(true)
    await loadAnnouncements()
  } catch (error: any) {
    console.error('Failed to save announcement:', error)
    appStore.showError(error.response?.data?.detail || (editingAnnouncement.value ? t('admin.announcements.failedToUpdate') : t('admin.announcements.failedToCreate')))
  } finally {
    saving.value = false
  }
}

// ===== Delete =====
const showDeleteDialog = ref(false)
const deletingAnnouncement = ref<Announcement | null>(null)

function handleDelete(row: Announcement) {
  deletingAnnouncement.value = row
  showDeleteDialog.value = true
}

function confirmDelete() {
  return confirmDeleteAction.run(async (isCurrent) => {
    const targetId = deletingAnnouncement.value?.id
    if (targetId == null) return

    if (!deletingAnnouncement.value) return

    try {
      await adminAPI.announcements.delete(targetId)
      if (!isCurrent()) return
      appStore.showSuccess(t('common.success'))
      showDeleteDialog.value = false
      deletingAnnouncement.value = null
      void announcementStore.fetchAnnouncements(true)
      await loadAnnouncements()
      if (!isCurrent()) return
    } catch (error: any) {
      if (!isCurrent()) return
      console.error('Failed to delete announcement:', error)
      appStore.showError(error.response?.data?.detail || t('admin.announcements.failedToDelete'))
    }
  })
}

// ===== Read status =====
const showReadStatusDialog = ref(false)
const readStatusAnnouncementId = ref<number | null>(null)
const previewAnnouncement = ref<Announcement | null>(null)

function openPreview(row: Announcement) {
  previewAnnouncement.value = row
}

function openReadStatus(row: Announcement) {
  readStatusAnnouncementId.value = row.id
  showReadStatusDialog.value = true
}

onMounted(async () => {
  await loadSubscriptionGroups()
  await loadAnnouncements()
})

// Direct confirmations share one execution and stale-context contract.
const confirmDeleteAction = useConfirmedAction(() => ({ active: showDeleteDialog.value, identity: deletingAnnouncement.value?.id }))
watch(() => ({ active: showDeleteDialog.value, identity: JSON.stringify(deletingAnnouncement.value?.id) }), (next, previous) => { if (previous.active && next.active && next.identity !== previous.identity) { showDeleteDialog.value = false } }, { flush: 'sync' })
</script>
