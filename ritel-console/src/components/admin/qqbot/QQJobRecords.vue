<template>
  <TablePageLayout>
    <template #filters>
      <FilterBar :active="activeFilters" :disabled="loading" @submit="search" @reset="reset">
        <select v-model="filters.kind" class="input" data-testid="qq-job-kind" :aria-label="t('qqbot.workspace.jobKind')" @change="search"><option value="">{{ t('qqbot.workspace.jobKind') }}</option><option v-for="kind in kinds" :key="kind" :value="kind">{{ kindLabel(kind) }}</option></select>
        <select v-model="filters.status" class="input" :aria-label="t('common.status')" @change="search"><option value="">{{ t('common.status') }}</option><option v-for="status in statuses" :key="status" :value="status">{{ statusLabel(status) }}</option></select>
        <template #more>
          <QQMemberPicker v-model="filters.member_id" compact :group-id="filters.group_id" :app-id="appId" :disabled="loading" @select="selectMember" />
          <label>{{ t('qqbot.group') }}<input v-model.trim="filters.group_id" class="input" maxlength="128" data-testid="qq-job-group" /></label>
          <label>{{ t('qqbot.siteQuery.kindFilter') }}<select v-model="filters.query_kind" class="input" data-testid="qq-job-query-kind"><option value="">{{ t('qqbot.workspace.all') }}</option><option v-for="kind in queryKinds" :key="kind" :value="kind">{{ t(`qqbot.siteQuery.kinds.${kind}`) }}</option></select></label>
          <label>{{ t('qqbot.siteQuery.statusFilter') }}<select v-model="filters.query_status" class="input" data-testid="qq-job-query-status"><option value="">{{ t('qqbot.workspace.all') }}</option><option v-for="status in queryStatuses" :key="status" :value="status">{{ t(`qqbot.siteQuery.statuses.${status}`) }}</option></select></label>
          <label>{{ t('qqbot.workspace.from') }}<input v-model="filters.from" class="input" type="datetime-local" /></label>
          <label>{{ t('qqbot.workspace.to') }}<input v-model="filters.to" class="input" type="datetime-local" /></label>
        </template>
      </FilterBar>
      <p v-if="error" role="alert" class="mt-3 text-[var(--ritel-danger)]">{{ error }}</p>
    </template>
    <template #table>
      <DataTable :columns="columns" :data="data.items" :loading="loading" row-key="id" column-order-key="admin-qq-jobs">
        <template #cell-kind="{ row: job }"><strong>{{ kindLabel(job.kind || 'event') }}</strong></template>
        <template #cell-status="{ row: job }">
          <StatusBadge :status="job.status" :tone="statusTone(job.status)" :label="statusLabel(job.status)" />
          <span v-if="job.error" class="cell-note text-[var(--ritel-danger)]" :title="job.error">{{ job.error }}</span>
        </template>
        <template #cell-tokens="{ row: job }">
          <span class="tabular-nums">{{ job.input_tokens }} / {{ job.output_tokens }}</span>
          <span v-if="job.chat_execution?.usage_complete === false" class="cell-note text-[var(--ritel-orange-deep)]" data-testid="qq-job-usage-incomplete">{{ t('qqbot.chatExecution.incompleteUsage') }}</span>
        </template>
        <template #cell-created_at="{ row: job }"><time class="whitespace-nowrap tabular-nums">{{ formatTimestamp(job.created_at) }}</time></template>
        <template #cell-decision="{ row: job }">
          <div class="space-y-1">
            <p v-if="job.trigger_reason || job.decision_reason">{{ job.trigger_reason }} → {{ job.decision_reason || statusLabel(job.status) }}</p>
            <p v-if="job.kind === 'spam_report'" class="text-ink-muted">{{ t('qqbot.workspace.reportReviewHelp') }}</p>
            <template v-if="job.image_decision?.tool">
              <p>{{ t('qqbot.workspace.imageDecision') }}: {{ job.image_decision.tool }} → {{ job.image_decision.review }} → {{ job.image_decision.execution }}</p>
              <p>{{ t('qqbot.workspace.imageReason') }}: {{ job.image_decision.reason }} · {{ job.image_decision.basis || 'none' }}</p>
              <p>{{ t('qqbot.workspace.imageMessageRef') }}: {{ job.image_decision.message_ref }}<span v-if="job.image_decision.plan_ref"> · {{ t('qqbot.workspace.imagePlanRef') }}: {{ job.image_decision.plan_ref }}</span></p>
            </template>
          </div>
        </template>
        <template #cell-site_query="{ row: job }">
          <div v-if="job.site_query?.kind" class="space-y-1" data-testid="qq-job-site-query">
            <p>{{ queryLabel('kinds', job.site_query.kind) }} · {{ queryLabel('statuses', job.site_query.status) }}</p>
            <p><span v-if="job.site_query.model">{{ job.site_query.model }} · </span>{{ t('qqbot.siteQuery.page', { page: job.site_query.page }) }} · {{ t('qqbot.siteQuery.duration', { ms: job.site_query.duration_ms }) }}</p>
            <p v-if="job.site_query.error_code">{{ t('qqbot.siteQuery.code') }}: {{ job.site_query.error_code }}</p>
            <p class="text-ink-muted">{{ t('qqbot.siteQuery.help') }}</p>
          </div>
          <span v-else>—</span>
        </template>
        <template #cell-chat_execution="{ row: job }">
          <div v-if="job.chat_execution?.attempts" data-testid="qq-job-chat-execution">
            <p>{{ t('qqbot.chatExecution.attempts', { attempts: job.chat_execution.attempts, retries: job.chat_execution.retries }) }}</p>
            <p v-if="job.chat_execution.last_error_code">{{ t('qqbot.chatExecution.lastError') }}: {{ job.chat_execution.last_error_code }}</p>
          </div>
          <span v-else>—</span>
        </template>
      </DataTable>
    </template>
    <template #pagination>
      <Pagination v-if="data.total" :page="data.page" :total="data.total" :page-size="data.page_size" :show-page-size-selector="false" @update:page="load" />
      <p class="mt-3 text-sm text-ink-muted">{{ t('qqbot.workspace.recordsHelp') }}</p>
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
import { qqbotAPI, type QQJobPage, type QQMemberOption, type QQSiteQueryKind } from '@/api/qqbot'
import QQMemberPicker from './QQMemberPicker.vue'
const props = defineProps<{ notifications?: boolean; appId?: string }>()
const { t, te } = useI18n()
const filters = reactive({ group_id: '', member_id: '', kind: props.notifications ? 'notifications' : '', status: '', query_kind: '', query_status: '', from: '', to: '' })
watch(() => filters.group_id, () => { filters.member_id = '' }, { flush: 'sync' })
function selectMember(member: QQMemberOption) { filters.group_id = member.group_id; filters.member_id = member.member_id }
let applied = { ...filters }
function search() { applied = { ...filters }; void load(1) }
function reset() {
  Object.assign(filters, { group_id: '', member_id: '', kind: props.notifications ? 'notifications' : '', status: '', query_kind: '', query_status: '', from: '', to: '' })
  search()
}
const activeFilters = computed(() => [filters.group_id || filters.member_id, filters.query_kind, filters.query_status, filters.from, filters.to].filter(Boolean).length)
const columns = computed(() => [
  { key: 'kind', label: t('qqbot.workspace.jobKind'), primary: true },
  { key: 'status', label: t('common.status'), primary: true, width: 200 },
  { key: 'tokens', label: t('qqbot.chatExecution.tokens'), primary: true },
  { key: 'created_at', label: t('qqbot.time'), primary: true, width: 176 },
  { key: 'decision', label: t('qqbot.chatExecution.decision'), primary: false },
  { key: 'site_query', label: t('qqbot.siteQuery.title'), primary: false },
  { key: 'chat_execution', label: t('qqbot.chatExecution.title'), primary: false },
  { key: 'group_id', label: t('qqbot.group'), primary: false },
  { key: 'member_id', label: t('qqbot.memberPicker.member'), primary: false },
  { key: 'id', label: 'ID', primary: false },
])
function statusTone(status: string): BadgeTone {
  if (status === 'completed') return 'success'
  if (['failed', 'delivery_failed'].includes(status)) return 'danger'
  return ['queued', 'running'].includes(status) ? 'info' : 'neutral'
}
const kinds = ['chat', 'image', 'ambient_chat', 'spam_report', 'notifications', 'price_notification', 'health_notification', 'ranking_notification', 'announcement']
function kindLabel(kind: string) { const key = `qqbot.workspace.jobKinds.${kind}`; return te(key) ? t(key) : kind }
function statusLabel(status: string) {
  const key = `qqbot.autonomous.reasons.${status}`
  return te(key) ? t(key) : status
}
const statuses = ['queued', 'running', 'completed', 'skipped', 'failed', 'delivery_failed', 'expired', 'interrupted', 'cancelled']
const queryKinds: QQSiteQueryKind[] = ['model_price', 'channel_status', 'activity_rules', 'account_balance', 'today_usage', 'lottery_chances']
const queryStatuses = ['succeeded', 'not_found', 'unavailable', 'failed']
function queryLabel(group: 'kinds' | 'statuses', value: string) { const key = `qqbot.siteQuery.${group}.${value}`; return te(key) ? t(key) : value }
const loading = ref(false), error = ref('')
const data = ref<QQJobPage>({ items: [], total: 0, page: 1, page_size: 20 })
let request = 0
async function load(page: number) {
 const seq = ++request
 error.value = ''
 if (props.appId === '') { loading.value = false; return }
 loading.value = true
 try {
  const result = await qqbotAPI.jobs({ ...applied, from: applied.from ? new Date(applied.from).toISOString() : '', to: applied.to ? new Date(applied.to).toISOString() : '', page, page_size: 20 })
  if (seq === request) data.value = result
 } catch (e) { if (seq === request) error.value = (e as Error).message } finally { if (seq === request) loading.value = false }
}
watch([() => props.appId, () => props.notifications], ([appId, notifications], [previousAppId]) => {
 if (appId !== previousAppId) {
  ++request
  Object.assign(filters, { group_id: '', member_id: '', status: '', query_kind: '', query_status: '', from: '', to: '' })
  data.value = { items: [], total: 0, page: 1, page_size: 20 }
 }
 filters.kind = notifications ? 'notifications' : ''
 search()
}, { immediate: true })
onBeforeUnmount(() => { ++request })
</script>
