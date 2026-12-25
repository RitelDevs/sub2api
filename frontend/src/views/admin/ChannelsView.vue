<template>
  <AppLayout>
    <template #actions>
      <PricingImportButton compact test-id="list-pricing-import" :label="t('admin.channels.pricingTransfer.import')" :disabled="busy" @pick="importDrafts" />
      <button type="button" data-testid="export-channel-selection" class="btn btn-secondary max-w-full whitespace-normal" :aria-label="exportLabel" :title="exportLabel" :disabled="busy || (!ids.length && !channels.length)" @click="exportPricing">
        <Icon name="download" size="md" />
        <span class="hidden sm:inline">{{ exportLabel }}</span>
      </button>
      <RefreshButton :spinning="loading" :disabled="loading" @click="reload" />
      <button type="button" class="btn btn-primary" data-testid="channel-create" @click="create">
        <Icon name="plus" size="md" />{{ t('admin.channels.createChannel') }}
      </button>
    </template>

    <TablePageLayout open class="channels">
      <template #filters>
        <div class="filter-controls">
          <label data-field-role="filter" class="block w-full min-w-0 sm:w-64">
            <span class="sr-only">{{ t('admin.channels.searchChannels') }}</span>
            <input v-model="search" type="search" class="input" :placeholder="t('admin.channels.searchChannels')" @keydown.enter="reload" />
          </label>
          <label data-field-role="filter" class="block min-w-0 sm:w-44">
            <span class="sr-only">{{ t('admin.channels.form.status') }}</span>
            <select v-model="status" class="input" :aria-label="t('admin.channels.form.status')">
              <option value="">{{ t('admin.channels.allStatus') }}</option>
              <option v-for="(label, value) in channelStatuses" :key="value" :value="value">{{ t(label) }}</option>
            </select>
          </label>
          <TableToolbarTarget />
          <TableToolbarTarget kind="actions" />
        </div>
      </template>
      <template #table>
        <div v-if="ids.length" data-testid="channel-bulk-actions" class="card card-tone-primary mb-4 flex flex-wrap items-center gap-2 p-4">
          <span class="mr-auto" role="status">{{ t('admin.channels.pricingTransfer.selectedCount', { count: ids.length }) }}</span>
          <button type="button" class="btn btn-ghost btn-sm min-h-11" @click="selectPage">{{ t('admin.channels.pricingTransfer.selectPage') }}</button>
          <button type="button" class="btn btn-ghost btn-sm min-h-11" @click="selected = []">{{ t('admin.channels.pricingTransfer.clearSelection') }}</button>
          <button type="button" class="btn btn-secondary btn-sm min-h-11" :disabled="busy" data-testid="bulk-edit-channel-pricing" @click="openBulk()">{{ t('admin.channels.pricingTransfer.bulkEdit') }}</button>
          <PricingImportButton test-id="selected-pricing-import" class="btn-sm" :label="t('admin.channels.pricingTransfer.importSelected')" :disabled="busy" @pick="openBulk" />
        </div>
        <DataTable
          v-model:selected-keys="selected" column-order-key="table-columns:channels:v1" selectable row-key="id"
          :columns="columns" :data="channels" :loading="loading" server-side-sort
          default-sort-key="created_at" default-sort-order="desc" @sort="sort"
        >
          <template #cell-name="{ value }"><strong class="whitespace-normal [overflow-wrap:anywhere]">{{ value }}</strong></template>
          <template #cell-description="{ value }"><span class="whitespace-normal text-ink-muted [overflow-wrap:anywhere]">{{ value || '–' }}</span></template>
          <template #cell-status="{ row }">
            <Toggle :aria-label="`${t('common.enabled')} · ${row.name}`" :model-value="row.status === 'active'" :disabled="changing.has(row.id)" @update:model-value="toggle(row)" />
          </template>
          <template #cell-group_count="{ row }">{{ row.group_ids?.length ?? 0 }} {{ t('admin.channels.groupsUnit') }}</template>
          <template #cell-pricing_count="{ row }">{{ row.model_pricing?.length ?? 0 }} {{ t('admin.channels.pricingUnit') }}</template>
          <template #cell-created_at="{ value }">{{ formatTimestamp(value) }}</template>
          <template #cell-actions="{ row }">
            <ChannelRowActions :name="row.name" :notice-user-id="auth.user?.id" :busy="busy" @action="rowActions[$event](row)" />
          </template>
          <template #empty>
            <EmptyState v-if="error" :title="t('admin.channels.loadError')" icon="exclamationCircle" />
            <EmptyState v-else-if="search || status" :title="t('common.noData')" />
            <EmptyState v-else :title="t('admin.channels.noChannelsYet')" :description="t('admin.channels.createFirstChannel')" :action-text="t('admin.channels.createChannel')" @action="create" />
          </template>
        </DataTable>
      </template>
      <template #pagination>
        <InfiniteListSentinel :loading="loading || loadingMore" :error="error" :has-more="hasMore" :progress="channels.length" @load-more="list.loadMore" @retry="list.retry" />
      </template>
    </TablePageLayout>

    <ChannelEditorDialog
      v-if="editor" :key="editor.key" :channel="editor.channel" :draft="editor.drafts[0]" :remaining="Math.max(0, editor.drafts.length - 1)"
      :visible-channels="channels" :submitting="saving" @close="editor = undefined" @submit="save"
    />
    <BulkEditChannelDialog v-if="bulk" :show="true" v-bind="bulk" :notice-user-id="auth.user?.id" @close="bulk = undefined" @updated="updated" />
    <ConfirmDialog
      v-if="deleting" :show="true" danger :busy="deletion.busy.value" :title="t('admin.channels.deleteChannel')"
      :message="t('admin.channels.deleteConfirm', { name: deleting.name })" :confirm-text="t('common.delete')"
      @confirm="confirmDelete" @cancel="deleting = undefined"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, onMounted, onScopeDispose, ref, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { Channel } from '@/api/admin/channels'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useConfirmedAction } from '@/composables/useConfirmation'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatTimestamp } from '@/utils/consoleDisplay'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import TableToolbarTarget from '@/components/common/TableToolbarTarget.vue'
