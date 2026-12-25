<template>
  <AppLayout :title="t('qqbot.workspace.records')">
    <template #actions>
      <RefreshButton v-if="recordMode !== 'activities' && recordMode !== 'diagnostics'" :spinning="appLoading" :disabled="appLoading" data-testid="qq-records-refresh-app" @click="loadApp" />
      <RouterLink v-else-if="recordMode === 'activities'" class="btn btn-secondary" :to="{ path: '/admin/qqbot/activities', query: { tab: activeTab } }">{{ t('qqbot.activitiesTitle') }}</RouterLink>
    </template>
    <QQCommunityNav />
    <div class="open-page">
      <nav class="button-group is-scrollable" :aria-label="t('qqbot.workspace.records')">
        <RouterLink v-for="mode in recordModes" :key="mode" :to="{ query: { tab: mode } }" custom v-slot="{ href, navigate }">
          <a :href="href" :aria-current="recordMode === mode ? 'page' : undefined" @click="navigate">{{ t(`qqbot.workspace.${mode}`) }}</a>
        </RouterLink>
      </nav>
      <p v-if="appError && recordMode !== 'activities'" role="alert" class="text-[var(--ritel-danger)]">{{ appError }}</p>
      <QQBotDiagnostics :key="revision" v-if="recordMode === 'diagnostics'" />
      <QQBotConfigHistory :key="revision" v-else-if="recordMode === 'history'" />
      <QQJobRecords v-else-if="recordMode === 'tasks' || recordMode === 'notifications'" :notifications="recordMode === 'notifications'" :app-id="appId" />
      <QQModerationRecords v-else-if="recordMode === 'moderation'" :app-id="appId" />
      <template v-else>
      <div role="tablist" :aria-label="t('qqbot.recordsTitle')" class="flex flex-wrap gap-2">
        <button v-for="tab in tabs" :id="`records-tab-${tab.key}`" :key="tab.key" type="button" role="tab" class="chip"
          :data-on="activeTab === tab.key" :aria-selected="activeTab === tab.key" aria-controls="records-panel" :tabindex="activeTab === tab.key ? 0 : -1"
          @click="selectTab(tab.key)" @keydown="handleKeydown($event, tab.key)">{{ t(tab.label) }}</button>
      </div>
      <TablePageLayout id="records-panel" role="tabpanel" :aria-labelledby="`records-tab-${activeTab}`" :aria-busy="state.loading">
        <template #filters>
          <FilterBar @submit="searchRecords">
            <SearchInput v-model="state.search" class="filter-bar-search" :label="t('qqbot.recordSearch')" :placeholder="t('qqbot.recordSearch')" maxlength="254" />
            <button type="submit" class="btn btn-secondary" :disabled="state.loading">{{ t('common.search') }}</button>
            <template #tools><RefreshButton :spinning="state.loading" :disabled="state.loading" @click="load(activeTab, state.data.page)" /></template>
          </FilterBar>
          <p v-if="state.error" role="alert" class="mt-3 text-[var(--ritel-danger)]">{{ state.error }}</p>
        </template>
        <template #table>
          <DataTable :key="activeTab" :columns="recordColumns" :data="state.error ? [] : state.data.items" :loading="state.loading" row-key="id" :column-order-key="`admin-qq-${activeTab}`">
            <template #cell-inviter="{ row }"><QQBotRecordParticipant v-if="row.inviter" :person="row.inviter" /></template>
            <template #cell-participant="{ row }"><QQBotRecordParticipant :person="row.participant" /></template>
            <template #cell-status="{ row }">
              <StatusBadge :status="row.status" :tone="['credited', 'rewarded'].includes(row.status) ? 'success' : 'neutral'" :label="t(`qqbot.recordStatus.${row.status}`)" />
              <span v-if="activeTab === 'invite'" class="cell-note">{{ membership(row) }}</span>
            </template>
            <template #cell-prize="{ row }">
              <span>{{ row.prize_name || '—' }}</span>
              <span v-if="row.is_guaranteed" class="cell-note">{{ t('qqbot.guaranteedDraw') }}</span>
              <span v-else-if="row.chances" class="cell-note">{{ t('qqbot.chanceReward', { count: row.chances }) }}</span>
            </template>
            <template #cell-remaining="{ row }">{{ row.remaining }}</template>
            <template #cell-amount="{ row }">
              <strong class="tabular-nums">{{ activeTab === 'invite' && !row.rewarded_at ? '—' : `$${row.amount.toFixed(2)}` }}</strong>
              <span v-if="row.coupon_quantity" class="cell-note">{{ t('coupon.awardedQuantity', { count: row.coupon_quantity }) }}</span>
            </template>
            <template #cell-created_at="{ row }"><time class="whitespace-nowrap tabular-nums">{{ formatDate(activeTab === 'invite' ? row.invited_at : row.created_at) }}</time></template>
            <template #cell-joined_at="{ row }">{{ formatDate(row.joined_at) }}</template>
            <template #cell-left_at="{ row }">{{ formatDate(row.left_at) }}</template>
            <template #cell-rewarded_at="{ row }">{{ formatDate(row.rewarded_at) }}<span v-if="row.rewarded_at" class="cell-note">{{ row.reward_email || row.reward_user_id }} · ID: {{ row.reward_user_id }}</span></template>
          </DataTable>
        </template>
        <template #pagination>
          <Pagination v-if="state.data.total" :page="state.data.page" :total="state.data.total" :page-size="state.data.page_size" :show-page-size-selector="false" @update:page="page => load(activeTab, page)" />
          <p v-if="activeTab === 'invite'" class="mt-3 text-sm text-ink-muted">{{ t('qqbot.inviteRecordsHelp') }}</p>
        </template>
      </TablePageLayout>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { formatTimestamp } from '@/utils/consoleDisplay'
