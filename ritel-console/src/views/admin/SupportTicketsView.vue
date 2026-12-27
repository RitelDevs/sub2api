<template>
  <AppLayout>
    <TablePageLayout open>
      <template #filters>
        <FilterBar :active="category ? 1 : 0" :submittable="false" @submit="load" @reset="category = ''">
          <input v-model="keyword" type="search" class="input filter-bar-search" :placeholder="t('supportTickets.filters.keywordPlaceholder')" :aria-label="t('supportTickets.filters.keywordPlaceholder')" data-testid="ticket-keyword" @input="onKeyword" />
          <select v-model="status" class="input" :aria-label="t('common.status')" data-testid="ticket-status-filter">
            <option v-for="option in statusOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
          <select v-model="sort" class="input" :aria-label="t('common.sort')" data-testid="ticket-sort">
            <option value="">{{ t('supportTickets.filters.sortDefault') }}</option>
            <option value="urgency">{{ t('supportTickets.filters.sortUrgency') }}</option>
          </select>
          <template v-if="categories.length" #more>
            <label>
              {{ t('supportTickets.form.category') }}
              <select v-model="category" class="input" data-testid="ticket-category-filter">
                <option value="">{{ t('supportTickets.filters.allCategories') }}</option>
                <option v-for="name in categories" :key="name" :value="name">{{ name }}</option>
              </select>
            </label>
          </template>
          <template #tools>
            <RefreshButton :label="t('supportTickets.refresh')" :spinning="loading" :disabled="loading" @click="load" />
          </template>
        </FilterBar>
      </template>

      <template #table>
        <DataTable column-order-key="table-columns:admin-support-tickets:v1" :columns="columns" :data="tickets" :loading="loading" row-key="id" clickable-rows @row-click="openTicket">
          <template #cell-title="{ row }">
            <div class="flex min-w-0 items-center gap-3 max-lg:justify-end">
              <span v-if="row.admin_unread" class="ticket-unread" role="img" :aria-label="t('supportTickets.newFromUser')" :title="t('supportTickets.newFromUser')" data-testid="ticket-unread"></span>
              <div class="min-w-0">
                <router-link :to="`/admin/support-tickets/${row.id}`" class="line-clamp-1 font-semibold hover:underline [overflow-wrap:anywhere]" :title="row.title" @click.stop>{{ row.title }}</router-link>
                <span class="text-sm tabular-nums text-ink-muted">#{{ row.id }} · {{ row.category || t('supportTickets.noCategory') }}</span>
              </div>
            </div>
          </template>
          <template #cell-user="{ row }">
            <span class="block break-all" :class="{ 'text-ink-muted line-through': row.user?.deleted }">{{ row.user?.email || `#${row.user_id}` }}</span>
            <StatusBadge v-if="row.user?.support_ticket_banned" status="banned" tone="danger" :label="t('supportTickets.admin.ticketAccessBanned')" />
          </template>
          <template #cell-status="{ row }">
            <TicketStatusBadge :status="row.status" />
          </template>
          <template #cell-urgency="{ row }">
            <StatusBadge
              v-if="row.ai_review?.status === 'success' && row.ai_review.urgency_score != null"
              status="urgency" :tone="urgencyTone(row.ai_review.urgency_score)"
              :label="String(row.ai_review.urgency_score)" :title="row.ai_review.summary" data-testid="ticket-urgency"
            />
            <StatusBadge v-else-if="row.ai_review?.status === 'pending'" status="pending" tone="neutral" :label="t('supportTickets.aiReview.shortPending')" data-testid="ticket-urgency-pending" />
            <span v-else class="text-ink-muted">—</span>
          </template>
          <template #cell-last_message_at="{ row }">
            <div>{{ formatTimestamp(row.last_message_at) }}</div>
            <div class="text-sm text-ink-muted">{{ row.last_message_role === 'user' ? t('supportTickets.admin.lastFromUser') : t('supportTickets.admin.lastFromAdmin') }}</div>
          </template>
          <template #empty>
            <EmptyState v-if="list.error.value" icon="chat" shape="clover" tone="orange" :title="t('supportTickets.loadFailed')" :action-text="t('common.retry')" @action="list.retry" />
            <EmptyState v-else icon="chat" shape="clover" tone="blue" :title="t('supportTickets.adminEmpty')" />
          </template>
        </DataTable>
      </template>

      <template #pagination>
        <InfiniteListSentinel v-if="tickets.length" :loading="list.loading.value || list.loadingMore.value" :error="list.error.value" :has-more="list.hasMore.value" @load-more="list.loadMore" @retry="list.retry" />
      </template>
    </TablePageLayout>
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import FilterBar from '@/components/common/FilterBar.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import type { Column } from '@/components/common/types'
import TicketStatusBadge from '@/features/support-tickets/TicketStatusBadge.vue'
import { supportTicketErrorMessage, ticketScoreTone } from '@/features/support-tickets/supportTickets'
import { getAdminSummary, listTickets, type SupportTicket, type SupportTicketStatusFilter } from '@/api/supportTickets'
import { useAppStore } from '@/stores/app'
import { useSupportTicketStore } from '@/stores/supportTickets'
import { formatTimestamp } from '@/utils/consoleDisplay'

