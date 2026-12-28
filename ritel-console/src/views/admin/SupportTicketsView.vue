<template>
  <DefineNext>
    <router-link v-if="next && !error" class="btn btn-tonal btn-md whitespace-normal [overflow-wrap:anywhere]" :to="path(next)" data-testid="ticket-next">
      <Icon name="chat" size="sm" aria-hidden="true" />{{ t(next.status === 'pending' ? 'supportTickets.desk.next' : 'supportTickets.desk.resume', { id: next.id }) }}
    </router-link>
  </DefineNext>
  <AppLayout>
    <template v-if="!mobile" #actions><NextTicket /></template>
    <TablePageLayout open class="desk">
      <template #filters>
        <div ref="filters" class="grid min-w-0 grid-cols-1 gap-3">
          <SegmentedControl v-if="!mobile" v-model="status" :options="views" :label="t('common.status')" test-id-prefix="ticket-view" class="w-fit" />
          <FilterBar :active="Number(!!category) + Number(!!sort)" :submittable="false" :resettable="false" @submit="submit">
            <input v-model="search" type="search" class="input filter-bar-search" autocomplete="off" data-desk-search
              :placeholder="t('supportTickets.desk.search')" :aria-label="t('supportTickets.desk.search')" data-testid="ticket-keyword" @input="onInput" />
            <select v-if="mobile" v-model="status" class="input" :aria-label="t('common.status')" data-testid="ticket-status-filter">
              <option v-for="view in views" :key="view.value" :value="view.value">{{ view.label }}</option>
            </select>
            <DefineFilters>
              <select v-model="category" class="input" :aria-label="t('supportTickets.form.category')" data-testid="ticket-category-filter">
                <option value="">{{ t('supportTickets.filters.allCategories') }}</option>
                <option v-if="category && !categories.includes(category)" :value="category">{{ category }}</option>
                <option v-for="name in categories" :key="name" :value="name">{{ name }}</option>
              </select>
              <select v-model="sort" class="input" :aria-label="t('common.sort')" data-testid="ticket-sort">
                <option value="">{{ t(status === 'open' || !status ? 'supportTickets.desk.pendingFirst' : 'supportTickets.desk.recent') }}</option>
                <option value="urgency">{{ t('supportTickets.filters.sortUrgency') }}</option>
              </select>
            </DefineFilters>
            <TicketFilters v-if="!mobile" />
            <template v-if="mobile" #more><TicketFilters /></template>
            <template #tools>
              <button v-if="search || category || sort || status !== 'open'" type="button" class="btn btn-ghost btn-md" data-testid="ticket-reset" @click="reset()">{{ t('common.reset') }}</button>
              <NextTicket v-if="mobile && !search && !sort && !category && status === 'open'" />
              <RefreshButton :label="t('supportTickets.refresh')" :spinning="loading" :disabled="loading || !owner" @click="submit" />
            </template>
          </FilterBar>
          <div v-if="summaryFailed && !error" class="flex flex-wrap items-center gap-2" role="alert">
            {{ t('supportTickets.desk.categoryError') }}<button class="btn btn-secondary btn-md" type="button" @click="summary()">{{ t('common.retry') }}</button>
          </div>
        </div>
      </template>
      <template #table>
        <DataTable ref="table" column-order-key="table-columns:admin-support-tickets:v1" :columns="columns"
          :primary-columns="compact ? ['title', 'status', 'urgency', 'last_message_at'] : undefined"
          :data="tickets" :loading="loading" row-key="id" clickable-rows @row-click="openTicket">
          <template #cell-title="{ row }">
            <router-link :to="path(row)" :data-desk-link="row.id" class="flex min-h-11 min-w-0 items-center gap-2" :title="row.title" @click.stop>
              <span v-if="row.admin_unread" class="ticket-unread" role="img" :aria-label="t('supportTickets.newFromUser')" :title="t('supportTickets.newFromUser')" data-testid="ticket-unread"></span>
              <span class="min-w-0">
                <span class="font-semibold hover:underline max-md:line-clamp-2 max-md:[overflow-wrap:anywhere] md:block md:truncate">{{ row.title }}</span>
                <span class="cell-note truncate font-normal">
                  #{{ row.id }} · {{ row.category || t('supportTickets.noCategory') }}<template v-if="compact"> · {{ row.user?.username || `#${row.user_id}` }}</template>
                </span>
              </span>
            </router-link>
          </template>
          <template #cell-user="{ row }">
            <div class="min-w-0" :class="{ 'text-ink-muted line-through': row.user?.deleted }">
              <span class="block truncate" :title="row.user?.email">{{ row.user?.email || `#${row.user_id}` }}</span>
              <StatusBadge v-if="row.user?.support_ticket_banned" status="banned" tone="danger" :label="t('supportTickets.admin.ticketAccessBanned')" />
              <span v-else-if="row.user?.username" class="cell-note truncate max-md:hidden">{{ row.user.username }}</span>
            </div>
          </template>
          <template #cell-status="{ row }"><TicketStatusBadge :status="row.status" /></template>
          <template #cell-urgency="{ row }">
            <StatusBadge v-if="row.ai_review?.status === 'success' && row.ai_review.urgency_score != null"
              status="urgency" :tone="urgencyTone(row.ai_review.urgency_score)" :label="String(row.ai_review.urgency_score)"
              :title="row.ai_review.summary" data-testid="ticket-urgency" />
            <StatusBadge v-else-if="row.ai_review?.status === 'pending'" status="pending" tone="neutral" :label="t('supportTickets.aiReview.shortPending')" data-testid="ticket-urgency-pending" />
            <span v-else class="text-ink-muted">—</span>
          </template>
          <template #cell-last_message_at="{ row }">
            <time class="tabular-nums" :datetime="row.last_message_at">{{ formatTimestamp(row.last_message_at) }}</time>
            <span class="cell-note">{{ row.last_message_role === 'user' ? t('supportTickets.admin.lastFromUser') : t('supportTickets.admin.lastFromAdmin') }}</span>
          </template>
          <template #empty>
            <EmptyState v-if="error" icon="chat" shape="clover" tone="orange" :title="error">
              <template v-if="owner" #action>
                <div class="flex flex-wrap justify-center gap-2">
                  <button type="button" class="btn btn-primary" @click="retry">{{ t('common.retry') }}</button>
                  <button v-if="sort && list.error.value" type="button" class="btn btn-secondary" data-testid="ticket-default-sort" @click="sort = ''">{{ t('supportTickets.desk.restoreSort') }}</button>
                </div>
              </template>
            </EmptyState>
            <EmptyState v-else icon="chat" shape="clover" tone="blue" :title="t('supportTickets.adminEmpty')" :action-icon="false" :action-text="t('supportTickets.inbox.showAll')" @action="showAll" />
          </template>
        </DataTable>
      </template>
      <template #pagination>
        <InfiniteListSentinel v-if="tickets.length" :loading="loading || list.loadingMore.value" :error="list.error.value" :has-more="list.hasMore.value" @load-more="list.loadMore" @retry="list.retry" />
      </template>
    </TablePageLayout>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { createReusableTemplate, useElementSize, useMediaQuery } from '@vueuse/core'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { SupportTicket, SupportTicketStatusFilter } from '@/api/supportTickets'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import FilterBar from '@/components/common/FilterBar.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import type { Column } from '@/components/common/types'
