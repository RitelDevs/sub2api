<template>
  <AppLayout :title="t('nav.supportTickets')">
    <template #actions>
      <button type="button" class="btn btn-primary" data-testid="ticket-new" :disabled="!canCreate" @click="createOpen = true">
        <Icon name="plus" size="md" aria-hidden="true" />{{ t('supportTickets.newTicket') }}
      </button>
      <span v-if="summary" class="px-1 text-sm tabular-nums text-ink-muted" data-testid="ticket-open-count">
        {{ t('supportTickets.form.openCount', { count: summary.open_count, max: summary.max_open }) }}
      </span>
    </template>

    <TablePageLayout class="ticket-inbox">
      <template #filters>
        <FilterBar>
          <select v-if="compact" v-model="status" class="input" :aria-label="t('supportTickets.columns.status')" data-testid="ticket-status-filter">
            <option v-for="option in statusOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
          <SegmentedControl v-else v-model="status" :options="statusOptions" :label="t('supportTickets.columns.status')" test-id-prefix="ticket-filter" />
          <template #tools>
            <RefreshButton :label="t('supportTickets.refresh')" :spinning="refreshing" :disabled="refreshing" @click="refresh" />
          </template>
        </FilterBar>
      </template>

      <template #table>
        <div class="open-page">
          <div v-if="summaryError" class="card-tone-orange flex flex-wrap items-center justify-between gap-2 rounded-[22px] px-5 py-2" role="alert">
            {{ t('supportTickets.summaryFailed') }}
            <button type="button" class="btn btn-ghost btn-sm" data-testid="ticket-summary-retry" @click="loadSummary()">{{ t('common.retry') }}</button>
          </div>
          <TicketRestrictionNotice :banned="summary?.banned" :until="tempBanUntil" />
          <p v-if="limitReached && !blocked" class="card-tone-orange rounded-[22px] px-5 py-3" role="status" data-testid="ticket-limit">
            {{ t('supportTickets.form.openLimitReached', { max: summary?.max_open }) }}
          </p>
          <div v-if="list.error.value && !tickets.length" class="card card-body flex flex-wrap items-center justify-between gap-3" role="alert">
            {{ supportTicketErrorMessage(list.error.value, t, 'supportTickets.loadFailed') }}
            <button type="button" class="btn btn-secondary btn-sm" data-testid="ticket-list-retry" @click="list.retry">{{ t('common.retry') }}</button>
          </div>
          <div v-else-if="!list.loading.value && !tickets.length" class="card" data-testid="ticket-empty">
            <EmptyState icon="chat" shape="clover" tone="blue" :title="emptyTitle">
              <template v-if="status" #action>
                <button type="button" class="btn btn-secondary" @click="status = ''">{{ t('supportTickets.inbox.showAll') }}</button>
              </template>
            </EmptyState>
          </div>
          <DataTable
            v-else :columns="columns" :data="tickets" :loading="list.loading.value"
            column-order-key="table-columns:my-tickets:v1" row-key="id" :row-attrs="rowAttrs"
            clickable-rows @row-click="openTicket"
          >
            <template #cell-title="{ row }">
              <router-link :to="`/support-tickets/${row.id}`" class="ticket-subject" data-testid="ticket-row" @click.stop>
                <BrandShape v-if="!compact && row.status === 'replied'" shape="clover" tone="blue" :size="48" aria-hidden="true"><Icon name="chat" /></BrandShape>
                <span class="min-w-0">
                  <span class="flex items-center gap-2">
                    <span v-if="row.user_unread" class="ticket-unread" role="img" :aria-label="t('supportTickets.unread')" :title="t('supportTickets.unread')" data-testid="ticket-unread" />
                    <span class="line-clamp-1 text-base font-semibold hover:underline max-md:line-clamp-2" :title="row.title">{{ row.title }}</span>
                  </span>
                  <span class="cell-note font-normal tabular-nums">#{{ row.id }}<template v-if="row.category"> · {{ row.category }}</template></span>
                </span>
                <TicketStatusBadge v-if="compact" user :blocked="blocked" :status="row.status" class="ml-auto" />
              </router-link>
            </template>
            <template #cell-last_message_at="{ row }">
              <span class="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums text-ink-muted">
                <time :datetime="row.last_message_at">{{ formatTimestamp(row.last_message_at) }}</time>
                <span class="inline-flex items-center gap-1.5" role="img" :aria-label="t('supportTickets.messageCount', { count: row.message_count })">
                  <Icon name="chat" size="sm" aria-hidden="true" />{{ row.message_count }}
                </span>
              </span>
            </template>
            <template #cell-status="{ row }"><TicketStatusBadge user :blocked="blocked" :status="row.status" /></template>
          </DataTable>
        </div>
      </template>
      <template #pagination>
        <InfiniteListSentinel
          v-if="tickets.length" :loading="list.loadingMore.value || list.refreshing.value"
          :error="list.error.value" :has-more="list.hasMore.value" :progress="tickets.length"
          @load-more="list.loadMore" @retry="list.retry"
        />
      </template>
    </TablePageLayout>

    <DialogLoadError v-if="createOpen && retryDialog" @retry="retryDialog" @close="createOpen = false" />
    <CreateTicketDialog v-if="createOpen" :key="draft?.body" :show="createOpen" :summary="summary" :initial-draft="draft" @close="closeDraft" @created="onCreated" />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useWindowSize } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import DialogLoadError from '@/components/common/DialogLoadError.vue'