const { t } = useI18n()
const router = useRouter()
const appStore = useAppStore()
const ticketStore = useSupportTicketStore()

let appliedFilters: Omit<Parameters<typeof listTickets>[0], 'page' | 'page_size'> = { status: 'open' }
const list = useInfiniteList<SupportTicket>({
  keyOf: row => row.id,
  pageSize: 50,
  fetchPage: async (page, signal) => {
    const [result, summary] = await Promise.all([
      listTickets({ ...appliedFilters, page, page_size: 50 }),
      getAdminSummary(),
    ])
    if (!signal.aborted) {
      categories.value = summary.categories
      ticketStore.setAdminPending(summary.pending_count)
    }
    return result
  },
})
const { items: tickets, loading } = list
const status = ref<SupportTicketStatusFilter>('open')
const sort = ref<'' | 'urgency'>('')
const category = ref('')
const keyword = ref('')
const categories = ref<string[]>([])
let keywordTimer: ReturnType<typeof setTimeout> | undefined

const columns = computed<Column[]>(() => [
  { key: 'title', label: t('supportTickets.columns.ticket') },
  { key: 'user', label: t('supportTickets.columns.user') },
  { key: 'status', label: t('supportTickets.columns.status') },
  { key: 'urgency', label: t('supportTickets.aiReview.scores.urgency') },
  { key: 'message_count', label: t('supportTickets.columns.messages') },
  { key: 'last_message_at', label: t('supportTickets.columns.updated') },
])

const statusOptions = computed(() => [
  { value: 'open', label: t('supportTickets.filters.open') },
  { value: 'pending', label: t('supportTickets.status.pending') },
  { value: 'processing', label: t('supportTickets.status.processing') },
  { value: 'replied', label: t('supportTickets.status.replied') },
  { value: 'closed', label: t('supportTickets.status.closed') },
  { value: '', label: t('supportTickets.filters.all') },
])

function urgencyTone(value: number) {
  const tone = ticketScoreTone(value, true)
  return tone === 'blue' ? 'neutral' : tone
}

async function load() {
  clearTimeout(keywordTimer)
  appliedFilters = {
    status: status.value,
    category: category.value || undefined,
    keyword: keyword.value.trim() || undefined,
    sort: sort.value || undefined,
  }
  await list.reset()
  if (list.error.value) appStore.showError(supportTicketErrorMessage(list.error.value, t, 'supportTickets.loadFailed'))
}

function reload() { void load() }

function onKeyword() {
  if (keywordTimer) clearTimeout(keywordTimer)
  keywordTimer = setTimeout(reload, 300)
}

function openTicket(row: SupportTicket) {
  router.push(`/admin/support-tickets/${row.id}`)
}

watch([status, category, sort], reload)
onMounted(load)
onBeforeUnmount(() => {
  if (keywordTimer) clearTimeout(keywordTimer)
})
</script>

<style scoped>
.ticket-unread { width: 12px; height: 12px; flex: none; background: var(--ritel-dot); clip-path: var(--ritel-shape-cookie4); }
</style>
