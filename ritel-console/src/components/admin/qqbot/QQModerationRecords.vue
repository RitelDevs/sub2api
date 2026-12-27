<template>
  <TablePageLayout>
    <template #filters>
      <FilterBar :active="activeFilters" :disabled="loading" @submit="search" @reset="reset">
        <select v-model="filters.status" class="input" :aria-label="t('common.status')" @change="search"><option value="">{{ t('common.status') }}</option><option v-for="status in statuses" :key="status" :value="status">{{ label('statuses', status) }}</option></select>
        <template #more>
          <QQMemberPicker v-model="filters.member_id" compact :group-id="filters.group_id" :app-id="appId" :disabled="loading" @select="selectMember" />
          <label>{{ t('qqbot.group') }}<input v-model.trim="filters.group_id" class="input" maxlength="128" data-testid="qq-moderation-group" /></label>
          <label>{{ t('qqbot.workspace.from') }}<input v-model="filters.from" class="input" type="datetime-local" /></label>
          <label>{{ t('qqbot.workspace.to') }}<input v-model="filters.to" class="input" type="datetime-local" /></label>
        </template>
      </FilterBar>
      <p v-if="error" role="alert" class="mt-3 text-[var(--ritel-danger)]">{{ error }}</p>
    </template>
    <template #table>
      <DataTable :columns="columns" :data="data.items" :loading="loading" row-key="id" column-order-key="admin-qq-moderation">
        <template #cell-reason="{ row: item }"><strong>{{ label('reasons', item.reason) }}</strong></template>
        <template #cell-mute="{ row: item }">
          <StatusBadge :status="item.mute_status" :tone="statusTone(item.mute_status)" :label="t('qqbot.moderation.muteResult', { minutes: item.mute_seconds / 60, status: label('statuses', item.mute_status) })" />
          <span v-if="item.error" class="cell-note text-[var(--ritel-danger)]" :title="item.error">{{ item.error }}</span>
        </template>
        <template #cell-recall="{ row: item }">{{ t('qqbot.moderation.recallResult', { succeeded: item.recall_succeeded, total: item.recall_total, pending: item.pending }) }}</template>
        <template #cell-created_at="{ row: item }"><time class="whitespace-nowrap tabular-nums">{{ formatTimestamp(item.created_at) }}</time></template>
      </DataTable>
    </template>
    <template #pagination>
      <Pagination v-if="data.total" :page="data.page" :total="data.total" :page-size="data.page_size" :show-page-size-selector="false" @update:page="load" />
    </template>
  </TablePageLayout>
</template>
<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import DataTable from '@/components/common/DataTable.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import Pagination from '@/components/common/Pagination.vue'
import StatusBadge, { type BadgeTone } from '@/components/common/StatusBadge.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { qqbotAPI, type QQModerationRecord, type QQMemberOption } from '@/api/qqbot'
import QQMemberPicker from './QQMemberPicker.vue'
const props = defineProps<{ appId?: string }>()
const { t, te } = useI18n()
const filters = reactive({ group_id: '', member_id: '', status: '', from: '', to: '' })
watch(() => filters.group_id, () => { filters.member_id = '' }, { flush: 'sync' })
function selectMember(member: QQMemberOption) { filters.group_id = member.group_id; filters.member_id = member.member_id }
let applied = { ...filters }
const statuses = ['queued', 'started', 'succeeded', 'failed', 'unknown', 'skipped']
const data = ref({ items: [] as QQModerationRecord[], total: 0, page: 1, page_size: 20 })
const error = ref(''), loading = ref(false)
function label(kind: string, code: string) { const key = `qqbot.moderation.${kind}.${code}`; return te(key) ? t(key) : code }
function search() { applied = { ...filters }; void load(1) }
function reset() { Object.assign(filters, { group_id: '', member_id: '', status: '', from: '', to: '' }); search() }
const activeFilters = computed(() => [filters.group_id || filters.member_id, filters.from, filters.to].filter(Boolean).length)
const columns = computed(() => [
  { key: 'reason', label: t('qqbot.moderation.title'), primary: true },
  { key: 'mute', label: t('qqbot.moderation.mute'), primary: true, weight: 1.6 },
  { key: 'recall', label: t('qqbot.moderation.recall'), primary: true, weight: 1.6 },
  { key: 'created_at', label: t('qqbot.time'), primary: true, width: 176 },
  { key: 'group_id', label: t('qqbot.group'), primary: false },
  { key: 'member_id', label: t('qqbot.memberPicker.member'), primary: false },
])
function statusTone(status: string): BadgeTone { return status === 'succeeded' ? 'success' : status === 'failed' ? 'danger' : ['queued', 'started'].includes(status) ? 'info' : 'neutral' }
let request = 0
async function load(page: number) {
  const seq = ++request
  error.value = ''
  if (props.appId === '') { loading.value = false; return }
  loading.value = true
  try {
    const result = await qqbotAPI.moderationRecords({ ...applied, from: applied.from ? new Date(applied.from).toISOString() : '', to: applied.to ? new Date(applied.to).toISOString() : '', page, page_size: 20 })
    if (seq === request) data.value = result
  } catch (e) { if (seq === request) error.value = (e as Error).message }
  finally { if (seq === request) loading.value = false }
}
watch(() => props.appId, () => {
  ++request
  Object.assign(filters, { group_id: '', member_id: '', status: '', from: '', to: '' })
  data.value = { items: [], total: 0, page: 1, page_size: 20 }
  search()
}, { immediate: true })
onBeforeUnmount(() => { ++request })
</script>