import { useTaskDialogs } from '@/composables/useTaskDialogs'
import type { Column } from '@/components/common/types'
import type { SupportTicket, SupportTicketDetail } from '@/api/supportTickets'
import TicketRestrictionNotice from '@/features/support-tickets/TicketRestrictionNotice.vue'
import TicketStatusBadge from '@/features/support-tickets/TicketStatusBadge.vue'
import { supportTicketErrorMessage } from '@/features/support-tickets/supportTickets'
import { supportTicketDraft } from '@/features/support-tickets/ticketDraft'
import { useMyTickets, type MyTicketFilter } from '@/features/support-tickets/useMyTickets'
import { formatTimestamp } from '@/utils/consoleDisplay'

const { t } = useI18n()
const router = useRouter()
const route = useRoute()
const {
  list, status, tickets, refreshing, refresh, owner,
  summary, summaryError, loadSummary, blocked, tempBanUntil, limitReached, canCreate,
} = useMyTickets()
const { width } = useWindowSize()
const compact = computed(() => width.value < 768)
const columns = computed<Column[]>(() => [
  { key: 'title', label: t('supportTickets.columns.ticket'), weight: 2 },
  { key: 'last_message_at', label: t('supportTickets.columns.updated'), width: 264 },
  ...(compact.value ? [] : [{ key: 'status', label: t('supportTickets.columns.status'), width: 164, class: 'text-right' }]),
])
const statusOptions = computed<Array<{ value: MyTicketFilter; label: string }>>(() => [
  { value: '', label: t('supportTickets.filters.all') },
  { value: 'replied', label: t(blocked.value ? 'supportTickets.status.replied' : 'supportTickets.inbox.yourTurn') },
  { value: 'open', label: t('supportTickets.filters.open') },
  { value: 'closed', label: t('supportTickets.status.closed') },
])
const emptyTitle = computed(() => status.value === 'replied' ? t('supportTickets.inbox.noReplies')
  : status.value ? t('supportTickets.inbox.noMatches') : t('supportTickets.empty'))
const rowAttrs = (row: SupportTicket) => ({ 'data-awaiting': (row.status === 'replied' && !blocked.value) || undefined })
const openTicket = (ticket: SupportTicket) => router.push(`/support-tickets/${ticket.id}`)

const draftOwner = ref(owner.value)
watch(() => route.query, () => { draftOwner.value = owner.value })
const draft = computed(() => draftOwner.value === owner.value ? supportTicketDraft(route.query || {}) : null)
const createOpen = ref(false)
watch(owner, () => { createOpen.value = false }, { flush: 'sync' })
const { lazy, retry: retryDialog } = useTaskDialogs()
const CreateTicketDialog = lazy(() => import('@/features/support-tickets/CreateTicketDialog.vue'))
watch([draft, () => !!summary.value], () => {
  createOpen.value = !!draft.value && canCreate.value
}, { immediate: true })
function closeDraft(reason?: 'uncertain') {
  createOpen.value = false
  // A lost receipt can leave a new ticket outside the cached list.
  if (reason === 'uncertain') refresh()
  else void loadSummary()
}
function onCreated(detail: SupportTicketDetail) {
  createOpen.value = false
  void openTicket(detail.ticket)
}
</script>

<style scoped>
.ticket-subject { display: flex; min-height: 44px; align-items: center; gap: 14px; text-align: left; overflow-wrap: anywhere; }
.ticket-unread { flex: none; width: 10px; height: 10px; border-radius: 50%; background: var(--ritel-dot); }
.ticket-inbox :deep(.table-row[data-awaiting]) { --table-row-background: var(--ritel-blue-container); }
.ticket-inbox :deep(.table-record[data-awaiting]) { background: var(--ritel-blue-container); }
@media (max-width: 767px) {
  .ticket-subject { gap: 8px; }
  .ticket-inbox :deep(.table-record-field[data-field='last_message_at']) { grid-template-columns: minmax(0, 1fr); margin-top: 4px; }
  .ticket-inbox :deep(.table-record-field[data-field='last_message_at'] .table-record-label) { display: none; }
  .ticket-inbox :deep(.table-record-field[data-field='last_message_at'] .table-record-value > span) { justify-content: space-between; font-size: .875rem; }
}
</style>