import DataTable from '@/components/common/DataTable.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import BulkEditChannelDialog from '@/components/admin/channel/BulkEditChannelDialog.vue'
import ChannelEditorDialog from '@/features/admin-channels/ChannelEditorDialog.vue'
import ChannelRowActions from '@/features/admin-channels/ChannelRowActions.vue'
import PricingImportButton from '@/features/admin-channels/PricingImportButton.vue'
import { channelStatuses, type channelRequest } from '@/features/admin-channels/channelForm'
import { bulkEditTargets, readPricingFile, usePricingFiles, type BulkEdit } from '@/features/admin-channels/pricingFiles'
import { useChannelList } from '@/features/admin-channels/useChannelList'
import { parsePricingImport, type PricingBundle } from './channelPricingBundle'

const { t } = useI18n()
const route = useRoute()
const auth = useAuthStore()
const app = useAppStore()
const files = usePricingFiles()
const { list, search, status, selected, ids, changing, reload, sort, selectPage, updated, toggle } = useChannelList()
const { items: channels, loading, loadingMore, error, hasMore } = list
const exportLabel = computed(() => t(ids.value.length ? 'admin.channels.pricingTransfer.exportSelected' : 'admin.channels.pricingTransfer.exportPage'))
const columns = computed(() => [
  { key: 'name', label: t('admin.channels.columns.name'), sortable: true },
  { key: 'status', label: t('admin.channels.columns.status'), sortable: true },
  { key: 'group_count', label: t('admin.channels.columns.groups') },
  { key: 'pricing_count', label: t('admin.channels.columns.pricing') },
  { key: 'description', label: t('admin.channels.columns.description'), primary: false },
  { key: 'created_at', label: t('admin.channels.columns.createdAt'), sortable: true, primary: false },
  { key: 'actions', label: t('admin.channels.columns.actions'), width: 256 },
])

