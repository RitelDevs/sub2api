<template>
  <AppLayout :title="t('nav.supportTickets')">
    <template #actions>
      <RefreshButton :label="t('supportTickets.refresh')" :spinning="loading" :disabled="loading" @click="load" />
      <button type="button" class="btn btn-primary" data-testid="ticket-new" @click="openCreate">
        <Icon name="plus" size="md" />{{ t('supportTickets.newTicket') }}
      </button>
    </template>

    <div class="open-page">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="button-group is-scrollable" role="group" :aria-label="t('supportTickets.columns.status')">
          <button v-for="option in statusOptions" :key="option.value" type="button" :aria-pressed="status === option.value" data-testid="ticket-filter" @click="setStatus(option.value)">
            {{ option.label }}
          </button>
        </div>
        <p v-if="summary" class="px-1 tabular-nums text-ink-muted" data-testid="ticket-open-count">
          {{ t('supportTickets.form.openCount', { count: summary.open_count, max: summary.max_open }) }}
        </p>
      </div>

      <LoadingRegion v-if="loading && !tickets.length" class="grid gap-1">
        <div v-for="index in 4" :key="index" class="skeleton h-[84px]"></div>
      </LoadingRegion>
      <div v-else-if="loadError && !tickets.length" class="card card-body flex flex-wrap items-center justify-between gap-3" role="alert">
        {{ loadError }}<button type="button" class="btn btn-secondary btn-sm" @click="load">{{ t('common.retry') }}</button>
      </div>
      <div v-else-if="!tickets.length" class="card" data-testid="ticket-empty">
        <EmptyState icon="chat" shape="clover" tone="blue" :title="t('supportTickets.empty')" />
      </div>
      <DocumentRows v-else as="ul" :items="tickets" item-key="id" :estimate-height="88" class="ticket-list">
        <template #default="{ item: ticket }">
          <router-link :to="`/support-tickets/${ticket.id}`" class="ticket-row" data-testid="ticket-row">
            <BrandShape :shape="marks[ticket.status]?.shape ?? 'cookie9'" :tone="marks[ticket.status]?.tone ?? 'neutral'" :size="44"><Icon name="chat" size="md" aria-hidden="true" /></BrandShape>
            <span class="min-w-0 flex-1">
              <span class="flex items-center gap-2">
                <span class="min-w-0 truncate font-semibold max-sm:!whitespace-normal max-sm:line-clamp-2 max-sm:[overflow-wrap:anywhere]">{{ ticket.title }}</span>
                <span v-if="ticket.user_unread" class="ticket-unread" data-testid="ticket-unread" :title="t('supportTickets.unread')"><i aria-hidden="true" /><span class="max-sm:sr-only">{{ t('supportTickets.unread') }}</span></span>
              </span>
              <span class="block truncate text-sm tabular-nums text-ink-muted">
                {{ formatRelativeTime(ticket.last_message_at) }}<template v-if="ticket.category"> · {{ ticket.category }}</template> · #{{ ticket.id }}
              </span>
            </span>
            <span class="text-sm tabular-nums text-ink-muted max-sm:hidden">{{ t('supportTickets.messageCount', { count: ticket.message_count }) }}</span>
            <TicketStatusBadge :status="ticket.status" />
          </router-link>
        </template>
      </DocumentRows>

      <InfiniteListSentinel
        v-if="tickets.length"
        :loading="loading || loadingMore || refreshing"
        :error="listError"
        :has-more="hasMore"
        @load-more="loadMore"
        @retry="retry"
      />
    </div>

    <CreateTicketDialog :show="createOpen" :summary="summary" :initial-draft="draft" @close="createOpen = false" @created="onCreated" />
  </AppLayout>
</template>

