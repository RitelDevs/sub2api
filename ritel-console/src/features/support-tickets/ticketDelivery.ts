import { ref } from 'vue'
import type { SupportTicketDetail } from '@/api/supportTickets'

export class UnknownTicketDelivery extends Error {}

/** Keep attempted images out of cleanup until the relevant messages are known. */
export function useTicketDelivery() {
  const uncertain = ref(0)
  const protectedIds = ref<number[]>([])
  const boundIds = ref<number[]>([])
  function protect(ids: number[]) {
    protectedIds.value = [...new Set([...protectedIds.value, ...ids])]
    uncertain.value++
  }
  function reconcile(ids: number[], complete: boolean) {
    boundIds.value = [...new Set([...boundIds.value, ...ids])]
    protectedIds.value = complete ? boundIds.value : [...new Set([...protectedIds.value, ...ids])]
  }
  function resetDelivery() {
    uncertain.value = 0
    protectedIds.value = []
    boundIds.value = []
  }
  return { uncertain, protectedIds, boundIds, protect, reconcile, resetDelivery }
}

/** A committed write can still fail while the service reads back its result. */
export async function ticketDelivery(request: Promise<SupportTicketDetail>, owner?: number, id?: number) {
  let result: SupportTicketDetail
  try {
    result = await request
  } catch (error) {
    const { status, reason } = (error ?? {}) as { status?: number; reason?: string }
    const rejected = status == null ? reason?.startsWith('SUPPORT_TICKET_') : status >= 400 && status < 500 && status !== 408
    if (rejected) throw error
    throw new UnknownTicketDelivery()
  }
  const ticket = result?.ticket
  if (!owner || !Number.isSafeInteger(ticket?.id) || ticket.id <= 0 || ticket.user_id !== owner ||
    (id != null && ticket.id !== id) || !Array.isArray(result.messages) || !result.messages.length) {
    throw new UnknownTicketDelivery()
  }
  return result
}
