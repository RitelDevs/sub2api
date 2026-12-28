import { computed, ref, watch } from 'vue'
import { getMySummary, listMyTickets, type SupportTicket } from '@/api/supportTickets'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { useInfiniteList } from '@/composables/useInfiniteList'
import { useAuthStore } from '@/stores/auth'
import { useSupportTicketStore } from '@/stores/supportTickets'
import { ticketLimitReached } from './ticketDraft'
import { useTicketRestriction } from './useTicketRestriction'

export type MyTicketFilter = '' | 'replied' | 'open' | 'closed'

// An unread update can also be a progress report or a final message on a closed ticket.
function priority(ticket: SupportTicket) {
  if (ticket.status === 'replied') return ticket.user_unread ? 0 : 1
  if (ticket.user_unread) return 2
  return ticket.status === 'closed' ? 4 : 3
}

export function useMyTickets() {
  const auth = useAuthStore()
  const store = useSupportTicketStore()
  const status = ref<MyTicketFilter>('')
  const pageSize = 50
  const list = useInfiniteList<SupportTicket>({
    pageSize,
    keyOf: ticket => ticket.id,
    async fetchPage(page, signal) {
      const filter = status.value
      const result = await listMyTickets({ status: filter, page, page_size: pageSize })
      if (signal.aborted || page !== 1 || filter !== '' || result.pages <= 1) return result
      // The server pages by recency. Include older conversations awaiting the user
      // without opening them (a detail read clears unread). The list merges by ID.
      try {
        const replies = await listMyTickets({ status: 'replied', page: 1, page_size: pageSize })
        return { ...result, items: [...result.items, ...replies.items] }
      } catch {
        // A failed priority lookup still leaves every ticket reachable by pagination.
        return result
      }
    },
  })
  // The summary controls writing. A failed summary must not hide readable history.
  const { data: summary, loading: checking, error: summaryError, load: loadSummary } = useDashboardRequest(getMySummary)
  const { blocked, tempBanUntil } = useTicketRestriction(() => summary.value?.banned, () => summary.value?.temp_banned_until)
  const limitReached = computed(() => ticketLimitReached(summary.value))
  const canCreate = computed(() => !!summary.value && !checking.value && !summaryError.value && !blocked.value && !limitReached.value)
  watch(summary, value => { if (value) store.setUserUnread(value.unread_count) })
  const owner = computed(() => `${auth.sessionIdentity}:${auth.user?.id}`)
  watch(owner, () => {
    status.value = ''
    void loadSummary(true)
  }, { immediate: true, flush: 'sync' })
  watch([status, owner], () => { void list.reset() }, { immediate: true })

  const tickets = computed(() => [...list.items.value].sort((a, b) => priority(a) - priority(b)))
  const refreshing = computed(() => checking.value || list.loading.value || list.refreshing.value)
  function refresh() {
    void loadSummary()
    void list.refresh()
  }
  return {
    list, status, tickets, refreshing, refresh, owner,
    summary, summaryError, loadSummary, blocked, tempBanUntil, limitReached, canCreate,
  }
}