const editor = shallowRef<{ key: number; channel?: Channel; drafts: PricingBundle[] }>()
const bulk = shallowRef<BulkEdit>()
const deleting = shallowRef<Channel>()
const deletion = useConfirmedAction(() => ({ active: !!deleting.value, identity: deleting.value?.id }))
const saving = ref(false)
const busy = ref(false)
let revision = 0
onScopeDispose(() => { revision++ })

function openEditor(channel?: Channel, drafts: PricingBundle[] = []) {
  editor.value = { key: ++revision, channel: channel && { ...channel }, drafts }
  saving.value = false
}
function create() { openEditor() }
const rowActions = {
  edit: openEditor,
  copy(row: Channel) {
    try { openEditor(undefined, [files.copy(row)]) }
    catch (error) { files.report(error) }
  },
  export: files.exportRow,
  delete(row: Channel) {
    if (deleting.value) return
    revision++
    deleting.value = row
  },
}

async function save(request: ReturnType<typeof channelRequest>) {
  const current = editor.value
  if (!current || saving.value) return
  saving.value = true
  const { channel, key, drafts } = current
  try {
    if (channel) await adminAPI.channels.update(channel.id, request)
    else await adminAPI.channels.create(request)
    if (key !== revision) return
    app.showSuccess(t(channel ? 'admin.channels.updateSuccess' : 'admin.channels.createSuccess'))
    if (drafts.length > 1) openEditor(undefined, drafts.slice(1))
    else editor.value = undefined
    void reload()
  } catch (error) {
    if (key === revision) app.showError(extractApiErrorMessage(error, t(channel ? 'admin.channels.updateError' : 'admin.channels.createError')))
  } finally {
    if (key === revision) saving.value = false
  }
}

function confirmDelete() {
  return deletion.run(async isCurrent => {
    const target = deleting.value
    if (!target) return
    try {
      await adminAPI.channels.remove(target.id)
      if (!isCurrent()) return
      app.showSuccess(t('admin.channels.deleteSuccess'))
      deleting.value = undefined
      updated([target.id])
    } catch (error) {
      if (isCurrent()) app.showError(extractApiErrorMessage(error, t('admin.channels.deleteError')))
    }
  })
}

async function fetchSelected(selectedIds: number[]) {
  const rows: Channel[] = []
  for (let i = 0; i < selectedIds.length; i += 5) {
    rows.push(...await Promise.all(selectedIds.slice(i, i + 5).map(id => adminAPI.channels.getById(id))))
  }
  return rows
}

// File reads and detail lookups must not replace a newer editor or deep link.
async function transfer(action: (current: () => boolean) => Promise<void>) {
  if (busy.value) return
  const key = ++revision
  const current = () => key === revision
  busy.value = true
  try { await action(current) }
  catch (error) { if (current()) files.report(error) }
  finally { busy.value = false }
}
function exportPricing() {
  return transfer(async current => {
    const rows = ids.value.length ? await fetchSelected(ids.value) : channels.value
    if (current() && rows.length) files.exportCollection(rows)
  })
}
function openBulk(file?: File) {
  const targets = ids.value
  if (!targets.length) return
  return transfer(async current => {
    const pricing = file ? parsePricingImport(await readPricingFile(file), t) : undefined
    if (!current()) return
    const rows = await fetchSelected(targets)
    if (current()) bulk.value = bulkEditTargets(rows, pricing)
  })
}
function importDrafts(file: File) {
  return transfer(async current => {
    const { bundles } = parsePricingImport(await readPricingFile(file), t)
    if (current()) openEditor(undefined, bundles)
  })
}

onMounted(async () => {
  void reload()
  const editId = Number(route?.query.edit_channel)
  if (!Number.isSafeInteger(editId) || editId <= 0) return
  const key = revision
  try {
    const channel = await adminAPI.channels.getById(editId)
    if (key === revision) openEditor(channel)
  } catch {
    if (key === revision) app.showError(t('channelOps.failed'))
  }
})
</script>

<style scoped>
.channels :deep(.table-record [data-field='actions']) { flex-wrap: wrap; align-items: center; gap: 4px; }
.channels :deep(.table-record [data-field='actions'] > div) { margin-inline-start: auto; }
</style>