import Icon from '@/components/icons/Icon.vue'
import TicketStatusBadge from '@/features/support-tickets/TicketStatusBadge.vue'
import { ticketScoreTone } from '@/features/support-tickets/supportTickets'
import { useDeskQueue } from '@/features/admin-support-tickets/useDeskQueue'
import { formatTimestamp } from '@/utils/consoleDisplay'

const { t } = useI18n()
const router = useRouter()
const mobile = useMediaQuery('(max-width: 767px)')
const filters = ref<HTMLElement>()
const { width } = useElementSize(filters)
const compact = computed(() => !mobile.value && width.value > 0 && width.value < 864)
const [DefineFilters, TicketFilters] = createReusableTemplate()
const [DefineNext, NextTicket] = createReusableTemplate()
const { table, status, sort, category, categories, search, onInput, submit, reset, retry, list, error, summaryFailed, summary, owner } = useDeskQueue()
const { items: tickets, loading } = list
const next = computed(() => tickets.value.find(ticket => ticket.status === 'pending')
  ?? tickets.value.find(ticket => ticket.status === 'processing'))
const path = (row: SupportTicket) => `/admin/support-tickets/${row.id}`
function openTicket(row: SupportTicket) { void router.push(path(row)) }
function showAll() { reset('') }
function urgencyTone(value: number) {
  const tone = ticketScoreTone(value, true)
  return tone === 'blue' ? 'neutral' : tone
}
const columns = computed<Column[]>(() => [
  { key: 'title', label: t('supportTickets.columns.ticket'), weight: 2.4, minWidth: 185 },
  { key: 'status', label: t('supportTickets.columns.status') },
  { key: 'user', label: t('supportTickets.columns.user'), weight: 1.5, minWidth: 135 },
  { key: 'urgency', label: t('supportTickets.desk.urgency'), width: 126 },
  { key: 'message_count', label: t('supportTickets.columns.messages'), width: 110 },
  { key: 'last_message_at', label: t('supportTickets.columns.updated'), width: 184 },
])
const views = computed<{ value: SupportTicketStatusFilter; label: string }[]>(() => [
  { value: 'open', label: t('supportTickets.filters.open') },
  { value: 'pending', label: t('supportTickets.desk.pending') },
  { value: 'processing', label: t('supportTickets.desk.follow') },
  { value: 'replied', label: t('supportTickets.status.replied') },
  { value: 'closed', label: t('supportTickets.status.closed') },
  { value: '', label: t('supportTickets.filters.all') },
])
</script>

<style scoped>
.ticket-unread { width: 12px; height: 12px; flex: none; background: var(--ritel-dot); clip-path: var(--ritel-shape-cookie4); }
@media (max-width: 767px) {
  .desk :deep(.table-card > div:first-child) { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
  .desk :deep(.table-record-field) { margin: 0; gap: 6px; grid-template-columns: auto minmax(0, 1fr); }
  .desk :deep(.table-record-field:is([data-field='title'], [data-field='user'], [data-field='last_message_at'])) { flex-basis: 100%; }
  .desk :deep(.table-record-field.is-title) { grid-template-columns: minmax(0, 1fr); }
  .desk :deep([data-field='status']) { order: 1; }
  .desk :deep([data-field='last_message_at'] .table-record-value) { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: baseline; gap: 0 8px; }
  .desk :deep([data-field='urgency']) { order: 2; }
  .desk :deep([data-field='message_count']) { order: 3; }
}
</style>
