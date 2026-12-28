import { computed, ref, watch } from 'vue'
import { getMySummary, type SupportTicketUserSummary } from '@/api/supportTickets'
import { useDashboardRequest } from '@/composables/useDashboardRequest'
import { extractApiErrorCode, extractApiErrorMetadata } from '@/utils/apiError'
import { useTicketRestriction } from './useTicketRestriction'

type Access = Pick<SupportTicketUserSummary, 'banned' | 'temp_banned_until'>

/** Only a personal summary started after a rejection may lift that rejection. */
export function useTicketPosting(initial: () => Access | null) {
  const { data: refreshed, loading: checking, error: failed, load, reset } = useDashboardRequest(getMySummary)
  const denied = ref<Access>()
  const current = computed(() => denied.value ?? refreshed.value ?? initial())
  const { tempBanUntil, blocked: restricted } = useTicketRestriction(
    () => current.value?.banned, () => current.value?.temp_banned_until,
  )
  const blocked = computed(() => !!denied.value || restricted.value)
  const banned = computed(() => blocked.value && !tempBanUntil.value)

  function clear() {
    denied.value = undefined
    reset()
  }
  function recheck() {
    if (!checking.value) void load()
  }
  function reject(error: unknown) {
    const reason = extractApiErrorCode(error)
    if (reason !== 'SUPPORT_TICKET_BANNED' && reason !== 'SUPPORT_TICKET_TEMP_BANNED') return false
    reset()
    const expiry = extractApiErrorMetadata(error)?.temp_banned_until
    denied.value = { banned: reason === 'SUPPORT_TICKET_BANNED', temp_banned_until: typeof expiry === 'string' ? expiry : undefined }
    recheck()
    return true
  }
  watch(refreshed, summary => {
    if (!summary || typeof summary.banned !== 'boolean') return
    const expiry = summary.temp_banned_until
    if (expiry && !Number.isFinite(Date.parse(expiry))) return
    denied.value = summary.banned || (expiry && Date.parse(expiry) > Date.now()) ? summary : undefined
  }, { flush: 'sync' })
  // A temporary ban may have been extended or replaced since the last read.
  watch(tempBanUntil, (until, previous) => {
    if (previous && !until && current.value?.temp_banned_until === previous && !current.value.banned) {
      denied.value = current.value
      recheck()
    }
  })
  return { banned, tempBanUntil, blocked, refreshed, checking, failed, reject, recheck, clear }
}
