import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SupportTicketDetail } from '@/api/supportTickets'
import { useAppStore } from '@/stores/app'
import { useSupportTicketStore } from '@/stores/supportTickets'
import { extractApiErrorCode } from '@/utils/apiError'
import { supportTicketErrorMessage } from './supportTickets'

/** A poll started before a write or route change must not replace its result. */
export function useTicketDetail(
  ticketId: Ref<number>, fetchDetail: (id: number) => Promise<SupportTicketDetail>,
  ownerId?: () => number | string | undefined,
  onFailure?: (error: unknown, source: 'read' | 'write') => boolean,
) {
  const { t } = useI18n()
  const appStore = useAppStore()
  const ticketStore = useSupportTicketStore()
  const detail = ref<SupportTicketDetail | null>(null)
  const closed = computed(() => detail.value?.ticket.status === 'closed')
  const reply = ref('')
  const loading = ref(false)
  const loadError = ref('')
  const busy = ref(false)
  let generation = 0
  let timer: ReturnType<typeof setInterval> | undefined

  async function load(quiet = false) {
    if (busy.value || (quiet && loading.value)) return
    const current = ++generation
    if (!quiet) {
      loading.value = true
      loadError.value = ''
    }
    try {
      const response = await fetchDetail(ticketId.value)
      if (current !== generation) return
      loadError.value = ''
      detail.value = response
      if (!quiet) void ticketStore.refresh(true)
      return response
    } catch (err) {
      if (current !== generation || onFailure?.(err, 'read')) return
      if (!quiet) loadError.value = supportTicketErrorMessage(err, t, 'supportTickets.loadFailed')
    } finally {
      if (current === generation) loading.value = false
    }
  }

  async function run<T>(
    request: (id: number) => Promise<T>, successKey: string, apply: (response: T) => void,
    isCurrent: () => boolean = () => true,
  ) {
    if (busy.value || !detail.value || !isCurrent()) return
    const current = ++generation
    busy.value = true
    try {
      const response = await request(ticketId.value)
      if (current !== generation || !isCurrent()) return
      apply(response)
      appStore.showSuccess(t(successKey))
    } catch (err) {
      if (current !== generation || !isCurrent()) return
      if (onFailure?.(err, 'write')) return
      appStore.showError(supportTicketErrorMessage(err, t))
      // The desk may already be rechecking the limit for this rejection.
      if (extractApiErrorCode(err) === 'SUPPORT_TICKET_BODY_TOO_LONG' && ticketStore.limitStatus === 'ready') {
        void ticketStore.refresh(true)
      }
    } finally {
      if (current === generation) busy.value = false
    }
  }

  function update(
    request: (id: number) => Promise<SupportTicketDetail>, successKey: string,
    onSuccess?: () => void, isCurrent?: () => boolean,
  ) {
    return run(request, successKey, response => {
      detail.value = response
      onSuccess?.()
      void ticketStore.refresh(true)
    }, isCurrent)
  }

  function resetThread() {
    detail.value = null
    busy.value = false
    reply.value = ''
    void load()
  }
  watch(ticketId, resetThread, { flush: 'sync' })
  if (ownerId) watch(ownerId, resetThread, { flush: 'sync' })
  onMounted(() => {
    void load()
    timer = setInterval(() => {
      if (document.visibilityState === 'visible' && detail.value) void load(true)
    }, 30_000)
  })
  onBeforeUnmount(() => {
    generation++
    clearInterval(timer)
  })

  return { detail, closed, reply, loading, loadError, busy, load, run, update }
}