<script setup lang="ts">
import RefreshButton from '@/components/common/RefreshButton.vue'
import DocumentRows from '@/components/common/DocumentRows.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import BrandShape from '@/components/brand/BrandShape.vue'
import type { BrandShapeName, BrandTone } from '@/brand/shapes'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InfiniteListSentinel from '@/components/common/InfiniteListSentinel.vue'
import { useInfiniteList } from '@/composables/useInfiniteList'
import Icon from '@/components/icons/Icon.vue'
import CreateTicketDialog from '@/features/support-tickets/CreateTicketDialog.vue'
import TicketStatusBadge from '@/features/support-tickets/TicketStatusBadge.vue'
import { supportTicketErrorMessage } from '@/features/support-tickets/supportTickets'
import {
  getMySummary,
  listMyTickets,
  type SupportTicket,
  type SupportTicketDetail,
  type SupportTicketStatusFilter,
  type SupportTicketUserSummary,
} from '@/api/supportTickets'
import { useSupportTicketStore } from '@/stores/supportTickets'
import { formatRelativeTime } from '@/utils/format'
import { supportTicketDraft } from '@/features/support-tickets/ticketDraft'

const { t } = useI18n()
const router = useRouter()
const route = useRoute()
const draft = computed(() => supportTicketDraft(route.query || {}))
const ticketStore = useSupportTicketStore()

const marks: Partial<Record<SupportTicket['status'], { shape: BrandShapeName; tone: BrandTone }>> = {
  pending: { shape: 'sunny', tone: 'gold' }, processing: { shape: 'cookie9', tone: 'blue' }, replied: { shape: 'clover', tone: 'leaf' }, closed: { shape: 'cookie4', tone: 'neutral' },
}
const status = ref<SupportTicketStatusFilter>('')
const summary = ref<SupportTicketUserSummary | null>(null)
const createOpen = ref(false)
function openCreate() { createOpen.value = true }
watch(() => route.query, () => { if (draft.value) createOpen.value = true }, { immediate: true })

const statusOptions = computed<Array<{ value: SupportTicketStatusFilter; label: string }>>(() => [
  { value: '', label: t('supportTickets.filters.all') },
  { value: 'open', label: t('supportTickets.filters.open') },
  { value: 'closed', label: t('supportTickets.status.closed') },
])

const { items: tickets, loading, loadingMore, refreshing, error: listError, hasMore, loadMore, retry, reset, refresh } = useInfiniteList<SupportTicket>({
  pageSize: 50,
  keyOf: ticket => ticket.id,
  fetchPage: async (page, signal) => {
    const [list, mine] = await Promise.all([
      listMyTickets({ status: status.value, page, page_size: 50 }),
      getMySummary(),
    ])
    if (!signal.aborted) {
      summary.value = mine
      ticketStore.setUserUnread(mine.unread_count)
    }
    return list
  },
})
const loadError = computed(() => listError.value ? supportTicketErrorMessage(listError.value, t, 'supportTickets.loadFailed') : '')
const load = () => refresh()

function setStatus(value: SupportTicketStatusFilter) {
  if (status.value === value) return
  status.value = value
  void reset()
}

function onCreated(detail: SupportTicketDetail) {
  createOpen.value = false
  router.push(`/support-tickets/${detail.ticket.id}`)
}

onMounted(load)
</script>

<style scoped>
.ticket-list > :deep(li) { padding-bottom: 4px; }
.ticket-row { display: flex; min-height: 80px; align-items: center; gap: 18px; padding: 14px 20px; border-radius: 10px; background: var(--ritel-surface-2); transition: background-color var(--ritel-duration-fx); }
.ticket-list > :deep(li:first-child) .ticket-row { border-top-left-radius: 26px; border-top-right-radius: 26px; }
.ticket-list > :deep(li:last-child) .ticket-row { border-bottom-left-radius: 26px; border-bottom-right-radius: 26px; }
.ticket-unread { display: inline-flex; flex: none; align-items: center; gap: 6px; font-size: .875rem; font-weight: 600; }
.ticket-unread i { width: 10px; height: 10px; background: var(--ritel-dot); clip-path: var(--ritel-shape-cookie4); }
@media (hover: hover) { .ticket-row:hover { background: var(--ritel-surface-3); } }
@media (max-width: 640px) { .ticket-row { gap: 12px; padding: 14px 16px; } }
</style>