import DataTable from '@/components/common/DataTable.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import Pagination from '@/components/common/Pagination.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import QQCommunityNav from '@/components/admin/qqbot/QQCommunityNav.vue'
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import QQBotDiagnostics from '@/components/admin/qqbot/QQBotDiagnostics.vue'
import QQBotConfigHistory from '@/components/admin/qqbot/QQBotConfigHistory.vue'
import QQJobRecords from '@/components/admin/qqbot/QQJobRecords.vue'
import QQModerationRecords from '@/components/admin/qqbot/QQModerationRecords.vue'
import QQBotRecordParticipant from '@/components/admin/qqbot/QQBotRecordParticipant.vue'
import { qqbotAPI, type QQActivityKind, type QQActivityRecord, type QQActivityRecordsPage } from '@/api/qqbot'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const recordModes = ['diagnostics', 'history', 'tasks', 'notifications', 'moderation', 'activities'] as const
const recordMode = computed(() => ['diagnostics', 'history', 'tasks', 'notifications', 'moderation'].includes(String(route.query.tab || 'tasks')) ? String(route.query.tab || 'tasks') : 'activities')
const appId = ref(''), appLoading = ref(false), appError = ref('')
const revision = ref(0)
let appRequest = 0
async function loadApp() {
  const seq = ++appRequest
  if (recordMode.value === 'diagnostics' || recordMode.value === 'history') {
    revision.value++
    appError.value = ''
    appLoading.value = false
    return
  }
  // Reload both the identity scope and its records, even when AppID is unchanged.
  appId.value = ''
  appLoading.value = true; appError.value = ''
  try { const config = await qqbotAPI.config(); if (seq === appRequest) appId.value = config.app_id }
  catch (e) { if (seq === appRequest) { appId.value = ''; appError.value = (e as Error).message } }
  finally { if (seq === appRequest) appLoading.value = false }
}
watch(recordMode, mode => { if (mode !== 'activities') void loadApp() }, { immediate: true })
onBeforeUnmount(() => { ++appRequest })
const tabs = [
  { key: 'checkin', label: 'qqbot.checkinRecords' },
  { key: 'lottery', label: 'qqbot.drawRecords' },
  { key: 'invite', label: 'qqbot.inviteRecords' }
] as const
const activeTab = computed<QQActivityKind>(() => tabs.find(tab => tab.key === route.query.tab)?.key ?? 'checkin')
function emptyState() { return { search: '', appliedSearch: '', loading: false, loaded: false, error: '', data: { items: [], total: 0, page: 1, page_size: 20 } as QQActivityRecordsPage } }
const states = reactive({ checkin: emptyState(), lottery: emptyState(), invite: emptyState() })
const state = computed(() => states[activeTab.value])
const recordColumns = computed(() => {
  const invite = activeTab.value === 'invite', lottery = activeTab.value === 'lottery'
  return [
    ...(invite ? [{ key: 'inviter', label: t('qqbot.recordInviter'), primary: true, weight: 1.5 }] : []),
    { key: 'participant', label: t(invite ? 'qqbot.recordInvitee' : 'qqbot.recordParticipant'), primary: true, weight: 1.5 },
    { key: 'status', label: t('common.status'), primary: true, width: 160 },
    ...(lottery ? [{ key: 'prize', label: t('qqbot.prizeName'), primary: true }] : []),
    { key: 'amount', label: t('qqbot.recordAmount'), primary: true },
    { key: 'created_at', label: t(invite ? 'qqbot.recordInvitedAt' : 'qqbot.time'), primary: true, width: 176 },
    ...(lottery ? [{ key: 'remaining', label: t('qqbot.remainingAtDraw'), primary: false }] : []),
    ...(invite ? [{ key: 'joined_at', label: t('qqbot.recordJoinedAt'), primary: false }, { key: 'left_at', label: t('qqbot.recordLeftAt'), primary: false }, { key: 'rewarded_at', label: t('qqbot.recordRewardedAt'), primary: false }] : []),
    { key: 'group_id', label: t('qqbot.group'), primary: false },
  ]
})
function formatDate(value?: string) { return value ? formatTimestamp(value) : '—' }
function membership(record: QQActivityRecord) { return t(`qqbot.recordStatus.${record.left_at ? 'left_group' : record.joined_at ? 'joined' : 'pending_join'}`) }
async function load(kind: QQActivityKind, page: number) {
  const target = states[kind]
  if (target.loading) return
  target.loading = true; target.error = ''
  try {
    let data = await qqbotAPI.activityRecords(kind, target.appliedSearch, page)
    const last = Math.max(1, Math.ceil(data.total / data.page_size))
    if (page > last) data = await qqbotAPI.activityRecords(kind, target.appliedSearch, last)
    target.data = data; target.loaded = true
  } catch (e) { target.error = (e as Error).message || t('common.error') }
  finally { target.loading = false }
}
function searchRecords() {
  if (state.value.loading) return
  state.value.appliedSearch = state.value.search.trim()
  void load(activeTab.value, 1)
}
async function selectTab(tab: QQActivityKind) { if (activeTab.value !== tab) await router.push({ query: { ...route.query, tab } }) }
async function handleKeydown(event: KeyboardEvent, tab: QQActivityKind) {
  const index = tabs.findIndex(item => item.key === tab)
  let next: number
  switch (event.key) {
    case 'ArrowRight': next = (index + 1) % tabs.length; break
    case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break
    case 'Home': next = 0; break
    case 'End': next = tabs.length - 1; break
    default: return
  }
  event.preventDefault()
  const target = tabs[next]!
  await selectTab(target.key)
  await nextTick()
  document.getElementById(`records-tab-${target.key}`)?.focus()
}
watch([activeTab, recordMode], ([tab, mode]) => { if (mode === 'activities' && !states[tab].loaded) void load(tab, 1) }, { immediate: true })
</script>
